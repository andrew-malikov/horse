export function WindowDragSpace({ start }: { start?: () => void }) {
  const mac = navigator.platform.startsWith("Mac");
  return (
    <div className="relative min-w-0 flex-1 self-stretch">
      <div
        className={`absolute inset-x-3 inset-y-0 ${mac ? "" : "electrobun-webkit-app-region-drag"}`}
        onMouseDown={(event) => {
          if (mac && event.button === 0) start?.();
        }}
      />
    </div>
  );
}
