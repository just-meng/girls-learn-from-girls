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
  return {
    people: s.people,
    skills: s.skills.map(k => `${k.title} (${k.category})`),
    links: s.links.map(l => `${title(l.skillId)}:${l.name}:${l.role}`),
    categories: s.categories,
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
  { name: 'unknown person cannot act', steps: [['addSkill', 'Ghost', 'Python', '', 'learn', 'Coding']], error: /who you are/ },

  // skills: one per title; links are idempotent
  { name: 'adding an existing title (any case) joins it',
    steps: [anna, bea, ['addSkill', 'Anna', 'Python', '', 'teach', 'Coding'], ['addSkill', 'Bea', ' python ', '', 'learn', 'Coding'],
      ['addSkill', 'Bea', 'Python', '', 'learn', 'Coding']],
    expect: { people: ['Anna', 'Bea'], skills: ['Python (Coding)'], links: ['Python:Anna:teach', 'Python:Bea:learn'] } },

  { name: 'skill name over 30 characters refused', steps: [anna, ['addSkill', 'Anna', 'x'.repeat(31), '', 'learn', 'Coding']], error: /30 characters/ },

  { name: 'new skill needs a known category', steps: [anna, ['addSkill', 'Anna', 'Knitting', '', 'learn', 'Gardening']], error: /category/ },
  { name: 'anyone can add a category and use it (spelling taken from the list)',
    steps: [anna, ['addCategory', 'Anna', 'Wellbeing'], ['addSkill', 'Anna', 'Yoga', '', 'teach', 'wellbeing']],
    expect: { people: ['Anna'], skills: ['Yoga (Wellbeing)'], links: ['Yoga:Anna:teach'],
      categories: ['Methods & stats', 'Coding', 'Tools', 'Career', 'Communication', 'Wellbeing'] } },
  { name: 'an existing category (any case) is not added twice',
    steps: [anna, ['addCategory', 'Anna', ' coding ']],
    expect: { people: ['Anna'], skills: [], links: [], categories: ['Methods & stats', 'Coding', 'Tools', 'Career', 'Communication'] } },
  { name: 'no ninth category (one colour each)',
    steps: [anna, ['addCategory', 'Anna', 'A'], ['addCategory', 'Anna', 'B'], ['addCategory', 'Anna', 'C'], ['addCategory', 'Anna', 'D']],
    error: /8 category colours/ },
  { name: 'joining an existing skill keeps its category',
    steps: [anna, bea, ['addSkill', 'Anna', 'Python', '', 'teach', 'Coding'], ['addSkill', 'Bea', 'python', '', 'learn', 'Career']],
    expect: { people: ['Anna', 'Bea'], skills: ['Python (Coding)'], links: ['Python:Anna:teach', 'Python:Bea:learn'] } },

  // toggle: tap on, tap off
  { name: 'toggle twice removes the link',
    steps: [anna, ['addSkill', 'Anna', 'R', '', 'teach', 'Coding'], ['toggle', 'Anna', '00000001', 'learn'], ['toggle', 'Anna', '00000001', 'learn']],
    expect: { people: ['Anna'], skills: ['R (Coding)'], links: ['R:Anna:teach'] } },

  // remove: only the creator, only while nobody else joined
  { name: 'creator removes her lonely skill',
    steps: [anna, ['addSkill', 'Anna', 'R', '', 'teach', 'Coding'], ['removeSkill', 'Anna', '00000001']],
    expect: { people: ['Anna'], skills: [], links: [] } },
  { name: 'someone else cannot remove it',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'Coding'], ['removeSkill', 'Bea', '00000001']], error: /Only the person/ },
  { name: 'cannot remove once others joined',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'Coding'], ['toggle', 'Bea', '00000001', 'learn'], ['removeSkill', 'Anna', '00000001']],
    error: /Others have joined/ },

  // text that looks like a formula is stored as text, not executed by Sheets
  { name: 'formula-looking input stays text',
    steps: [anna, ['addSkill', 'Anna', '=HYPERLINK("x")', '', 'learn', 'Coding']],
    expect: { people: ['Anna'], skills: ['=HYPERLINK("x") (Coding)'], links: ['=HYPERLINK("x"):Anna:learn'] } },
];

for (const c of CASES) {
  test(c.name, () => {
    const { ctx } = server();
    const steps = c.steps.slice();
    const last = c.error ? steps.pop() : null;
    for (const [fn, ...args] of steps) ctx[fn](...args);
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
