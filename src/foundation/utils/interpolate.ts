/** `value` on the `from` stops, read off the `to` stops; clamped at both ends. */
export function interpolate(
  value: number,
  from: readonly number[],
  to: readonly number[],
): number {
  let index = 1;
  while (index < from.length - 1 && value > from[index]) index += 1;
  const start = from[index - 1];
  const span = from[index] - start;
  const share =
    span === 0 ? 1 : Math.min(1, Math.max(0, (value - start) / span));
  return to[index - 1] + (to[index] - to[index - 1]) * share;
}
