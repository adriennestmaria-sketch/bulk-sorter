// Paste this into your Google Sheet: Extensions > Apps Script.
// Change TOKEN to any password-like word, and put the same word in config.json.
const TOKEN = 'change-me';
const HEADERS = ['Scanned at', 'Status', 'Card', 'Set', 'Number', 'Rarity', 'Variant',
                 'Price (USD)', 'Reverse holo price (USD)', 'TCGplayer', 'eBay sold listings',
                 'Card ID', 'Scan ID'];
const STATUS_COL = HEADERS.indexOf('Status');
const SCAN_ID_COL = HEADERS.indexOf('Scan ID') + 1;
const COLORS = { 'Keep': '#d9f2d9', 'Check': '#fff2b3', 'No price': '#fff2b3' };

function tab(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sheet;
}

function addRows(sheet, rows) {
  if (!rows.length) return;
  const start = sheet.getLastRow() + 1;
  sheet.getRange(start, 1, rows.length, HEADERS.length).setValues(rows);
  const colors = rows.map(r => {
    const c = COLORS[String(r[STATUS_COL]).split(' (')[0]] || null;
    return HEADERS.map(() => c);
  });
  sheet.getRange(start, 1, rows.length, HEADERS.length).setBackgrounds(colors);
}

function removeIds(sheet, ids) {
  const last = sheet.getLastRow();
  if (last < 2) return;
  const start = Math.max(2, last - 500);
  const values = sheet.getRange(start, SCAN_ID_COL, last - start + 1, 1).getValues();
  for (let i = values.length - 1; i >= 0; i--) {
    if (ids.indexOf(String(values[i][0])) !== -1) sheet.deleteRow(start + i);
  }
}

function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  if (data.token !== TOKEN) return reply({ ok: false, error: 'wrong token' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const all = tab('All Scans');
    const keepers = tab('Keepers');
    if (data.action === 'append') {
      const rows = data.rows.map(r => r.slice(0, HEADERS.length));
      addRows(all, rows);
      addRows(keepers, rows.filter(r => String(r[STATUS_COL]).indexOf('Keep') === 0));
    } else if (data.action === 'remove') {
      const ids = data.scanIds.map(String);
      removeIds(all, ids);
      removeIds(keepers, ids);
    }
  } finally {
    lock.releaseLock();
  }
  return reply({ ok: true });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
