import { getSheetsToken, LEAD_HEADERS, sheetRange } from '../lib/google-sheets.js';

const id = process.env.GOOGLE_SHEETS_ID;
const tab = process.env.GOOGLE_SHEETS_TAB;
if (!id || !tab || !process.env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Error('Google Sheets environment variables are required.');
const token = await getSheetsToken(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`;
async function google(path, options = {}) {
  const response = await fetch(base + path, { ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Google Sheets setup failed (${response.status}).`);
  return response.json();
}
const metadata = await google('?fields=sheets(properties)');
const sheet = metadata.sheets.find(s => s.properties.title === tab);
if (!sheet) throw new Error('Configured tab does not exist.');
const current = await google(`/values/${encodeURIComponent(sheetRange(tab, 'A:Z'))}`);
if (current.values?.length) {
  if (JSON.stringify(current.values[0]) !== JSON.stringify(LEAD_HEADERS)) throw new Error('Tab contains existing content; refusing to overwrite it.');
  console.log('Existing lead headers match; all sheet contents preserved.');
  process.exit(0);
}
await google(`/values/${encodeURIComponent(sheetRange(tab, 'A1:W1'))}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [LEAD_HEADERS] }) });
const sheetId = sheet.properties.sheetId;
await google(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
  { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
  { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: LEAD_HEADERS.length }, cell: { userEnteredFormat: { backgroundColor: { red: 0.12, green: 0.22, blue: 0.15 }, textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } }, wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: LEAD_HEADERS.length }, properties: { pixelSize: 170 }, fields: 'pixelSize' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 42 }, fields: 'pixelSize' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 4, endIndex: 5 }, properties: { pixelSize: 260 }, fields: 'pixelSize' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 230 }, fields: 'pixelSize' } },
  { setBasicFilter: { filter: { range: { sheetId, startRowIndex: 0, endRowIndex: sheet.properties.gridProperties.rowCount, startColumnIndex: 0, endColumnIndex: LEAD_HEADERS.length } } } },
] }) });
console.log(`Initialized ${tab} with ${LEAD_HEADERS.length} lead columns, frozen headers and filters.`);
