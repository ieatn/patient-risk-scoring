import { describe, expect, it } from "vitest";
import { assess, buildReport } from "../src/report.js";

const healthy = { age: 30, temperature: 98.6, blood_pressure: "110/70" };

describe("buildReport", () => {
  it("lists high risk at a total of 4 but not 3", () => {
    const report = buildReport([
      { ...healthy, patient_id: "FOUR", age: 70, blood_pressure: "130/85" },
      { ...healthy, patient_id: "THREE", age: 50, blood_pressure: "130/85" },
    ]);
    expect(report.high_risk_patients).toEqual(["FOUR"]);
  });

  it("lists fever from 99.6", () => {
    const report = buildReport([
      { ...healthy, patient_id: "WARM", temperature: 99.6 },
      { ...healthy, patient_id: "OK", temperature: 99.5 },
    ]);
    expect(report.fever_patients).toEqual(["WARM"]);
  });

  it("lists any invalid or missing field as a data quality issue", () => {
    const report = buildReport([
      { ...healthy, patient_id: "BP", blood_pressure: "150/" },
      { ...healthy, patient_id: "TEMP", temperature: "TEMP_ERROR" },
      { patient_id: "AGE", temperature: 98.6, blood_pressure: "110/70" },
      { ...healthy, patient_id: "GOOD" },
    ]);
    expect(report.data_quality_issues).toEqual(["BP", "TEMP", "AGE"]);
  });

  // The brief's own examples of bad data, each in an otherwise healthy patient.
  it.each([
    ["blood_pressure", "150/"],
    ["blood_pressure", "/90"],
    ["blood_pressure", "INVALID"],
    ["blood_pressure", "N/A"],
    ["blood_pressure", ""],
    ["blood_pressure", null],
    ["temperature", "TEMP_ERROR"],
    ["temperature", "invalid"],
    ["temperature", undefined],
    ["age", "fifty-three"],
    ["age", "unknown"],
    ["age", null],
  ])("scores %s = %j as 0 and reports it", (field, value) => {
    const patient = { ...healthy, patient_id: "X", [field]: value };
    expect(assess(patient)).toMatchObject({ total: 0, hasDataIssue: true });
    expect(buildReport([patient]).data_quality_issues).toEqual(["X"]);
  });

  it("can put a patient with bad data on the other lists too", () => {
    const report = buildReport([{ patient_id: "X", age: 80, temperature: 102, blood_pressure: null }]);
    expect(report).toEqual({
      high_risk_patients: ["X"],
      fever_patients: ["X"],
      data_quality_issues: ["X"],
    });
  });
});
