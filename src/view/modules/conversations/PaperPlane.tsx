import { memo } from "react";
import { scribble } from "@view/lib/scribble";
import { cn } from "@view/lib/tw";

function line(y: number, widths: number[]) {
  let x = 2;
  let path = "";
  for (const width of widths) {
    path += scribble(x, y, width);
    x += width + 11;
  }
  return path;
}

// The last word ends at x=108. Each trail then flies in a 240 × 140 box.
const flights = [
  {
    first: [74, 93],
    second: [37, 82, 99, 51],
    last: [47, 48],
    trail: "M34 3C139 14-48 128 91 129C175 132 158 66 113 93C70 124 170 146",
    x: 240,
    y: 70,
    tilt: 0,
  },
  {
    first: [54, 96, 42, 62],
    second: [87, 50],
    last: [106],
    trail: "M34 3C112 8 54 99 140 82C221 66 253 9 184 11C103 13 106 118",
    x: 27,
    y: 108,
    tilt: 220,
  },
  {
    first: [112, 41, 81],
    second: [53, 63, 94, 66, 47],
    last: [30, 65],
    trail: "M34 3C110 7 20 48 22 79C25 151 128 132 140 81C154 20 184 9",
    x: 235,
    y: 41,
    tilt: 67,
  },
  {
    first: [46, 62],
    second: [77, 40, 68],
    last: [64, 31],
    trail: "M34 3C113 12 140 105 78 94C16 83 99 13 151 61C180 89 130 121",
    x: 175,
    y: 105,
    tilt: 19,
  },
  {
    first: [92, 55, 88, 64],
    second: [32, 85, 68],
    last: [26, 32, 26],
    trail: "M34 3C81 13-27 138 131 129C283 120 280 20",
    x: 202,
    y: 34,
    tilt: 203,
  },
];

/** The drawing only gets the space left after the conversation fits. */
export const PaperPlane = memo(function PaperPlane({
  index,
  above = false,
}: {
  index: number;
  above?: boolean;
}) {
  // Pane order stays put as messages arrive, and neighbors always get different flights.
  const flight = flights[index % flights.length]!;
  const offset = index % 3;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none @container-size relative mx-5 flex-1 overflow-hidden opacity-10"
    >
      <div
        className={cn(
          "absolute inset-0 fill-none stroke-current stroke-[1.85] [stroke-linecap:round] [stroke-linejoin:round] @max-[190px]:hidden [@container(height<78px)]:hidden",
          above && "-scale-y-100",
        )}
      >
        {/* The flight path mirrors above a channel, but the handwriting stays upright. */}
        <svg
          className={cn("h-16 w-full max-w-[425px]", above && "-scale-y-100")}
          viewBox="0 0 400 64"
          preserveAspectRatio="none"
        >
          <path
            d={
              line((above ? 48 : 16) + offset, flight.first) +
              line((above ? 28 : 36) - offset, flight.second)
            }
            opacity=".9"
          />
          <path
            className="[@container(height<154px)]:hidden"
            d={line(above ? 8 : 56, flight.last)}
            opacity=".68"
          />
        </svg>
        {/* Stretch the trail between the last word and the fixed-size plane. */}
        <div className="absolute top-14 right-[49px] left-[min(27%,115px)] h-[min(140px,100cqh-60px)] [@container(height<154px)]:hidden">
          <svg
            className="size-full overflow-visible"
            viewBox="0 0 240 140"
            preserveAspectRatio="none"
          >
            <path d="M0 0c18-3 21 5 26 3" opacity=".73" vectorEffect="non-scaling-stroke" />
            <path
              d={`${flight.trail} ${flight.x} ${flight.y}`}
              strokeDasharray="4 6"
              opacity=".9"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <svg
            className="absolute size-1 overflow-visible"
            style={{ left: `${(flight.x / 240) * 100}%`, top: `${(flight.y / 140) * 100}%` }}
          >
            <g
              transform={
                above ? `scale(1 -1) rotate(${70 - flight.tilt})` : `rotate(${flight.tilt})`
              }
            >
              <path d="M-7-9Q18-18 44-31L29 10 12 0 3 7 5-4Z M5-4 44-31 12 0M3 7 9-2" />
              <path opacity=".6" d="m12-13 15-7m1 24 2-6" />
            </g>
          </svg>
        </div>
        <svg
          className={cn(
            "absolute top-[98px] left-6 h-32 w-[calc(100%-3rem)] [@container(height<215px)]:hidden",
            index % 2 === 1 && "-scale-x-100",
          )}
          opacity=".6"
        >
          <path d="M1 53h8m-4-4v8M40 112h.5" />
          <path className="translate-x-full" d="M-57 96h6m-3-3v6M-104 1h.4" />
        </svg>
      </div>
    </div>
  );
});
