import { AppActor } from "@view/app-machine";
import { scribbleLine } from "@view/lib/scribble";
import { channels, isChannelSpace, recent } from "./deck";

function drawing(y: number, ...lines: number[][]) {
  return lines.map((widths, row) => scribbleLine(16, y + row * 20, widths)).join("");
}

// Vary the first baseline as well as word widths: the pen strokes depend on y.
const threadDrawings = [
  drawing(23, [55, 93, 36], [91, 39, 26], [44, 64], [58, 17]),
  drawing(20, [38, 51, 78, 29], [76, 58, 42], [109], [36, 23]),
  drawing(21, [74, 35, 98], [47, 82], [81, 42, 35], [56]),
  drawing(24, [106, 58], [35, 66, 28, 61], [55, 75], [32, 54]),
  drawing(22, [87, 42], [54, 91, 51], [67, 29, 49], [79]),
  drawing(25, [43, 112, 51], [28, 65, 36], [86, 74], [43, 35]),
  drawing(23.5, [66, 86, 24], [105, 46, 55], [31, 66], [56, 49]),
  drawing(21.5, [98, 33, 65], [62, 43], [46, 33, 84], [65]),
  drawing(24.5, [48, 77, 31, 38], [37, 109], [71, 51], [25, 44]),
  drawing(20.5, [114, 39, 28], [72, 27, 86], [41, 86], [52]),
  drawing(22.5, [61, 103], [44, 57, 69, 27], [93, 34], [41, 58]),
  drawing(25.5, [31, 63, 99], [88, 51, 41], [57, 26, 53], [34, 29]),
];

// Follow the 44px row pitch and keep the avatar and name aligned at any sidebar width.
function channelDrawing(y: number, first: number, second: number, third: number) {
  return (
    "M21 16Q16 16 17 22L17 28Q17 33 23 32L29 32Q34 32 33 26L33 20Q33 15 28 16L20 16" +
    scribbleLine(42, y, [first]) +
    "M18 64Q18 59 23 60L29 60Q34 60 33 66L33 72Q33 77 27 76L21 76Q16 76 17 71L18 63" +
    scribbleLine(42, y + 44, [second]) +
    "M29 104Q34 104 33 110L33 116Q33 121 28 120L21 120Q16 120 17 114L17 108Q17 103 22 104L30 104" +
    scribbleLine(42, y + 88, [third])
  );
}

const recentDrawing = channelDrawing(25, 88, 49, 65);
const channelsDrawing = channelDrawing(24, 54, 103, 42);

export function ListFade({ space }: { space: string }) {
  const channelRows = isChannelSpace(space);
  const path = AppActor.useSelector((s) => {
    if (space === recent.id) return recentDrawing;
    if (space === channels.id) return channelsDrawing;
    // Use the full space order so hiding a tab doesn't change the other drawings.
    const index = s.context.spaces.findIndex((item) => item.id === space);
    return threadDrawings[index % threadDrawings.length];
  });
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none @container-size -mx-2 flex-1 overflow-hidden"
    >
      <svg
        height={channelRows ? 144 : 100}
        className="max-h-full w-full fill-none stroke-current opacity-10 [mask-image:linear-gradient(black_10%,transparent)] @max-[190px]:hidden [@container(height<96px)]:hidden"
        viewBox={channelRows ? undefined : "0 0 272 100"}
        preserveAspectRatio="none"
        strokeWidth="1.85"
        strokeLinecap="round"
      >
        <path d={path} />
      </svg>
    </div>
  );
}
