"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Check, ExternalLink } from "lucide-react";

interface Audience { id: string; name: string; kind: "segment" | "list" }
interface Sent { campaignId: string; sendAt: string | null; audiences: string[]; subject: string; at: string; test?: boolean }
interface State {
  pack: { id: string; name: string; cover_image_url: string | null };
  status: "live" | "scheduled" | "draft";
  publishAt: string | null;
  sendAfterGoLive: string | null;
  subject: string;
  previewHtml: string;
  link: string;
  audiences: Audience[];
  audienceError: string | null;
  sent: Sent[];
}

const KEY = "ssc-release-email-audiences";
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

// "OUT NOW" email for this pack: name + OUT NOW + the cover, linked to the pack. One click.
export function ReleaseEmailCard({ packId }: { packId: string }) {
  const [s, setS] = useState<State | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    fetch(`/api/admin/release-email?packId=${packId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return setLoadError(d.error);
        setS(d);
        setSubject(d.subject);
        let saved: string[] = [];
        try { saved = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch {}
        setPicked(saved.filter((id) => d.audiences.some((a: Audience) => a.id === id)));
      })
      .catch((e) => setLoadError(String(e)));
  }, [packId]);

  // audience sizes for what's ticked
  useEffect(() => {
    if (!s) return;
    for (const id of picked) {
      if (id in counts) continue;
      const a = s.audiences.find((x) => x.id === id);
      if (!a) continue;
      setCounts((c) => ({ ...c, [id]: null }));
      fetch(`/api/admin/release-email?count=${id}&kind=${a.kind}`).then((r) => r.json()).then((d) => setCounts((c) => ({ ...c, [id]: d.count ?? null })));
    }
  }, [picked, s, counts]);

  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch {}
  };

  const total = useMemo(() => picked.reduce((n, id) => n + (counts[id] ?? 0), 0), [picked, counts]);
  const names = (ids: string[]) => ids.map((id) => s?.audiences.find((a) => a.id === id)?.name || id).join(", ");

  const send = async (when: "now" | "golive", again = false) => {
    if (!s) return;
    const whenText = when === "now" ? "right now" : `at ${fmt(s.sendAfterGoLive!)} (10 min after it goes live)`;
    if (!again && !confirm(`Send "${subject}" to ${names(picked)} (about ${total.toLocaleString()} people, people in more than one are emailed once) ${whenText}?`)) return;
    setBusy(true);
    setMsg(null);
    const r = await fetch("/api/admin/release-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ packId, audienceIds: picked, subject, when, again }),
    }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
    setBusy(false);
    if (r.error === "already") {
      if (confirm(`An email for this pack already went out (${fmt(r.sent[r.sent.length - 1].at)}). Send another one anyway?`)) return send(when, true);
      return;
    }
    if (r.error) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: r.test ? "Test sent. Check your inbox. This doesn't count as the real send." : when === "now" ? "Sending now." : `Scheduled for ${fmt(r.sendAt)}.`, link: r.klaviyo });
    if (!r.test) setS({ ...s, sent: [...s.sent, { campaignId: r.campaignId, sendAt: r.sendAt, audiences: picked, subject, at: new Date().toISOString() }] });
  };

  if (loadError) return <div className="card p-6 text-sm text-red-400">Release email: {loadError}</div>;
  if (!s) return <div className="card p-6 text-sm text-text-muted"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading release email…</div>;

  const visible = showAll ? s.audiences : s.audiences.filter((a) => picked.includes(a.id) || !/flow|test|old|temp/i.test(a.name));
  const real = s.sent.filter((x) => !x.test);
  const last = real[real.length - 1];

  return (
    <div className="card space-y-5 p-6">
      <div className="flex items-center gap-3">
        <Mail className="h-5 w-5 text-white" />
        <h2 className="text-lg font-semibold text-white">Release email</h2>
        <span className="text-sm text-text-muted">Name, OUT NOW and the cover. Tapping the cover opens the pack. To test, send to a Klaviyo list with &quot;test&quot; in its name.</span>
      </div>

      {last && (
        <p className="rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">
          <Check className="mr-1 inline h-4 w-4" />
          {last.sendAt ? `Scheduled for ${fmt(last.sendAt)}` : `Sent ${fmt(last.at)}`} to {names(last.audiences)}.{" "}
          <a href={`https://www.klaviyo.com/campaign/${last.campaignId}/reports`} target="_blank" className="underline">Open in Klaviyo</a>
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-text-muted">Subject</label>
            <input className="input w-full !rounded-xl" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-text-muted">Send to (remembered for next time)</label>
            {s.audienceError ? (
              <p className="text-sm text-red-400">{s.audienceError}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {visible.map((a) => (
                  <button key={a.id} type="button" onClick={() => toggle(a.id)}
                    className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${picked.includes(a.id) ? "border-white bg-white font-semibold text-black" : "border-white/20 text-white/70 hover:text-white"}`}>
                    {a.name}{picked.includes(a.id) && counts[a.id] != null ? ` · ${counts[a.id]!.toLocaleString()}` : ""}
                  </button>
                ))}
                {s.audiences.length > visible.length && (
                  <button type="button" onClick={() => setShowAll(true)} className="px-2 text-sm text-text-muted underline">show all {s.audiences.length}</button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {s.status === "live" && (
              <button type="button" disabled={busy || !picked.length || !subject.trim()} onClick={() => send("now")} className="btn-primary flex items-center gap-2 disabled:opacity-40">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send now
              </button>
            )}
            {s.status === "scheduled" && (
              <button type="button" disabled={busy || !picked.length || !subject.trim()} onClick={() => send("golive")} className="btn-primary flex items-center gap-2 disabled:opacity-40">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send when it goes live
              </button>
            )}
            <span className="text-sm text-text-muted">
              {s.status === "live" && "The pack is live."}
              {s.status === "scheduled" && `Goes live ${fmt(s.publishAt!)}; the email goes 10 min later.`}
              {s.status === "draft" && "Publish or schedule the pack first, so the link works."}
              {picked.length > 0 && total > 0 && ` About ${total.toLocaleString()} people.`}
            </span>
          </div>
          {msg && (
            <p className={`text-sm ${msg.ok ? "text-emerald-400" : "text-red-400"}`}>
              {msg.text} {msg.link && <a href={msg.link} target="_blank" className="underline">Open in Klaviyo <ExternalLink className="inline h-3 w-3" /></a>}
            </p>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-widest text-text-muted">Preview</label>
          <iframe title="Email preview" srcDoc={s.previewHtml} className="h-[460px] w-full rounded-xl border border-white/10 bg-black" />
        </div>
      </div>
    </div>
  );
}
