/**
 * NPURE SO — private read-only Google Sheets bridge.
 *
 * Deploy as a Web App:
 *   Execute as: Me
 *   Who has access: Anyone
 *
 * Set Script Properties:
 *   NPURE_BRIDGE_TOKEN = same random secret as Vercel NPURE_SHEET_BRIDGE_TOKEN
 *
 * This endpoint only reads columns A (date), C (product), E (quantity)
 * from INPUT SELL IN / INPUT SELL OUT. It does not write to the spreadsheet.
 * All import preview/confirmation/commit happens inside NPURE SO.
 */

const NPURE_SPREADSHEET_ID = '1PHX1EfY-Gs3Te7E9IPK79mwC9QQ2Rn3aRm0AFmylaeo';
const NPURE_SHEETS = {
  sell_in: 'INPUT SELL IN',
  sell_out: 'INPUT SELL OUT'
};

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expected = PropertiesService.getScriptProperties().getProperty('NPURE_BRIDGE_TOKEN') || '';
    const supplied = String(payload.token || '');
    if (!expected || !supplied || expected !== supplied) {
      return json_({ success: false, error: 'Unauthorized bridge request' });
    }
    if (payload.action !== 'read' || !NPURE_SHEETS[payload.import_type]) {
      return json_({ success: false, error: 'Invalid request' });
    }
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(payload.transaction_date || ''))) {
      return json_({ success: false, error: 'Invalid transaction date' });
    }

    const spreadsheet = SpreadsheetApp.openById(NPURE_SPREADSHEET_ID);
    const sheetName = NPURE_SHEETS[payload.import_type];
    const sheet = spreadsheet.getSheetByName(sheetName);
    if (!sheet) return json_({ success: false, error: 'Tab ' + sheetName + ' tidak ditemukan' });

    const lastRow = sheet.getLastRow();
    if (lastRow < 4) return json_({ success: true, items: [] });

    // Read A:E only; B and D are separators and ignored.
    const values = sheet.getRange(4, 1, lastRow - 3, 5).getValues();
    const timezone = spreadsheet.getSpreadsheetTimeZone() || 'Asia/Jakarta';
    const targetDate = String(payload.transaction_date);
    const items = [];

    values.forEach(function(row, index) {
      const rawDate = row[0];
      const productName = String(row[2] || '').replace(/\\u00a0/g, ' ').trim();
      const rawQty = row[4];
      if (!rawDate && !productName && (rawQty === '' || rawQty === null)) return;
      if (!(rawDate instanceof Date) || isNaN(rawDate.getTime())) {
        throw new Error('Tanggal tidak valid pada row ' + (index + 4));
      }
      const rowDate = Utilities.formatDate(rawDate, timezone, 'yyyy-MM-dd');
      if (rowDate !== targetDate) return;
      if (!productName) throw new Error('Nama produk kosong pada row ' + (index + 4));
      const quantity = Number(rawQty);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new Error('Quantity harus bilangan bulat positif pada row ' + (index + 4));
      }
      items.push({
        source_row_number: index + 4,
        product_name: productName,
        quantity: quantity
      });
    });

    return json_({ success: true, sheet: sheetName, transaction_date: targetDate, items: items });
  } catch (error) {
    return json_({ success: false, error: error && error.message ? error.message : String(error) });
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
