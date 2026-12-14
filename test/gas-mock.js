// In-memory stand-ins for the Apps Script services Code.gs uses.
// Works in Node (vm context) and in a browser (window globals) for local previews.
function makeGas() {
  const book = {};
  const sheet = (name) => {
    const rows = [];
    return {
      rows,
      appendRow(r) {
        // Like Sheets: a leading ' forces plain text; a leading = becomes a formula.
        rows.push(r.map(v => typeof v === 'string' && v[0] === "'" ? v.slice(1)
          : typeof v === 'string' && v[0] === '=' ? { formula: v } : v));
      },
      getDataRange() {
        const w = Math.max(0, ...rows.map(r => r.length));
        return { getValues: () => rows.map(r => Array.from({ length: w }, (_, i) => r[i] ?? '')) };
      },
      deleteRow(n) { rows.splice(n - 1, 1); },
      getRange(r, c, nr, nc) {
        return { setValues(v) { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) (rows[r - 1 + i] ||= [])[c - 1 + j] = v[i][j]; } };
      },
      setFrozenRows() {},
    };
  };
  const cache = new Map();
  let uuid = 0;
  const mail = { sent: [], quota: 100 };   // tests read mail.sent and may lower mail.quota
  return {
    book,
    mail,
    MailApp: {
      getRemainingDailyQuota: () => mail.quota,
      sendEmail(m) { mail.sent.push(m); mail.quota -= [m.to, m.bcc].filter(Boolean).join(',').split(',').length; },
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'admin@x.org' }), getScriptTimeZone: () => 'UTC' },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/x/exec' }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: n => book[n] || null,
        insertSheet: n => (book[n] = sheet(n)),
      }),
      flush() {},
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({   // entries expire, like the real cache's
      get: k => { const e = cache.get(k); return e && (!e.until || e.until > Date.now()) ? e.v : null; },
      put: (k, v, s) => cache.set(k, { v, until: s ? Date.now() + s * 1000 : 0 }), remove: k => cache.delete(k),
    }) },
    Utilities: { getUuid: () => String(++uuid).padStart(8, '0') + '-xxxx', formatDate: d => d.toISOString().slice(0, 16) },
    HtmlService: { createHtmlOutput: h => ({ html: h, setTitle() { return this; } }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ content: t, setMimeType() { return this; }, getContent: () => t }) },
  };
}
if (typeof module !== 'undefined') module.exports = { makeGas };
