/** A ref that calls `onVisible` when the element scrolls into view; repeats are fine while it loads. */
export const whenVisible = (onVisible: () => void) => (element: HTMLElement | null) => {
  if (!element) return;
  const observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) onVisible();
  });
  observer.observe(element);
  return () => observer.disconnect();
};
