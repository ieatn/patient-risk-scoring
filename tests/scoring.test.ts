import { describe, expect, it } from "vitest";
import { scoreAge, scoreBloodPressure, scoreTemperature } from "../src/scoring.js";

const ok = (score: number) => ({ score, valid: true });
const bad = { score: 0, valid: false };

describe("blood pressure", () => {
  it.each([
    ["119/79", 0],
    ["120/79", 1],
    ["129/79", 1],
    ["130/79", 2],
    ["139/70", 2],
    ["110/80", 2],
    ["110/89", 2],
    ["140/70", 3],
    ["110/90", 3],
  ])("%s scores %i", (reading, score) => {
    expect(scoreBloodPressure(reading)).toEqual(ok(score));
  });

  it.each([
    ["125/85", 2], // systolic Elevated, diastolic Stage 1
    ["135/95", 3], // systolic Stage 1, diastolic Stage 2
    ["150/75", 3], // systolic Stage 2, diastolic Normal
  ])("uses the higher stage when %s is split", (reading, score) => {
    expect(scoreBloodPressure(reading)).toEqual(ok(score));
  });

  it.each(["150/", "/90", "INVALID", "N/A", "", "   ", null, undefined, 120, "120", "120/80/70", "-120/80", "abc/80"])(
    "treats %j as invalid",
    (reading) => {
      expect(scoreBloodPressure(reading)).toEqual(bad);
    },
  );
});

describe("temperature", () => {
  it.each([
    [98.6, 0],
    [99.5, 0],
    [99.6, 1],
    [100.9, 1],
    [101, 2],
    [103.2, 2],
    ["99.6", 1],
  ])("%j scores %i", (value, score) => {
    expect(scoreTemperature(value)).toEqual(ok(score));
  });

  it.each(["TEMP_ERROR", "invalid", "99.6F", "", "  ", null, undefined, NaN, true, []])("treats %j as invalid", (value) => {
    expect(scoreTemperature(value)).toEqual(bad);
  });
});

describe("age", () => {
  it.each([
    [0, 0],
    [39, 0],
    [40, 1],
    [65, 1],
    [66, 2],
    ["45", 1],
  ])("%j scores %i", (value, score) => {
    expect(scoreAge(value)).toEqual(ok(score));
  });

  it.each(["fifty-three", "unknown", "", null, undefined, NaN, -5, false, {}])("treats %j as invalid", (value) => {
    expect(scoreAge(value)).toEqual(bad);
  });
});
