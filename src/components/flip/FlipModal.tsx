"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

// One FLIP window for the whole site (owner, 12 Dec), mounted once in the Navbar. The pill by the tracks, the FLIP chip
// on each track and the header icon all open it with openFlip(). It sends people to FLIP's own Soul Sample Club page
// (flipplugin.com/ssc): $59 instead of $89, said as "limited time" with no end date. FLIP switches it off on its side
// (SSC.on in flip/site/mockup/api/_lib.js).
export const FLIP_URL = "https://www.flipplugin.com/ssc?utm_source=ssc&utm_medium=site&utm_campaign=flip-ssc";
const EVENT = "ssc:flip";

export type FlipContext = "pack" | "track" | "site";
export function openFlip(context: FlipContext = "site") {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { context } }));
}

const TITLES: Record<FlipContext, string> = {
  pack: "Flip this pack a million ways",
  track: "Flip this track a million ways",
  site: "Flip any composition a million ways",
};

export function FlipModal() {
  const [context, setContext] = useState<FlipContext | null>(null);

  useEffect(() => {
    const onOpen = (e: Event) => setContext(((e as CustomEvent).detail?.context as FlipContext) || "site");
    window.addEventListener(EVENT, onOpen);
    return () => window.removeEventListener(EVENT, onOpen);
  }, []);

  useEffect(() => {
    if (!context) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setContext(null);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [context]);

  if (!context) return null;
  // on <body>, not inside the header: the header slides away on scroll and would take the window with it
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center" onClick={() => setContext(null)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="FLIP"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/12 bg-[#0d0d0d] shadow-[0_40px_120px_rgba(0,0,0,.7)]"
      >
        <button type="button" onClick={() => setContext(null)} aria-label="Close" className="absolute right-3 top-3 z-10 rounded-full bg-black/60 p-2 text-white/70 hover:text-white">
          <X className="h-4 w-4" />
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="https://www.flipplugin.com/og.jpg" alt="FLIP by Looplair" className="aspect-[1.91/1] w-full object-cover" />
        <div className="p-6 sm:p-7">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">From our partners at FLIP</p>
          <h3 className="ssc-display mt-2 text-[clamp(1.6rem,6vw,2rem)] leading-[1.05]">{TITLES[context]}</h3>
          <p className="ssc-body mt-3 text-[15px] leading-relaxed">
            FLIP is the most hyped plugin of the year. Drop in any Soul Sample Club composition and it hands you fresh flips to start from, so your
            beat doesn&apos;t sound like anyone else&apos;s, and the soul of the sample stays.
          </p>
          <a href={FLIP_URL} target="_blank" rel="noopener" onClick={() => setContext(null)} className="ssc-btn ssc-btn--primary mt-6 w-full justify-center">
            Get FLIP for $59
          </a>
          <p className="mt-3 text-center text-[13px] text-white/55">
            Normally <s>$89</s>. Soul Sample Club price, for a limited time.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
