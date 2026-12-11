// Run: node --test test/
// Each case replays a sequence of server calls on a fresh, empty sheet,
// then compares a compact summary of the board (or the error of the last call).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { makeGas } = require('./gas-mock');

const CODE = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');

function server() {
  const gas = makeGas();
  const ctx = vm.createContext({ ...gas, console });
  vm.runInContext(CODE, ctx);
  return { ctx, gas };
}

// people | "title (category)" | "title:name:role" links | categories (compared only when a case lists them)
function summary(ctx) {
  const s = JSON.parse(ctx.getState());
  const title = id => s.skills.find(k => k.id === id).title;
  const cat = id => (s.categories.find(c => c.id === id) || { name: '?' }).name;
  return {
    people: s.people,
    skills: s.skills.map(k => `${k.title} (${cat(k.categoryId)})`),
    links: s.links.map(l => `${title(l.skillId)}:${l.name}:${l.role}`),
    categories: s.categories.map(c => `${c.id}:${c.name}`),
  };
}

const anna = ['join', 'Anna', 'anna@x.org'];
const bea = ['join', 'Bea', 'bea@x.org'];

const CASES = [
  // identity: names are unique keys, case- and space-insensitive
  { name: 'join stores a person', steps: [anna],
    expect: { people: ['Anna'], skills: [], links: [] } },
  { name: 'same name differently cased is taken', steps: [anna, ['join', '  anna ', 'other@x.org']], error: /taken/ },
  { name: 'bad email refused', steps: [['join', 'Anna', 'anna@']], error: /email/ },
  { name: 'unknown person cannot act', steps: [['addSkill', 'Ghost', 'Python', '', 'learn', 'c2']], error: /who you are/ },

  // skills: one per title; links are idempotent
  { name: 'adding an existing title (any case) joins it',
    steps: [anna, bea, ['addSkill', 'Anna', 'Python', '', 'teach', 'c2'], ['addSkill', 'Bea', ' python ', '', 'learn', 'c2'],
      ['addSkill', 'Bea', 'Python', '', 'learn', 'c2']],
    expect: { people: ['Anna', 'Bea'], skills: ['Python (Coding)'], links: ['Python:Anna:teach', 'Python:Bea:learn'] } },

  { name: 'skill name over 30 characters refused', steps: [anna, ['addSkill', 'Anna', 'x'.repeat(31), '', 'learn', 'c2']], error: /30 characters/ },

  { name: 'new skill needs a known category', steps: [anna, ['addSkill', 'Anna', 'Knitting', '', 'learn', 'Gardening']], error: /category/ },
  { name: 'anyone can add a category and use it',
    steps: [anna, ['addCategory', 'Anna', 'Wellbeing'], ['addSkill', 'Anna', 'Yoga', '', 'teach', 'c6']],
    expect: { people: ['Anna'], skills: ['Yoga (Wellbeing)'], links: ['Yoga:Anna:teach'],
      categories: ['c1:Methods & stats', 'c2:Coding', 'c3:Tools', 'c4:Career', 'c5:Communication', 'c6:Wellbeing'] } },
  { name: 'renaming a category in the sheet keeps its skills',
    steps: [anna, ['addSkill', 'Anna', 'Python', '', 'teach', 'c2'], ['sheetEdit', 'categories', 'c2', 'name', 'Programming']],
    expect: { people: ['Anna'], skills: ['Python (Programming)'], links: ['Python:Anna:teach'] } },
  { name: "a deleted category's id is not reused while skills still point at it",
    steps: [anna, ['addCategory', 'Anna', 'A'], ['addSkill', 'Anna', 'X', '', 'learn', 'c6'], ['sheetDelete', 'categories', 'c6'], ['addCategory', 'Anna', 'B']],
    expect: { people: ['Anna'], skills: ['X (?)'], links: ['X:Anna:learn'],
      categories: ['c1:Methods & stats', 'c2:Coding', 'c3:Tools', 'c4:Career', 'c5:Communication', 'c7:B'] } },
  { name: 'an existing category (any case) is not added twice',
    steps: [anna, ['addCategory', 'Anna', ' coding ']],
    expect: { people: ['Anna'], skills: [], links: [], categories: ['c1:Methods & stats', 'c2:Coding', 'c3:Tools', 'c4:Career', 'c5:Communication'] } },
  { name: 'no ninth category (one colour each)',
    steps: [anna, ['addCategory', 'Anna', 'A'], ['addCategory', 'Anna', 'B'], ['addCategory', 'Anna', 'C'], ['addCategory', 'Anna', 'D']],
    error: /8 category colours/ },
  { name: 'joining an existing skill keeps its category',
    steps: [anna, bea, ['addSkill', 'Anna', 'Python', '', 'teach', 'c2'], ['addSkill', 'Bea', 'python', '', 'learn', 'c4']],
    expect: { people: ['Anna', 'Bea'], skills: ['Python (Coding)'], links: ['Python:Anna:teach', 'Python:Bea:learn'] } },

  // toggle: tap on, tap off
  { name: 'toggle twice removes the link',
    steps: [anna, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['toggle', 'Anna', '00000001', 'learn'], ['toggle', 'Anna', '00000001', 'learn']],
    expect: { people: ['Anna'], skills: ['R (Coding)'], links: ['R:Anna:teach'] } },

  // remove: only the creator, only while nobody else joined
  { name: 'creator removes her lonely skill',
    steps: [anna, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['removeSkill', 'Anna', '00000001']],
    expect: { people: ['Anna'], skills: [], links: [] } },
  { name: 'someone else cannot remove it',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['removeSkill', 'Bea', '00000001']], error: /Only the person/ },
  { name: 'cannot remove once others joined',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['toggle', 'Bea', '00000001', 'learn'], ['removeSkill', 'Anna', '00000001']],
    error: /Others have joined/ },

  // text that looks like a formula is stored as text, not executed by Sheets
  { name: 'formula-looking input stays text',
    steps: [anna, ['addSkill', 'Anna', '=HYPERLINK("x")', '', 'learn', 'c2']],
    expect: { people: ['Anna'], skills: ['=HYPERLINK("x") (Coding)'], links: ['=HYPERLINK("x"):Anna:learn'] } },
];

for (const c of CASES) {
  test(c.name, () => {
    const { ctx, gas } = server();
    const steps = c.steps.slice();
    const last = c.error ? steps.pop() : null;
    for (const [fn, ...args] of steps) {
      if (fn === 'sheetEdit' || fn === 'sheetDelete') {        // the organiser editing the sheet by hand
        const [tab, id, col, value] = args, rows = gas.book[tab].rows;
        const i = rows.findIndex(r => r[0] === id);
        if (fn === 'sheetEdit') rows[i][rows[0].indexOf(col)] = value; else rows.splice(i, 1);
        gas.CacheService.getScriptCache().remove('state');     // like the 60 s cache expiring
      } else ctx[fn](...args);
    }
    if (c.error) assert.throws(() => ctx[last[0]](...last.slice(1)), c.error);
    else {
      const got = summary(ctx);
      if (!c.expect.categories) delete got.categories;
      assert.deepStrictEqual(got, c.expect);
    }
  });
}

test('emails never reach the page', () => {
  const { ctx, gas } = server();
  ctx.join('Anna', 'anna@x.org');
  assert.ok(!ctx.getState().includes('anna@x.org'));
  assert.strictEqual(gas.book.people.rows[1][1], 'anna@x.org'); // but they are in the sheet
});
