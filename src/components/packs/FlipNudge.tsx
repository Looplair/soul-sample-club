"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";

// FLIP on pack pages (owner, 12 Dec): a small, clear nudge by the tracks that opens a short modal about FLIP,
// with Soul Sample Club's own $59 (flipplugin.com takes it from utm_campaign=flip-ssc; it rides FLIP's $59 pass,
// which runs to Thu 31 Dec, 11:59pm New York). After that the button just says "Get FLIP".
const FLIP_URL = "https://www.flipplugin.com/?utm_source=ssc&utm_medium=site&utm_campaign=flip-ssc";
const DEAL_END = Date.parse("2027-01-01T05:00:00Z");

export function FlipNudge() {
  const [open, setOpen] = useState(false);
  const [deal, setDeal] = useState(true);

  useEffect(() => setDeal(Date.now() < DEAL_END), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] py-1.5 pl-1.5 pr-4 text-[13px] font-medium text-white/85 transition-colors hover:border-white/35 hover:text-white"
      >
        <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-black tracking-[0.14em] text-black">FLIP</span>
        Flip these a million ways
        <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="FLIP"
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/12 bg-[#0d0d0d] shadow-[0_40px_120px_rgba(0,0,0,.7)]"
          >
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-3 top-3 z-10 rounded-full bg-black/60 p-2 text-white/70 hover:text-white">
              <X className="h-4 w-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="https://www.flipplugin.com/og.jpg" alt="FLIP by Looplair" className="aspect-[1.91/1] w-full object-cover" />
            <div className="p-6 sm:p-7">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">From our partners at FLIP</p>
              <h3 className="ssc-display mt-2 text-[clamp(1.6rem,6vw,2rem)] leading-[1.05]">Flip this pack a million ways</h3>
              <p className="ssc-body mt-3 text-[15px] leading-relaxed">
                FLIP is the most hyped plugin of the year. Drop in any of these compositions and it hands you fresh flips to start from, so your beat
                doesn&apos;t sound like anyone else&apos;s, and the soul of the sample stays.
              </p>
              <a
                href={FLIP_URL}
                target="_blank"
                rel="noopener"
                onClick={() => setOpen(false)}
                className="ssc-btn ssc-btn--primary mt-6 w-full justify-center"
              >
                {deal ? "Get FLIP for $59" : "Get FLIP"}
              </a>
              {deal && (
                <p className="mt-3 text-center text-[13px] text-white/55">
                  Normally <s>$89</s>. Soul Sample Club price until 31 Dec.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
