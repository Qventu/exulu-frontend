// An illustrative cortex, independent of the number of memories. The
// luminous nodes and edges are drawn separately from real, authorized rows.
type Vec3 = [number, number, number];
type Point = { x: number; y: number; depth: number };
export type ViewAngle = { yaw: number; pitch: number };
export const initialAngle = { yaw: -0.37, pitch: 0.21 };
const { sin, cos, PI, exp, sqrt, abs, pow } = Math;
const bell = (v: number) => exp(-v * v);

function cortex(t: number, angle: number, side: number): Vec3 {
  const section = pow(Math.max(0, 1 - t * t), 0.47);
  const x = t * 1.16;
  const top = -0.805 * section - 0.05 + 0.04 * t;
  const base =
    section *
      (0.62 - 0.29 * bell((t + 0.57) * 4.5) - 0.21 * bell((t - 0.52) * 3.2)) -
    0.05 +
    0.04 * t;
  const y = top + (base - top) * (1 - cos(angle)) * 0.5;
  const z = 0.025 + section * 0.755 * pow(Math.max(0, sin(angle)), 0.78);
  // Two overlapping fields of curved grooves, plus the lateral fissure.
  const a =
    14 * x + 3 * sin(y * 5 + z * 2) + 1.3 * sin(10 * y - 4 * x + side) + 3 * z;
  const b = 13 * y + 2.4 * sin(5 * x - 4 * z) + 1.25 * cos(8 * x + 6 * z);
  const sulci =
    0.085 * bell(sin(a) * 3.1) * (0.68 + 0.32 * cos(b)) +
    0.065 * bell(cos(b) * 3.4) * (0.6 + 0.4 * sin(a)) +
    0.105 *
      bell((y - 0.09 + 0.22 * x + 0.06 * sin(6 * x)) * 28) *
      bell(x * 1.9);
  const fold = 1 - sulci + 0.012 * sin(a + b) + 0.018 * cos(8 * x + 3 * y);
  return [x * fold, y * fold, side * z * fold];
}

function project([x, y, z]: Vec3, { yaw, pitch }: ViewAngle): Point {
  const u = x * cos(yaw) + z * sin(yaw),
    v = z * cos(yaw) - x * sin(yaw);
  const depth = v * cos(pitch) + y * sin(pitch);
  const scale =
    (191 - 39 * Math.abs(sin(pitch)) * Math.abs(sin(yaw))) / (1 - depth * 0.12);
  return {
    x: 340 + scale * u,
    y: 193 + scale * (y * cos(pitch) - v * sin(pitch)),
    depth,
  };
}

export type Coordinates = {
  x: number | null;
  y: number | null;
  z: number | null;
};
export function mapped(
  point: Coordinates,
): point is { x: number; y: number; z: number } {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    Number.isFinite(point.z)
  );
}

// Bend the normalized map around the two hemispheres. Depth influences
// the fold angle too, so viewing from the side still separates nearby points.
// Resolve collisions in the initial view once, never during camera rotation.
export function brainLayout(points: Coordinates[]) {
  const occupied: Point[] = [];
  return points.map((point, index) => {
    const placed = mapped(point);
    const t = placed
      ? 0.91 * Math.tanh(point.x * 1.75)
      : (((index * 0.61803398875 + 0.19) % 1) - 0.5) * 1.75;
    const a = placed
      ? PI / 2 + 1.19 * Math.tanh(1.9 * point.y + 0.44 * point.z)
      : PI * (0.16 + 0.68 * ((index * 0.41421356 + 0.32) % 1));
    const side = placed ? (point.z < 0 ? -1 : 1) : index % 3 === 2 ? -1 : 1;
    let best = cortex(t, a, side);
    let farthest = -1;
    for (let k = 0; k < 64; k++) {
      const radius = 0.082 * Math.sqrt(k);
      const phase = k * 2.39996 + index;
      const v = cortex(
        Math.max(-0.94, Math.min(0.94, t + radius * cos(phase))),
        Math.max(0.25, Math.min(PI - 0.25, a + radius * 2 * sin(phase))),
        side,
      );
      const p = project(v, initialAngle);
      const nearest = occupied.reduce(
        (d, q) => Math.min(d, (q.x - p.x) ** 2 + (q.y - p.y) ** 2),
        Infinity,
      );
      if (nearest > farthest) {
        best = v;
        farthest = nearest;
      }
      if (nearest >= 30 ** 2) break;
    }
    occupied.push(project(best, initialAngle));
    return best;
  });
}
export const position = (point: Vec3, angle: ViewAngle) =>
  project(point, angle);

type Strand = { path: Vec3[]; region: number };
function anatomy() {
  const strands: Strand[] = [];
  for (const side of [-1, 1]) {
    for (let i = 1; i < 110; i++) {
      const path: Vec3[] = [];
      for (let j = 0; j <= 96; j++) {
        const a = (PI * j) / 96;
        const t =
          -cos((PI * i) / 110) +
          0.024 * sin(6 * a + i * 0.13) * sin((PI * i) / 110);
        path.push(cortex(t, a, side));
      }
      strands.push({ path, region: 0 });
    }
    for (let i = 0; i <= 62; i++) {
      const path: Vec3[] = [];
      for (let j = 0; j <= 146; j++) {
        const t = -cos((PI * j) / 146);
        const a =
          (PI * i) / 62 + 0.06 * sin(7 * t + i * 0.21) * sin((PI * i) / 62);
        path.push(cortex(t, a, side));
      }
      strands.push({ path, region: 1 });
    }
    // Transverse folds under the rear lobes and fibres of the brain stem.
    for (let i = 1; i < 47; i++) {
      const a = (i / 47) * PI,
        path: Vec3[] = [];
      for (let j = 0; j <= 86; j++) {
        const b = (j / 86) * PI,
          r = sin(a) * (0.99 + 0.025 * cos(6 * b + i * 0.32));
        const x = 0.52 + 0.42 * r * cos(b);
        path.push([
          x,
          0.495 + 0.275 * cos(a) - 0.24 * (x - 0.52) + 0.02 * sin(6 * b),
          side * (0.018 + 0.42 * r * sin(b)),
        ]);
      }
      strands.push({ path, region: 2 });
    }
    for (let i = 0; i <= 30; i++) {
      const a = (PI * i) / 30,
        path: Vec3[] = [];
      for (let j = 0; j <= 50; j++) {
        const v = j / 50,
          r = 0.118 + 0.045 * bell((v - 0.42) * 6) - 0.052 * v;
        path.push([
          0.078 + 0.24 * v * v + r * cos(a),
          0.28 + 0.682 * v - 0.025 * cos(a),
          side * r * sin(a),
        ]);
      }
      strands.push({ path, region: 2 });
    }
  }
  return strands;
}

let mesh: Strand[] | undefined;
export function drawBrain(canvas: HTMLCanvasElement, angle: ViewAngle) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  mesh ??= anatomy();
  ctx.setTransform(canvas.width / 680, 0, 0, canvas.height / 400, 0, 0);
  ctx.clearRect(0, 0, 680, 400);
  const ink = ctx.createLinearGradient(98, 95, 546, 300);
  for (const [offset, color] of [
    [0, "#60e9ff"],
    [0.28, "#89aeff"],
    [0.55, "#a18afa"],
    [0.82, "#d497ff"],
    [1, "#86befc"],
  ] as const) {
    ink.addColorStop(offset, color);
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  for (const { path, region } of mesh) {
    const pts = path.map((p) => project(p, angle));
    const strength = pts[Math.floor(pts.length / 2)].depth;
    const opacity = strength > 0 ? 0.16 + strength * 0.24 : 0.075;
    ctx.globalAlpha = opacity * (region === 1 ? 0.59 : 1);
    ctx.lineWidth = region === 2 ? 0.75 : 0.62;
    ctx.beginPath();
    for (const { x, y } of pts) ctx.lineTo(x, y);
    ctx.stroke();
    ctx.globalAlpha = opacity * 1.7;
    for (let j = 0; j < pts.length; j += region === 1 ? 4 : 2) {
      const { x, y, depth } = pts[j];
      const size = 0.68 + 0.45 * abs(depth) + 0.32 * sin(j * 91 + x);
      ctx.fillRect(x, y, size, size);
    }
  }
}
