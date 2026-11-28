/** True when called again within `windowMs` of the previous call. */
export const doublePress = (windowMs: number) => {
  let last = -Infinity;
  return (now = Date.now()) => {
    const confirmed = now - last <= windowMs;
    last = confirmed ? -Infinity : now;
    return confirmed;
  };
};
