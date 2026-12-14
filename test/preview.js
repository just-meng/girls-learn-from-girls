// Build a runnable prototype of the real page: index.html + the real Code.gs running
// against an in-memory sheet (test/gas-mock.js).
//   node test/preview.js [--demo]             → preview.html   (open in a browser)
//   node test/preview.js --demo --artifact    → prototype.html (body-only, for a claude.ai artifact)
// Nothing is saved; reload = reset.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const artifact = process.argv.includes('--artifact');

const demo = process.argv.includes('--demo') ? `
// Invite list, then sign the example people in the way the page does (link → key → name).
const EXAMPLE = [...['anna','bea','chiara','dana','eli','fatma','gina','new'].map(n => n + '@example.org'), 'admin@x.org'];   // the last: the admin account (gas-mock)
EXAMPLE.forEach(e => sheet_('allowed').appendRow([e, 'example', new Date()]));
const K = {};
['Anna','Bea','Chiara','Dana','Eli','Fatma','Gina'].forEach(n => {
  requestLink(n.toLowerCase() + '@example.org');
  K[n] = redeem(/\\?login=(\\w+)/.exec(mail.sent[mail.sent.length - 1].body)[1]).key;
  join(K[n], n, true);
});
requestLink('admin@x.org');
K.Admin = redeem(/\\?login=(\\w+)/.exec(mail.sent[mail.sent.length - 1].body)[1]).key;
join(K.Admin, 'Admin', true);
addTask(K.Admin, 'Book a room for the next retreat', 'Call the conference centre and compare two offers.');
helpTask(K.Anna, JSON.parse(getState(K.Admin)).tasks[0].id);
const real = { getState, addSkill, toggle, addCategory, check, publish };
{ // the seed below names people; Code.gs wants their keys
const getState = () => real.getState(K.Anna), addSkill = (n, ...a) => real.addSkill(K[n], ...a),
  toggle = (n, ...a) => real.toggle(K[n], ...a), addCategory = (n, ...a) => real.addCategory(K[n], ...a),
  check = (n, ...a) => real.check(K[n], ...a), publish = (n, ...a) => real.publish(K[n], ...a);
const CAT = { 'Zotero': 'Tools', 'Notion': 'Tools', 'fMRI preprocessing': 'Methods & stats', 'Mixed models in R': 'Methods & stats',
  'Python for beginners': 'Coding', 'R': 'Coding', 'Negotiating a postdoc offer': 'Career', 'Poster design': 'Communication' };
const catId = n => JSON.parse(getState()).categories.find(c => c.name === n).id;
const add = (who, t, d, r) => addSkill(who, t, d, r, catId(CAT[t]));
const id = t => JSON.parse(getState()).skills.find(s => s.title === t).id;
add('Anna','Zotero','Managing references for a thesis','teach');
['Bea','Chiara','Dana','Eli'].forEach(n => add(n,'Zotero','','learn'));
toggle('Bea', id('Zotero'), 'organize');
add('Bea','fMRI preprocessing','fMRIPrep, from raw to analysable','learn');
['Chiara','Fatma'].forEach(n => toggle(n, id('fMRI preprocessing'), 'learn'));
add('Chiara','Python for beginners','','teach'); add('Dana','Python for beginners','','learn');
add('Eli','Negotiating a postdoc offer','','learn'); add('Gina','Negotiating a postdoc offer','','learn');
add('Fatma','Notion','Project management for lab and life','teach');
add('Gina','Mixed models in R','lme4, random effects','learn');
add('Dana','Poster design','','teach'); add('Anna','R','','learn');
addCategory('Bea', 'Wellbeing'); addCategory('Eli', 'Funding');
addSkill('Bea', 'Desk yoga', 'Ten minutes between imaging sessions', 'teach', catId('Wellbeing'));
['Chiara', 'Eli'].forEach(n => toggle(n, id('Desk yoga'), 'learn'));
addSkill('Eli', 'Grant writing', '', 'learn', catId('Funding')); toggle('Fatma', id('Grant writing'), 'learn');
// Zotero: Bea is organising, two steps done. Desk yoga: held last week (archived).
check('Bea', id('Zotero'), 'date', true); check('Bea', id('Zotero'), 'format', true);
toggle('Dana', id('Desk yoga'), 'learn'); toggle('Bea', id('Desk yoga'), 'organize');
['date', 'format', 'zoom'].forEach(k => check('Bea', id('Desk yoga'), k, true));
publish('Bea', id('Desk yoga'), new Date(Date.now() + 864e5).toISOString(), 'Bea', 'https://zoom.us/j/123');
book.sessions.rows.find(r => r[0] === id('Desk yoga'))[2] = new Date(Date.now() - 7 * 864e5).toISOString();
// Poster design ran once before and was reactivated: its earlier round is a history line.
sheet_('history').appendRow([id('Poster design'), "'" + new Date(Date.now() - 60 * 864e5).toISOString(), 'Dana', 'Gina', 'Anna\\nBea\\nFatma']);
CacheService.getScriptCache().remove('state');
}
// Ready for a visit: forget the seed's one-link-a-minute marks, start the mail log empty.
EXAMPLE.forEach(e => CacheService.getScriptCache().remove('link:' + e));
mail.sent.length = 0; mail.quota = 100;
// Preview only: there is no real email here, so the newest sign-in email shows as a box you can open.
{ const send = MailApp.sendEmail;
  MailApp.sendEmail = m => {
    send(m);
    const t = /\\?(login|approve)=(\\w+)/.exec(m.body); if (!t) return;
    document.querySelectorAll('.inbox').forEach(e => e.remove());
    const box = document.createElement('div'); box.className = 'inbox';
    box.textContent = '📬 Preview inbox: ' + (t[1] === 'login' ? 'sign-in email' : 'approval request') + ' to ' + m.to;
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = 'Open the link';
    b.onclick = () => { box.remove(); location.hash = t[1] + '=' + t[2]; };
    box.appendChild(b);
    // the topmost open dialog: the sign-in one sits above the skill dialog when both are open
    (document.querySelector('#dWho[open]') || document.querySelector('dialog[open]') || document.body).appendChild(box);
  };
}
` : '';

const shim = `
Object.assign(window, makeGas());
window.google = { script: { get run() {
  let ok = () => {}, fail = () => {};
  const p = new Proxy({}, { get(_, k) {
    if (k === 'withSuccessHandler') return f => (ok = f, p);
    if (k === 'withFailureHandler') return f => (fail = f, p);
    return (...a) => setTimeout(() => { let r; try { fresh_(); r = JSON.parse(JSON.stringify(window[k](...a))); } catch (e) { return fail(e); } ok(r); }, 250);
  } });
  return p;
},
  // the page's address: in Apps Script the link's ?login=…; here #login=…, set by the preview inbox
  url: { getLocation: cb => setTimeout(() => cb({ parameter: Object.fromEntries(new URLSearchParams(location.hash.slice(1))) }), 0) },
  history: { replace: () => window.history.replaceState(null, '', location.pathname + location.search) },
} };`;

// One quiet line so viewers know the data is made up.
const noteHtml = `<p class="proto">Example data · resets on reload${demo ? ' · sign in as bea@example.org (organiser), admin@x.org (the admin, posts tasks), new@example.org (invited, new), or any other address to try being approved · emails show up in a box at the bottom left' : ''}</p>`;
const noteCss = `<style>.proto{max-width:1100px;margin:10px auto 0;text-align:center;font-size:13px;color:var(--mut)}
.inbox{position:fixed;left:16px;bottom:16px;z-index:30;max-width:300px;display:grid;gap:8px;padding:12px 14px;border-radius:14px;background:var(--panel);border:1px solid var(--hair);font-size:13px;box-shadow:0 8px 24px rgba(0,0,0,.2)}</style>`;

const mock = `<script>${read('test/gas-mock.js')}</script>
<script>${read('Code.gs')}</script>
<script>${shim}${demo}</script>`;

let html = read('index.html');
const once = (a, b) => { if (html.split(a).length !== 2) throw new Error('anchor not unique: ' + a); html = html.replace(a, b); };
once('<main id="field"', noteHtml + '\n\n<main id="field"');
once('<script>\n(() => {\n', noteCss + '\n<script>\n(() => {\n');

let out;
if (artifact) {
  // The artifact host supplies doctype/html/head/body; the page starts with its title.
  html = html.replace(/<!DOCTYPE html>\s*/i, '').replace(/<\/?html[^>]*>\s*/g, '').replace(/<\/?head>\s*/g, '')
    .replace(/<\/?body>\s*/g, '').replace(/<base[^>]*>\s*/, '').replace(/<meta charset[^>]*>\s*/, '').replace(/<title>[^<]*<\/title>\s*/, '');
  out = ['<title>girls* learn from girls*</title>', '<meta name="claude:viewport-fit-sides" content="cover">', mock, html].join('\n');
} else {
  // Apps Script adds the viewport tag itself (doGet → addMetaTag); the preview must add its own.
  out = html.replace('<head>', '<head>\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' + mock);
}
const file = path.join(root, artifact ? 'prototype.html' : 'preview.html');
fs.writeFileSync(file, out);
console.log('wrote', file);
