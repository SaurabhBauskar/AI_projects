/**
 * Personal Finance Tracker — Google Apps Script backend
 * Receives entries from Android (MacroDroid HTTP POST) and writes them to the sheet.
 *
 * Setup: paste into Extensions > Apps Script of your Google Sheet,
 *        change SECRET, run setup() once, then Deploy > New deployment > Web app.
 */

// ---- CONFIG -------------------------------------------------------------
const SECRET = 'CHANGE-ME-to-a-long-random-string'; // same value goes in MacroDroid
const CODE_VERSION = '2026-12-27a';                  // shown in replies, so you can tell which code is live
const TZ = Session.getScriptTimeZone();             // set to Asia/Kolkata in Project Settings
const TX_SHEET = 'Transactions';
const TYPES = ['Expense', 'Income', 'Investment', 'Redemption', 'Transfer'];

const HEADERS = ['Timestamp', 'Date', 'Month', 'Type', 'Category', 'Amount',
                 'Account', 'Remarks', 'Asset', 'Units', 'Price', 'Device', 'ID'];

const CATEGORIES = {
  Expense:    ['Food & Dining', 'Groceries', 'Transportation', 'Shopping', 'Rent & Bills',
               'Health & Medical', 'Entertainment', 'Recharge & Subscriptions', 'Travel',
               'Education', 'Gifts', 'Other'],
  Income:     ['Salary', 'Bonus', 'Freelance', 'Interest', 'Dividend', 'Rent Received',
               'Refund', 'Other'],
  Investment: ['Mutual Fund', 'Stocks', 'ETF', 'PPF', 'EPF/VPF', 'NPS', 'FD/RD', 'Gold',
               'Crypto', 'Other'],
};
const ACCOUNTS = ['UPI', 'Cash', 'Credit Card', 'Debit Card', 'Bank Transfer', 'Other'];

// ---- WEB APP ------------------------------------------------------------

/** POST with a JSON body (works from clients that re-send POST correctly after Google's redirect). */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const denied = checkToken_(body.token);
    if (denied) return json_(denied);
    return json_(addEntry_(body));
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), version: CODE_VERSION });
  }
}

/**
 * GET: used by the phone (MacroDroid), because GET survives Google's redirect.
 *   ?token=...&type=Expense&amount=250&category=Groceries&account=UPI&remarks=...  -> saves an entry
 *   ?token=...                                                                     -> month summary
 */
function doGet(e) {
  const p = (e && e.parameter) || {};
  const denied = checkToken_(p.token);
  if (denied) return json_(denied);
  try {
    if (p.amount !== undefined && p.amount !== '') return json_(addEntry_(p));
    const month = p.month || Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
    return json_({ ok: true, version: CODE_VERSION, month: month, summary: monthSummary_(month) });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), version: CODE_VERSION });
  }
}

/** Validates one entry and appends it to Transactions. Throws on bad input. */
function addEntry_(body) {
  const type = cap_(body.type || 'Expense');
  if (TYPES.indexOf(type) === -1) throw new Error('Unknown type: ' + type);

  const amount = Number(String(body.amount).replace(/[,₹\s]/g, ''));
  if (!isFinite(amount) || amount <= 0) throw new Error('Invalid amount: ' + body.amount);

  const now = new Date();
  const date = body.date ? new Date(body.date) : now;          // optional "yyyy-MM-dd"
  if (isNaN(date)) throw new Error('Invalid date: ' + body.date);
  const id = String(body.id || now.getTime());

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    if (isDuplicate_(sh, id)) return { ok: true, duplicate: true, id: id, message: 'Already saved' };
    sh.appendRow([
      now,
      "'" + Utilities.formatDate(date, TZ, 'yyyy-MM-dd'),   // leading ' keeps it as text
      "'" + Utilities.formatDate(date, TZ, 'yyyy-MM'),      // (Sheets would turn 2026-12 into a date)
      type,
      body.category || 'Other',
      amount,
      body.account || body.paymentMode || '',
      body.remarks || '',
      body.asset || '',
      body.units ? Number(body.units) : '',
      body.price ? Number(body.price) : '',
      body.device || 'Android',
      id,
    ]);
  } finally {
    lock.releaseLock();
  }

  const s = monthSummary_(Utilities.formatDate(date, TZ, 'yyyy-MM'));
  return {
    ok: true, id: id, version: CODE_VERSION,
    message: type + ' ₹' + amount + ' saved. This month: spent ₹' + s.Expense +
             ', earned ₹' + s.Income + ', invested ₹' + s.Investment,
  };
}

/**
 * Run from the editor: prints the exact test link (with your SECRET) in the Execution log.
 * Copy it from the log into a browser, so nothing has to be typed by hand.
 */
function showTestLink() {
  const url = ScriptApp.getService().getUrl();
  if (!url) { Logger.log('Not deployed yet: Deploy > New deployment > Web app first.'); return; }
  Logger.log('Code version in editor: ' + CODE_VERSION);
  Logger.log('SECRET length: ' + SECRET.trim().length +
             (SECRET.indexOf('CHANGE-ME') === 0 ? '  <-- still the placeholder, change it!' : ''));
  Logger.log('Test link (keep it private):\n' + url + '?token=' + encodeURIComponent(SECRET.trim()));
  Logger.log('If the link ends in /dev it tests the editor code; the phone must use the /exec URL ' +
             'from Deploy > Manage deployments.');
}

// ---- ONE-TIME SETUP -----------------------------------------------------

/** Run once from the editor: creates tabs, headers, dropdowns. Safe to re-run. */
function setup() {
  const ss = SpreadsheetApp.getActive();

  const tx = sheet_();
  tx.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
  tx.setFrozenRows(1);
  tx.getRange('B:C').setNumberFormat('@');            // keep Date/Month as text (2026-12), not auto-dates
  tx.getRange('F:F').setNumberFormat('₹#,##0.00');

  // Lists tab drives dropdowns (and you edit categories here, not in code)
  const lists = ss.getSheetByName('Lists') || ss.insertSheet('Lists');
  lists.clear();
  const cols = [['Type'].concat(TYPES), ['Expense'].concat(CATEGORIES.Expense),
                ['Income'].concat(CATEGORIES.Income), ['Investment'].concat(CATEGORIES.Investment),
                ['Account'].concat(ACCOUNTS)];
  cols.forEach(function (c, i) {
    lists.getRange(1, i + 1, c.length, 1).setValues(c.map(function (v) { return [v]; }));
  });
  tx.getRange('D2:D').setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(lists.getRange('A2:A'), true).build());

  if (!ss.getSheetByName('NAV')) ss.insertSheet('NAV');
  if (!ss.getSheetByName('Holdings')) ss.insertSheet('Holdings');
  if (!ss.getSheetByName('Dashboard')) ss.insertSheet('Dashboard');
  buildCharts_();
}

/** Adds the two dashboard charts once (spend by category, monthly trend). */
function buildCharts_() {
  const d = SpreadsheetApp.getActive().getSheetByName('Dashboard');
  if (!d || d.getCharts().length) return;
  d.insertChart(d.newChart().setChartType(Charts.ChartType.PIE)
    .addRange(d.getRange('D3:E20')).setOption('pieHole', 0.5)
    .setOption('title', 'Spend by category (selected month)')
    .setPosition(1, 8, 0, 0).build());
  d.insertChart(d.newChart().setChartType(Charts.ChartType.COLUMN)
    .addRange(d.getRange('A12:F40')).setNumHeaders(1)
    .setOption('title', 'Monthly trend')
    .setPosition(22, 8, 0, 0).build());
}

/**
 * Run once from the editor if totals look wrong or Dashboard numbers were typed over:
 *  - turns Date/Month cells that Sheets converted to dates back into text
 *  - restores the Dashboard formulas (overwrites Dashboard B1, B3:B9, D3 and A12)
 */
function repairSheet() {
  const ss = SpreadsheetApp.getActive();
  const tx = sheet_();
  tx.getRange('B:C').setNumberFormat('@');
  const last = tx.getLastRow();
  if (last >= 2) {
    const rng = tx.getRange(2, 2, last - 1, 2);
    const fixed = rng.getValues().map(function (r) {
      return [r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd') : r[0],
              r[1] instanceof Date ? Utilities.formatDate(r[1], TZ, 'yyyy-MM') : r[1]];
    });
    rng.setValues(fixed);
  }

  const d = ss.getSheetByName('Dashboard') || ss.insertSheet('Dashboard');
  const T = 'Transactions';
  d.getRange('A1:B1').setValues([['Month', '=TEXT(TODAY(),"yyyy-mm")']]);
  const kpis = [
    ['Income', '=SUMIFS(' + T + '!F:F,' + T + '!C:C,B1,' + T + '!D:D,"Income")'],
    ['Expense', '=SUMIFS(' + T + '!F:F,' + T + '!C:C,B1,' + T + '!D:D,"Expense")'],
    ['Invested', '=SUMIFS(' + T + '!F:F,' + T + '!C:C,B1,' + T + '!D:D,"Investment")-SUMIFS(' + T + '!F:F,' + T + '!C:C,B1,' + T + '!D:D,"Redemption")'],
    ['Savings (Income − Expense)', '=B3-B4'],
    ['Savings rate', '=IFERROR(B6/B3,0)'],
    ['Portfolio value (all time)', '=SUM(Holdings!F2:F)'],
    ['Portfolio P&L', '=SUM(Holdings!G2:G)'],
  ];
  d.getRange(3, 1, kpis.length, 2).setValues(kpis);
  d.getRange('B3:B9').setNumberFormat('"₹"#,##0');
  d.getRange('B7').setNumberFormat('0%');
  d.getRange('D2').setValue('Spend by category');
  d.getRange('D3').setFormula('=IFERROR(QUERY(' + T + '!C:F,"select E, sum(F) where C=\'"&B1&"\' and D=\'Expense\' ' +
    'group by E order by sum(F) desc label E \'Category\', sum(F) \'Spent\'",1),"No expenses yet")');
  d.getRange('A11').setValue('Monthly trend (all types)');
  d.getRange('A12').setFormula('=IFERROR(QUERY(' + T + '!C:F,"select C, sum(F) where D is not null and C is not null ' +
    'group by C pivot D order by C",1),"No data yet")');
  buildCharts_();
  SpreadsheetApp.flush();
  Logger.log('Repaired. This month: ' + JSON.stringify(monthSummary_(Utilities.formatDate(new Date(), TZ, 'yyyy-MM'))));
}

// ---- MUTUAL FUND NAV (India, AMFI) --------------------------------------

/**
 * Pulls latest NAVs for all Indian mutual funds into the NAV tab
 * (columns: Scheme Code | Scheme Name | NAV | Date).
 * Add a daily time-driven trigger for this function.
 * NOTE: check the AMFI URL still works before relying on it.
 */
function updateMfNav() {
  const url = 'https://www.amfiindia.com/spages/NAVAll.txt';
  const text = UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText();
  const rows = [['Scheme Code', 'Scheme Name', 'NAV', 'Date']];
  text.split('\n').forEach(function (line) {
    const p = line.split(';');
    // Code;ISIN1;ISIN2;Name;NAV;Date
    if (p.length >= 6 && /^\d+$/.test(p[0].trim()) && !isNaN(parseFloat(p[4]))) {
      rows.push([p[0].trim(), p[3].trim(), parseFloat(p[4]), p[5].trim()]);
    }
  });
  if (rows.length < 2) throw new Error('No NAV rows parsed — AMFI format/URL may have changed');
  const sh = SpreadsheetApp.getActive().getSheetByName('NAV');
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 4).setValues(rows);
}

// ---- MONTHLY EMAIL REPORT (optional) ------------------------------------

/** Add a monthly time-driven trigger (1st of month) to email last month's summary. */
function emailLastMonth() {
  const d = new Date();
  d.setDate(1); d.setMonth(d.getMonth() - 1);
  const month = Utilities.formatDate(d, TZ, 'yyyy-MM');
  const s = monthSummary_(month);
  const savings = s.Income - s.Expense;
  const rate = s.Income ? Math.round((savings / s.Income) * 100) : 0;
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Finance summary ' + month,
    'Income: ₹' + s.Income + '\nExpense: ₹' + s.Expense + '\nInvested: ₹' + s.Investment +
    '\nSavings: ₹' + savings + ' (' + rate + '%)\n\nSheet: ' + SpreadsheetApp.getActive().getUrl());
}

// ---- HELPERS ------------------------------------------------------------

/** Returns null if the token is right, otherwise an error with a hint (never reveals the secret). */
function checkToken_(token) {
  const want = SECRET.trim();
  const got = String(token == null ? '' : token).trim().replace(/^['"<]+|['">]+$/g, '');
  if (got && got === want && want.indexOf('CHANGE-ME') !== 0) return null;
  let hint;
  if (want.indexOf('CHANGE-ME') === 0) hint = 'The deployed code still has the placeholder SECRET. Edit it, save, then Deploy > Manage deployments > edit > New version.';
  else if (!got) hint = 'No token received. The link must end with ?token=YOURSECRET';
  else if (got.length !== want.length) hint = 'Token has ' + got.length + ' characters but SECRET has ' + want.length + '. Check for typos, spaces or symbols.';
  else hint = 'Token length is right but the characters differ. Check upper/lower case and similar letters (0/O, 1/l/I).';
  return { ok: false, error: 'unauthorized', hint: hint, version: CODE_VERSION };
}

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(TX_SHEET) || ss.insertSheet(TX_SHEET);
}

function isDuplicate_(sh, id) {
  const last = sh.getLastRow();
  if (last < 2) return false;
  const n = Math.min(200, last - 1);
  const ids = sh.getRange(last - n + 1, 13, n, 1).getValues();
  return ids.some(function (r) { return String(r[0]) === id; });
}

function monthSummary_(month) {
  const sh = sheet_();
  const out = { Expense: 0, Income: 0, Investment: 0, Redemption: 0 };
  const last = sh.getLastRow();
  if (last < 2) return out;
  sh.getRange(2, 3, last - 1, 4).getValues().forEach(function (r) { // Month..Amount
    if (monthKey_(r[0]) === month && out.hasOwnProperty(r[1])) out[r[1]] += Number(r[3]) || 0;
  });
  Object.keys(out).forEach(function (k) { out[k] = Math.round(out[k]); });
  return out;
}

/** Month cell -> "yyyy-MM", whether it holds text or a date Sheets converted it to. */
function monthKey_(v) {
  return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM') : String(v).trim().replace(/^'/, '');
}

function cap_(s) {
  s = String(s).trim().toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
