/**
 * girls learn from girls — Google Apps Script backend.
 *
 * Data lives in the Google Sheet this script is attached to, in three tabs
 * (created automatically on first use):
 *   people : name | email | joined          (name is the unique key)
 *   skills : id | title | description | categoryId | addedBy | added
 *   links  : skillId | name | role | added  (role = "teach" or "learn")
 *   categories : id | name | addedBy | added  (order = colour order on the page; max 8)
 *
 * Skills point at a category by its id, so the organiser can rename a category
 * (edit its name cell) without touching the skills. Never change an id.
 *
 * Emails stay in the sheet: they are never sent to the page.
 */

const SHEETS = {
  people: ['name', 'email', 'joined'],
  skills: ['id', 'title', 'description', 'categoryId', 'addedBy', 'added'],
  links: ['skillId', 'name', 'role', 'added'],
  categories: ['id', 'name', 'addedBy', 'added'],
};
const ROLES = ['teach', 'learn'];
// Starting categories, written to the categories tab when it is first created.
// People can add more, up to one per colour on the page. Rename or reorder them in the sheet
// freely; skills follow the id, so they keep their category.
const DEFAULT_CATEGORIES = ['Methods & stats', 'Coding', 'Tools', 'Career', 'Communication'];
const MAX_CATEGORIES = 8;

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('girls learn from girls')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// ---------- reads ----------

/** Whole board as a JSON string (names, skills, links — no emails). */
function getState() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('state');
  if (hit) return hit;
  const state = JSON.stringify({
    categories: categories_(),
    people: rows_('people').map(p => String(p.name)),
    skills: rows_('skills').map(s => ({
      id: String(s.id), title: String(s.title),
      description: String(s.description), categoryId: String(s.categoryId || ''), addedBy: String(s.addedBy),
    })),
    links: rows_('links').map(l => ({
      skillId: String(l.skillId), name: String(l.name), role: String(l.role),
    })),
  });
  cache.put('state', state, 60);
  return state;
}

/** Is this name already taken? Returns the stored spelling if so. */
function checkName(name) {
  const p = findPerson_(name);
  return { exists: !!p, name: p ? String(p.name) : clean_(name) };
}

// ---------- writes (all serialised with a lock) ----------

/** First visit: claim a unique name and leave an email. */
function join(name, email) {
  return locked_(() => {
    name = clean_(name);
    email = clean_(email).toLowerCase();
    if (name.length < 2 || name.length > 40) throw new Error('Name: 2–40 characters, please.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email looks incomplete.');
    if (findPerson_(name)) throw new Error('"' + name + '" is taken — add an initial or surname.');
    sheet_('people').appendRow([safe_(name), safe_(email), new Date()]);
  });
}

/** Add a skill (or join the existing one with the same name, keeping its category) as teacher or learner. */
function addSkill(name, title, description, role, categoryId) {
  return locked_(() => {
    const who = person_(name);
    role = role_(role);
    title = clean_(title);
    description = String(description || '').trim().slice(0, 400);
    if (!title || title.length > 30) throw new Error('Skill name: up to 30 characters, please.');
    let skill = rows_('skills').find(s => key_(s.title) === key_(title));
    if (!skill) {
      if (!categories_().some(c => c.id === String(categoryId))) throw new Error('Pick a category.');
      skill = { id: Utilities.getUuid().slice(0, 8) };
      sheet_('skills').appendRow([skill.id, safe_(title), safe_(description), String(categoryId), safe_(who), new Date()]);
    }
    const has = rows_('links').some(l =>
      String(l.skillId) === String(skill.id) && key_(l.name) === key_(who) && l.role === role);
    if (!has) sheet_('links').appendRow([String(skill.id), safe_(who), role, new Date()]);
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
    const link = rows_('links').find(l =>
      String(l.skillId) === String(skillId) && key_(l.name) === key_(who) && l.role === role);
    if (link) sheet_('links').deleteRow(link._row);
    else sheet_('links').appendRow([String(skillId), safe_(who), role, new Date()]);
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

// ---------- helpers ----------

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
  const values = sheet_(name).getDataRange().getValues();
  const head = values.shift();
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
