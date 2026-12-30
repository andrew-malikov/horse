import { Coffee } from "lucide-react";
import { useState } from "react";

export function BreakPass() {
  const [punched, setPunched] = useState(false);
  return (
    <div className="m-auto flex flex-col items-center gap-1 p-5 text-center select-none">
      <button
        type="button"
        className="bg-background text-muted-foreground hover:text-foreground/85 focus-visible:ring-workspace-focus mb-4 w-48 max-w-full -rotate-5 cursor-pointer rounded-lg transition-colors outline-none focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:ring-offset-background motion-safe:transition-[color,rotate] motion-safe:hover:rotate-0"
        aria-label={punched ? "Issue another break pass" : "Punch your break pass"}
        title={punched ? "Reissue pass" : "Punch your ticket"}
        onClick={() => setPunched(!punched)}
      >
        <svg viewBox="0 0 216 88" fill="currentColor" aria-hidden="true">
          <path
            d="M9 2H151a6 6 0 0 0 12 0h44a7 7 0 0 1 7 7v70a7 7 0 0 1-7 7h-44a6 6 0 0 0-12 0H9a7 7 0 0 1-7-7V9a7 7 0 0 1 7-7Z"
            fillOpacity=".08"
            stroke="currentColor"
            strokeOpacity=".45"
            strokeWidth="1.5"
          />
          <path d="M157 12v64" stroke="currentColor" strokeDasharray="3 3" opacity=".5" />
          <text x="15" y="22" fontSize="8" fontWeight="500" letterSpacing="1.5">
            ADMIT ONE
          </text>
          <text x="14" y="47" fontSize="19" fontWeight="600" letterSpacing="-.8">
            Break pass
          </text>
          <path
            d="M16 56v15m3-15v15m5-15v15m8-15v15m2-15v15m5-15v15m6-15v15m3-15v15m7-15v15m6-15v15m5-15v15m2-15v15m5-15v15"
            stroke="currentColor"
            strokeWidth="2"
            opacity=".65"
          />
          <path
            d="M27 56v15m15-15v15m10-15v15m7-15v15"
            stroke="currentColor"
            strokeWidth="3"
            opacity=".65"
          />
          <g
            transform="translate(117 63) rotate(-12)"
            className="text-emerald-700/80 dark:text-emerald-300/65"
          >
            <rect
              x="-31"
              y="-9"
              width="62"
              height="18"
              rx="2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <text y="3.5" fontSize="10" fontWeight="750" textAnchor="middle">
              {punched ? "REDEEMED" : "APPROVED"}
            </text>
          </g>
          {punched ? (
            <circle
              cx="185"
              cy="44"
              r="10"
              className="fill-background"
              stroke="currentColor"
              strokeDasharray="2 2"
            />
          ) : (
            <Coffee x="172" y="30" width="26" height="26" strokeWidth="1.5" />
          )}
        </svg>
      </button>
      <h2 className="text-foreground/85 text-base font-medium tracking-tight" aria-live="polite">
        {punched ? "Enjoy your break" : "You’ve earned a break"}
      </h2>
      <p className="text-muted-foreground text-sm text-balance">
        {punched
          ? "This space will manage without you."
          : "No open threads. No manager approval required."}
      </p>
    </div>
  );
}
