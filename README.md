# Patient risk scoring

Reads patients from a paginated, deliberately unreliable healthcare API (simulated data), scores their risk, and produces three lists: high-risk patients (total score 4 or more), fever patients (99.6°F or higher) and data quality issues.

## Run it

Needs Node 22.12 or newer.

```bash
npm install
cp .env.example .env   # then fill in API_KEY and API_BASE_URL
npm test               # no network or key needed
npm run typecheck
npm start              # dry run: prints the lists, submits nothing
npm run submit         # sends the lists (uses one submission attempt)
```

## Layout

| File | Job |
|---|---|
| `src/api.ts` | Fetching, pagination, retries, submitting |
| `src/scoring.ts` | The three scoring rules and input validation |
| `src/report.ts` | Turns scores into the three lists |
| `src/index.ts` | Command line entry point |

## Handling the unreliable API

- `429`, `500`, `503`, network errors, timeouts and unreadable bodies are retried, up to 6 attempts. A `429` waits as long as the server asks (header or `retry_after` in the body); otherwise the wait doubles each time.
- Other errors, such as a bad key, fail immediately.
- The live API sometimes returns `{ patients, total_records, current_page, per_page }` instead of the documented `{ data, pagination }`. Both are read.
- If the number of unique patients does not match the reported total, the run stops instead of scoring a partial list.
- A submission is only resent after a `429`. After a `500` it may already have counted, so resending could waste an attempt.

## Judgement calls

The brief leaves these open:

- **Numeric strings** such as `"45"` are accepted. `"fifty-three"`, `""`, `null`, booleans and negative numbers are invalid.
- **Temperatures between the bands** (for example 99.55) stay in the lower band: fever starts at 99.6 and high fever at 101.0.
- **Implausible but numeric values** (an age of 500) are scored as written, because the brief defines no valid ranges.
- **A patient with one bad field** still gets points for the good ones, so can be both high-risk and a data quality issue.

## How I verified this

- By hand: I worked through patient `DEMO008` with Claude, applying each rule to the raw values (age 59, temperature 102.3, blood pressure 125/82). I got 5, so high risk and fever, which matches the program's output.
- Automated tests cover every band boundary, split blood pressure stages, every invalid example in the brief, pagination, retries and submission, using a fake API.
- Edge cases tried deliberately: both sides of every band (99.5/99.6, 100.9/101, age 39/40/65/66, 129/130 and 79/80); split readings such as 135/95; half readings (`150/`, `/90`); text in number fields (`TEMP_ERROR`, `fifty-three`); values JavaScript would silently turn into 0 (`""`, `null`, `[]`, `false`); a patient repeated across pages; a short patient list; a bad API key; and a submission that gets no clear answer.
- A second scoring script, written separately in Python, produced the same three lists from the downloaded data.
- Fetching 5 and 20 per page returned the same 47 patients, matching the API's reported total. (The brief says about 50; there is no `DEMO011`.)
- Three live runs in a row, which hit real `429` and `500`/`503` errors, produced identical lists.

Next, with more time: validate value ranges, add a test for request timeouts, and check the response shape with a schema library.

## AI usage

I used Claude (Claude Code) to write the code, the tests and this README, and to probe the live API. I chose the language. Claude also ran the other checks under "How I verified this".

What it got wrong: the first version was built from the brief alone. It discarded the alternate response layout as unreadable and ignored the `retry_after` field in rate limit errors. The first live run showed "unrecognised response body" warnings; inspecting the raw responses revealed both, and each got a failing test before the fix.
