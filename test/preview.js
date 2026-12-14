// Build a runnable prototype of the real page: Index.html + the real Code.gs running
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
['Anna','Bea','Chiara','Dana','Eli','Fatma','Gina'].forEach(n => join(n, n.toLowerCase()+'@example.org'));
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
` : '';

const shim = `
Object.assign(window, makeGas());
window.google = { script: { get run() {
  let ok = () => {}, fail = () => {};
  const p = new Proxy({}, { get(_, k) {
    if (k === 'withSuccessHandler') return f => (ok = f, p);
    if (k === 'withFailureHandler') return f => (fail = f, p);
    return (...a) => setTimeout(() => { let r; try { r = JSON.parse(JSON.stringify(window[k](...a))); } catch (e) { return fail(e); } ok(r); }, 250);
  } });
  return p;
} } };`;

// One quiet line so viewers know the data is made up.
const noteHtml = `<p class="proto">Example data · resets on reload${demo ? ' · sign in as e.g. bea@example.org (organiser)' : ''}</p>`;
const noteCss = `<style>.proto{max-width:1100px;margin:10px auto 0;text-align:center;font-size:13px;color:var(--mut)}</style>`;

const mock = `<script>${read('test/gas-mock.js')}</script>
<script>${read('Code.gs')}</script>
<script>${shim}${demo}</script>`;

let html = read('Index.html');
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
