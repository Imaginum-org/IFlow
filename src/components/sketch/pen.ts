/**
 * The marker: turns plain shapes into slightly wobbly hand-drawn SVG paths.
 * Seeded, so the same shape is always the same drawing (server and browser agree).
 */
export type Pt = [number, number];

function random(seed: number) {
  let a = (seed * 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = (v: number) => Math.round(v * 10) / 10;

/** A smooth pen stroke through the points, each nudged by up to `wobble`. */
export function stroke(points: Pt[], seed = 1, wobble = 0.9): string {
  const rnd = random(seed);
  const p = points.map(([x, y]): Pt => [x + (rnd() - 0.5) * 2 * wobble, y + (rnd() - 0.5) * 2 * wobble]);
  let d = `M${n(p[0]![0])} ${n(p[0]![1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, e = p[Math.min(p.length - 1, i + 2)]!;
    d += `C${n(b[0] + (c[0] - a[0]) / 6)} ${n(b[1] + (c[1] - a[1]) / 6)} ${n(c[0] - (e[0] - b[0]) / 6)} ${n(c[1] - (e[1] - b[1]) / 6)} ${n(c[0])} ${n(c[1])}`;
  }
  return d;
}

/** A straight-ish line with a hint of a bow. */
export function line(x1: number, y1: number, x2: number, y2: number, seed = 1): string {
  const rnd = random(seed + 31);
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const bow = (rnd() - 0.5) * Math.min(4, len * 0.05);
  const nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
  const at = (t: number): Pt => [x1 + (x2 - x1) * t + nx * bow * Math.sin(Math.PI * t), y1 + (y2 - y1) * t + ny * bow * Math.sin(Math.PI * t)];
  return stroke([at(0), at(0.35), at(0.7), at(1)], seed, 0.5);
}

/** A box drawn in one go: soft corners, and the pen runs a little past where it started. `tilt` in degrees. */
export function box(x: number, y: number, w: number, h: number, seed = 1, tilt = 0): string {
  const r = Math.min(7, w / 5, h / 5);
  const pts: Pt[] = [
    [x + r, y], [x + w / 2, y], [x + w - r, y], [x + w - r * 0.3, y + r * 0.3], [x + w, y + r], [x + w, y + h / 2], [x + w, y + h - r], [x + w - r * 0.3, y + h - r * 0.3],
    [x + w - r, y + h], [x + w / 2, y + h], [x + r, y + h], [x + r * 0.3, y + h - r * 0.3], [x, y + h - r], [x, y + h / 2], [x, y + r], [x + r * 0.3, y + r * 0.2], [x + r * 1.6, y - 0.6],
  ];
  return stroke(tilt ? pts.map((p) => turn(p, [x + w / 2, y + h / 2], tilt)) : pts, seed, Math.min(0.9, w / 40));
}

/** A circle or oval that overlaps itself where the pen leaves the paper. */
export function oval(cx: number, cy: number, rx: number, ry: number, seed = 1, turns = 1.1): string {
  const rnd = random(seed + 7);
  const start = -2.1 + rnd() * 0.5;
  const steps = 12;
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = start + t * turns * Math.PI * 2, grow = 0.965 + t * 0.07;
    pts.push([cx + Math.cos(a) * rx * grow, cy + Math.sin(a) * ry * grow]);
  }
  return stroke(pts, seed, Math.min(0.9, rx / 22));
}

export function turn([x, y]: Pt, [cx, cy]: Pt, degrees: number): Pt {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}
