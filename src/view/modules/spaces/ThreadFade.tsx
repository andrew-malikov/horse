import { scribble } from "@view/lib/scribble";

const strokes = [
  scribble(16, 23, 55) + scribble(82, 23, 93) + scribble(186, 23, 36),
  scribble(16, 43, 91) + scribble(118, 43, 39) + scribble(168, 43, 26),
  scribble(16, 63, 44) + scribble(71, 63, 64),
  scribble(16, 83, 58) + scribble(85, 83, 17),
].join("");

export function ThreadFade() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none @container-size -mx-2 flex-1 overflow-hidden"
    >
      <svg
        className="h-[100px] w-full fill-none stroke-current opacity-10 [mask-image:linear-gradient(black_10%,transparent)] @max-[190px]:hidden [@container(height<96px)]:hidden"
        viewBox="0 0 272 100"
        preserveAspectRatio="none"
        strokeWidth="1.85"
        strokeLinecap="round"
      >
        <path d={strokes} />
      </svg>
    </div>
  );
}
