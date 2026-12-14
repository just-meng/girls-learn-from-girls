// Copy CODE_OF_CONDUCT.md into Index.html, between <!-- coc:start --> and <!-- coc:end -->.
// The Markdown file is the one to edit; Apps Script can only serve Index.html, so the page carries a copy.
//   node tools/build.js
// A test fails when the copy is out of date.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = s => esc(s.replace(/\\\*/g, '*'))   // \* is a literal star in Markdown
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
  .replace(/([\w.+-]+@[\w-]+\.[\w.-]+\w)/g, '<a href="mailto:$1">$1</a>');

/** The small Markdown the code of conduct uses: one # heading, paragraphs, - lists, **bold**, email addresses. */
function cocHtml(md) {
  const out = [];
  for (const block of md.trim().split(/\n\s*\n/)) {
    const lines = block.split('\n');
    if (lines[0].startsWith('# ')) out.push(`<h2>${inline(lines[0].slice(2))}</h2>`);
    else if (lines.every(l => l.startsWith('- '))) out.push('<ul>\n' + lines.map(l => `    <li>${inline(l.slice(2))}</li>`).join('\n') + '\n  </ul>');
    else out.push(`<p>${inline(lines.join(' '))}</p>`);
  }
  return out.map(l => '  ' + l).join('\n');
}

/** Index.html with the code of conduct replaced by the current Markdown. */
function build(html, md) {
  const re = /(<!-- coc:start -->\n)[\s\S]*?(\n\s*<!-- coc:end -->)/;
  if (!re.test(html)) throw new Error('Index.html has no <!-- coc:start --> … <!-- coc:end --> markers');
  const note = '  <!-- generated from CODE_OF_CONDUCT.md by tools/build.js: edit that file, not this -->\n';
  return html.replace(re, (_, a, b) => a + note + cocHtml(md) + b);
}

if (require.main === module) {
  const file = path.join(root, 'Index.html');
  const next = build(fs.readFileSync(file, 'utf8'), fs.readFileSync(path.join(root, 'CODE_OF_CONDUCT.md'), 'utf8'));
  fs.writeFileSync(file, next);
  console.log('Index.html: code of conduct updated from CODE_OF_CONDUCT.md');
}
module.exports = { build, cocHtml };
