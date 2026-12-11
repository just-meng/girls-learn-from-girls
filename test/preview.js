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
const add = (who, t, d, r) => addSkill(who, t, d, r, CAT[t]);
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
addCategory('Bea', 'Wellbeing'); addCategory('Eli', 'Funding');
addSkill('Bea', 'Desk yoga', 'Ten minutes between imaging sessions', 'teach', 'Wellbeing');
['Chiara', 'Eli'].forEach(n => toggle(n, id('Desk yoga'), 'learn'));
addSkill('Eli', 'Grant writing', '', 'learn', 'Funding'); toggle('Fatma', id('Grant writing'), 'learn');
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

// ---- colour-theme picker (prototype only): each theme = 5 category fills, in CATEGORIES order ----
const PALETTES = [
  ['tol-light', 'Tol light (pastel)',  ['#77AADD', '#EE8866', '#EEDD88', '#FFAABB', '#99DDFF', '#44BB99', '#BBCC33', '#AAAA00']],
  ['set2', 'Soft (ColorBrewer Set2)',  ['#66C2A5', '#FC8D62', '#8DA0CB', '#E78AC3', '#A6D854', '#FFD92F', '#E5C494', '#B3B3B3']],
  ['dark2', 'Rich (ColorBrewer Dark2)', ['#1B9E77', '#D95F02', '#7570B3', '#E7298A', '#66A61E', '#E6AB02', '#A6761D', '#666666']],
  ['tableau', 'Tableau 10',            ['#4E79A7', '#F28E2B', '#E15759', '#76B7B2', '#59A14F', '#EDC948', '#B07AA1', '#FF9DA7']],
  ['prism', 'Prism (CARTO)',           ['#5F4690', '#1D6996', '#38A6A5', '#0F8554', '#73AF48', '#EDAD08', '#E17C05', '#CC503E']],
  ['bold', 'Bold (CARTO)',             ['#7F3C8D', '#11A579', '#3969AC', '#F2B701', '#E73F74', '#80BA5A', '#E68310', '#008695']],
];
// text on a fill: white or ink, whichever has the higher WCAG contrast
const lum = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const INK = '#1d1f2b', ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const onColour = hex => ratio(lum(hex), 1) >= ratio(lum(hex), lum(INK)) ? '#fff' : INK;
const noteCss = `<style>
${PALETTES.map(([k, , cs]) => `:root[data-palette="${k}"]{${cs.map((c, i) => `--cat${i}:${c};--on-cat${i}:${onColour(c)}`).join(';')}}`).join('\n')}
.proto{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 12px;max-width:1100px;margin:12px auto 0;padding:8px 12px;border-radius:14px;background:var(--panel);font-size:13px;color:var(--mut)}
.proto b{color:var(--ink)}
.psws{display:flex;flex-wrap:wrap;gap:6px}
.psw{display:inline-flex;gap:2px;align-items:center;min-height:40px;padding:0 10px;border-radius:999px;border:2px solid transparent;background:var(--bg)}
.psw[aria-checked=true]{border-color:var(--ink)}
.psw i{display:block;width:12px;height:12px;border-radius:50%}
</style>`;
const noteHtml = `<div class="proto" id="proto">
  <span>Colour theme:</span>
  <div class="psws" role="radiogroup" aria-label="Colour theme">
    ${PALETTES.map(([k, label, cs]) => `<button type="button" class="psw" role="radio" data-p="${k}" title="${label}" aria-label="${label}">${cs.map(c => `<i style="background:${c}"></i>`).join('')}</button>`).join('')}
  </div>
  <b id="pname"></b>
  <span>· example data, resets on reload</span>
</div>`;
const pickerJs = `<script>
(() => {
  const names = ${JSON.stringify(Object.fromEntries(PALETTES.map(([k, l]) => [k, l])))};
  const set = k => {
    document.documentElement.dataset.palette = k;
    document.querySelectorAll('.psw').forEach(b => b.setAttribute('aria-checked', b.dataset.p === k));
    document.getElementById('pname').textContent = names[k];
    try { localStorage.setItem('skillx.palette8', k); } catch (e) {}
  };
  let k = 'tol-light'; try { k = localStorage.getItem('skillx.palette8') || k; } catch (e) {}
  set(names[k] ? k : 'tol-light');
  document.getElementById('proto').addEventListener('click', e => { const b = e.target.closest('.psw'); b && set(b.dataset.p); });
})();
</script>`;

const mock = `<script>${read('test/gas-mock.js')}</script>
<script>${read('Code.gs')}</script>
<script>${shim}${demo}</script>`;

let html = read('Index.html');
const once = (a, b) => { if (html.split(a).length !== 2) throw new Error('anchor not unique: ' + a); html = html.replace(a, b); };
once('<main id="field"', noteHtml + '\n\n<main id="field"');
once('<script>\n(() => {\nconst RIPE', noteCss + '\n' + pickerJs + '\n<script>\n(() => {\nconst RIPE');

let out;
if (artifact) {
  // The artifact host supplies doctype/html/head/body; the page starts with its title.
  html = html.replace(/<!DOCTYPE html>\s*/i, '').replace(/<\/?html[^>]*>\s*/g, '').replace(/<\/?head>\s*/g, '')
    .replace(/<\/?body>\s*/g, '').replace(/<base[^>]*>\s*/, '').replace(/<meta charset[^>]*>\s*/, '').replace(/<title>[^<]*<\/title>\s*/, '');
  out = ['<title>Skill exchange</title>', '<meta name="claude:viewport-fit-sides" content="cover">', mock, html].join('\n');
} else {
  // Apps Script adds the viewport tag itself (doGet → addMetaTag); the preview must add its own.
  out = html.replace('<head>', '<head>\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' + mock);
}
const file = path.join(root, artifact ? 'prototype.html' : 'preview.html');
fs.writeFileSync(file, out);
console.log('wrote', file);
