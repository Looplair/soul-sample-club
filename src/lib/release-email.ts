import { createClient } from "@supabase/supabase-js";
import { packPath } from "@/lib/pack-url";

// "OUT NOW" release emails, sent from the admin pack page through Klaviyo.
// One click: builds a code template (name + OUT NOW + the cover as the body,
// linked to the pack), creates a campaign for the chosen audiences, assigns the
// template, render-checks it (raw template tags must never reach customers),
// then sends now or schedules for just after the pack's go-live time.
// Pinned to Klaviyo API revision 2024-10-15 (shapes checked against its OpenAPI spec).

const API = "https://a.klaviyo.com/api";
const REVISION = "2024-10-15";
export const SITE = "https://www.soulsampleclub.com";

/* eslint-disable @typescript-eslint/no-explicit-any */
async function k(path: string, init: { method?: string; body?: unknown } = {}): Promise<any> {
  const key = process.env.KLAVIYO_PRIVATE_API_KEY;
  if (!key) throw new Error("KLAVIYO_PRIVATE_API_KEY isn't set on the site.");
  const res = await fetch(`${API}${path}`, {
    method: init.method || "GET",
    headers: {
      Authorization: `Klaviyo-API-Key ${key}`,
      accept: "application/json",
      "content-type": "application/json",
      revision: REVISION,
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 204) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.errors?.[0];
    const detail = e?.detail || e?.title || res.statusText;
    const scope = res.status === 403 ? " (the site's Klaviyo key is missing a permission: it needs campaigns:write, templates:write, templates:read, segments:read, lists:read and accounts:read)" : "";
    throw new Error(`Klaviyo said: ${detail}${scope}`);
  }
  return json;
}

// ---------- audiences ----------
export interface Audience { id: string; name: string; kind: "segment" | "list" }

export async function listAudiences(): Promise<Audience[]> {
  const out: Audience[] = [];
  for (const kind of ["segment", "list"] as const) {
    let url: string | null = `/${kind}s?fields[${kind}]=name${kind === "segment" ? ",is_active" : ""}`;
    for (let page = 0; url && page < 20; page++) {
      const json = await k(url);
      for (const d of json?.data || []) {
        if (kind === "segment" && d.attributes?.is_active === false) continue;
        out.push({ id: d.id, name: d.attributes?.name || d.id, kind });
      }
      const next: string | null = json?.links?.next || null;
      url = next ? next.replace(API, "") : null;
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export async function audienceCount(id: string, kind: "segment" | "list"): Promise<number | null> {
  const json = await k(`/${kind}s/${id}?additional-fields[${kind}]=profile_count`);
  return json?.data?.attributes?.profile_count ?? null;
}

async function sender(): Promise<{ email: string | null; label: string | null }> {
  try {
    const json = await k("/accounts");
    const c = json?.data?.[0]?.attributes?.contact_information;
    return { email: c?.default_sender_email || null, label: c?.default_sender_name || null };
  } catch {
    return { email: null, label: null }; // Klaviyo falls back to the account defaults
  }
}

// ---------- the email ----------
const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function packLink(pack: { id: string; slug?: string | null }) {
  const camp = `release-${pack.slug || pack.id}`;
  return `${SITE}${packPath(pack)}?utm_source=klaviyo&utm_medium=email&utm_campaign=${encodeURIComponent(camp)}`;
}

/** The email HTML. `forPreview` swaps the Klaviyo footer tags for plain text so the admin preview shows no code. */
export function releaseEmailHtml(pack: { id: string; slug?: string | null; name: string; cover_image_url: string | null }, forPreview = false) {
  const link = packLink(pack);
  const name = escHtml(pack.name);
  const footer = forPreview
    ? `Soul Sample Club &middot; <u>Unsubscribe</u>`
    : `{{ organization.name }} &middot; {{ organization.full_address }}<br>{% unsubscribe 'Unsubscribe' %}`;
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name} out now</title>
<style>a{color:#ffffff}.unsubscribe-link{color:#8a8a8a !important}</style></head>
<body style="margin:0;padding:0;background:#000000;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#000000;"><tr><td align="center" style="padding:36px 16px 28px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td align="center" style="padding-bottom:26px;"><a href="${SITE}" target="_blank" style="text-decoration:none;"><img src="${SITE}/email-logo.png" width="240" height="14" alt="SOUL SAMPLE CLUB" style="display:block;width:240px;height:auto;border:0;color:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;letter-spacing:3px;"></a></td></tr>
    <tr><td align="center" style="font-family:'Arial Black',Arial,Helvetica,sans-serif;font-size:34px;line-height:38px;color:#ffffff;font-weight:900;text-transform:uppercase;padding-bottom:10px;">${name}</td></tr>
    <tr><td align="center" style="padding-bottom:24px;"><span style="display:inline-block;background:#ffffff;color:#000000;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:3px;padding:8px 16px;border-radius:999px;">OUT NOW</span></td></tr>
    <tr><td align="center"><a href="${link}" target="_blank" style="text-decoration:none;"><img src="${escHtml(pack.cover_image_url || "")}" width="560" alt="${name}: out now. Tap to listen." style="display:block;width:100%;max-width:560px;height:auto;border:0;border-radius:14px;"></a></td></tr>
    <tr><td align="center" style="padding-top:20px;font-family:Arial,Helvetica,sans-serif;font-size:15px;"><a href="${link}" target="_blank" style="color:#ffffff;font-weight:bold;text-decoration:none;">Listen now &rarr;</a></td></tr>
    <tr><td align="center" style="padding-top:34px;font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:17px;color:#8a8a8a;">${footer}</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

export const defaultSubject = (name: string) => `${name} | OUT NOW`;

// ---------- what's been sent (so nothing goes out twice by accident) ----------
const LOG_BUCKET = "samples";
const LOG_PATH = "_admin/release-emails.json";
export type SentLog = Record<string, { campaignId: string; sendAt: string | null; audiences: string[]; subject: string; at: string; test?: boolean; draft?: boolean; auto?: boolean }[]>;
/** A real send or schedule (not a test, not a Klaviyo draft): these are what stop a second email going out. */
export const isRealSend = (x: { test?: boolean; draft?: boolean }) => !x.test && !x.draft;

const db = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" }) },
  }) as any;

export async function readSentLog(): Promise<SentLog> {
  const { data: signed } = await db().storage.from(LOG_BUCKET).createSignedUrl(LOG_PATH, 60);
  if (!signed?.signedUrl) return {};
  const res = await fetch(`${signed.signedUrl}&fresh=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) return {};
  try { return JSON.parse(await res.text()) as SentLog; } catch { return {}; }
}

async function writeSentLog(log: SentLog) {
  // The samples bucket only accepts audio/zip/octet-stream, so JSON goes up as octet-stream
  const body = new Blob([JSON.stringify(log, null, 2)], { type: "application/octet-stream" });
  const { error } = await db().storage.from(LOG_BUCKET).upload(LOG_PATH, body, { upsert: true, contentType: "application/octet-stream", cacheControl: "0" });
  if (error) throw new Error(`Sent, but couldn't save the send record: ${error.message}`);
}

// ---------- send ----------
export async function sendReleaseEmail(opts: {
  pack: { id: string; slug?: string | null; name: string; cover_image_url: string | null };
  audienceIds: string[];
  subject: string;
  sendAt: string | null; // null = now
  test?: boolean; // only "test" audiences: logged, but never blocks the real send
  draft?: boolean; // build it in Klaviyo but don't send: it waits there as a draft
  auto?: boolean; // sent by autopilot when the pack went live
}) {
  const { pack, audienceIds, subject, sendAt, test, draft, auto } = opts;
  if (!pack.cover_image_url) throw new Error("This pack has no cover image yet.");
  if (!audienceIds.length) throw new Error("Pick at least one audience.");

  const day = new Date().toISOString().slice(0, 10);
  const from = await sender();

  // 1. template
  const tpl = await k("/templates", {
    method: "POST",
    body: { data: { type: "template", attributes: { name: `SSC release · ${pack.name} · ${day}`, editor_type: "CODE", html: releaseEmailHtml(pack) } } },
  });
  const templateId: string = tpl.data.id;

  // 2. render check BEFORE anything can send: no raw tags may survive
  const rendered = await k("/template-render", {
    method: "POST",
    body: { data: { type: "template", id: templateId, attributes: { context: { first_name: "Test", email: "test@example.com" } } } },
  });
  const html: string = rendered?.data?.attributes?.html || "";
  if (!html || /\{%|%\}|\{\{|\}\}/.test(html)) {
    await k(`/templates/${templateId}`, { method: "DELETE" }).catch(() => {});
    throw new Error("Stopped: the email didn't render cleanly in Klaviyo (template code would have shown). Nothing was sent.");
  }

  // 3. campaign
  const camp = await k("/campaigns", {
    method: "POST",
    body: {
      data: {
        type: "campaign",
        attributes: {
          name: `SSC | Release | ${pack.name} | ${day}`,
          audiences: { included: audienceIds, excluded: [] },
          send_strategy: sendAt ? { method: "static", options_static: { datetime: sendAt, is_local: false } } : { method: "immediate" },
          send_options: { use_smart_sending: false },
          tracking_options: { add_tracking_params: false, is_tracking_clicks: true, is_tracking_opens: true },
          "campaign-messages": {
            data: [{
              type: "campaign-message",
              attributes: {
                channel: "email",
                label: pack.name,
                content: {
                  subject,
                  preview_text: `New pack on Soul Sample Club. Tap the cover to listen.`,
                  ...(from.email ? { from_email: from.email } : {}),
                  ...(from.label ? { from_label: from.label } : {}),
                },
              },
            }],
          },
        },
      },
    },
  });
  const campaignId: string = camp.data.id;
  const messageId: string | undefined = camp.data.relationships?.["campaign-messages"]?.data?.[0]?.id;
  if (!messageId) throw new Error("Klaviyo made the campaign but didn't return its email. Check Klaviyo before trying again.");

  // 4. put the email in the campaign (Klaviyo copies it), then drop the library copy
  await k("/campaign-message-assign-template", {
    method: "POST",
    body: { data: { type: "campaign-message", id: messageId, relationships: { template: { data: { type: "template", id: templateId } } } } },
  });
  await k(`/templates/${templateId}`, { method: "DELETE" }).catch(() => {});

  // 5. send / schedule (a draft stops here and waits in Klaviyo)
  if (!draft) await k("/campaign-send-jobs", { method: "POST", body: { data: { type: "campaign-send-job", id: campaignId } } });

  const log = await readSentLog();
  (log[pack.id] ||= []).push({ campaignId, sendAt, audiences: audienceIds, subject, at: new Date().toISOString(), ...(test ? { test: true } : {}), ...(draft ? { draft: true } : {}), ...(auto ? { auto: true } : {}) });
  await writeSentLog(log);

  return { campaignId, sendAt, klaviyo: draft ? "https://www.klaviyo.com/campaigns" : `https://www.klaviyo.com/campaign/${campaignId}/reports` };
}

// ---------- settings + autopilot ----------
// Autopilot (owner, 15 Dec: "the whole thing on autopilot"): when a scheduled pack goes live, the publisher
// sends its OUT NOW email straight away to the saved audiences, unless one was already sent or scheduled.
const SETTINGS_PATH = "_admin/release-email-settings.json";
export interface ReleaseEmailSettings { autopilot: boolean; audienceIds: string[]; updatedAt?: string }

export async function readSettings(): Promise<ReleaseEmailSettings> {
  const { data: signed } = await db().storage.from(LOG_BUCKET).createSignedUrl(SETTINGS_PATH, 60);
  if (!signed?.signedUrl) return { autopilot: false, audienceIds: [] };
  const res = await fetch(`${signed.signedUrl}&fresh=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) return { autopilot: false, audienceIds: [] };
  try {
    const j = JSON.parse(await res.text());
    return { autopilot: !!j.autopilot, audienceIds: Array.isArray(j.audienceIds) ? j.audienceIds : [], updatedAt: j.updatedAt };
  } catch {
    return { autopilot: false, audienceIds: [] };
  }
}

export async function writeSettings(next: ReleaseEmailSettings) {
  const body = new Blob([JSON.stringify({ ...next, updatedAt: new Date().toISOString() }, null, 2)], { type: "application/octet-stream" });
  const { error } = await db().storage.from(LOG_BUCKET).upload(SETTINGS_PATH, body, { upsert: true, contentType: "application/octet-stream", cacheControl: "0" });
  if (error) throw new Error(`Couldn't save the email settings: ${error.message}`);
}

/** Called by the publisher right after packs go live. Never throws: publishing must not fail because of an email. */
export async function autopilotSend(packIds: string[]): Promise<{ id: string; ok: boolean; note: string }[]> {
  const out: { id: string; ok: boolean; note: string }[] = [];
  try {
    const settings = await readSettings();
    if (!settings.autopilot || !settings.audienceIds.length || !packIds.length) return out;
    const log = await readSentLog();
    for (const id of packIds) {
      if ((log[id] || []).some(isRealSend)) { out.push({ id, ok: true, note: "already sent or scheduled" }); continue; }
      const { data: pack } = await db().from("packs").select("id, slug, name, cover_image_url").eq("id", id).maybeSingle();
      if (!pack?.cover_image_url) { out.push({ id, ok: false, note: "no cover" }); continue; }
      try {
        await sendReleaseEmail({ pack, audienceIds: settings.audienceIds, subject: defaultSubject(pack.name), sendAt: null, auto: true });
        out.push({ id, ok: true, note: "sent" });
      } catch (e) {
        out.push({ id, ok: false, note: e instanceof Error ? e.message : String(e) });
      }
    }
  } catch (e) {
    console.error("[release-email autopilot]", e);
  }
  return out;
}
