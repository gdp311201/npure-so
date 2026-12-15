/**
 * NPURE SO — Google Sheets import
 * Reads only date (A), product name (C), quantity (E) from the two INPUT tabs.
 * Configure Script Properties:
 *   NPURE_API_URL = https://npure-so.vercel.app
 *   NPURE_IMPORT_TOKEN = same secret as Vercel NPURE_SHEET_IMPORT_TOKEN
 * Actor identity is selected in a prompt each time you run an import.
 */

const NPURE_SPREADSHEET_ID = '1PHX1EfY-Gs3Te7E9IPK79mwC9QQ2Rn3aRm0AFmylaeo';

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('NPURE SO')
    .addItem('Import Sell In', 'importSellIn')
    .addItem('Import Sell Out', 'importSellOut')
    .addToUi();
}

function importSellIn() { runNpureImport_('sell_in'); }
function importSellOut() { runNpureImport_('sell_out'); }

function runNpureImport_(importType) {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const apiUrl = (props.getProperty('NPURE_API_URL') || '').replace(/\/$/, '');
  const token = props.getProperty('NPURE_IMPORT_TOKEN') || '';
  if (!apiUrl || !token) {
    ui.alert('Konfigurasi belum lengkap. Isi NPURE_API_URL dan NPURE_IMPORT_TOKEN di Apps Script → Project Settings → Script Properties.');
    return;
  }

  const identity = ui.prompt('Akun pencatat import', 'Masukkan email akun NPURE SO:\\ngrowspheredigpro@gmail.com atau elsakristya19@gmail.com', ui.ButtonSet.OK_CANCEL);
  if (identity.getSelectedButton() !== ui.Button.OK) return;
  const actorEmail = identity.getResponseText().trim().toLowerCase();
  if (!['growspheredigpro@gmail.com', 'elsakristya19@gmail.com'].includes(actorEmail)) {
    ui.alert('Email akun tidak dikenali. Import dibatalkan.');
    return;
  }

  const sheetName = importType === 'sell_in' ? 'INPUT SELL IN' : 'INPUT SELL OUT';
  const sheet = SpreadsheetApp.getActive().getSheetByName(sheetName);
  if (!sheet) throw new Error('Tab ' + sheetName + ' tidak ditemukan.');

  const selectedDate = sheet.getRange('C2').getValue();
  if (!(selectedDate instanceof Date) || isNaN(selectedDate.getTime())) {
    ui.alert('Tanggal di C2 pada tab ' + sheetName + ' belum valid.');
    return;
  }

  const lastRow = sheet.getLastRow();
  if (lastRow < 4) {
    ui.alert('Tidak ada data mulai row 4.');
    return;
  }

  // Read A:E only. B and D are separator columns and are ignored.
  const values = sheet.getRange(4, 1, lastRow - 3, 5).getValues();
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone() || 'Asia/Jakarta';
  const targetDate = Utilities.formatDate(selectedDate, tz, 'yyyy-MM-dd');
  const items = [];

  values.forEach((row, index) => {
    const rawDate = row[0];       // A: transaction date
    const productName = String(row[2] || '').trim(); // C: product name
    const rawQty = row[4];        // E: quantity
    if (!rawDate && !productName && (rawQty === '' || rawQty === null)) return;

    if (!(rawDate instanceof Date) || isNaN(rawDate.getTime())) {
      throw new Error('Tanggal tidak valid pada row ' + (index + 4));
    }
    const rowDate = Utilities.formatDate(rawDate, tz, 'yyyy-MM-dd');
    if (rowDate !== targetDate) return;
    if (!productName) throw new Error('Nama produk kosong pada row ' + (index + 4));

    const qty = Number(rawQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      throw new Error('Quantity harus bilangan bulat positif pada row ' + (index + 4));
    }

    items.push({
      source_row_number: index + 4,
      product_name: productName,
      quantity: qty
    });
  });

  if (!items.length) {
    ui.alert('Tidak ada baris untuk tanggal ' + targetDate + ' di tab ' + sheetName + '.');
    return;
  }

  const canonical = JSON.stringify(items);
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, canonical, Utilities.Charset.UTF_8);
  const sourceHash = digest.map(function(b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');

  const preview = callNpureApi_(apiUrl, token, {
    action: 'preview',
    actor_email: actorEmail,
    spreadsheet_id: NPURE_SPREADSHEET_ID,
    source_sheet: sheetName,
    import_type: importType,
    transaction_date: targetDate,
    source_hash: sourceHash,
    items: items
  });

  const result = preview.result || {};
  if (result.status === 'completed' || result.status === 'processing') {
    ui.alert('Batch sudah pernah diproses. Tidak ada transaksi baru yang dibuat.\nStatus: ' + result.status);
    return;
  }
  if (result.status === 'reconciliation_required') {
    ui.alert('Import dihentikan: data Sheet berubah setelah batch diproses. Perlu rekonsiliasi manual.');
    return;
  }

  const summary = [
    'Preview import ' + (importType === 'sell_in' ? 'SELL IN' : 'SELL OUT'),
    'Tanggal: ' + targetDate,
    'Akun pencatat: ' + actorEmail,
    'Baris sumber: ' + result.total_rows,
    'Produk cocok: ' + result.mapped_rows,
    'Dikecualikan: ' + result.excluded_rows,
    'Error: ' + result.error_rows,
    '',
    'Lanjutkan commit ke NPURE SO?'
  ].join('\n');

  if (Number(result.error_rows) > 0) {
    ui.alert(summary + '\n\nImport belum bisa dilakukan karena masih ada error. Periksa nama produk di NPURE SO.');
    return;
  }

  const choice = ui.alert('Konfirmasi Import', summary, ui.ButtonSet.YES_NO);
  if (choice !== ui.Button.YES) {
    ui.alert('Preview tersimpan. Belum ada transaksi yang dibuat.');
    return;
  }

  const committed = callNpureApi_(apiUrl, token, {
    action: 'commit',
    actor_email: actorEmail,
    batch_id: result.batch_id
  });

  const done = committed.result || {};
  ui.alert(
    'Import selesai.\n' +
    'Tipe: ' + importType.toUpperCase() + '\n' +
    'Tanggal: ' + targetDate + '\n' +
    'Baris diimport: ' + (done.imported_rows || 0) + '\n' +
    'Total quantity: ' + (done.total_qty == null ? '-' : done.total_qty) +
    (done.net_amount == null ? '' : '\nNet Sell Out: ' + done.net_amount)
  );
}

function callNpureApi_(baseUrl, token, payload) {
  const response = UrlFetchApp.fetch(baseUrl + '/api/sheet-import', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-npure-import-token': token },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  let body;
  try {
    body = JSON.parse(response.getContentText());
  } catch (e) {
    throw new Error('Respons API tidak valid (HTTP ' + status + ').');
  }
  if (status < 200 || status >= 300 || !body.success) {
    throw new Error(body.error || 'Import API gagal (HTTP ' + status + ').');
  }
  return body;
}
