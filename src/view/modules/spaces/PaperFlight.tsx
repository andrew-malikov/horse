export function PaperFlight() {
  return (
    <svg
      viewBox="0 0 720 650"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="pointer-events-none absolute inset-0 -z-10 size-full text-foreground/75 mask-x-from-85% max-sm:-translate-y-14 max-sm:mask-b-from-50% max-sm:mask-b-to-60%"
      fill="none"
    >
      <defs>
        <g id="flight-cloud" stroke="currentColor" strokeWidth="1.25" opacity=".22">
          <path d="M0 0h90M8-5q1-10 10-8c1-14 13-20 25-13 12-26 47-11 42 10 14-1 18 8 17 15h17M33 7h44m6 0h9" />
        </g>
        <g id="flight-spark" fill="currentColor">
          <path d="M0-8Q0-1 6 0Q0 1 0 8Q-1 1-6 0Q-1-1 0-8" />
        </g>
      </defs>
      <use href="#flight-cloud" transform="translate(85 163) scale(.9)" />
      <use href="#flight-cloud" transform="translate(308 203) scale(.52)" />
      <use href="#flight-cloud" transform="translate(568 340) scale(.73)" />
      <use href="#flight-cloud" transform="translate(318 576) scale(.82)" />
      <use href="#flight-cloud" transform="translate(118 531) scale(.47)" />
      <g stroke="currentColor" strokeDasharray="4 7" strokeWidth="1.55" opacity=".40">
        <path
          className="max-sm:hidden"
          d="M-30 505C92 577 195 459 136 415C65 369 75 524 258 486C426 445 544 556 482 587C427 615 433 481 578 480Q666 480 776 599"
        />
        <path
          transform="translate(0 -15)"
          d="M265 311C149 346 115 221 245 236C422 256 508 146 435 118C375 95 361 241 514 167L553 160"
        />
      </g>
      <g opacity=".4">
        <use href="#flight-spark" x="201" y="202" />
        <use href="#flight-spark" x="146" y="296" />
        <use href="#flight-spark" x="366" y="116" />
        <use href="#flight-spark" x="271" y="542" />
        <use href="#flight-spark" x="590" y="412" />
        <use href="#flight-spark" x="630" y="164" />
        <use href="#flight-spark" x="495" y="232" />
        <use href="#flight-spark" x="110" y="455" />
        <use href="#flight-spark" x="627" y="507" />
      </g>
      <g
        transform="translate(582 120) rotate(-7)"
        stroke="currentColor"
        strokeWidth="1.65"
        opacity=".75"
      >
        <path d="M-39-4 42-28 7 32-2 10-16 22-16 4Z" fill="currentColor" fillOpacity=".12" />
        <path d="M-16 4 42-28-2 10-16 22Z" fill="currentColor" fillOpacity=".22" />
        <path d="m-16 22 7-16L42-28-2 10Z" fill="currentColor" fillOpacity=".35" />
        <path d="m-31 14-14 6m35 15-19 12" strokeWidth="1.25" opacity=".55" />
      </g>
    </svg>
  );
}
