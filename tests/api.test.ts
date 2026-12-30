import { describe, expect, it, vi } from "vitest";
import { fetchAllPatients, submitAssessment } from "../src/api.js";

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const page = (ids: string[], pageNo: number, totalPages: number, total: number) =>
  json(200, {
    data: ids.map((patient_id) => ({ patient_id })),
    pagination: { page: pageNo, totalPages, total, hasNext: pageNo < totalPages },
  });

function setup(...responses: (Response | Error)[]) {
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error("unexpected extra request");
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async (_ms: number) => {});
  return { fetch, sleep, options: { apiKey: "test-key", baseUrl: "https://example.test/api", fetch, sleep } };
}

const ids = (patients: { patient_id: string }[]) => patients.map((p) => p.patient_id);

describe("fetchAllPatients", () => {
  it("follows every page and sends the API key", async () => {
    const { fetch, options } = setup(page(["A", "B"], 1, 2, 3), page(["C"], 2, 2, 3));
    expect(ids(await fetchAllPatients(options))).toEqual(["A", "B", "C"]);
    expect(String(fetch.mock.calls[1]![0])).toBe("https://example.test/api/patients?page=2&limit=20");
    expect(fetch.mock.calls[0]![1]?.headers).toMatchObject({ "x-api-key": "test-key" });
  });

  it("waits as long as Retry-After says on a 429", async () => {
    const { sleep, options } = setup(json(429, {}, { "retry-after": "7" }), page(["A"], 1, 1, 1));
    expect(ids(await fetchAllPatients(options))).toEqual(["A"]);
    expect(sleep).toHaveBeenCalledWith(7000);
  });

  it("reads retry_after from the body when there is no header", async () => {
    const { sleep, options } = setup(json(429, { error: "Rate limit exceeded", retry_after: 2 }), page(["A"], 1, 1, 1));
    await fetchAllPatients(options);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("reads the alternate layout the live API sometimes sends", async () => {
    const alternate = (ids: string[], current_page: number) =>
      json(200, {
        patients: ids.map((patient_id) => ({ patient_id })),
        count: ids.length,
        total_records: 3,
        current_page,
        per_page: 2,
      });
    const { sleep, options } = setup(alternate(["A", "B"], 1), alternate(["C"], 2));
    expect(ids(await fetchAllPatients(options))).toEqual(["A", "B", "C"]);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("retries 500, 503 and network failures with growing waits", async () => {
    const { sleep, options } = setup(json(500, {}), json(503, {}), new TypeError("fetch failed"), page(["A"], 1, 1, 1));
    expect(ids(await fetchAllPatients(options))).toEqual(["A"]);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([500, 1000, 2000]);
  });

  it("retries a 200 whose body is not a patient list", async () => {
    const { options } = setup(json(200, { error: "oops" }), new Response("<html>", { status: 200 }), page(["A"], 1, 1, 1));
    expect(ids(await fetchAllPatients(options))).toEqual(["A"]);
  });

  it("gives up after six attempts", async () => {
    const { fetch, options } = setup(...Array.from({ length: 6 }, () => json(503, {})));
    await expect(fetchAllPatients(options)).rejects.toThrow(/after 6 attempts.*503/);
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("does not retry a bad API key", async () => {
    const { fetch, options } = setup(json(401, { error: "Invalid API key" }));
    await expect(fetchAllPatients(options)).rejects.toThrow(/401/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("fails loudly when patients are missing", async () => {
    const { options } = setup(page(["A"], 1, 1, 2));
    await expect(fetchAllPatients(options)).rejects.toThrow(/expected 2.*got 1/i);
  });

  it("drops a patient repeated across pages", async () => {
    const { options } = setup(page(["A", "B"], 1, 2, 3), page(["B", "C"], 2, 2, 3));
    expect(ids(await fetchAllPatients(options))).toEqual(["A", "B", "C"]);
  });
});

describe("submitAssessment", () => {
  const report = { high_risk_patients: ["A"], fever_patients: [], data_quality_issues: [] };

  it("posts the three lists", async () => {
    const { fetch, options } = setup(json(200, { success: true }));
    expect(await submitAssessment(report, options)).toEqual({ success: true });
    expect(fetch.mock.calls[0]![1]).toMatchObject({ method: "POST", body: JSON.stringify(report) });
  });

  it("retries a 429, which was never processed", async () => {
    const { options } = setup(json(429, {}), json(200, { success: true }));
    expect(await submitAssessment(report, options)).toEqual({ success: true });
  });

  it("says the attempt may have counted when the connection drops", async () => {
    const { fetch, options } = setup(new TypeError("fetch failed"));
    await expect(submitAssessment(report, options)).rejects.toThrow(/may or may not have counted.*fetch failed/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not resend after a 500, so an attempt is never spent twice", async () => {
    const { fetch, options } = setup(json(500, {}));
    await expect(submitAssessment(report, options)).rejects.toThrow(/500/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
