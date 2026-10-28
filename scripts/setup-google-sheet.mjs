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
const current = await google(`/values/${encodeURIComponent(`'${tab.replaceAll("'", "''")}'`)}`);
const existingHeaders = current.values?.[0] || [];
if (existingHeaders.length > LEAD_HEADERS.length || existingHeaders.some((value, i) => value !== LEAD_HEADERS[i])) throw new Error('Existing headers differ; refusing to overwrite sheet content.');
if (!existingHeaders.length && current.values?.length) throw new Error('Tab contains rows without a valid header; refusing to overwrite it.');
if (existingHeaders.length === LEAD_HEADERS.length) {
  console.log('Existing lead headers match; all sheet contents preserved.'); process.exit(0);
}
const sheetId = sheet.properties.sheetId;
if (sheet.properties.gridProperties.columnCount < LEAD_HEADERS.length) {
  await google(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [{ updateSheetProperties: { properties: { sheetId, gridProperties: { columnCount: LEAD_HEADERS.length } }, fields: 'gridProperties.columnCount' } }] }) });
}
// Append missing headers only. Existing columns and all lead rows remain intact.
const columnName = index => { let name = ''; for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name; return name; };
const headerRange = `${columnName(existingHeaders.length)}1:${columnName(LEAD_HEADERS.length - 1)}1`;
await google(`/values/${encodeURIComponent(sheetRange(tab, headerRange))}?valueInputOption=RAW`, { method: 'PUT', body: JSON.stringify({ values: [LEAD_HEADERS.slice(existingHeaders.length)] }) });
await google(':batchUpdate', { method: 'POST', body: JSON.stringify({ requests: [
  { updateSheetProperties: { properties: { sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
  { repeatCell: { range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: LEAD_HEADERS.length }, cell: { userEnteredFormat: { backgroundColor: { red: 0.12, green: 0.22, blue: 0.15 }, textFormat: { bold: true, foregroundColor: { red: 1, green: 1, blue: 1 } }, wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: LEAD_HEADERS.length }, properties: { pixelSize: 170 }, fields: 'pixelSize' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 42 }, fields: 'pixelSize' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 4, endIndex: 5 }, properties: { pixelSize: 260 }, fields: 'pixelSize' } },
  { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1 }, properties: { pixelSize: 230 }, fields: 'pixelSize' } },
  { setBasicFilter: { filter: { range: { sheetId, startRowIndex: 0, endRowIndex: sheet.properties.gridProperties.rowCount, startColumnIndex: 0, endColumnIndex: LEAD_HEADERS.length } } } },
] }) });
console.log(`Configured ${tab} with ${LEAD_HEADERS.length} lead columns; preserved all existing records.`);
