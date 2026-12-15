import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readSchedule } from "@/lib/pack-schedule";
import {
  listAudiences, audienceCount, readSentLog, sendReleaseEmail, defaultSubject, releaseEmailHtml, packLink,
  readSettings, writeSettings, isRealSend,
} from "@/lib/release-email";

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

  // the Emails page: recent and upcoming packs with their email status, plus autopilot settings
  if (url.searchParams.get("list")) {
    const since = new Date(Date.now() - 45 * 864e5).toISOString().slice(0, 10);
    const { data: packs } = await (createAdminClient().from("packs") as any)
      .select("id, slug, name, cover_image_url, is_published, release_date, created_at")
      .or(`release_date.gte.${since},is_published.eq.false`)
      .order("release_date", { ascending: false })
      .limit(40);
    const [schedule, log, settings] = await Promise.all([readSchedule(), readSentLog(), readSettings()]);
    let audiences: Awaited<ReturnType<typeof listAudiences>> = [];
    let audienceError: string | null = null;
    try { audiences = await listAudiences(); } catch (e: any) { audienceError = e.message; }
    const rows = (packs || []).map((p: any) => {
      const publishAt = schedule[p.id]?.publishAt || null;
      const status = p.is_published ? "live" : publishAt && new Date(publishAt).getTime() > Date.now() ? "scheduled" : "draft";
      const entries = log[p.id] || [];
      const real = entries.filter(isRealSend);
      const drafts = entries.filter((x) => x.draft && !x.test);
      return {
        id: p.id, name: p.name, cover: p.cover_image_url, releaseDate: p.release_date, status, publishAt: status === "scheduled" ? publishAt : null,
        email: real.length ? real[real.length - 1] : null,
        draft: drafts.length ? drafts[drafts.length - 1] : null,
      };
    });
    // upcoming first (soonest go-live), then live (newest), then unscheduled drafts
    const rank = (r: any) => (r.status === "scheduled" ? 0 : r.status === "live" ? 1 : 2);
    rows.sort((a: any, b: any) => rank(a) - rank(b) || (a.status === "scheduled" ? String(a.publishAt).localeCompare(String(b.publishAt)) : String(b.releaseDate).localeCompare(String(a.releaseDate))));
    return NextResponse.json({ rows, settings, audiences, audienceError });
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
  const [log, settings] = await Promise.all([readSentLog(), readSettings()]);
  return NextResponse.json({
    ...state,
    subject: defaultSubject(state.pack.name),
    previewHtml: releaseEmailHtml(state.pack, true),
    link: packLink(state.pack),
    sendAfterGoLive: state.publishAt ? afterGoLive(state.publishAt) : null,
    audiences,
    audienceError,
    sent: log[packId] || [],
    settings,
  });
}

export async function POST(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const body = await req.json().catch(() => ({}));

  // autopilot settings
  if (body.settings) {
    const ids = Array.isArray(body.settings.audienceIds) ? body.settings.audienceIds.filter((x: unknown) => typeof x === "string") : [];
    if (body.settings.autopilot && !ids.length) return NextResponse.json({ error: "Pick at least one audience for autopilot." }, { status: 400 });
    try {
      await writeSettings({ autopilot: !!body.settings.autopilot, audienceIds: ids });
      return NextResponse.json({ ok: true, settings: await readSettings() });
    } catch (e: any) {
      return NextResponse.json({ error: e.message }, { status: 500 });
    }
  }

  const state = await packState(body.packId);
  if (!state) return NextResponse.json({ error: "Pack not found" }, { status: 404 });

  // When: now (live only), just after go-live, at a chosen time (once the pack is live by then), or a Klaviyo draft
  let sendAt: string | null = null;
  const draft = body.when === "draft";
  if (body.when === "golive") {
    if (state.status !== "scheduled" || !state.publishAt) return NextResponse.json({ error: "This pack isn't scheduled to go live." }, { status: 400 });
    sendAt = afterGoLive(state.publishAt);
  } else if (body.when === "at") {
    const t = Date.parse(body.sendAt);
    if (!Number.isFinite(t)) return NextResponse.json({ error: "Pick a date and time." }, { status: 400 });
    if (t < Date.now() + 5 * 60 * 1000) return NextResponse.json({ error: "Pick a time at least 5 minutes from now." }, { status: 400 });
    if (state.status === "draft") return NextResponse.json({ error: "Schedule or publish the pack first, so the link works when the email lands." }, { status: 400 });
    if (state.status === "scheduled" && t < new Date(state.publishAt!).getTime() + 5 * 60 * 1000)
      return NextResponse.json({ error: "That's before the pack goes live, so the link wouldn't work yet. Pick a time after it goes live." }, { status: 400 });
    sendAt = new Date(t).toISOString();
  } else if (!draft && state.status !== "live") {
    return NextResponse.json({ error: "The pack isn't live yet, so the link wouldn't work. Schedule it for go-live instead." }, { status: 400 });
  }

  const audienceIds: string[] = Array.isArray(body.audienceIds) ? body.audienceIds.filter((x: unknown) => typeof x === "string") : [];
  // A send only to audiences with "test" in the name is a test: it never blocks the real one
  let test = false;
  try {
    const all = await listAudiences();
    test = audienceIds.length > 0 && audienceIds.every((id) => /test/i.test(all.find((a) => a.id === id)?.name || ""));
  } catch {}
  const already = ((await readSentLog())[state.pack.id] || []).filter(isRealSend);
  if (!test && !draft && already.length && !body.again) return NextResponse.json({ error: "already", sent: already }, { status: 409 });

  try {
    const result = await sendReleaseEmail({
      pack: state.pack,
      audienceIds,
      test,
      draft,
      subject: String(body.subject || defaultSubject(state.pack.name)).slice(0, 150),
      sendAt,
    });
    return NextResponse.json({ ok: true, test, draft, ...result });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || String(e) }, { status: 502 });
  }
}
