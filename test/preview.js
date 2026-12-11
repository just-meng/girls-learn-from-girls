// Build a runnable prototype of the real page: Index.html + the real Code.gs running
// against an in-memory sheet (test/gas-mock.js), with a bubble-style picker on top.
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

// ---- bubble-style candidates: each is only a set of colour tokens [light, dark] ----
const PINK = ['#b8467f', '#e08bba'], ON_PINK = ['#fff', '#2a0f1e'];
const BLUE = ['#2d64c8', '#7fa8ff'], ON_BLUE = ['#fff', '#0e1a33'];
const INK = ['#2a2840', '#e6e3f0'], ON_INK = ['#fff', '#16151d'];
const NONE = ['transparent', 'transparent'];
const VARIANTS = [
  ['pink-blue', 'Pink teacher, blue wish', { teach: PINK, onTeach: ON_PINK, need: BLUE, fill: NONE }],
  ['blue-pink', 'Blue teacher, pink wish', { teach: BLUE, onTeach: ON_BLUE, need: PINK, fill: NONE }],
  ['pink', 'All pink: filled vs dashed', { teach: PINK, onTeach: ON_PINK, need: PINK, fill: NONE }],
  ['blue', 'All blue: filled vs dashed', { teach: BLUE, onTeach: ON_BLUE, need: BLUE, fill: NONE }],
  ['soft', 'Pink, wishes softly tinted', { teach: PINK, onTeach: ON_PINK, need: PINK, fill: ['#fbe8f1', '#3a2030'] }],
  ['ink', 'Ink: filled vs dashed', { teach: INK, onTeach: ON_INK, need: INK, fill: NONE }],
];
const ld = ([l, d]) => `light-dark(${l},${d})`;
const vars = v => `--teach:${ld(v.teach)};--on-teach:${ld(v.onTeach)};--need:${ld(v.need)};--need-fill:${ld(v.fill)}`;
const variantCss = `<style>
${VARIANTS.map(([k, , v]) => `:root[data-variant="${k}"],.vsw[data-v="${k}"]{${vars(v)}}`).join('\n')}
.proto{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 12px;max-width:1100px;margin:14px auto 0;padding:8px 12px;border-radius:14px;background:var(--panel);font-size:13px;color:var(--mut)}
.proto b{color:var(--ink);font-weight:600}
.vsws{display:flex;flex-wrap:wrap;gap:6px}
.vsw{display:inline-flex;align-items:center;gap:3px;min-height:40px;padding:0 9px;border-radius:999px;border:2px solid transparent;background:var(--bg)}
.vsw[aria-checked=true]{border-color:var(--ink)}
.vsw i{display:block;width:18px;height:18px;border-radius:50%}
.vsw i.f{background:var(--teach)}
.vsw i.d{border:2px dashed var(--need);background:var(--need-fill)}
</style>`;
const pickerHtml = `<div class="proto" id="proto">
  <span>Prototype · example data · resets on reload · built ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · <span id="motion"></span></span>
  <div class="vsws" role="radiogroup" aria-label="Bubble style">
    ${VARIANTS.map(([k, label]) => `<button type="button" class="vsw" role="radio" data-v="${k}" title="${label}" aria-label="${label}"><i class="f"></i><i class="d"></i></button>`).join('')}
  </div>
  <b id="vname"></b>
</div>`;
const pickerJs = `<script>
(() => {
  const names = ${JSON.stringify(Object.fromEntries(VARIANTS.map(([k, l]) => [k, l])))};
  const set = k => {
    document.documentElement.dataset.variant = k;
    document.querySelectorAll('.vsw').forEach(b => b.setAttribute('aria-checked', b.dataset.v === k));
    document.getElementById('vname').textContent = names[k];
    try { localStorage.setItem('skillx.variant2', k); } catch (e) {}
  };
  let k = 'soft'; try { k = localStorage.getItem('skillx.variant2') || k; } catch (e) {}
  set(names[k] ? k : 'soft');
  // diagnostic: is the hop allowed in this browser? (Remote Desktop often turns animations off)
  document.getElementById('motion').textContent = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'motion: reduced (no hop)' : 'motion: on';
  document.getElementById('proto').addEventListener('click', e => { const b = e.target.closest('.vsw'); b && set(b.dataset.v); });
})();
</script>`;

const mock = `<script>${read('test/gas-mock.js')}</script>
<script>${read('Code.gs')}</script>
<script>${shim}${demo}</script>`;

let html = read('Index.html');
const once = (a, b) => { if (html.split(a).length !== 2) throw new Error('anchor not unique: ' + a); html = html.replace(a, b); };
once('<main id="field"', pickerHtml + '\n\n<main id="field"');
once('<script>\n(() => {\nconst RIPE', variantCss + '\n' + pickerJs + '\n<script>\n(() => {\nconst RIPE');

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
