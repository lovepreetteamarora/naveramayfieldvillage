# naveramayfieldvillage

Navera at Mayfield Village website for `naveramayfieldhomes.com`, operated by Team Arora. The public design follows the supplied Navera landing-page reference.

## Project files

- `site/`: editable HTML, CSS, JavaScript and optimized/reference media.
- `worker/index.js`: server-side registration handler and public-file serving.
- `scripts/build.mjs`: packages the website into the Sites Worker artifact.
- `tests/registration.test.mjs`: validation, project attribution, persistence failures and abuse checks.
- `research/`: dated source, asset and release records.

## Run checks and build

Requires Node.js 22 or newer. Run `npm ci` before building or testing.

```sh
npm test
npm run build
npm run validate
```

Output: `dist/server/index.js` and `dist/.openai/hosting.json`.

## Google Sheets lead capture

`POST /api/register` validates registrations and saves each accepted enquiry to the private Google Sheets spreadsheet configured on the server. Navera uses project slug `navera-mayfield-village`. Visitors cannot read the sheet or access Google credentials.

Configure these **server-only** variables:

- `GOOGLE_SHEETS_ID` — spreadsheet ID, not the full sharing link
- `GOOGLE_SHEETS_TAB` — exact destination tab name
- `GOOGLE_SERVICE_ACCOUNT_JSON` — complete service-account JSON stored as a private hosting secret
- `LEAD_IP_SALT` — random private salt for abuse prevention

Share the specific spreadsheet with the service account as an Editor. Project-level Google Cloud admin access is unnecessary. Keep the spreadsheet's general access Restricted. Keep downloaded credentials outside this repository; `.gitignore` and `.vercelignore` also exclude the project's credential filenames.

For a new empty tab, initialize the columns and header formatting with:

```sh
node --env-file=.env.local scripts/setup-google-sheet.mjs
```

The setup script refuses to overwrite an existing table with different headers. The form appends one row using `RAW` input so phone numbers stay as text and submitted text cannot become a spreadsheet formula. A ten-second deadline covers authentication and the save. Success requires Google to confirm one saved row. Failed requests return a retry message; a timeout after Google accepted a write can leave a row even though the visitor saw an error. Unique lead IDs help review possible repeated submissions.

Stored fields include contact details, project interests, consent/version, campaign source/medium/name, page URL, a salted IP hash and browser information. Status starts as `New`; Status and Notes are available for team follow-up. No automatic email or SMS campaign is created. Rate limits remain best-effort per server instance.

The original shared Supabase gateway remains supported only when `GOOGLE_SHEETS_ID` is absent, using `LEAD_API_URL`, `LEAD_API_TOKEN` and `LEAD_IP_SALT`. Its earlier pending activation notes in `research/` are historical. A configured Sheets destination takes priority and never silently falls back to another store on failure.

## Vercel deployment

The repository includes `vercel.json` with the **Other** framework preset,
`npm run build:vercel` as the build command, and `public` as the output directory.
The build copies `site/` into `public/`; Vercel detects `api/register.js` as a
Node.js Function. `lib/registration.js` is shared with the original Sites build.

Set the four Google Sheets variables above in Vercel's production runtime
environment and redeploy to activate them.
Do not put their values in the static files or in `vercel.json`.
