/**
 * girls learn from girls — Google Apps Script backend.
 *
 * Data lives in the Google Sheet this script is attached to, in these tabs
 * (created automatically on first use):
 *   people : name | email | joined | ready | published | mine   (name and email are both unique; people
 *            sign in with their email, the page shows the name. ready/published/mine = which emails
 *            they want, see wants_; blank = the defaults, for people who joined before the choice existed)
 *   skills : id | title | description | categoryId | addedBy | added
 *   links  : skillId | name | role | added  (role = "teach", "learn" or "organize")
 *   categories : id | name | addedBy | added  (order = colour order on the page; max 8)
 *   notified : skillId | sent            (skills whose "ready for a session" email went out)
 *   sessions : skillId | checks | when | zoom | published | host   (the organisers' current session for a skill;
 *              checks = ticked CHECKS, comma-separated; when = ISO time; past + published = archived)
 *   history : skillId | when | taught | organised | learned   (one row per held session, written on
 *              reactivation; one name per line in a cell)
 *
 * Skills point at a category by its id, so the organiser can rename a category
 * (edit its name cell) without touching the skills. Never change an id.
 *
 * Emails stay in the sheet: they are never sent to the page. Organisers get the addresses of a skill's
 * teachers and learners by email, to schedule the session. When a skill first becomes ripe
 * (RIPE below), everyone who signed up gets one email about it, in Bcc. Publishing a session
 * emails everyone the invitation the same way.
 */

const SHEETS = {
  people: ['name', 'email', 'joined', 'ready', 'published', 'mine'],
  skills: ['id', 'title', 'description', 'categoryId', 'addedBy', 'added'],
  links: ['skillId', 'name', 'role', 'added'],
  categories: ['id', 'name', 'addedBy', 'added'],
  notified: ['skillId', 'sent'],
  sessions: ['skillId', 'checks', 'when', 'zoom', 'published', 'host'],
  history: ['skillId', 'when', 'taught', 'organised', 'learned'],
};
const ROLES = ['teach', 'learn', 'organize'];
// A skill is ripe, ready for a session, with this many teachers and learners. Only then can
// someone sign up to organise it. The page reads it from getState.
const RIPE = { teach: 1, learn: 3 };
// The organisers' checklist; all ticked unlocks Publish. The page words them. Who hosts on the
// day is a field of its own: it may be someone other than the organisers. There is no invite
// step: Publish emails the invitation itself.
const CHECKS = ['date', 'format', 'zoom'];
// Starting categories, written to the categories tab when it is first created.
// People can add more, up to one per colour on the page. Rename or reorder them in the sheet
// freely; skills follow the id, so they keep their category.
const DEFAULT_CATEGORIES = ['Methods & stats', 'Coding', 'Tools', 'Career', 'Communication'];
const MAX_CATEGORIES = 8;
// Which emails someone gets unless they choose otherwise (see wants_).
const PREF_DEFAULTS = { ready: true, published: true, mine: false };

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('girls learn from girls')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------- reads ----------

/** Whole board as a JSON string: ripe rule, categories, names, skills, links, sessions, history. Never emails. */
function getState() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('state');
  if (hit) return hit;
  const state = JSON.stringify({
    // rules the page needs too, so they live in one place
    ripe: RIPE, checks: CHECKS, maxCategories: MAX_CATEGORIES, prefDefaults: PREF_DEFAULTS,
    categories: categories_(),
    people: rows_('people').map(p => String(p.name)),
    skills: rows_('skills').map(s => ({
      id: String(s.id), title: String(s.title),
      description: String(s.description), categoryId: String(s.categoryId || ''), addedBy: String(s.addedBy),
    })),
    links: rows_('links').map(l => ({
      skillId: String(l.skillId), name: String(l.name), role: String(l.role),
    })),
    sessions: rows_('sessions').map(r => ({ skillId: String(r.skillId), ...session_(r) })),
    history: rows_('history').map(h => ({
      skillId: String(h.skillId), when: String(h.when),
      taught: names_(h.taught), organised: names_(h.organised), learned: names_(h.learned),
    })),
  });
  cache.put('state', state, 60);
  return state;
}

/** Sign in: the name that goes with this email, if it has joined. */
function signIn(email) {
  const p = byEmail_(email);
  return { exists: !!p, name: p ? String(p.name) : '' };
}

/** Someone's email choices (true/false each), for the page to show and change. */
function prefs(name) {
  const p = findPerson_(name);
  if (!p) throw new Error('Please tell us who you are first.');
  return { ready: wants_(p, 'ready'), published: wants_(p, 'published'), mine: wants_(p, 'mine') };
}

// ---------- writes (all serialised with a lock) ----------

/**
 * First visit: an email to sign in with, a unique name to show, and which emails to get. Left out,
 * the choices are PREF_DEFAULTS.
 */
function join(name, email, ready, published, mine) {
  return locked_(() => {
    name = clean_(name);
    email = clean_(email).toLowerCase();
    if (name.length < 2 || name.length > 40) throw new Error('Name: 2–40 characters, please.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email looks incomplete.');
    if (byEmail_(email)) throw new Error('That email has already joined. Sign in with it instead.');
    if (findPerson_(name)) throw new Error('"' + name + '" is taken — add an initial or surname.');
    const pick = (v, k) => v === undefined ? PREF_DEFAULTS[k] : !!v;
    sheet_('people').appendRow([safe_(name), safe_(email), new Date(), pick(ready, 'ready'), pick(published, 'published'), pick(mine, 'mine')]);
  });
}

/** Change which emails someone gets. */
function setPrefs(name, ready, published, mine) {
  return locked_(() => {
    const p = findPerson_(name);
    if (!p) throw new Error('Please tell us who you are first.');
    const col = SHEETS.people.indexOf('ready') + 1;
    sheet_('people').getRange(p._row, col, 1, 3).setValues([[!!ready, !!published, !!mine]]);
  });
}

/** Add a skill (or join the existing one with the same name, keeping its category) as teacher or learner. */
function addSkill(name, title, description, role, categoryId) {
  return locked_(() => {
    const who = person_(name);
    role = role_(role);
    if (role === 'organize') throw new Error('Only a skill that is ready for a session can be organised.');
    title = clean_(title);
    description = String(description || '').trim().slice(0, 400);
    if (!title || title.length > 30) throw new Error('Skill name: up to 30 characters, please.');
    let skill = rows_('skills').find(s => key_(s.title) === key_(title));
    if (skill && past_(skill.id)) throw new Error('That session is over. Reactivate it to start a new round.');
    if (!skill) {
      if (!categories_().some(c => c.id === String(categoryId))) throw new Error('Pick a category.');
      skill = { id: Utilities.getUuid().slice(0, 8) };
      sheet_('skills').appendRow([skill.id, safe_(title), safe_(description), String(categoryId), safe_(who), new Date()]);
    }
    signUp_(who, skill.id, role);
    notifyRipe_(skill.id);
  });
}

/** Add a new category (no-op if one with that name exists, in any spelling). */
function addCategory(name, category) {
  return locked_(() => {
    const who = person_(name);
    category = clean_(category);
    if (!category || category.length > 20) throw new Error('Category: up to 20 characters, please.');
    const all = categories_();
    if (all.some(c => key_(c.name) === key_(category))) return;
    if (all.length >= MAX_CATEGORIES) throw new Error('All ' + MAX_CATEGORIES + ' category colours are taken.');
    // next id: one past the highest cN in use by a category OR a skill, so a deleted category's
    // id is never handed to a new one (its leftover skills would silently join the new category)
    const used = [...all.map(c => c.id), ...rows_('skills').map(k => String(k.categoryId))];
    const n = Math.max(0, ...used.map(id => Number(id.replace(/^c/, '')) || 0)) + 1;
    sheet_('categories').appendRow(['c' + n, safe_(category), safe_(who), new Date()]);
  });
}

/** One tap: I want to learn / I can teach this — on or off. */
function toggle(name, skillId, role) {
  return locked_(() => {
    const who = person_(name);
    role = role_(role);
    if (!rows_('skills').some(s => String(s.id) === String(skillId))) throw new Error('That skill no longer exists.');
    if (past_(skillId)) throw new Error('That session is over. Reactivate it to start a new round.');
    const link = rows_('links').find(l =>
      String(l.skillId) === String(skillId) && key_(l.name) === key_(who) && l.role === role);
    if (link) sheet_('links').deleteRow(link._row);
    else {
      if (role === 'organize' && !ripe_(skillId)) throw new Error('Only a skill that is ready for a session can be organised.');
      if (role === 'organize') sendContacts_(who, skillId);   // first, so a failed email leaves no half-made organiser
      signUp_(who, skillId, role);
    }
    notifyRipe_(skillId);
  });
}

/** Remove a skill you added — only while nobody else has joined it. */
function removeSkill(name, skillId) {
  return locked_(() => {
    const who = person_(name);
    const skill = rows_('skills').find(s => String(s.id) === String(skillId));
    if (!skill) return;
    if (key_(skill.addedBy) !== key_(who)) throw new Error('Only the person who added it can remove it.');
    const links = rows_('links').filter(l => String(l.skillId) === String(skillId));
    if (links.some(l => key_(l.name) !== key_(who))) throw new Error('Others have joined this skill already.');
    // delete bottom-up so row numbers stay valid
    links.map(l => l._row).sort((a, b) => b - a).forEach(r => sheet_('links').deleteRow(r));
    sheet_('skills').deleteRow(skill._row);
  });
}

// ---------- sessions (organisers only) ----------

/** Tick or untick one checklist item. */
function check(name, skillId, item, on) {
  return locked_(() => {
    organiser_(name, skillId);
    if (CHECKS.indexOf(item) < 0) throw new Error('Unknown checklist item.');
    const s = currentSession_(skillId);
    s.checks = CHECKS.filter(c => c === item ? !!on : s.checks.indexOf(c) >= 0);
    saveSession_(skillId, s);
  });
}

/**
 * Publish (or update) the session: needs the whole checklist, a future time, a host and a Zoom link.
 * Every publish emails everyone who signed up (an update too, so a changed time reaches people). If
 * the email cannot go out, nothing is published: the organisers see the error and can try again.
 */
function publish(name, skillId, when, host, zoom) {
  return locked_(() => {
    organiser_(name, skillId);
    const s = currentSession_(skillId);
    if (CHECKS.some(c => s.checks.indexOf(c) < 0)) throw new Error('Tick off the checklist first.');
    const t = new Date(when);
    if (isNaN(t.getTime())) throw new Error('Pick a date and time.');
    if (t <= new Date()) throw new Error('That time has already passed.');
    host = clean_(host);
    if (host.length < 2 || host.length > 40) throw new Error('Host: 2–40 characters, please.');
    zoom = clean_(zoom);
    if (!/^https:\/\/\S+$/.test(zoom)) throw new Error('The Zoom link should start with https://');
    const skill = rows_('skills').find(k => String(k.id) === String(skillId));
    const day = Utilities.formatDate(t, Session.getScriptTimeZone(), 'EEEE d MMMM yyyy, HH:mm z');
    mailAll_(subscribers_('published', skillId), (s.published ? 'Changed: ' : 'Invitation: ') + '"' + skill.title + '" on ' + day,
      (s.published ? 'The session has changed. ' : '') + 'You are invited to "' + skill.title + '".\n\n'
        + 'When: ' + day + '\nHosted by: ' + host + '\nJoin on Zoom: ' + zoom + '\n\n'
        + 'Who teaches and who signed up: ' + ScriptApp.getService().getUrl() + '\n');
    saveSession_(skillId, { checks: s.checks, when: t.toISOString(), host, zoom, published: true });
  });
}

/**
 * After a session has happened the skill is inactive, a record of who took part. Reactivating it
 * starts a new round from scratch: the session, every learner, teacher and organiser, and the
 * ripe email's mark are cleared, so people sign up afresh and the next ripening is announced.
 * The held session is kept as a line in the history tab. Reactivating means signing up to learn or to
 * teach, so a new round never starts empty.
 */
function reactivate(name, skillId, role) {
  return locked_(() => {
    const who = person_(name);
    if (role !== 'teach' && role !== 'learn') throw new Error('Choose whether you want to learn or can teach.');
    if (!past_(skillId)) throw new Error('Only a past session can be reactivated.');
    const links = rows_('links').filter(l => String(l.skillId) === String(skillId));
    // one name per line: names may contain commas
    const inRole = r => safe_(links.filter(l => l.role === r).map(l => String(l.name)).join('\n'));
    sheet_('history').appendRow([String(skillId), "'" + currentSession_(skillId).when, inRole('teach'), inRole('organize'), inRole('learn')]);
    const rows = [['sessions', sessionRow_(skillId)],
      ...rows_('links').filter(l => String(l.skillId) === String(skillId)).map(l => ['links', l]),
      ...rows_('notified').filter(n => String(n.skillId) === String(skillId)).map(n => ['notified', n])];
    // delete bottom-up within each tab so row numbers stay valid
    rows.sort((a, b) => b[1]._row - a[1]._row).forEach(([tab, r]) => sheet_(tab).deleteRow(r._row));
    signUp_(who, skillId, role);   // whoever reactivates is the new round's first learner or teacher
  });
}

/** Has the skill's published session happened? Then it is inactive until reactivated. */
function past_(skillId) {
  const s = currentSession_(skillId);
  return s.published && new Date(s.when) <= new Date();
}

function organiser_(name, skillId) {
  const who = person_(name);
  const is = rows_('links').some(l =>
    String(l.skillId) === String(skillId) && key_(l.name) === key_(who) && l.role === 'organize');
  if (!is) throw new Error('Only the organisers of this session can do that.');
  return who;
}

const sessionRow_ = skillId => rows_('sessions').find(r => String(r.skillId) === String(skillId));

/** A sessions row as {checks, when, host, zoom, published}. */
function session_(r) {
  return {
    checks: String(r.checks || '').split(',').filter(c => CHECKS.indexOf(c) >= 0),
    when: String(r.when || ''), host: String(r.host || ''), zoom: String(r.zoom || ''), published: r.published === true || r.published === 'TRUE',
  };
}

function currentSession_(skillId) {
  const r = sessionRow_(skillId);
  return r ? session_(r) : { checks: [], when: '', host: '', zoom: '', published: false };
}

function saveSession_(skillId, s) {
  const old = sessionRow_(skillId);
  if (old) sheet_('sessions').deleteRow(old._row);
  // ' keeps the ISO time as text: Sheets would otherwise turn it into a date in the sheet's own time zone
  sheet_('sessions').appendRow([String(skillId), s.checks.join(','), s.when ? "'" + s.when : '', safe_(s.zoom || ''), !!s.published, safe_(s.host || '')]);
}

/**
 * Add the person to the skill in this role (once). Nobody both teaches and learns the same skill:
 * signing up for one drops the other. Organising goes with either.
 */
function signUp_(who, skillId, role) {
  const mine = rows_('links').filter(l => String(l.skillId) === String(skillId) && key_(l.name) === key_(who));
  if (mine.some(l => l.role === role)) return;
  const other = { teach: 'learn', learn: 'teach' }[role];
  const drop = mine.find(l => l.role === other);
  if (drop) sheet_('links').deleteRow(drop._row);
  sheet_('links').appendRow([String(skillId), safe_(who), role, new Date()]);
  if (role !== 'organize') tellOrganisers_(who, skillId, role);
}

// ---------- organisers' contacts ----------
// Organisers schedule the session with the teachers and learners, so they get their email addresses,
// by email to the address the organiser signed up with. The page never shows them: there are
// no passwords, so anything on the page is readable by anyone.

/** Email a new organiser everyone signed up to teach or learn, with their addresses. Throws if it cannot go out. */
function sendContacts_(who, skillId) {
  const skill = rows_('skills').find(k => String(k.id) === String(skillId));
  const links = rows_('links').filter(l => String(l.skillId) === String(skillId));
  const list = role => links.filter(l => l.role === role).map(l => String(l.name) + ' <' + emailOf_(l.name) + '>').join('\n') || '–';
  mailTo_([emailOf_(who)], 'Contacts for "' + skill.title + '"',
    'Thank you for organising "' + skill.title + '". Here is everyone signed up, to schedule the session with them.\n\n'
      + 'Teaching:\n' + list('teach') + '\n\nLearning:\n' + list('learn') + '\n\n'
      + 'Anyone who signs up later is emailed to you too.\n' + ScriptApp.getService().getUrl() + '\n');
}

/**
 * Tell the skill's organisers (except the person themselves) about a new teacher or learner. A failed
 * email never fails the sign-up; it is logged under Executions.
 */
function tellOrganisers_(who, skillId, role) {
  const organisers = rows_('links').filter(l => String(l.skillId) === String(skillId) && l.role === 'organize' && key_(l.name) !== key_(who));
  if (!organisers.length) return;
  const skill = rows_('skills').find(k => String(k.id) === String(skillId));
  const what = role === 'teach' ? 'can teach' : 'wants to learn';
  try {
    mailTo_(organisers.map(l => emailOf_(l.name)), 'New sign-up for "' + skill.title + '": ' + who + ' ' + what,
      who + ' <' + emailOf_(who) + '> ' + what + ' "' + skill.title + '".\n\n' + ScriptApp.getService().getUrl() + '\n');
  } catch (e) {
    console.error('Organisers of skill ' + skillId + ' not told about ' + who + ': ' + e.message);
  }
}

const emailOf_ = name => String((findPerson_(name) || {}).email || '');

// ---------- ripe ----------

/** Has the skill enough teachers and learners for a session? */
function ripe_(skillId) {
  const links = rows_('links').filter(l => String(l.skillId) === String(skillId));
  return Object.keys(RIPE).every(role => links.filter(l => l.role === role).length >= RIPE[role]);
}

/**
 * The first time a skill is ripe, email everyone who signed up (in Bcc, so nobody sees the others'
 * addresses). Once per skill, even if it drops below and becomes ripe again. A failed send (e.g. the
 * daily quota) never fails the tap that triggered it; the skill is then not marked, so the next tap
 * on it tries again.
 */
function notifyRipe_(skillId) {
  if (!ripe_(skillId) || rows_('notified').some(n => String(n.skillId) === String(skillId))) return;
  const skill = rows_('skills').find(s => String(s.id) === String(skillId));
  const teachers = rows_('links').filter(l => String(l.skillId) === String(skillId) && l.role === 'teach').map(l => String(l.name));
  const learners = rows_('links').filter(l => String(l.skillId) === String(skillId) && l.role === 'learn').length;
  try {
    mailAll_(subscribers_('ready', skillId), '"' + skill.title + '" is ready for a session',
      '"' + skill.title + '" has ' + teachers.join(', ') + ' to teach and ' + learners + ' people who want to learn.\n\n'
        + 'Want to join, or to organise the session? Open the page and tap the skill:\n' + ScriptApp.getService().getUrl() + '\n');
    sheet_('notified').appendRow([String(skillId), new Date()]);
  } catch (e) {
    console.error('No ripe email for skill ' + skillId + ': ' + e.message);
  }
}

/** One email to these addresses (they see each other). Throws if it cannot go out. */
function mailTo_(emails, subject, body) {
  if (MailApp.getRemainingDailyQuota() < emails.length) throw new Error("Google's daily email limit is used up, so the email could not be sent. Try again tomorrow.");
  MailApp.sendEmail({ to: emails.join(','), name: 'girls learn from girls', subject, body });
}

/**
 * The addresses of everyone who wants this kind of email ('ready' or 'published') about this skill:
 * all of it, or only for skills they teach, learn or organise ('mine').
 */
function subscribers_(kind, skillId) {
  const involved = rows_('links').filter(l => String(l.skillId) === String(skillId)).map(l => key_(l.name));
  return rows_('people')
    .filter(p => wants_(p, kind) && (!wants_(p, 'mine') || involved.indexOf(key_(p.name)) >= 0))
    .map(p => String(p.email)).filter(Boolean);
}

/** A people row's email choice; blank (joined before the choice existed) means the default. */
function wants_(p, kind) {
  const v = p[kind];
  if (v === '' || v === undefined) return PREF_DEFAULTS[kind];
  return v === true || v === 'TRUE';
}

/** One email to these people, in Bcc so nobody sees the others' addresses. Nobody: nothing sent. Throws if it cannot go out. */
function mailAll_(emails, subject, body) {
  if (!emails.length) return;
  if (MailApp.getRemainingDailyQuota() < emails.length + 1) {
    throw new Error("Google's daily email limit is nearly used up, so not everyone could be emailed. Try again tomorrow.");
  }
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),   // the organiser, who deployed the app
    bcc: emails.join(','), name: 'girls learn from girls', subject, body,
  });
}

// ---------- helpers ----------

const names_ = s => String(s || '').split('\n').map(n => n.trim()).filter(Boolean);

/** Run a write under a lock, then return the fresh board. */
function locked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    fn();
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove('state');
  } finally {
    lock.releaseLock();
  }
  return getState();
}

function sheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(SHEETS[name]);
    sh.setFrozenRows(1);
    if (name === 'categories') DEFAULT_CATEGORIES.forEach((c, i) => sh.appendRow(['c' + (i + 1), c, '', new Date()]));
  }
  return sh;
}

/** Sheet rows as objects keyed by header; _row = 1-based sheet row number. */
function rows_(name) {
  const sh = sheet_(name);
  const values = sh.getDataRange().getValues();
  const head = values.shift();
  // a tab made by an older version lacks newer columns: add their headers (cells below stay blank)
  if (head.length < SHEETS[name].length) {
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
    head.splice(0, head.length, ...SHEETS[name]);
  }
  return values
    .map((r, i) => Object.assign(Object.fromEntries(head.map((h, j) => [h, r[j]])), { _row: i + 2 }))
    .filter(o => head.some(h => o[h] !== ''));
}

const clean_ = s => String(s || '').trim().replace(/\s+/g, ' ');
const key_ = s => clean_(s).toLowerCase();

/** [{id, name}] in sheet order. */
function categories_() {
  return rows_('categories').map(r => ({ id: String(r.id), name: String(r.name) }));
}

function findPerson_(name) {
  return rows_('people').find(p => key_(p.name) === key_(name));
}

const byEmail_ = email => rows_('people').find(p => key_(p.email) === key_(email));

function person_(name) {
  const p = findPerson_(name);
  if (!p) throw new Error('Please tell us who you are first.');
  return String(p.name);
}

function role_(role) {
  if (ROLES.indexOf(role) < 0) throw new Error('Unknown role.');
  return role;
}

/** Text starting with = + - @ would be run as a formula by Sheets; the ' prefix stores it as plain text. */
function safe_(s) {
  s = String(s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
