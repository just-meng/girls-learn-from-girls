// Run: node --test test/*.test.js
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

// The emails the board sends, without sign-in links (those are covered by their own test).
const board = gas => gas.mail.sent.filter(m => !/\?login=/.test(m.body));

/**
 * Sign in the way a person does: the address is on the invite list, a link is requested and opened,
 * and the key it gives is what every later call carries. Returns the key.
 */
function signIn(ctx, gas, email) {
  const e = String(email).trim().toLowerCase();
  if (!(gas.book.allowed && gas.book.allowed.rows.some(r => r[0] === e))) ctx.sheet_('allowed').appendRow([e, 'test', new Date()]);
  gas.CacheService.getScriptCache().remove('link:' + e);   // as if a minute had passed since the last link
  const n = gas.mail.sent.length;
  ctx.requestLink(email);
  const m = gas.mail.sent.slice(n).find(x => /\?login=/.test(x.body));
  return ctx.redeem(/\?login=(\w+)/.exec(m.body)[1]).key;
}

// people | "title (category)" | "title:name:role" links | categories, mails, lastMail, sessions, history (compared only when a case lists them)
function summary(ctx, gas, viewer) {
  const s = JSON.parse(ctx.getState(viewer));
  const title = id => s.skills.find(k => k.id === id).title;
  const cat = id => (s.categories.find(c => c.id === id) || { name: '?' }).name;
  return {
    people: s.people,
    skills: s.skills.map(k => `${k.title} (${cat(k.categoryId)})`),
    texts: s.skills.map(k => `${k.title}: ${k.description}` + (k.formerly.length ? ` (formerly ${k.formerly.join(', ')})` : '')),
    links: s.links.map(l => `${title(l.skillId)}:${l.name}:${l.role}`),
    categories: s.categories.map(c => `${c.id}:${c.name}`),
    mails: board(gas).map(m => m.subject === DIGEST ? `digest -> ${m.to}: ` + m.body.split('\n').filter(l => l.startsWith('• ')).map(l => l.slice(2)).join(' | ')
      : `${m.subject} -> ${m.to}` + (m.bcc ? ` | ${m.bcc}` : '')),
    lastMail: (board(gas).at(-1) || {}).body,
    sessions: s.sessions.map(x => `${title(x.skillId)}:${x.checks.join(',')}:${x.when}:${x.host}:${x.zoom}:${x.published ? 'published' : 'draft'}`),
    tasks: (s.tasks || []).map(t => `${t.title}:${t.helpers.join('+')}`),
    history: s.history.map(h => `${title(h.skillId)}:${h.when} taught ${h.taught} organised ${h.organised} learned ${h.learned}`),
  };
}

const anna = ['join', 'Anna', 'anna@x.org'];
const bea = ['join', 'Bea', 'bea@x.org'];
// R (skill 00000001) taught by Anna, wanted by Bea, Chiara and Dana: ripe. Eli signed up but is not involved.
const people = ['Anna', 'Bea', 'Chiara', 'Dana', 'Eli'].map(n => ['join', n, n.toLowerCase() + '@x.org']);
const ripeR = [...people, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'],
  ...['Bea', 'Chiara', 'Dana'].map(n => ['toggle', n, '00000001', 'learn'])];
const R = 'R (Coding)';
const rLinks = ['R:Anna:teach', 'R:Bea:learn', 'R:Chiara:learn', 'R:Dana:learn'];
const everyone = 'admin@x.org | anna@x.org,bea@x.org,chiara@x.org,dana@x.org,eli@x.org';
// The morning email: one per person with news. D(address, ...items) is how a case expects one.
const DIGEST = 'News from girls* learn from girls*';
const D = (to, ...items) => `digest -> ${to}: ${items.join(' | ')}`;
const toAll = (...items) => ['anna', 'bea', 'chiara', 'dana', 'eli'].map(n => D(n + '@x.org', ...items));
const RL = '"R" is ready for a session: Anna teaches, 3 want to learn.';

const CASES = [
  // identity: names are unique keys, case- and space-insensitive
  { name: 'join stores a person', steps: [anna],
    expect: { people: ['Anna'], skills: [], links: [] } },
  { name: 'same name differently cased is taken', steps: [anna, ['join', '  anna ', 'other@x.org']], error: /taken/ },
  { name: 'bad email refused', steps: [['join', 'Anna', 'anna@']], error: /email/ },
  { name: 'an email joins only once (any case)', steps: [anna, ['join', 'Anni', ' ANNA@x.org']], error: /already joined/ },
  { name: 'unknown person cannot act', steps: [['addSkill', 'Ghost', 'Python', '', 'learn', 'c2']], error: /sign in/ },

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
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['toggle', 'Bea', '00000001', 'learn'], ['toggle', 'Bea', '00000001', 'learn']],
    expect: { people: ['Anna', 'Bea'], skills: ['R (Coding)'], links: ['R:Anna:teach'] } },

  // nobody both teaches and learns a skill: one replaces the other; organising goes with either
  { name: 'switching between learn and teach, by tap or by adding the title again',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['toggle', 'Bea', '00000001', 'learn'],
      ['toggle', 'Bea', '00000001', 'teach'], ['addSkill', 'Anna', 'r', '', 'learn', 'c2']],
    expect: { people: ['Anna', 'Bea'], skills: ['R (Coding)'], links: ['R:Bea:teach', 'R:Anna:learn'] } },
  { name: 'an organiser keeps teaching or learning',
    steps: [...ripeR, ['toggle', 'Bea', '00000001', 'organize'], ['toggle', 'Anna', '00000001', 'organize']],
    expect: { people: people.map(p => p[1]), skills: [R], links: [...rLinks, 'R:Bea:organize', 'R:Anna:organize'] } },

  // remove: only the creator, only while nobody else joined
  { name: 'creator removes her lonely skill',
    steps: [anna, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['removeSkill', 'Anna', '00000001']],
    expect: { people: ['Anna'], skills: [], links: [] } },
  { name: 'someone else cannot remove it',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['removeSkill', 'Bea', '00000001']], error: /Only the person/ },
  { name: 'cannot remove once others joined',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['toggle', 'Bea', '00000001', 'learn'], ['removeSkill', 'Anna', '00000001']],
    error: /Others have joined/ },
  { name: 'the admin removes any skill, with its sign-ups and session',
    steps: [['join', 'Admin', 'admin@x.org'], ...ripeR, ['toggle', 'Eli', '00000001', 'organize'], ['check', 'Eli', '00000001', 'date', true],
      ['removeSkill', 'Admin', '00000001']],
    expect: { people: ['Admin', ...people.map(p => p[1])], skills: [], links: [], sessions: [] } },

  // edit: anyone on the skill, or the admin; a new name keeps the old one
  ...(() => {
    const admin = ['join', 'Admin', 'admin@x.org'];
    const base = { people: people.map(p => p[1]), links: rLinks };
    return [
      { name: 'someone on the skill changes its name, description and category; the old name is kept',
        steps: [...ripeR, ['editSkill', 'Bea', '00000001', ' Python  basics ', 'from scratch', 'c3']],
        expect: { ...base, skills: ['Python basics (Tools)'], links: ['Python basics:Anna:teach', ...rLinks.slice(1).map(l => l.replace('R:', 'Python basics:'))],
          texts: ['Python basics: from scratch (formerly R)'] } },
      { name: 'new capitals are not a new name; each real rename is kept, oldest first',
        steps: [...ripeR, ['editSkill', 'Anna', '00000001', 'r', '', 'c2'], ['editSkill', 'Anna', '00000001', 'S', '', 'c2'], ['editSkill', 'Anna', '00000001', 'Julia', 'x', 'c2']],
        expect: { ...base, skills: ['Julia (Coding)'], links: rLinks.map(l => l.replace('R:', 'Julia:')), texts: ['Julia: x (formerly r, S)'] } },
      { name: 'the admin edits a skill they are not on',
        steps: [admin, ...ripeR, ['editSkill', 'Admin', '00000001', 'R', 'stats in R', 'c1']],
        expect: { ...base, people: ['Admin', ...base.people], skills: ['R (Methods & stats)'], texts: ['R: stats in R'] } },
      { name: 'someone not on the skill cannot edit it', steps: [...ripeR, ['editSkill', 'Eli', '00000001', 'X', '', 'c2']], error: /Only people on this skill/ },
      { name: 'a visitor cannot edit', steps: [...ripeR, ['editSkill', 'Ghost', '00000001', 'X', '', 'c2']], error: /sign in/ },
      { name: 'an edited name follows the rules for new names', steps: [...ripeR, ['editSkill', 'Bea', '00000001', 'x'.repeat(31), '', 'c2']], error: /30 characters/ },
      { name: 'an edited name cannot be another skill\'s', steps: [...ripeR, ['addSkill', 'Bea', 'Python', '', 'learn', 'c2'], ['editSkill', 'Bea', '00000001', ' python', '', 'c2']], error: /already a skill called/ },
      { name: 'an edited category must exist', steps: [...ripeR, ['editSkill', 'Bea', '00000001', 'R', '', 'c9']], error: /category/ },
    ];
  })(),

  // ripe (1 teacher + 3 learners): news for the morning email, and the skill can be organised
  { name: 'a ripe skill waits for the morning email', steps: ripeR,
    expect: { people: people.map(p => p[1]), skills: [R], links: rLinks, mails: [] } },
  { name: 'the morning email tells everyone who wants it, once, even if the skill ripens again; no news, no email',
    steps: [...ripeR, ['toggle', 'Dana', '00000001', 'learn'], ['toggle', 'Dana', '00000001', 'learn'], ['digest'], ['digest']],
    expect: { people: people.map(p => p[1]), skills: [R], links: rLinks, mails: toAll(RL) } },
  { name: 'a skill one learner short is no news', steps: [...ripeR.slice(0, -1), ['digest']],
    expect: { people: people.map(p => p[1]), skills: [R], links: rLinks.slice(0, -1), mails: [] } },
  { name: 'a morning email that would dip into the reserve is not sent',   // 5 recipients + 20 kept back > 24
    steps: [...ripeR, ['quota', 24], ['digest']],
    expect: { people: people.map(p => p[1]), skills: [R], links: rLinks, mails: [] } },
  { name: '... and goes out the next morning instead',
    steps: [...ripeR, ['quota', 24], ['digest'], ['quota', 100], ['digest']],
    expect: { people: people.map(p => p[1]), skills: [R], links: rLinks, mails: toAll(RL) } },
  { name: 'anyone can organise a skill, ready or not; before it is ready, no contacts yet', steps: [...ripeR.slice(0, -1), ['toggle', 'Eli', '00000001', 'organize']],
    expect: { people: people.map(p => p[1]), skills: [R], links: [...rLinks.slice(0, -1), 'R:Eli:organize'], mails: [] } },
  { name: 'when the skill becomes ready, its organisers get the contacts; earlier sign-ups are not news for them',
    steps: [...ripeR.slice(0, -2), ['toggle', 'Eli', '00000001', 'organize'], ['toggle', 'Chiara', '00000001', 'learn'], ['toggle', 'Dana', '00000001', 'learn'], ['digest']],
    expect: { people: people.map(p => p[1]), skills: [R], links: ['R:Anna:teach', 'R:Bea:learn', 'R:Eli:organize', 'R:Chiara:learn', 'R:Dana:learn'],
      mails: ['Contacts for "R" -> eli@x.org', ...toAll(RL)] } },
  // email choices: the ready email and the invitation reach only those who want them
  { name: 'the morning email follows each person\'s choices: off, on, or only for their own skills',
    steps: [...people, ['join', 'Fatma', 'fatma@x.org', true, true, true],        // Fatma: only her own skills (she is in none)
      ['setPrefs', 'Eli', false, true, false], ['setPrefs', 'Dana', true, true, true], ['setPrefs', 'Bea', true, false, false],
      ...ripeR.slice(people.length), ['toggle', 'Eli', '00000001', 'organize'],
      ...['date', 'format', 'zoom'].map(i => ['check', 'Eli', '00000001', i, true]), ['publish', 'Eli', '00000001', '2099-01-02T10:00:00.000Z', 'Eli', 'https://zoom.us/j/1'], ['digest']],
    expect: { people: [...people.map(p => p[1]), 'Fatma'], skills: [R], links: [...rLinks, 'R:Eli:organize'],
      mails: ['Contacts for "R" -> eli@x.org', ...(pub => [D('anna@x.org', RL, pub), D('bea@x.org', RL),   // Bea: sessions off
        D('chiara@x.org', RL, pub), D('dana@x.org', RL, pub), D('eli@x.org', pub)])(   // Eli: ready off. Fatma: not hers, nothing
        'Session: "R" on 2099-01-02T10:00, hosted by Eli. Zoom: https://zoom.us/j/1')] } },
  { name: 'people from before the email choice get both emails, and can change it',
    steps: [['sheetInit', 'people', [['name', 'email', 'joined'], ['Eli', 'eli@x.org', '2026-01-01']]],
      ['sheetInit', 'allowed', [['email', 'note', 'added'], ['eli@x.org', 'retreat', '2026-01-01']]], ...people.slice(0, 4),
      ...ripeR.slice(people.length), ['digest'], ['setPrefs', 'Eli', false, false, false], ['toggle', 'Anna', '00000001', 'organize'],
      ...['date', 'format', 'zoom'].map(i => ['check', 'Anna', '00000001', i, true]), ['publish', 'Anna', '00000001', '2099-01-02T10:00:00.000Z', 'Anna', 'https://zoom.us/j/1'], ['digest']],
    expect: { people: ['Eli', 'Anna', 'Bea', 'Chiara', 'Dana'], skills: [R], links: [...rLinks, 'R:Anna:organize'],
      mails: [...['eli', 'anna', 'bea', 'chiara', 'dana'].map(n => D(n + '@x.org', RL)), 'Contacts for "R" -> anna@x.org',
        ...['anna', 'bea', 'chiara', 'dana'].map(n => D(n + '@x.org', 'Session: "R" on 2099-01-02T10:00, hosted by Anna. Zoom: https://zoom.us/j/1'))] } },

  // organisers get the teachers' and learners' addresses at once, and later sign-ups in the morning email
  { name: 'a new organiser is emailed everyone signed up, with addresses, at once', steps: [...ripeR, ['toggle', 'Eli', '00000001', 'organize']],
    expect: { people: people.map(p => p[1]), skills: [R], links: [...rLinks, 'R:Eli:organize'],
      mails: ['Contacts for "R" -> eli@x.org'],
      lastMail: 'Thank you for organising "R". Here is everyone signed up, to schedule the session with them.\n\nTeaching:\nAnna <anna@x.org>\n\n'
        + 'Learning:\nBea <bea@x.org>\nChiara <chiara@x.org>\nDana <dana@x.org>\n\nAnyone who signs up later is in your morning email.\nhttps://just-meng.github.io/girls-learn-from-girls/\n' } },
  { name: "a later sign-up is in the other organisers' morning email, not the person's own",
    steps: [...ripeR, ['digest'], ['toggle', 'Eli', '00000001', 'organize'], ['toggle', 'Anna', '00000001', 'organize'], ['toggle', 'Eli', '00000001', 'learn'], ['digest']],
    expect: { people: people.map(p => p[1]), skills: [R], links: [...rLinks, 'R:Eli:organize', 'R:Anna:organize', 'R:Eli:learn'],
      mails: [...toAll(RL), 'Contacts for "R" -> eli@x.org', 'Contacts for "R" -> anna@x.org',
        D('anna@x.org', 'For "R", which you organise: Eli <eli@x.org> wants to learn.')] } },
  { name: 'if the contacts cannot be emailed, nobody becomes organiser',
    steps: [...ripeR, ['quota', 0], ['try', 'toggle', 'Eli', '00000001', 'organize']],
    expect: { people: people.map(p => p[1]), skills: [R], links: rLinks } },
  { name: 'adding a skill to organise it works too',
    steps: [anna, bea, ['addSkill', 'Anna', 'R', '', 'teach', 'c2'], ['addSkill', 'Bea', 'r', '', 'organize', 'c2']],
    expect: { people: ['Anna', 'Bea'], skills: [R], links: ['R:Anna:teach', 'R:Bea:organize'], mails: [] } },

  // sessions: organisers tick the checklist, then publish; a past session is inactive until reactivated
  ...(() => {
    const org = [...ripeR, ['toggle', 'Eli', '00000001', 'organize']];
    const tick = ['date', 'format', 'zoom'].map(i => ['check', 'Eli', '00000001', i, true]);
    const when = '2099-01-02T10:00:00.000Z', zoom = 'https://zoom.us/j/1';
    const held = ['sheetEdit', 'sessions', '00000001', 'when', '2000-01-01T10:00:00.000Z'];   // the date has passed
    const base = { people: people.map(p => p[1]), skills: [R], links: [...rLinks, 'R:Eli:organize'] };
    const contacts = 'Contacts for "R" -> eli@x.org';   // Eli becoming organiser
    const soon = new Date(Date.now() + 3 * 3600e3).toISOString();   // within a day: emailed at once
    const PUB = d => `Session: "R" on ${d}, hosted by Fatma. Zoom: ${zoom}`;
    return [
      { name: 'a session days ahead is in the morning email; a change after that is too',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], ['digest'], ['publish', 'Eli', '00000001', '2099-01-03T10:00:00.000Z', 'Fatma', zoom], ['digest']],
        expect: { ...base, sessions: [`R:date,format,zoom:2099-01-03T10:00:00.000Z:Fatma:${zoom}:published`],
          mails: [contacts, ...toAll(RL, PUB('2099-01-02T10:00')), ...toAll(`Changed: "R" now on 2099-01-03T10:00, hosted by Fatma. Zoom: ${zoom}`)] } },
      { name: 'changes before the morning are one item, with the latest details',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], ['publish', 'Eli', '00000001', '2099-01-03T10:00:00.000Z', 'Fatma', zoom], ['digest']],
        expect: { ...base, sessions: [`R:date,format,zoom:2099-01-03T10:00:00.000Z:Fatma:${zoom}:published`], mails: [contacts, ...toAll(RL, PUB('2099-01-03T10:00'))] } },
      { name: 'a session within a day is emailed at once',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', soon, 'Fatma', zoom]],
        expect: { ...base, sessions: [`R:date,format,zoom:${soon}:Fatma:${zoom}:published`], mails: [contacts, `Invitation: "R" on ${soon.slice(0, 16)} -> ${everyone}`] } },
      { name: 'if that email would dip into the reserve, nothing is published',   // 5 recipients + 1 + 20 kept back > 25
        steps: [...org, ...tick, ['quota', 25], ['try', 'publish', 'Eli', '00000001', soon, 'Fatma', zoom]],
        expect: { ...base, sessions: ['R:date,format,zoom::::draft'], mails: [contacts] } },
      { name: 'unticking takes the item off', steps: [...org, ...tick.slice(0, 2), ['check', 'Eli', '00000001', 'date', false]],
        expect: { ...base, sessions: ['R:format::::draft'] } },
      { name: 'only an organiser can tick', steps: [...org, ['check', 'Bea', '00000001', 'date', true]], error: /Only the organisers/ },
      { name: 'publishing needs the whole checklist', steps: [...org, ...tick.slice(0, 2), ['publish', 'Eli', '00000001', when, 'Fatma', zoom]],
        error: /checklist/ },
      { name: 'publishing needs a future time', steps: [...org, ...tick, ['publish', 'Eli', '00000001', '2000-01-01T10:00', 'Fatma', zoom]],
        error: /passed/ },
      { name: 'publishing needs a host', steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, ' ', zoom]], error: /Host/ },
      { name: 'publishing needs an https link', steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', 'zoom.us/j/1']],
        error: /https/ },
      { name: 'a session that has not happened yet cannot be reactivated',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], ['reactivate', 'Bea', '00000001', 'learn']], error: /past session/ },
      { name: 'reactivating needs a choice of learn or teach',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], held, ['reactivate', 'Bea', '00000001', 'organize']], error: /learn or can teach/ },
      { name: 'once the session is over, only the admin can edit the skill',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], held, ['editSkill', 'Bea', '00000001', 'R', 'x', 'c2']], error: /only the admin/ },
      { name: '... and the admin can',
        steps: [['join', 'Admin', 'admin@x.org'], ...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], held, ['editSkill', 'Admin', '00000001', 'R in practice', 'x', 'c2']],
        expect: { ...base, people: ['Admin', ...base.people], skills: ['R in practice (Coding)'], links: base.links.map(l => l.replace('R:', 'R in practice:')), texts: ['R in practice: x (formerly R)'] } },
      { name: 'a past session is inactive: nobody can join it',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], held, ['toggle', 'Eli', '00000001', 'teach']], error: /over/ },
      { name: 'a past session is inactive: adding its title does not join it',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], held, ['addSkill', 'Eli', 'r', '', 'learn', 'c2']], error: /over/ },
      { name: 'reactivating clears the session and everyone; ripening again is news again',
        steps: [...org, ...tick, ['publish', 'Eli', '00000001', when, 'Fatma', zoom], ['digest'], held, ['reactivate', 'Bea', '00000001', 'learn'],
          ['toggle', 'Anna', '00000001', 'teach'], ...['Chiara', 'Dana'].map(n => ['toggle', n, '00000001', 'learn']), ['digest']],
        expect: { ...base, links: ['R:Bea:learn', 'R:Anna:teach', 'R:Chiara:learn', 'R:Dana:learn'], sessions: [], mails: [contacts, ...toAll(RL, PUB('2099-01-02T10:00')), ...toAll(RL)],
          history: ['R:2000-01-01T10:00:00.000Z taught Anna organised Eli learned Bea,Chiara,Dana'] } },
    ];
  })(),

  // admin tasks: the admin posts them; members say they'll help, and the admin hears in the morning email
  ...(() => {
    const admin = ['join', 'Admin', 'admin@x.org'];   // the account the app runs as (Session.getEffectiveUser)
    const post = ['addTask', 'Admin', 'Book the room', 'For the next retreat'];
    const HW = 'Help wanted: "Book the room". For the next retreat';   // the ad, in every member's morning email
    const base = { people: ['Admin', 'Anna', 'Bea'], skills: [], links: [] };
    return [
      { name: 'the admin posts a task; several members help; the offers are in the admin\'s morning email, with addresses',
        steps: [admin, anna, bea, post, ['helpTask', 'Anna', 'T1'], ['helpTask', 'Bea', 'T1'], ['digest']],
        expect: { ...base, tasks: ['Book the room:Anna+Bea'],
          mails: [D('admin@x.org', 'Anna <anna@x.org> will help with "Book the room".', 'Bea <bea@x.org> will help with "Book the room".'),
            D('anna@x.org', HW), D('bea@x.org', HW)] } },
      { name: 'an offer taken back before the morning is no news; no ad for people with every email off',
        steps: [admin, anna, bea, ['setPrefs', 'Bea', false, false, false], post, ['helpTask', 'Anna', 'T1'], ['helpTask', 'Anna', 'T1'], ['digest']],
        expect: { ...base, tasks: ['Book the room:'], mails: [D('anna@x.org', HW)] } },
      { name: 'only the admin posts tasks', steps: [admin, anna, ['addTask', 'Anna', 'Book the room', '']], error: /Only the admin/ },
      { name: 'only the admin removes a task', steps: [admin, anna, post, ['removeTask', 'Anna', 'T1']], error: /Only the admin/ },
      { name: 'the admin removes a task, helpers and all',
        steps: [admin, anna, post, ['helpTask', 'Anna', 'T1'], ['removeTask', 'Admin', 'T1']],
        expect: { people: ['Admin', 'Anna'], skills: [], links: [], tasks: [] } },
    ];
  })(),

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
    // Steps name people; the server wants their keys. A name with no key yet signs in with the email
    // the people tab has for it (a person from an older version); an unknown name gets no key.
    const keys = {};
    const keyOf = name => {
      const k = String(name).trim().toLowerCase();
      if (!keys[k]) {
        const row = gas.book.people && gas.book.people.rows.slice(1).find(r => String(r[0]).toLowerCase() === k);
        keys[k] = row ? signIn(ctx, gas, row[1]) : '';
      }
      return keys[k];
    };
    // '0000000n' in a step means the n-th skill added (ids are UUIDs, shared with sign-in secrets)
    const sid = a => typeof a === 'string' && /^0{7}\d$/.test(a) && gas.book.skills ? String(gas.book.skills.rows[Number(a)][0])
      : typeof a === 'string' && /^T\d$/.test(a) && gas.book.tasks ? String(gas.book.tasks.rows[Number(a.slice(1))][0]) : a;   // 'T1': the first task
    const call = (fn, ...raw) => {
      ctx.fresh_();   // each call is its own request, as on Apps Script (no tab copies carried over)
      const args = raw.map(sid);
      if (fn === 'join') {                                     // ['join', name, email, ...email choices]
        const [name, email, ...prefs] = args, key = signIn(ctx, gas, email);
        const r = ctx.join(key, name, true, ...prefs);   // true: agrees to the code of conduct
        keys[String(name).trim().toLowerCase()] = key;
        return r;
      }
      return ctx[fn](keyOf(args[0]), ...args.slice(1));
    };
    for (const [fn, ...args] of steps) {
      if (fn === 'sheetInit') { gas.SpreadsheetApp.getActiveSpreadsheet().insertSheet(args[0]).rows.push(...args[1]); continue; }   // a tab from an older version
      if (fn === 'sheetEdit' || fn === 'sheetDelete') {        // the organiser editing the sheet by hand
        const [tab, id, col, value] = args.map(sid), rows = gas.book[tab].rows;
        const i = rows.findIndex(r => r[0] === id);
        if (fn === 'sheetEdit') rows[i][rows[0].indexOf(col)] = value; else rows.splice(i, 1);
        gas.CacheService.getScriptCache().remove('state');     // like the 60 s cache expiring
      } else if (fn === 'quota') gas.mail.quota = args[0];
      else if (fn === 'digest') ctx.sendDigest();                // the 8:00 trigger
      else if (fn === 'try') {                                  // a call that fails; the case checks what it left behind
        try { call(...args); } catch (e) { /* expected */ }
        gas.CacheService.getScriptCache().remove('state');     // a failed write keeps the cache; look at the sheet itself
      }
      else call(fn, ...args);
    }
    if (c.error) assert.throws(() => call(...last), c.error);
    else {
      // read the board as a member does (visitors see no names), as a new request
      ctx.fresh_();
      const viewer = Object.values(keys).find(k => JSON.parse(ctx.getState(k)).access === 'in') || '';
      const got = summary(ctx, gas, viewer);
      for (const k of ['texts', 'categories', 'mails', 'lastMail', 'sessions', 'history', 'tasks']) if (!c.expect[k]) delete got[k];
      assert.deepStrictEqual(got, c.expect);
    }
  });
}

// Signing in: invite list, emailed one-time link, then a key per browser. Each row runs on a fresh sheet
// where anna@x.org is invited and has joined as Anna; it returns what the row checks.
const links = gas => gas.mail.sent.filter(m => /\?login=/.test(m.body));
const tokenOf = m => /\?login=(\w+)/.exec(m.body)[1];
const SIGN_IN = [
  ['any address can be verified; one link per address per minute', (ctx, gas) => {
    const n = links(gas).length;
    return [ctx.requestLink('stranger@x.org'), ctx.requestLink('anna@x.org'), links(gas).slice(n).map(m => m.to)];
  }, [true, true, ['stranger@x.org']]],   // anna got one a moment ago
  ['links to addresses not on the list are capped, so nobody can spam through the app', (ctx, gas) => {
    const n = links(gas).length;
    for (let i = 0; i < 15; i++) ctx.requestLink('s' + i + '@x.org');
    return links(gas).length - n;
  }, 10],
  ['a minute later, case and spaces do not matter', (ctx, gas) => {
    gas.CacheService.getScriptCache().remove('link:anna@x.org');
    const n = links(gas).length; ctx.requestLink('  ANNA@x.org '); return links(gas).slice(n).map(m => m.to);
  }, ['anna@x.org']],
  ['a link works once', (ctx, gas) => {
    gas.CacheService.getScriptCache().remove('link:anna@x.org'); ctx.requestLink('anna@x.org');
    const t = tokenOf(links(gas).at(-1)); ctx.redeem(t);
    try { ctx.redeem(t); return 'worked twice'; } catch (e) { return e.message; }
  }, 'This sign-in link has expired or was already used. Ask for a new one.'],
  ['a link expires', (ctx, gas) => {
    gas.CacheService.getScriptCache().remove('link:anna@x.org'); ctx.requestLink('anna@x.org');
    gas.book.logins.rows.at(-1)[2] = new Date(Date.now() - 31 * 60000);
    try { ctx.redeem(tokenOf(links(gas).at(-1))); return 'worked'; } catch (e) { return e.message; }
  }, 'This sign-in link has expired or was already used. Ask for a new one.'],
  ['the key says who is asking: in, join (invited, no name yet) or out', (ctx, gas, anna) => {
    const bea = signIn(ctx, gas, 'bea@x.org'), zoe = verify(ctx, gas, 'zoe@x.org'), yuki = verify(ctx, gas, 'yuki@x.org');
    ctx.join(yuki, 'Yuki', true);   // registered right after the link, though not on the list
    return [anna, bea, zoe, yuki, '', 'made-up'].map(k => { const x = JSON.parse(ctx.getState(k)); return x.access + ':' + x.me; });
  }, ['in:Anna', 'join:', 'join:', 'pending:', 'out:', 'out:']],   // join: register now (bea invited, zoe not); yuki: waits for approval
  ['registering needs agreeing to the code of conduct, and records when', (ctx, gas) => {
    const bea = signIn(ctx, gas, 'bea@x.org');
    let refused; try { ctx.join(bea, 'Bea', false); } catch (e) { refused = e.message; }
    ctx.join(bea, 'Bea', true);
    const row = gas.book.people.rows.find(r => r[0] === 'Bea');
    const when = row[gas.book.people.rows[0].indexOf('agreed')];   // a Date from Code.gs's own context: instanceof would not match
    return [refused, typeof (when && when.getTime) === 'function'];
  }, ['Please agree to the code of conduct.', true]],
  ['signing out ends the key', (ctx, gas, anna) => {
    ctx.signOut(anna); return JSON.parse(ctx.getState(anna)).access;
  }, 'out'],
  ['taking an address off the list stops its actions until approved again', (ctx, gas, anna) => {
    gas.book.allowed.rows.splice(1, 1);
    try { ctx.addSkill(anna, 'R', '', 'learn', 'c2'); return 'acted'; } catch (e) { return JSON.parse(ctx.getState(anna)).access + ' / ' + e.message; }
  }, 'pending / You can take part once a member approves you.'],
  ['no key, no action', (ctx) => {
    try { ctx.toggle('', 'x', 'learn'); return 'acted'; } catch (e) { return e.message; }
  }, 'Please sign in again.'],
];
/** Verify an address that is not on the list (a newcomer): returns the key of a waiting person. */
function verify(ctx, gas, email) {
  gas.CacheService.getScriptCache().remove('link:' + email);
  ctx.requestLink(email);
  return ctx.redeem(tokenOf(links(gas).filter(m => m.to === email).at(-1))).key;
}

for (const [name, run, want] of SIGN_IN) {
  test('sign-in: ' + name, () => {
    const { ctx, gas } = server();
    const anna = signIn(ctx, gas, 'anna@x.org'); ctx.join(anna, 'Anna', true);
    assert.deepStrictEqual(run(ctx, gas, anna), want);
  });
}

// Approval: a verified newcomer asks a member (or, knowing no one, the host) to approve them.
// Each row runs with Anna as a member and Zoe verified but waiting; it returns what the row checks.
const asks = gas => gas.mail.sent.filter(m => /\?approve=/.test(m.body));
const approveTokenOf = m => /\?approve=(\w+)/.exec(m.body)[1];
const APPROVAL = [
  ['asking a member emails them an Approve link; asking a non-member looks the same and sends nothing', (ctx, gas, zoe) =>
    [ctx.askApproval(zoe, 'ANNA@x.org', ''), ctx.askApproval(zoe, 'nobody@x.org', ''), asks(gas).map(m => m.to)],
  [true, true, ['anna@x.org']]],
  ['approving lets them in, tells them, and records who approved', (ctx, gas, zoe) => {
    ctx.askApproval(zoe, 'anna@x.org', ''); ctx.approve(approveTokenOf(asks(gas)[0]));
    const told = gas.mail.sent.at(-1), row = gas.book.allowed.rows.find(r => r[0] === 'zoe@x.org');
    return [JSON.parse(ctx.getState(zoe)).access, told.to, told.subject, row[1]];
  }, ['in', 'zoe@x.org', "You're in: girls* learn from girls*", 'approved by anna@x.org']],   // registered before: in at once
  ['an Approve link works once', (ctx, gas, zoe) => {
    ctx.askApproval(zoe, 'anna@x.org', ''); const t = approveTokenOf(asks(gas)[0]); ctx.approve(t);
    try { ctx.approve(t); return 'twice'; } catch (e) { return e.message; }
  }, 'This approval link was already used or has expired.'],
  ['three requests each, counting ones to non-members', (ctx, gas, zoe) => {
    ['a@x.org', 'b@x.org', 'c@x.org'].forEach(m => ctx.askApproval(zoe, m, ''));
    try { ctx.askApproval(zoe, 'anna@x.org', ''); return 'fourth sent'; } catch (e) { return [e.message, asks(gas).length]; }
  }, ["You have asked three times. If you know no one, introduce yourself to the admin instead.", 0]],
  ['knowing no one: the request goes to the admin, with an introduction', (ctx, gas, zoe) => {
    let without; try { ctx.askApproval(zoe, '', ' '); } catch (e) { without = e.message; }
    ctx.askApproval(zoe, '', 'PhD student in Kiel, met Bea at the retreat');
    const m = asks(gas).at(-1);
    return [without, m.to, m.body.includes('PhD student in Kiel, met Bea at the retreat')];
  }, ['Introduce yourself in a line, please.', 'admin@x.org', true]],
  ['the request names who asks; asking needs registering first', (ctx, gas) => {
    const yuki = verify(ctx, gas, 'yuki@x.org');
    let unregistered; try { ctx.askApproval(yuki, 'anna@x.org', ''); } catch (e) { unregistered = e.message; }
    ctx.join(yuki, 'Yuki', true); ctx.askApproval(yuki, 'anna@x.org', '');
    return [unregistered, asks(gas).at(-1).subject];
  }, ['Please register first.', 'Yuki (yuki@x.org) asks to join girls* learn from girls*']],
  ['people waiting for approval are not listed to members', (ctx, gas, zoe, anna) => JSON.parse(ctx.getState(anna)).people, ['Anna']],
  ['only a verified person can ask', (ctx) => {
    try { ctx.askApproval('', 'anna@x.org', ''); return 'asked'; } catch (e) { return e.message; }
  }, 'Please sign in again.'],
  ['a member cannot ask (they are in already)', (ctx, gas, zoe, anna) => {
    try { ctx.askApproval(anna, 'anna@x.org', ''); return 'asked'; } catch (e) { return e.message; }
  }, 'You are already in.'],
];
for (const [name, run, want] of APPROVAL) {
  test('approval: ' + name, () => {
    const { ctx, gas } = server();
    const anna = signIn(ctx, gas, 'anna@x.org'); ctx.join(anna, 'Anna', true);
    const zoe = verify(ctx, gas, 'zoe@x.org'); ctx.join(zoe, 'Zoe', true);   // registered, waiting for approval
    assert.deepStrictEqual(run(ctx, gas, zoe, anna), want);
  });
}

test('only members see names, hosts and Zoom links; everyone sees skills and counts', () => {
  const { ctx, gas } = server();
  const key = {};
  for (const n of ['Anna', 'Bea', 'Chiara', 'Dana', 'Eli']) { key[n] = signIn(ctx, gas, n.toLowerCase() + '@x.org'); ctx.join(key[n], n, true); }
  ctx.addSkill(key.Anna, 'R', '', 'teach', 'c2');
  const id = JSON.parse(ctx.getState(key.Anna)).skills[0].id;
  ['Bea', 'Chiara', 'Dana'].forEach(n => ctx.toggle(key[n], id, 'learn'));
  ctx.toggle(key.Eli, id, 'organize');
  ['date', 'format', 'zoom'].forEach(c => ctx.check(key.Eli, id, c, true));
  ctx.publish(key.Eli, id, '2099-01-02T10:00:00.000Z', 'Fatma', 'https://zoom.us/j/secret');
  const admin = signIn(ctx, gas, 'admin@x.org'); ctx.join(admin, 'Admin', true); ctx.addTask(admin, 'Book the room', '');
  const zoe = verify(ctx, gas, 'zoe@x.org');   // verified, waiting for approval
  const view = k => {
    const x = JSON.parse(ctx.getState(k));
    return { tasks: (x.tasks || []).length, people: x.people.length, roles: x.links.map(l => l.role).join(','), skills: x.skills.map(s => s.title + '/' + s.addedBy).join(),
      session: x.sessions.map(z => [z.when, z.host, z.zoom].join('|')).join(), anyName: /Anna|Bea|Chiara|Dana|Eli|Fatma/.test(JSON.stringify(x.links) + JSON.stringify(x.people) + JSON.stringify(x.sessions)) };
  };
  const pub = { tasks: 0, people: 0, roles: 'teach,learn,learn,learn,organize', skills: 'R/', session: '2099-01-02T10:00:00.000Z||', anyName: false };
  assert.deepStrictEqual([view(''), view(zoe), view(key.Bea)], [pub, pub,
    { tasks: 1, people: 6, roles: 'teach,learn,learn,learn,organize', skills: 'R/Anna', session: '2099-01-02T10:00:00.000Z|Fatma|https://zoom.us/j/secret', anyName: true }]);
});

test('emails never reach the page', () => {
  const { ctx, gas } = server();
  const key = signIn(ctx, gas, 'anna@x.org'); ctx.join(key, 'Anna', true);
  assert.ok(!ctx.getState(key).includes('anna@x.org') && !ctx.getState('').includes('anna@x.org'));
  assert.strictEqual(gas.book.people.rows[1][1], 'anna@x.org'); // but they are in the sheet
});

// A stray `//` once swallowed the rest of a line and broke the whole page; the server tests cannot see that.
test("the page's script parses", () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.ok(scripts.length > 0);
  for (const src of scripts) assert.doesNotThrow(() => new vm.Script(src));
});

// The page carries a copy of CODE_OF_CONDUCT.md (Apps Script serves only index.html); `node tools/build.js` refreshes it.
test('the page shows the current CODE_OF_CONDUCT.md', () => {
  const { build } = require('../tools/build');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const md = fs.readFileSync(path.join(__dirname, '..', 'CODE_OF_CONDUCT.md'), 'utf8');
  assert.strictEqual(html, build(html, md), 'index.html is out of date: run `node tools/build.js`');
});

// The page (on GitHub Pages) calls the server through doPost: only the functions meant for it, errors as data.
test('the page talks to the server through doPost, and only to the functions meant for it', () => {
  const { ctx, gas } = server();
  const post = body => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).getContent());
  ctx.sheet_('allowed').appendRow(['anna@x.org', 'test', new Date()]);
  const got = [
    post({ fn: 'requestLink', args: ['anna@x.org'] }),
    post({ fn: 'requestLink', args: ['anna@'] }),
    post({ fn: 'sendDigest', args: [] }),
    post({ fn: 'setupDigest', args: [] }),
    post({ fn: 'sheet_', args: ['people'] }),
    post('not json'),
  ];
  assert.deepStrictEqual(got, [{ ok: true, result: true }, { ok: false, error: 'That email looks incomplete.' },
    { ok: false, error: 'Unknown request.' }, { ok: false, error: 'Unknown request.' }, { ok: false, error: 'Unknown request.' },
    { ok: false, error: 'Bad request.' }]);
  assert.ok(gas.mail.sent.at(-1).body.includes('https://just-meng.github.io/girls-learn-from-girls/?login='));   // links go to the page
});
