/**
 * Chart colours, validated with the data-viz palette validator:
 *   node scripts/validate_palette.js "#257de0,#f47230" --mode light
 *   PASS lightness band, chroma floor, CVD separation (worst adjacent dE 26.6),
 *   normal-vision floor (dE 35.2).
 *   WARN contrast: #f47230 is 2.88:1 on white, so every chart using it also
 *   offers a table view. That is the relief the warning requires.
 *
 * Slots are assigned in fixed order and never cycled. Two series is the most
 * any chart here needs.
 */
export const SERIES = {
  /** Slot 1 - blue. Recorded time, and the current month. */
  one: "#257de0",
  /** Slot 2 - orange. Approved time, and last month. */
  two: "#f47230",
} as const;

/** Recessive grid and axes, from the app's own text tokens. */
export const AXIS = {
  grid: "oklch(0.91 0.006 265)",
  tick: "oklch(0.52 0.02 265)",
  surface: "#ffffff",
};

export const axisProps = {
  stroke: AXIS.grid,
  tick: { fill: AXIS.tick, fontSize: 12 },
  tickLine: false,
  axisLine: false,
} as const;

/** 2px lines and >=8px markers, per the mark specs. */
export const LINE = { strokeWidth: 2, dot: { r: 0 }, activeDot: { r: 5 } } as const;
