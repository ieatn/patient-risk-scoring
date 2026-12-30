/** Only `patient_id` is guaranteed (the client checks it). Everything else is unverified. */
export interface Patient {
  patient_id: string;
  age?: unknown;
  temperature?: unknown;
  blood_pressure?: unknown;
  [field: string]: unknown;
}

export interface Report {
  high_risk_patients: string[];
  fever_patients: string[];
  data_quality_issues: string[];
}
