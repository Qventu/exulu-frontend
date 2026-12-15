import { describe, expect, it } from "vitest";
import { brainLayout, initialAngle, position } from "./brain-shape";

describe("semantic brain layout", () => {
  const centre = { x: 0, y: 0, z: 0 };
  const blank = { x: null, y: null, z: null };

  it("uses the projection, with finite placement for a pending or invalid point", () => {
    const points = brainLayout([
      { ...centre, x: -0.8 },
      { ...centre, x: 0.8 },
      blank,
      { ...centre, y: NaN },
    ]);
    const projected = points.map((p) => position(p, initialAngle));
    expect(projected[0]!.x).toBeLessThan(projected[1]!.x);
    expect(
      projected.every((p) => [p.x, p.y, p.depth].every(Number.isFinite)),
    ).toBe(true);
  });

  it("keeps earlier positions stable during replay and separates coincident dots", () => {
    const points = [centre, centre, centre, blank];
    const layout = brainLayout(points);
    expect(brainLayout(points.slice(0, 3))).toEqual(layout.slice(0, 3));
    const [a, b] = layout.map((p) => position(p, initialAngle));
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(24);
  });
});
