import type { Patient, Report } from "./types.js";

export interface ApiOptions {
  apiKey: string;
  baseUrl: string;
  /** Injectable so tests run against a fake API without real waiting. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<unknown>;
}

const PAGE_SIZE = 20; // the documented maximum: fewest requests, fewest chances to fail
const MAX_ATTEMPTS = 6;
const MAX_PAGES = 100; // stops a broken `hasNext` from looping forever
const TIMEOUT_MS = 10_000;

/** A failure worth trying again, optionally after a server-chosen wait. */
class Retryable extends Error {
  constructor(message: string, readonly waitMs?: number) {
    super(message);
  }
}

async function withRetries<T>(label: string, options: ApiOptions, attempt: () => Promise<T>): Promise<T> {
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  for (let tries = 1; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof Retryable)) throw error;
      if (tries === MAX_ATTEMPTS) {
        throw new Error(`${label} failed after ${MAX_ATTEMPTS} attempts: ${error.message}`);
      }
      const waitMs = error.waitMs ?? 500 * 2 ** (tries - 1);
      console.warn(`${label}: ${error.message}, retrying in ${waitMs}ms`);
      await sleep(waitMs);
    }
  }
}

function send(path: string, options: ApiOptions, init: RequestInit = {}): Promise<Response> {
  return (options.fetch ?? fetch)(`${options.baseUrl}${path}`, {
    ...init,
    headers: { "x-api-key": options.apiKey, ...init.headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** The wait the server asked for: standard header, else the live API's body field. */
async function retryAfterMs(response: Response): Promise<number | undefined> {
  const body: any = await response.json().catch(() => null);
  const seconds = Number(response.headers.get("retry-after") ?? body?.retry_after ?? NaN);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

interface Page {
  patients: Patient[];
  hasNext: boolean;
  total?: number;
}

/**
 * Accepts both layouts seen from the live API: the documented
 * `{ data, pagination }` and an occasional `{ patients, total_records,
 * current_page, per_page }`. Returns null for anything else.
 */
function parsePage(body: any, pageNumber: number): Page | null {
  const data = body?.data ?? body?.patients;
  if (!Array.isArray(data) || !data.every((p) => typeof p?.patient_id === "string" && p.patient_id)) return null;

  const pagination = body.pagination ?? body;
  const total = [pagination.total, pagination.total_records].find((n) => typeof n === "number");

  let hasNext: boolean;
  if (typeof pagination.hasNext === "boolean") hasNext = pagination.hasNext;
  else if (typeof pagination.totalPages === "number") hasNext = pageNumber < pagination.totalPages;
  else if (total !== undefined && typeof pagination.per_page === "number") hasNext = pageNumber * pagination.per_page < total;
  else return null;

  return { patients: data, hasNext, total };
}

function fetchPage(pageNumber: number, options: ApiOptions): Promise<Page> {
  return withRetries(`page ${pageNumber}`, options, async () => {
    let response: Response;
    try {
      response = await send(`/patients?page=${pageNumber}&limit=${PAGE_SIZE}`, options);
    } catch (error) {
      throw new Retryable(`network error (${(error as Error).message})`);
    }
    if (response.status === 429 || response.status >= 500) {
      throw new Retryable(`HTTP ${response.status}`, await retryAfterMs(response));
    }
    if (!response.ok) {
      throw new Error(`page ${pageNumber}: HTTP ${response.status} ${await response.text()}`);
    }
    const page = parsePage(await response.json().catch(() => null), pageNumber);
    if (!page) throw new Retryable("unrecognised response body");
    return page;
  });
}

export async function fetchAllPatients(options: ApiOptions): Promise<Patient[]> {
  const byId = new Map<string, Patient>();
  let expected: number | undefined;

  for (let pageNumber = 1; pageNumber <= MAX_PAGES; pageNumber++) {
    const page = await fetchPage(pageNumber, options);
    for (const patient of page.patients) byId.set(patient.patient_id, patient);
    expected = page.total ?? expected;
    if (!page.hasNext) break;
  }

  // A silently short list would produce wrong answers that look right.
  if (expected !== undefined && byId.size !== expected) {
    throw new Error(`Incomplete patient list: expected ${expected}, got ${byId.size}`);
  }
  return [...byId.values()];
}

export function submitAssessment(report: Report, options: ApiOptions): Promise<unknown> {
  // Only 3 submissions are allowed. A 429 was rejected unprocessed, so it is safe
  // to resend. After a 500 or a dropped connection we cannot know, so we stop.
  return withRetries("submit", options, async () => {
    const response = await send("/submit-assessment", options, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
    }).catch((error: Error) => {
      throw new Error(`submit: no response, so it may or may not have counted (${error.message})`);
    });
    if (response.status === 429) throw new Retryable("HTTP 429", await retryAfterMs(response));
    if (!response.ok) throw new Error(`submit: HTTP ${response.status} ${await response.text()}`);
    return response.json();
  });
}
