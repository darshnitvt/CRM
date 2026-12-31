/**
 * Chart colours, from tvt-crm-ui. Flat, brand-fixed, never generated.
 *
 * These are prescribed by the design, not chosen here, so the palette
 * validator was run on each set and its findings recorded rather than
 * designed away. Relief for every WARN and FAIL below is ChartFrame's table
 * view, which every chart on Financial analysis and Performance carries, plus
 * direct labels. Status is never colour alone: each chip and legend says it
 * in words too.
 *
 *   node scripts/validate_palette.js "#df3139,#141212,#f2a3a4" --mode light
 *     PASS CVD separation   worst #141212 vs #df3139, dE 30.4 protan
 *     PASS normal vision    dE 45.6
 *     FAIL lightness band   #141212 at 0.185, #f2a3a4 at 0.793
 *     FAIL chroma floor     #141212 and #f2a3a4 read close to grey
 *     WARN contrast         #f2a3a4 is 1.99:1 on white
 *   The two FAILs say this is not a conventional categorical trio - it is a
 *   near-black, a red and a pale pink. The checks that decide whether two
 *   series can be told apart both pass comfortably, which is why it is usable
 *   with a table view beside it.
 */
export const SHARE = {
  /** What the hotels earn. */
  hotel: "#df3139",
  /** What TVT keeps. */
  tvt: "#141212",
  /** What the referral partner gets. */
  partner: "#f2a3a4",
} as const;

/** Kept under the old names so existing charts keep compiling. */
export const SERIES = {
  one: SHARE.hotel,
  two: SHARE.tvt,
  three: SHARE.partner,
} as const;

/**
 * Recorded against approved. Grouped bars and two lines, never stacked:
 * approved hours are part of the recorded ones.
 *
 * The pale grey the design used for recorded-but-not-approved was changed to
 * the theme's own charcoal, which is the sidebar colour, so the charts carry
 * the brand rather than a neutral grey. It is also the stronger choice:
 *   node scripts/validate_palette.js "#df3139,#2e2a29" --mode light
 *     PASS CVD separation  dE 20.3 protan, 40.3 tritan
 *     PASS normal vision   dE 36.5
 *     PASS contrast        both at or above 3:1 on white
 * The grey it replaces failed contrast at 1.98:1 and needed a table view as
 * relief; this one stands on its own. Measured against the alternatives:
 * #8c8583 passed but only reached dE 9.8 protan, and #f2a3a4 is the weekend
 * colour already and would have collided.
 */
export const HOURS = {
  approved: "#df3139",
  /** A weekend day, lighter. */
  weekend: "#f2a3a4",
  notApproved: "#2e2a29",
} as const;

/**
 * One line per hotel on Performance, in this fixed order, never cycled.
 *
 * KNOWN DEFECT, carried deliberately and reported: with all six drawn at once
 * these are not reliably distinguishable.
 *   node scripts/validate_palette.js "<the six>" --mode light --pairs all
 *     FAIL CVD separation   #f2797c vs #8c8583, dE 3.7 protan - below even the
 *                           6-8 floor, so secondary encoding does not excuse it
 *     FAIL normal vision    #f2797c vs #df3139, dE 13.8 - below 15, hard to
 *                           tell apart with full colour vision
 * The colours are the design's and are kept. Performance must therefore label
 * each line directly at its end, keep the legend, and offer the table view, so
 * no hotel is identified by its colour alone. Do not raise the count past six.
 */
export const HOTEL_LINES = [
  "#df3139",
  "#141212",
  "#8c8583",
  "#f2797c",
  "#8e1219",
  "#cbc5c3",
] as const;

/** Recessive grid and axes, from the design's own lines and grey text. */
export const AXIS = {
  grid: "#e8e5e4",
  tick: "#625c5a",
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
