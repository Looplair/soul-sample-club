"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Check, Clock, FileText, ChevronDown, Zap } from "lucide-react";
import { ReleaseEmailCard } from "@/components/admin/ReleaseEmailCard";

interface Audience { id: string; name: string; kind: "segment" | "list" }
interface Entry { campaignId: string; sendAt: string | null; at: string; auto?: boolean }
interface Row {
  id: string; name: string; cover: string | null; releaseDate: string;
  status: "live" | "scheduled" | "draft"; publishAt: string | null;
  email: Entry | null; draft: Entry | null;
}
interface Data { rows: Row[]; settings: { autopilot: boolean; audienceIds: string[] }; audiences: Audience[]; audienceError: string | null }

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

// The admin Emails page (owner, 15 Dec): every recent and upcoming pack with its OUT NOW email status, one click to
// open the email for any of them, and autopilot, which sends each pack's email the moment it goes live.
export function EmailsDashboard() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [auto, setAuto] = useState(false);
  const [autoIds, setAutoIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch("/api/admin/release-email?list=1")
      .then((r) => r.json())
      .then((j) => {
        if (j.error) return setErr(j.error);
        setD(j);
        setAuto(j.settings.autopilot);
        setAutoIds(j.settings.audienceIds);
      })
      .catch((e) => setErr(String(e)));
  }, []);
  useEffect(load, [load]);

  const saveAuto = async (nextAuto = auto, ids = autoIds) => {
    setSaving(true);
    setSaved(null);
    const r = await fetch("/api/admin/release-email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ settings: { autopilot: nextAuto, audienceIds: ids } }),
    }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
    setSaving(false);
    if (r.error) return setSaved(r.error);
    setAuto(r.settings.autopilot);
    setSaved(r.settings.autopilot ? "Autopilot is on." : "Autopilot is off.");
  };

  if (err) return <p className="text-red-400">{err}</p>;
  if (!d) return <p className="text-text-muted"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Loading…</p>;

  const names = (ids: string[]) => ids.map((id) => d.audiences.find((a) => a.id === id)?.name || id).join(", ");
  const toggleId = (id: string) => setAutoIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  const visible = d.audiences.filter((a) => autoIds.includes(a.id) || !/flow|test|old|temp/i.test(a.name));

  return (
    <div className="space-y-6">
      {/* Autopilot */}
      <div className="card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Zap className={`h-5 w-5 ${auto ? "text-amber-300" : "text-white/40"}`} />
            <div>
              <h2 className="text-lg font-semibold text-white">Autopilot</h2>
              <p className="text-sm text-text-muted">When a scheduled pack goes live, its OUT NOW email goes out straight away to the audiences below. Skipped for any pack that already has one sent or scheduled.</p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => saveAuto(!auto)}
            className={`relative h-8 w-14 flex-none rounded-full transition-colors ${auto ? "bg-emerald-500" : "bg-white/15"}`}
            aria-label="Autopilot"
          >
            <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${auto ? "left-7" : "left-1"}`} />
          </button>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-text-muted">Autopilot sends to</p>
          {d.audienceError ? (
            <p className="text-sm text-red-400">{d.audienceError}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {visible.map((a) => (
                <button key={a.id} type="button" onClick={() => toggleId(a.id)}
                  className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${autoIds.includes(a.id) ? "border-white bg-white font-semibold text-black" : "border-white/20 text-white/70 hover:text-white"}`}>
                  {a.name}
                </button>
              ))}
            </div>
          )}
          <div className="mt-3 flex items-center gap-3">
            <button type="button" disabled={saving} onClick={() => saveAuto()} className="btn-secondary flex items-center gap-2 text-sm">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />} Save audiences
            </button>
            {saved && <span className="text-sm text-text-muted">{saved}</span>}
          </div>
        </div>
      </div>

      {/* Packs */}
      <div className="card divide-y divide-white/5 overflow-hidden">
        {d.rows.map((r) => {
          const scheduledEmail = r.email?.sendAt && Date.parse(r.email.sendAt) > Date.now();
          const badge = r.email
            ? { cls: scheduledEmail ? "bg-amber-400/15 text-amber-200" : "bg-emerald-500/15 text-emerald-300", icon: scheduledEmail ? Clock : Check,
                text: scheduledEmail ? `Email scheduled ${fmt(r.email.sendAt!)}` : `Email sent ${fmt(r.email.sendAt || r.email.at)}${r.email.auto ? " (autopilot)" : ""}` }
            : r.draft
              ? { cls: "bg-white/10 text-white/75", icon: FileText, text: "Draft in Klaviyo" }
              : auto && r.status === "scheduled"
                ? { cls: "bg-amber-400/10 text-amber-200/80", icon: Zap, text: "Autopilot will send at go-live" }
                : { cls: "bg-white/5 text-white/50", icon: null, text: "No email yet" };
          const Icon = badge.icon;
          return (
            <div key={r.id}>
              <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.03]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.cover ? <img src={r.cover} alt="" className="h-12 w-12 flex-none rounded-lg object-cover" /> : <div className="h-12 w-12 flex-none rounded-lg bg-white/5" />}
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-white">{r.name}</p>
                  <p className="text-sm text-text-muted">
                    {r.status === "live" ? "Live" : r.status === "scheduled" ? `Goes live ${fmt(r.publishAt!)}` : "Not scheduled"}
                  </p>
                </div>
                <span className={`hidden items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium sm:inline-flex ${badge.cls}`}>
                  {Icon && <Icon className="h-3.5 w-3.5" />} {badge.text}
                </span>
                <ChevronDown className={`h-4 w-4 flex-none text-white/40 transition-transform ${open === r.id ? "rotate-180" : ""}`} />
              </button>
              {open === r.id && (
                <div className="px-3 pb-4 sm:px-5">
                  <ReleaseEmailCard packId={r.id} onDone={load} />
                </div>
              )}
            </div>
          );
        })}
        {!d.rows.length && <p className="p-6 text-text-muted">No recent or upcoming packs.</p>}
      </div>
      {d.settings.audienceIds.length > 0 && <p className="text-sm text-text-muted">Autopilot audiences saved: {names(d.settings.audienceIds)}</p>}
    </div>
  );
}
