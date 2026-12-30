import { mkdir, writeFile } from "node:fs/promises";
import { fetchAllPatients, submitAssessment } from "./api.js";
import { buildReport } from "./report.js";

async function main() {
  const apiKey = process.env.API_KEY;
  if (!apiKey || apiKey === "put-your-key-here") {
    throw new Error("Set API_KEY in .env (see .env.example)");
  }

  const baseUrl = process.env.API_BASE_URL;
  if (!baseUrl) throw new Error("Set API_BASE_URL in .env (see .env.example)");
  const options = { apiKey, baseUrl };

  const patients = await fetchAllPatients(options);
  const report = buildReport(patients);

  // Saved (and git-ignored) so the lists can be checked by hand against the data.
  await mkdir("output", { recursive: true });
  await writeFile("output/patients.json", JSON.stringify(patients, null, 2));
  await writeFile("output/report.json", JSON.stringify(report, null, 2));

  console.log(`Fetched ${patients.length} patients`);
  console.log(JSON.stringify(report, null, 2));

  if (!process.argv.includes("--submit")) {
    console.log("Dry run: nothing submitted. Run `npm run submit` to use one of your 3 attempts.");
    return;
  }
  const result = await submitAssessment(report, options);
  await writeFile("output/result.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
