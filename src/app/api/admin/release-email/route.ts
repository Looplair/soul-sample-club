import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSchedule } from "@/lib/pack-schedule";
import { listAudiences, audienceCount, readSentLog, sendReleaseEmail, defaultSubject, releaseEmailHtml, packLink } from "@/lib/release-email";

export const dynamic = "force-dynamic";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await (supabase.from("profiles") as any).select("is_admin").eq("id", user.id).single();
  return data?.is_admin ? user : null;
}

/** Go live + 10 min, so the publisher (every 5 min) has flipped the pack before anyone clicks. */
const afterGoLive = (publishAt: string) => new Date(new Date(publishAt).getTime() + 10 * 60 * 1000).toISOString();

async function packState(packId: string) {
  const { data: pack } = await (createAdminClient().from("packs") as any)
    .select("id, slug, name, cover_image_url, is_published")
    .eq("id", packId)
    .single();
  if (!pack) return null;
  const schedule = await readSchedule();
  const publishAt = schedule[packId]?.publishAt || null;
  const status = pack.is_published ? "live" : publishAt && new Date(publishAt).getTime() > Date.now() ? "scheduled" : "draft";
  return { pack, status, publishAt: status === "scheduled" ? publishAt : null };
}

export async function GET(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);

  // profile count for one audience
  const countId = url.searchParams.get("count");
  if (countId) {
    const kind = url.searchParams.get("kind") === "list" ? "list" : "segment";
    try {
      return NextResponse.json({ count: await audienceCount(countId, kind) });
    } catch (e: any) {
      return NextResponse.json({ error: e.message }, { status: 502 });
    }
  }

  const packId = url.searchParams.get("packId");
  if (!packId) return NextResponse.json({ error: "packId needed" }, { status: 400 });
  const state = await packState(packId);
  if (!state) return NextResponse.json({ error: "Pack not found" }, { status: 404 });

  let audiences: Awaited<ReturnType<typeof listAudiences>> = [];
  let audienceError: string | null = null;
  try {
    audiences = await listAudiences();
  } catch (e: any) {
    audienceError = e.message;
  }
  const sent = (await readSentLog())[packId] || [];
  return NextResponse.json({
    ...state,
    subject: defaultSubject(state.pack.name),
    previewHtml: releaseEmailHtml(state.pack, true),
    link: packLink(state.pack),
    sendAfterGoLive: state.publishAt ? afterGoLive(state.publishAt) : null,
    audiences,
    audienceError,
    sent,
  });
}

export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const state = await packState(body.packId);
  if (!state) return NextResponse.json({ error: "Pack not found" }, { status: 404 });

  // When: "now" only once it's live; otherwise just after its go-live time
  let sendAt: string | null = null;
  if (body.when === "golive") {
    if (state.status !== "scheduled" || !state.publishAt) return NextResponse.json({ error: "This pack isn't scheduled to go live." }, { status: 400 });
    sendAt = afterGoLive(state.publishAt);
  } else if (state.status !== "live") {
    return NextResponse.json({ error: "The pack isn't live yet, so the link wouldn't work. Schedule it for go-live instead." }, { status: 400 });
  }

  const audienceIds: string[] = Array.isArray(body.audienceIds) ? body.audienceIds.filter((x: unknown) => typeof x === "string") : [];
  // A send only to audiences with "test" in the name is a test: it never blocks the real one
  let test = false;
  try {
    const all = await listAudiences();
    test = audienceIds.length > 0 && audienceIds.every((id) => /test/i.test(all.find((a) => a.id === id)?.name || ""));
  } catch {}
  const already = ((await readSentLog())[state.pack.id] || []).filter((x) => !x.test);
  if (!test && already.length && !body.again) return NextResponse.json({ error: "already", sent: already }, { status: 409 });

  try {
    const result = await sendReleaseEmail({
      pack: state.pack,
      audienceIds,
      test,
      subject: String(body.subject || defaultSubject(state.pack.name)).slice(0, 150),
      sendAt,
    });
    return NextResponse.json({ ok: true, test, ...result });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || String(e) }, { status: 502 });
  }
}
