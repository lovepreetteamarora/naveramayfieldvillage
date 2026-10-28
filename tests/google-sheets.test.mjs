import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportPKCS8, jwtVerify } from 'jose';
import { getSheetsToken, LEAD_HEADERS, sheetRange } from '../lib/google-sheets.js';
import { register } from '../lib/registration.js';
import { captureAttribution } from '../site/attribution.js';

const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
const credentialJson = JSON.stringify({ type: 'service_account', client_email: 'test@example.iam.gserviceaccount.com', private_key: await exportPKCS8(privateKey) });
const env = { GOOGLE_SHEETS_ID: 'test-sheet', GOOGLE_SHEETS_TAB: "Navera's Leads", GOOGLE_SERVICE_ACCOUNT_JSON: credentialJson, LEAD_IP_SALT: 'test-only-salt' };
const valid = { firstName: '=HYPERLINK("https://example.com")', lastName: 'Test', email: 'sheet-test@example.com', phone: '+14165550123', isRealtor: 'no', workingWithRealtor: 'No', interest: 'First Time Home Buyer', heardAbout: 'Website', consent: true, smsConsent: false, pageUrl: 'https://www.naveramayfieldvillage.com/?utm_source=qa&utm_medium=test&utm_campaign=integration&gclid=private' };
let ip = 10;
const request = (body) => new Request('https://www.naveramayfieldvillage.com/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://www.naveramayfieldvillage.com', 'cf-connecting-ip': `192.0.2.${ip++}` }, body: JSON.stringify(body) });

test('signs the Sheets assertion correctly, rejects failed authentication, and caches valid tokens', async () => {
  await assert.rejects(getSheetsToken(credentialJson, async () => new Response(null, { status: 401 })), /authentication failed/);
  let calls = 0;
  const mock = async (url, options) => {
    calls++;
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    const { payload } = await jwtVerify(options.body.get('assertion'), publicKey, { issuer: 'test@example.iam.gserviceaccount.com', audience: url });
    assert.equal(payload.scope, 'https://www.googleapis.com/auth/spreadsheets');
    return Response.json({ access_token: 'test-access-token', expires_in: 3600 });
  };
  assert.equal(await getSheetsToken(credentialJson, mock), 'test-access-token');
  assert.equal(await getSheetsToken(credentialJson, mock), 'test-access-token');
  assert.equal(calls, 1);
});

test('registration appends one RAW row and confirms only a verified Google save', async () => {
  let calls = 0;
  const response = await register(request(valid), env, async (url, options) => {
    calls++;
    const target = new URL(url);
    assert.equal(target.origin, 'https://sheets.googleapis.com');
    assert.equal(target.searchParams.get('valueInputOption'), 'RAW');
    assert.equal(target.searchParams.get('insertDataOption'), 'INSERT_ROWS');
    assert.ok(decodeURIComponent(target.pathname).includes("'Navera''s Leads'!A:AM:append"));
    assert.equal(options.headers.Authorization, 'Bearer test-access-token');
    const { values } = JSON.parse(options.body);
    assert.equal(values.length, 1);
    assert.equal(values[0].length, LEAD_HEADERS.length);
    assert.equal(values[0][2], valid.firstName);
    assert.equal(values[0][5], valid.phone);
    assert.equal(values[0][10], true);
    assert.equal(values[0][11], false);
    assert.equal(values[0][13], 'qa');
    assert.equal(values[0][16], 'https://www.naveramayfieldvillage.com/');
    assert.equal(values[0][17], 'New');
    assert.match(values[0][19], /^[a-f0-9-]{36}$/);
    assert.match(values[0][21], /^[a-f0-9]{32}$/);
    assert.equal(values[0][23], 'qa');
    assert.equal(values[0][24], 'Unclassified');
    assert.equal(values[0][25], 'UTM parameters');
    assert.ok(!JSON.stringify(values).includes('gclid'));
    return Response.json({ updates: { updatedRows: 1, updatedRange: "'Navera''s Leads'!A2:W2" } });
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { leadAccepted: true, message: 'Thank you. Team Arora has received your Navera enquiry and will follow up with you.' });
  assert.equal(calls, 1);
});

test('Google rejection, incomplete save confirmation, and network errors never return accepted', async () => {
  for (const mock of [
    async () => new Response(null, { status: 403 }),
    async () => Response.json({ updates: { updatedRows: 0 } }),
    async () => { throw new Error('offline'); },
  ]) {
    const response = await register(request(valid), env, mock);
    assert.equal(response.status, 503);
    assert.notEqual((await response.json()).leadAccepted, true);
  }
});

test('first/last source survives an untagged submission page and maps to the correct sheet columns', async () => {
  const data = new Map();
  const storage = { getItem: k => data.get(k), setItem: (k, v) => data.set(k, v) };
  const origin = 'https://www.naveramayfieldvillage.com';
  captureAttribution({ pageUrl: origin + '/?utm_source=facebook&utm_medium=paid_social&utm_campaign=first', storage });
  captureAttribution({ pageUrl: origin + '/?utm_source=pinterest&utm_medium=paid_social&utm_campaign=latest&utm_content=pin1&utm_term=homes', storage });
  const attribution = captureAttribution({ pageUrl: origin + '/lpppc/', referrer: origin, storage });
  const response = await register(request({ ...valid, firstName: 'TEST', pageUrl: origin + '/lpppc/', attribution }), env, async (url, options) => {
    const row = JSON.parse(options.body).values[0];
    assert.equal(row[13], 'pinterest');
    assert.equal(row[15], 'latest');
    assert.equal(row[16], origin + '/lpppc/');
    assert.equal(row[17], 'Test');
    assert.equal(row[23], 'Pinterest Ads');
    assert.equal(row[24], 'Paid Social');
    assert.equal(row[26], origin + '/');
    assert.equal(row[28], 'pin1');
    assert.equal(row[29], 'homes');
    assert.equal(row[30], 'Facebook Ads');
    assert.equal(row[32], 'facebook');
    assert.equal(row[34], 'first');
    return Response.json({ updates: { updatedRows: 1, updatedRange: 'Sheet1!A4:AM4' } });
  });
  assert.equal((await response.json()).leadAccepted, true);
});

test('partially configured Sheets never falls back to another store', async () => {
  const response = await register(request(valid), { ...env, GOOGLE_SERVICE_ACCOUNT_JSON: '', LEAD_API_URL: 'https://example.com', LEAD_API_TOKEN: 'test' }, () => { throw new Error('must not call'); });
  assert.equal(response.status, 503);
  assert.equal(sheetRange('Sheet1', 'A1:W1'), "'Sheet1'!A1:W1");
});
