/**
 * NPURE SO — private read-only Google Sheets bridge.
 * Reads A (date), C (product), E (quantity) from INPUT SELL IN / INPUT SELL OUT.
 * All preview and commit actions remain inside NPURE SO.
 */
const NPURE_SPREADSHEET_ID = '1PHX1EfY-Gs3Te7E9IPK79mwC9QQ2Rn3aRm0AFmylaeo';
const NPURE_SHEETS = { sell_in: 'INPUT SELL IN', sell_out: 'INPUT SELL OUT' };

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expected = PropertiesService.getScriptProperties().getProperty('NPURE_BRIDGE_TOKEN') || '';
    const supplied = String(payload.token || '');
    if (!expected || !supplied || expected !== supplied) return json_({ success: false, error: 'Unauthorized bridge request' });
    if (payload.action !== 'read' || !NPURE_SHEETS[payload.import_type]) return json_({ success: false, error: 'Invalid request' });

    const targetDate = String(payload.transaction_date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return json_({ success: false, error: 'Invalid transaction date: ' + targetDate });

    const spreadsheet = SpreadsheetApp.openById(NPURE_SPREADSHEET_ID);
    const sheetName = NPURE_SHEETS[payload.import_type];
    const sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) return json_({ success: false, error: 'Tab ' + sheetName + ' tidak ditemukan' });

    const lastRow = sheet.getLastRow();
    if (lastRow < 4) return json_({ success: true, items: [] });
    const values = sheet.getRange(4, 1, lastRow - 3, 5).getValues();
    const timezone = spreadsheet.getSpreadsheetTimeZone() || 'Asia/Jakarta';
    const items = [];

    values.forEach(function(row, index) {
      const rawDate = row[0];
      const productName = String(row[2] || '').replace(/\u00a0/g, ' ').trim();
      const rawQty = row[4];
      if (!rawDate && !productName && (rawQty === '' || rawQty === null)) return;

      const rowDate = normalizeSheetDate_(rawDate, timezone, index + 4);
      if (rowDate !== targetDate) return;
      if (!productName) throw new Error('Nama produk kosong pada row ' + (index + 4));
      const quantity = Number(rawQty);
      if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Quantity harus bilangan bulat positif pada row ' + (index + 4));
      items.push({ source_row_number: index + 4, product_name: productName, quantity: quantity });
    });

    return json_({ success: true, sheet: sheetName, transaction_date: targetDate, items: items });
  } catch (error) {
    return json_({ success: false, error: error && error.message ? error.message : String(error) });
  }
}

function normalizeSheetDate_(value, timezone, rowNumber) {
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, timezone, 'yyyy-MM-dd');
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const match = text.match(/^(\d{1,2})\s+([A-Za-zÀ-ÿ]+)\s+(\d{4})$/);
    if (match) {
      const months = { jan: '01', januari: '01', feb: '02', februari: '02', mar: '03', maret: '03', apr: '04', april: '04', mei: '05', may: '05', jun: '06', juni: '06', jul: '07', juli: '07', agu: '08', agt: '08', agustus: '08', sep: '09', september: '09', okt: '10', oktober: '10', nov: '11', november: '11', des: '12', desember: '12' };
      const month = months[match[2].toLowerCase()];
      if (month) return match[3] + '-' + month + '-' + match[1].padStart(2, '0');
    }
  }
  throw new Error('Format tanggal tidak dikenali pada row ' + rowNumber + ': ' + String(value));
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
