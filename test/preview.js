// Build preview.html: the real page + the real Code.gs running against an
// in-memory sheet, so the design can be tried without deploying to Google.
//   node test/preview.js          → empty board
//   node test/preview.js --demo   → board with made-up example data
// Then open preview.html in a browser. Nothing is saved; reload = reset.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const demo = process.argv.includes('--demo') ? `
['Anna','Bea','Chiara','Dana','Eli','Fatma','Gina'].forEach(n => join(n, n.toLowerCase()+'@example.org'));
const add = (who, t, d, r) => addSkill(who, t, d, r);
const id = t => JSON.parse(getState()).skills.find(s => s.title === t).id;
add('Anna','Zotero','Managing references for a thesis','teach');
['Bea','Chiara','Dana','Eli'].forEach(n => add(n,'Zotero','','learn'));
add('Bea','fMRI preprocessing','fMRIPrep, from raw to analysable','learn');
['Chiara','Fatma'].forEach(n => toggle(n, id('fMRI preprocessing'), 'learn'));
add('Chiara','Python for beginners','','teach'); add('Dana','Python for beginners','','learn');
add('Eli','Negotiating a postdoc offer','','learn'); add('Gina','Negotiating a postdoc offer','','learn');
add('Fatma','Notion','Project management for lab and life','teach');
add('Gina','Mixed models in R','lme4, random effects','learn');
add('Dana','Poster design','','teach'); add('Anna','R','','learn');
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

const inject = `<script>${read('test/gas-mock.js')}</script>
<script>${read('Code.gs')}</script>
<script>${shim}${demo}</script>`;

// Apps Script adds the viewport tag itself (doGet → addMetaTag); the preview must add its own.
const html = read('Index.html').replace('<head>', '<head>\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' + inject);
fs.writeFileSync(path.join(root, 'preview.html'), html);
console.log('wrote', path.join(root, 'preview.html'));
