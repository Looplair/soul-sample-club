"use client";

import { openFlip } from "./FlipModal";

// The FLIP pill by a pack's tracks (owner, 12 Dec: "I don't want people to just flip past it"): chrome edge, a gleam
// that sweeps across every few seconds, and the FLIP word with a slight colour split. Opens the site's FLIP window.
export function FlipNudge() {
  return (
    <button
      type="button"
      onClick={() => openFlip("pack")}
      className="flip-chrome group inline-flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4 text-[13px] font-semibold text-white"
    >
      <span className="rounded-full bg-white/[0.07] px-2.5 py-0.5 text-[15px] leading-6">
        <span className="flip-word">FLIP</span>
      </span>
      <span>Flip these a million ways</span>
      <span aria-hidden className="transition-transform group-hover:translate-x-0.5">→</span>
    </button>
  );
}

// The small FLIP chip next to LOOP on every track
export function FlipChip() {
  return (
    <button
      type="button"
      onClick={() => openFlip("track")}
      title="Flip this track a million ways"
      className="flip-chrome flex h-7 items-center rounded-md px-2.5 text-[13px]"
    >
      <span className="flip-word">FLIP</span>
    </button>
  );
}

// The header icon (owner, 12 Dec: "more inconspicuous"): just the two flip arrows in FLIP's colours, the same size and
// feel as the drum icon next to it. Opens the FLIP window from any page.
export function FlipHeaderButton() {
  return (
    <button
      type="button"
      onClick={() => openFlip("site")}
      aria-label="FLIP: flip any composition"
      title="FLIP"
      className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-grey-800"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="url(#flipgrad)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <defs>
          <linearGradient id="flipgrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#b07bff" />
            <stop offset="1" stopColor="#5b8cff" />
          </linearGradient>
        </defs>
        <path d="M4 9h13l-3.5-3.5" />
        <path d="M20 15H7l3.5 3.5" />
      </svg>
    </button>
  );
}
