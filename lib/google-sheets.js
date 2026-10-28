import { importPKCS8, SignJWT } from 'jose';
import { classifyTouch } from '../site/attribution.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
let cachedToken;

export const LEAD_HEADERS = [
  'Submitted At (UTC)', 'Project', 'First Name', 'Last Name', 'Email', 'Phone',
  'Is Realtor', 'Working With Realtor', 'Home Interest', 'Heard About',
  'Email Consent', 'SMS Consent', 'Consent Version', 'Campaign Source',
  'Campaign Medium', 'Campaign Name', 'Page URL', 'Status', 'Notes',
  'Lead ID', 'Domain', 'IP Hash', 'User Agent',
  'Lead Source', 'Lead Channel', 'Attribution Evidence', 'Landing Page', 'Referrer',
  'Campaign Content', 'Campaign Term', 'First Source', 'First Channel',
  'First Campaign Source', 'First Campaign Medium', 'First Campaign Name',
  'First Landing Page', 'First Referrer', 'First Seen At (UTC)', 'Last Seen At (UTC)',
];

export const sheetRange = (tab, cells = 'A:AM') => `'${tab.replaceAll("'", "''")}'!${cells}`;

// Only the server receives this credential. Use jose for standards-based JWT signing
// so the same module works in Vercel Node functions and the original Worker build.
export async function getSheetsToken(credentialJson, fetchGoogle = fetch, signal = AbortSignal.timeout(10000)) {
  if (cachedToken?.credentials === credentialJson && cachedToken.until > Date.now()) return cachedToken.token;
  const credentials = JSON.parse(credentialJson);
  if (credentials.type !== 'service_account' || !credentials.client_email || !credentials.private_key) {
    throw new Error('Invalid Google Sheets service account configuration.');
  }
  const key = await importPKCS8(credentials.private_key, 'RS256');
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(credentials.client_email)
    .setAudience(TOKEN_URL)
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(key);
  const response = await fetchGoogle(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal,
  });
  if (!response.ok) throw new Error(`Google authentication failed (${response.status}).`);
  const result = await response.json();
  if (!result.access_token || !(result.expires_in > 60)) throw new Error('Google did not return a valid access token.');
  cachedToken = { credentials: credentialJson, token: result.access_token, until: Date.now() + (result.expires_in - 60) * 1000 };
  return result.access_token;
}

export function leadValues(row) {
  const d = row.details;
  const first = d.attribution?.firstTouch || {};
  const last = d.attribution?.lastTouch || {};
  const firstSource = classifyTouch(first), lastSource = classifyTouch(last);
  return [
    new Date().toISOString(), row.project, d.firstName, d.lastName, row.email, row.phone,
    d.isRealtor, d.workingWithRealtor, d.interest, d.heardAbout,
    d.consent, d.smsConsent, d.consentVersion, row.utm_source || '',
    row.utm_medium || '', row.utm_campaign || '', row.referer || '', d.firstName === 'TEST' ? 'Test' : 'New', '',
    crypto.randomUUID(), row.domain, row.ip_hash, row.user_agent || '',
    lastSource.source, lastSource.channel, lastSource.evidence, last.landingPage || '', last.referrer || '',
    last.utm_content || '', last.utm_term || '', firstSource.source, firstSource.channel,
    first.utm_source || '', first.utm_medium || '', first.utm_campaign || '',
    first.landingPage || '', first.referrer || '', first.capturedAt || '', last.capturedAt || '',
  ];
}

export async function saveLeadToSheet(row, env, fetchGoogle = fetch) {
  const signal = AbortSignal.timeout(10000);
  const token = await getSheetsToken(env.GOOGLE_SERVICE_ACCOUNT_JSON, fetchGoogle, signal);
  const range = sheetRange(env.GOOGLE_SHEETS_TAB);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(env.GOOGLE_SHEETS_ID)}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
  const response = await fetchGoogle(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    // RAW preserves phone numbers and prevents visitor text becoming a formula.
    body: JSON.stringify({ majorDimension: 'ROWS', values: [leadValues(row)] }),
    signal,
  });
  if (!response.ok) throw new Error(`Google Sheets save failed (${response.status}).`);
  const result = await response.json();
  if (result.updates?.updatedRows !== 1 || !result.updates.updatedRange) {
    throw new Error('Google Sheets did not confirm the lead row was saved.');
  }
  return result.updates.updatedRange;
}
