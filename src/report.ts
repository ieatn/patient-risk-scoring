import { FEVER_THRESHOLD_F, scoreAge, scoreBloodPressure, scoreTemperature } from "./scoring.js";
import type { Patient, Report } from "./types.js";

const HIGH_RISK_TOTAL = 4;

export function assess(patient: Patient) {
  const bloodPressure = scoreBloodPressure(patient.blood_pressure);
  const temperature = scoreTemperature(patient.temperature);
  const age = scoreAge(patient.age);
  return {
    total: bloodPressure.score + temperature.score + age.score,
    hasFever: temperature.valid && Number(patient.temperature) >= FEVER_THRESHOLD_F,
    hasDataIssue: !(bloodPressure.valid && temperature.valid && age.valid),
  };
}

export function buildReport(patients: Patient[]): Report {
  const assessed = patients.map((patient) => ({ id: patient.patient_id, ...assess(patient) }));
  const idsWhere = (test: (a: (typeof assessed)[number]) => boolean) => assessed.filter(test).map((a) => a.id);
  return {
    high_risk_patients: idsWhere((a) => a.total >= HIGH_RISK_TOTAL),
    fever_patients: idsWhere((a) => a.hasFever),
    data_quality_issues: idsWhere((a) => a.hasDataIssue),
  };
}
