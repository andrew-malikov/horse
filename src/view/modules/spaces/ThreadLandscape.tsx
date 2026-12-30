function scribble(x: number, y: number, width: number) {
  const end = x + width;
  let path = `M${x} ${y}`;
  while (x < end) {
    const step = Math.min(end - x, Math.round(16 + 7 * Math.sin(x * 7 + y)));
    const rise = Math.round(8 + 6 * Math.sin(x + y));
    const dip = Math.round(4 + 5 * Math.cos(x - y));
    const drift = Math.round(2 * Math.sin(x / 15 + y));
    path += `C${x + step - 2} ${y - rise} ${x + 1} ${y + dip} ${x + step} ${y + drift}`;
    x += step;
  }
  return path;
}

const penStrokes = [
  scribble(16, 11, 96),
  scribble(16, 31, 156) + scribble(184, 31, 42),
  scribble(17, 51, 49) + scribble(77, 51, 76),
  scribble(18, 87, 67) + scribble(95, 87, 29),
  scribble(20, 107, 62) + scribble(96, 107, 40),
  scribble(24, 127, 41) + scribble(81, 127, 51),
  scribble(32, 163, 49) + scribble(106, 163, 20),
  scribble(48, 184, 35) + scribble(99, 184, 33),
  scribble(64, 206, 21),
].join("");

export function ThreadLandscape() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none @container-size relative -mx-2 flex-1 overflow-hidden opacity-[.08]"
    >
      <div className="absolute inset-0 fill-none stroke-current stroke-[1.3] [stroke-linecap:round] [stroke-linejoin:round] @max-[190px]:hidden [@container(height<136px)]:hidden [&_svg]:absolute [&_svg]:w-full">
        <svg
          className="top-4 [mask-image:linear-gradient(black,transparent_min(25cqh,100%))] [@container(height<260px)]:hidden"
          viewBox="0 0 272 234"
          strokeWidth="1.8"
        >
          <path d={penStrokes} />
        </svg>
        {/* Only the space between the sky layers grows. The field stays at the bottom. */}
        <div className="absolute inset-x-0 top-[136px] bottom-0">
          <svg className="bottom-[81%] [@container(height<460px)]:hidden" viewBox="0 0 272 106">
            <defs>
              <marker id="horse-star" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5">
                <circle cx="2.5" cy="2.5" r="1.6" fill="currentColor" stroke="none" />
              </marker>
            </defs>
            <path
              d="M148 54 159 41 158 34 170 40 178 57 201 54 214 49 225 57M201 54 199 66 214 79M178 57 163 63 151 74"
              markerStart="url(#horse-star)"
              markerMid="url(#horse-star)"
              markerEnd="url(#horse-star)"
              strokeOpacity=".45"
              strokeWidth="1"
            />
            <path
              d="M40 77h6m-3-3v6m46-46h.5m23 28h.5m120-36h.5M116 89h.5m118-1h.5"
              strokeWidth="2"
            />
          </svg>
          <svg className="bottom-[57%]" viewBox="0 0 272 106" opacity=".68">
            <path d="M72 13a9 9 0 1 0 11 12A10 10 0 0 1 72 13Z" />
            <path d="M42 30h16m-10 4h19m6 0h5" />
          </svg>
          <svg
            className="bottom-[46%] [@container(height<240px)]:hidden"
            viewBox="0 0 272 106"
            opacity=".8"
          >
            <path d="M178 17h7m-3.5-3.5v7m50 23h4m-2-2v4M34 58h5m-2.5-2.5v5" />
            <path d="M121 33h.3m-32 55h.3M219 8h.3M154 69h.3" strokeWidth="2" />
          </svg>
          <svg
            className="bottom-1/4 [@container(height<310px)]:hidden"
            viewBox="0 0 272 106"
            opacity=".58"
          >
            <path d="M162 37h83m-72 0q2-8 10-6c1-9 12-13 18-7 8-15 29-7 28 6q7-1 9 7m-54 6h30m6 0h4" />
            <path d="M24 63h46m-40 0q2-5 8-4c3-10 17-11 21 0q5-1 6 4m-26 5h16m20-5h5" />
          </svg>
          <svg className="bottom-[12%]" viewBox="0 0 272 106" opacity=".68">
            <path d="M134 28q4-1 6 3 1-4 6-5m-24 11q3 0 5 2 1-3 4-3" />
          </svg>
          <svg className="bottom-0" viewBox="0 0 272 106">
            <g opacity=".68">
              <path d="M4 69q42-21 97 2m-18-6c30-6 50-25 93-5m48 7q22-11 44-9" />
              <path d="M115 64q18-8 29-8m-20 8 8-3m108 5 9-3" />
            </g>
            {/* Pasture and crooked fence */}
            <path d="M2 76c32-13 70-8 102 2m-19 8q64-22 130-9q30 7 55 5M37 86h23m63 5h38m8 0h5m35-8h17" />
            <path
              strokeWidth="2"
              d="m52 74-1-12m16 15 1-13m15 16 1-12m-34-3 34 6m-32-1 31 6m149 2 1-11m14 13 2-12m-17 2 19 1m-19 3 16 2"
            />
            <path d="M20 72V37m-9 25 9-14 9 13m-17-10 8-13 7 12m-22 20 15-15 13 13m2 1V49m-6 10 6-11 7 12m-11 4 4-7 8 10" />
            <path d="m69 92-3-3m6 2 1-5m2 6 3-3m62-10-2-3m5 3 2-4m102 16-2-4m5 4 2-3" />
            {/* Shed */}
            <path d="m169 59 14-15 28 1 14 16-31-1-11-16m-11 13-.5 15m20-14-.5 16m30-13-1 17m-43-6 .5-10h8l-.5 11m-7-10 7 9m0-9-7 9" />
            <path d="M205 65h8v6h-8zM209 65v6m-4-3h8m-17-6v9m4-9v11m17-10v11" />
            <path opacity=".6" d="m189 47 8 10m-2-10 8 10m-2-10 8 10m-2-10 8 10" />
            {/* Nobody knows how it got up there. */}
            <path
              fill="currentColor"
              strokeWidth=".8"
              d="M186 22l-1-5 4 3c6 0 6 8 12 7 6-2 10 0 10 5l-2 5 1 7h-1.8l-2-8-2-1-1 9h-1.5l-.6-10q-5 2-9 0l-2 10h-1.6l.5-11q-3-2-1-8l-6 3-2-2 4-5-1-3Z"
            />
            <path strokeWidth="2" d="M209 29c7-2 3 9 9 8" />
            <path d="m193 34 2 7-2 3" />
          </svg>
        </div>
      </div>
    </div>
  );
}
