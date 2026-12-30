/**
 * Which screens a hotel sees. The Super Admin turns these on and off from the
 * hotel's own page.
 *
 * Employees has no switch on purpose: hours arrive against an employee, so a
 * hotel that cannot add employees cannot be recorded at all. The dashboard has
 * none either, because it is where a hotel lands after signing in.
 */
export const FEATURES = ["hours", "amounts", "performance", "tickets", "history"] as const;

export type Feature = (typeof FEATURES)[number];

/** Column on `hotels` that holds each switch. */
export type FeatureColumn = `feature_${Feature}`;

export const FEATURE_LABEL: Record<Feature, string> = {
  hours: "Hours",
  amounts: "Amounts",
  performance: "Performance",
  tickets: "Tickets",
  history: "History",
};

export const FEATURE_NOTE: Record<Feature, string> = {
  hours: "Recorded and approved hours for this hotel's employees.",
  amounts: "Daily amounts, the monthly estimate and the final monthly amount.",
  performance: "Hours trend, approval rate and the 6-month comparison.",
  tickets: "Raising queries and replying to the Super Admin.",
  history: "Past months and the record of changes.",
};

export type HotelFeatures = Record<FeatureColumn, boolean>;

/** Every feature on: what a hotel gets before anyone changes anything. */
export const ALL_FEATURES: HotelFeatures = {
  feature_hours: true,
  feature_amounts: true,
  feature_performance: true,
  feature_tickets: true,
  feature_history: true,
};

export function isOn(features: HotelFeatures | null, feature: Feature): boolean {
  // No hotel (Super Admin, Niyojan) means nothing is hidden.
  if (!features) return true;
  return features[`feature_${feature}`] !== false;
}

export const FEATURE_COLUMNS = FEATURES.map((f) => `feature_${f}` as FeatureColumn);
