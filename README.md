# naveramayfieldvillage

Navera at Mayfield Village website for `www.naveramayfieldvillage.com`, operated by Team Arora. The public design follows the supplied Navera landing-page reference.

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

## Lead source attribution

Source tracking is implemented in `site/attribution.js` and shared by browser/server. The first and latest meaningful entry are retained in local browser storage for up to 30 days per touch, without contact details or raw ad click identifiers. Internal navigation and direct returns do not overwrite a known campaign. Blocked storage falls back to the current page's signals. This is a custom first/latest source model, not GA4 attribution or proof of an ad impression.

Existing A:W columns remain stable; X:AM add Lead Source, Lead Channel, Attribution Evidence, Landing Page, Referrer, Campaign Content/Term, and first-touch source/channel/campaign/page/referrer/timestamps. Existing N:P campaign columns contain the latest meaningful touch's UTMs, while Q remains the actual submission page. Existing rows are not backfilled with guessed sources. Run the setup script to append missing headers; it checks header compatibility and preserves records.

Use consistent ad destination tags (replace the campaign name per project):

- Google Search: `?utm_source=google&utm_medium=paid_search&utm_campaign=navera_launch`
- Facebook ads: `?utm_source=facebook&utm_medium=paid_social&utm_campaign=navera_launch`
- Instagram ads: `?utm_source=instagram&utm_medium=paid_social&utm_campaign=navera_launch`
- Pinterest ads: `?utm_source=pinterest&utm_medium=paid_social&utm_campaign=navera_launch`
- Organic Pinterest links: `?utm_source=pinterest&utm_medium=organic_social&utm_campaign=navera_content`

Google click-ID presence identifies Google Ads, but the network remains unknown without an explicit medium. Untagged Facebook/Pinterest visits are social with paid/organic unknown; a social click ID alone does not prove an ad. Known search-engine referrers without paid signals are classified as organic search. Missing/hidden referrers and stripped tags can result in Direct / Unknown. This cannot reconstruct historical sources or identify every untagged ad.

Zapier should map Lead Source/Channel, campaign fields and first-touch context into verified Follow Up Boss fields or inquiry description. Refresh fields after the schema extension. Keep test filters for First Name TEST and Status Test before CRM actions. Reserved TEST enquiries now receive Status Test at creation. Zapier and CRM delivery remain separately unverified.

## Google Tag Manager and Google Ads

Navera uses container `GTM-THFKC347` on `/`, `/lpppc/` and `/privacy.html`, with the standard head bootstrap and body noscript fallback. Do not add a second standalone Google tag or another GTM loader for the same container. Each future project must use its intended container; this Navera ID is not a shared default for every website.

After a confirmed saved real enquiry, the form pushes:

```js
{ event: 'generate_lead', project: 'navera-mayfield-village', form_name: 'navera_registration', is_test: false }
```

Reserved enquiries with First Name `TEST` push `generate_lead_test` with `is_test: true`. Failed requests and validation errors emit neither accepted-lead event. Contact details are not included in these events. The form script and tracking module use versioned URLs so returning visitors receive the changes.

For the Google Ads conversion tag, use Custom Event `generate_lead`, with project `navera-mayfield-village` and `is_test` false as additional conditions. Configure the correct Ads Conversion ID and Conversion Label, account goal/counting settings, the required Google tag/linking setup, and the appropriate analytics/ads consent behavior in the container. Do not infer analytics/ads consent from the email/SMS consent checkboxes. Keep one primary measurement path for this lead conversion to avoid duplicate counting through both direct Ads tags and GA4 imports.

Google Ads configuration added October 29, 2026 from the user-supplied Google tag and Lead - Navera Registration snippets:

- `Google Ads | Navera | Base`: native Google Ads destination `AW-781461738`, Initialization - All Pages. This supplies destination/linking behavior; do not add a duplicate inline Google loader or redundant conversion linker.
- `Google Analytics | Navera | Base`: Analytics destination `G-TLB5C57ETE`, Initialization - All Pages. This is the corrected Navera measurement ID supplied by the user. The earlier `G-59P7QYQKQ3` ID belonged to `retailnoffice.com - GA4` and must not be used for Navera.
- `Google Ads | Navera | Saved registration`: native Google Ads Conversion Tracking, ID `781461738`, label `MqGtCLzpvq4dEOrR0PQC`.
- `Google Analytics | Navera | Saved registration`: GA4 Event `generate_lead` to `G-TLB5C57ETE`, using the same accepted-registration trigger. A dataLayer event alone does not send an Analytics event; keep this explicit event tag.
- Reuses `Navera | Saved registration`: exact `generate_lead`, hostname `^(www\.)?naveramayfieldvillage\.com$`. The production event is emitted only after confirmed storage acceptance; `generate_lead_test` never matches.
- No fabricated conversion value or transaction ID. Account goal defaults apply. User-provided data capabilities, automatic contact-data detection and automatic form events are disabled. Enhanced conversions and offline CRM imports remain separate work.
- No GA4 lead conversion import was created. Keep this direct Ads conversion as the sole primary measurement path for this action.

Published-container evidence proves deployed tag configuration, not an attributed lead in Ads reporting. Verify Google Ads receipt and counting/Primary goal settings separately. Do not fire a fake production conversion to make an Inactive status disappear. The user reports a live CA$20/day campaign; this tracking work does not edit campaigns, ads, bidding, budgets or targeting.


## Pinterest tracking

Published October 29, 2026 in GTM version 4, `Navera Pinterest PageVisit and saved leads`:

- Pinterest tag ID `2612814696497`, managed through GTM `GTM-THFKC347`. Do not add duplicate inline Pinterest base/event snippets.
- `Pinterest | Navera | PageVisit`: All Pages; initializes the tag and tracks `pagevisit`.
- `Pinterest | Navera | Lead`: tracks `lead`, with `lead_type` set to `Navera at Mayfield Village`.
- Trigger `Navera | Saved registration`: exact custom event `generate_lead`, and Page Hostname matches `^(www\.)?naveramayfieldvillage\.com$`.
- `generate_lead_test`, failed submissions, page loads and direct/reloaded pages do not match the Lead trigger. Keep the existing accepted-save gate in the form.
- Older tag `2612683305402` is paused in this Navera container to prevent conflicting initialization. This does not pause tags in other containers.
- No static example event IDs, invented purchase values, email placeholders or enhanced-match contact data. Pinterest Conversions API is not configured.

The public GTM resource confirms the PageVisit and Lead rules and the older tag's paused state. Pinterest scripts were observed on the public website. A successful real Lead receipt in Pinterest Ads Manager remains a separate verification boundary. Do not create a fake live conversion to make the dashboard appear active. Installation may take up to 24 hours to appear in Ads Manager.

Use this destination for Pinterest launch links:

```text
https://www.naveramayfieldvillage.com/lpppc/?utm_source=pinterest&utm_medium=paid_social&utm_campaign=navera_launch
```

In Pinterest, finish the installation wizard, review Events overview for tag `2612814696497`, and choose Lead as the conversion event when available. Leave checkout/cart and unrelated event examples unused. Google Ads uses its own conversion ID and label, documented above; Pinterest and Google Ads count their respective platform-attributed events.

Pinterest account audit, October 29, 2026: advertiser `549770922608` (Navera profile / Five Oaks Oakville ad-account label) contains active campaign `626760181476`, `Navera Mayfield Village - Leads - Brampton`, objective Consideration. This same advertiser's manual tag-installation screen supplies ID `2612814696497`, matching the live website tag. Do not replace this ID based on an unverified account-mismatch claim. Account ownership does not prove event receipt or campaign attribution.


## Canonical domain and sitemap

The preferred public origin is `https://www.naveramayfieldvillage.com`. Keep the sitemap, robots sitemap directive, canonical links, Open Graph URLs/images and WebPage JSON-LD aligned with that origin. The sitemap includes only the homepage and privacy page. `/lpppc/` is a duplicate campaign landing page whose canonical points to the homepage; it is intentionally omitted from the sitemap.

`lastmod` describes the actual page modification date. Do not automatically change every date on each deployment. A browser's XML "no style information" message is normal. A `chrome-extension://` script visible in its document tree is not part of the server sitemap; check raw HTTP content before editing XML to remove browser-injected elements.


## Favicon

All three public HTML pages use `/favicon.png?v=20261029`, a local copy of the 112×112 PNG favicon declared by `https://digreenhomes.com/navera--lp`. Original asset: `https://ss3.nyc3.digitaloceanspaces.com/bh-prod/6414bb89310def21c386e246/Website%20Content/Website_Content_Favicon_Dark.png`. Use a new version query when changing the favicon so returning browsers can refresh it.


## SEO metadata and structured data

The homepage, campaign landing page and privacy page include page-specific titles/descriptions, canonical links, index/follow directives, complete Open Graph/Twitter cards, and JSON-LD for Team Arora, this website, the page and its image. Project pages also identify the actual Navera project and broad Brampton location. `/lpppc/` remains canonicalized to the homepage. See `research/seo-tags-2026-10-29.md` for the keyword/intent map, source facts, schema scope and verification boundaries. Keep publisher identity as Team Arora and preserve tracking and verification tags when editing metadata.
