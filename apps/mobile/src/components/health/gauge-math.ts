/** Length of a semicircle arc of radius r. */
export function semicircleLength(radius: number): number {
  return Math.PI * radius;
}

/** How much of the arc to fill for value/max, clamped to [0, arc length]. */
export function gaugeFillLength(value: number, max: number, radius: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(max) || max <= 0) return 0;
  const fraction = Math.min(Math.max(value / max, 0), 1);
  return fraction * semicircleLength(radius);
}
