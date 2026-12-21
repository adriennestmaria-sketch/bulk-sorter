// Bulk Sorter: paste this into your Google Sheet (Extensions > Apps Script).
// Change TOKEN to any made-up password, and type the same password into the app's Settings.
const TOKEN = 'change-me';

const HEADERS = ['Scanned at', 'Group', 'Card', 'Set', 'Number', 'Rarity', 'Variant',
                 'Price (USD)', 'Reverse holo price (USD)', 'TCGplayer', 'eBay sold listings',
                 'Card ID', 'Scan ID', 'Cute'];
const SET_HEADERS = ['Set', 'Cards owned', 'Cards in set', '% complete', 'Missing (count, incl. secret rares)',
                     'Missing card numbers', 'Combined value (USD)', 'Bundle candidate'];
const GROUP_COL = HEADERS.indexOf('Group');
const SCAN_ID_COL = HEADERS.indexOf('Scan ID') + 1;
// Rows of these groups also get their own tab.
const GROUP_TABS = { 'Single': 'Singles', 'Inventory': 'Inventory' };
const CUTE_COL = HEADERS.indexOf('Cute');
const COLORS = { 'Single': '#d9f2d9', 'Inventory': '#dbe9ff', 'Set bundle': '#efdcf7',
                 'Check': '#fff2b3', 'No price': '#fff2b3' };

function tab(name, headers) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

const groupOf = row => String(row[GROUP_COL]).split(' (')[0];

function addRows(sheet, rows) {
  if (!rows.length) return;
  const start = sheet.getLastRow() + 1;
  const range = sheet.getRange(start, 1, rows.length, HEADERS.length);
  range.setValues(rows);
  range.setBackgrounds(rows.map(r => HEADERS.map(() => COLORS[groupOf(r)] || null)));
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

function writeSets(rows) {
  const sheet = tab('Sets', SET_HEADERS);
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, SET_HEADERS.length).clearContent().setBackground(null);
  if (!rows.length) return;
  const range = sheet.getRange(2, 1, rows.length, SET_HEADERS.length);
  range.setValues(rows);
  range.setBackgrounds(rows.map(r => SET_HEADERS.map(() => r[7] === 'Yes' ? '#efdcf7' : null)));
}

function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  if (data.token !== TOKEN) return reply({ ok: false, error: 'wrong token' });

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (data.action === 'append') {
      const rows = data.rows.map(r => r.slice(0, HEADERS.length));
      addRows(tab('All Scans', HEADERS), rows);
      for (const group in GROUP_TABS) {
        addRows(tab(GROUP_TABS[group], HEADERS), rows.filter(r => groupOf(r) === group));
      }
      addRows(tab('Cute', HEADERS), rows.filter(r => r[CUTE_COL] === 'Yes'));
    } else if (data.action === 'remove') {
      const ids = data.scanIds.map(String);
      removeIds(tab('All Scans', HEADERS), ids);
      for (const group in GROUP_TABS) removeIds(tab(GROUP_TABS[group], HEADERS), ids);
      removeIds(tab('Cute', HEADERS), ids);
    } else if (data.action === 'sets') {
      writeSets(data.rows);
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
