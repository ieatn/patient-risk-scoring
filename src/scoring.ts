/**
 * Pure scoring rules. Every input is `unknown` because the API cannot be
 * trusted to send the documented type. `valid: false` means missing or
 * malformed: it scores 0 and flags the patient as a data quality issue.
 */
export interface Score {
  score: number;
  valid: boolean;
}

const INVALID: Score = { score: 0, valid: false };
const scored = (score: number): Score => ({ score, valid: true });

/** A finite, non-negative number, given as a number or a numeric string. */
function toNumber(value: unknown): number | null {
  // Number() alone would turn "", null, false and [] into 0.
  if (typeof value === "string" && /^\s*\d+(\.\d+)?\s*$/.test(value)) return Number(value);
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  return null;
}

export function scoreBloodPressure(value: unknown): Score {
  if (typeof value !== "string") return INVALID;
  const parts = value.split("/");
  if (parts.length !== 2) return INVALID;
  const systolic = toNumber(parts[0]);
  const diastolic = toNumber(parts[1]);
  if (systolic === null || diastolic === null) return INVALID;

  // Checked from the highest stage down, so split readings take the higher one.
  if (systolic >= 140 || diastolic >= 90) return scored(3);
  if (systolic >= 130 || diastolic >= 80) return scored(2);
  if (systolic >= 120) return scored(1);
  return scored(0);
}

export const FEVER_THRESHOLD_F = 99.6;
const HIGH_FEVER_F = 101;

export function scoreTemperature(value: unknown): Score {
  const temperature = toNumber(value);
  if (temperature === null) return INVALID;
  if (temperature >= HIGH_FEVER_F) return scored(2);
  if (temperature >= FEVER_THRESHOLD_F) return scored(1);
  return scored(0);
}

export function scoreAge(value: unknown): Score {
  const age = toNumber(value);
  if (age === null) return INVALID;
  if (age > 65) return scored(2);
  if (age >= 40) return scored(1);
  return scored(0);
}
