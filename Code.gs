/**
 * girls* learn from girls* — Google Apps Script backend.
 *
 * Data lives in the Google Sheet this script is attached to, in these tabs
 * (created automatically on first use):
 *   allowed : email | note | added   (the invite list, kept by hand: only these addresses can sign in)
 *   outbox  : kind | ref | name | detail | created   (news for the 8:00 email, see sendDigest: ready, published,
 *             signup, help, task; emptied once sent)
 *   tasks   : id | title | description | added   (things the admin needs help with; members see them)
 *   helpers : taskId | name | added   (who said they will help with a task)
 *   requests : token | email | approver | intro | created | status   (approval requests from verified newcomers;
 *             approver = a member's email or 'admin'; status open, approved, or nobody when no such member)
 *   logins  : token | email | created   (one-time sign-in links, emailed; each works once, for LINK_MINUTES)
 *   keys    : key | email | created   (one per signed-in browser. Every call sends its key and the server
 *             finds the person from it, never from a name the page sends. Delete a row to sign that
 *             browser out; taking an address off the allowed tab signs it out everywhere)
 *   people : name | email | joined | ready | published | mine | agreed   (agreed = when they accepted the code of
 *            conduct, at registration. Name and email are both unique; people
 *            sign in with a link emailed to them, the page shows the name. ready/published/mine = which emails
 *            they want, see wants_; blank = the defaults, for people who joined before the choice existed)
 *   skills : id | title | description | categoryId | addedBy | added | formerly   (formerly = its earlier
 *            names, one per line, oldest first: a rename shows on the page)
 *   links  : skillId | name | role | added  (role = "teach", "learn" or "organize")
 *   categories : id | name | addedBy | added  (order = colour order on the page; max 8)
 *   notified : skillId | sent            (skills whose "ready for a session" email went out)
 *   sessions : skillId | checks | when | zoom | published | host   (the organisers' current session for a skill;
 *              checks = ticked CHECKS, comma-separated; when = ISO time; past + published = archived)
 *   history : skillId | when | taught | organised | learned   (one row per held session, written on
 *              reactivation; one name per line in a cell)
 *
 * Skills point at a category by its id, so the admin can rename a category
 * (edit its name cell) without touching the skills. Never change an id.
 *
 * Emails stay in the sheet: they are never sent to the page. Organisers get the addresses of a skill's
 * teachers and learners by email, to schedule the session. When a skill first becomes ripe
 * (RIPE below), everyone who signed up gets one email about it, in Bcc. Publishing a session
 * emails everyone the invitation the same way.
 */

const SHEETS = {
  people: ['name', 'email', 'joined', 'ready', 'published', 'mine', 'agreed'],
  skills: ['id', 'title', 'description', 'categoryId', 'addedBy', 'added', 'formerly'],
  links: ['skillId', 'name', 'role', 'added'],
  categories: ['id', 'name', 'addedBy', 'added'],
  notified: ['skillId', 'sent'],
  sessions: ['skillId', 'checks', 'when', 'zoom', 'published', 'host'],
  history: ['skillId', 'when', 'taught', 'organised', 'learned'],
  allowed: ['email', 'note', 'added'],
  requests: ['token', 'email', 'approver', 'intro', 'created', 'status'],
  tasks: ['id', 'title', 'description', 'added'],
  outbox: ['kind', 'ref', 'name', 'detail', 'created'],
  helpers: ['taskId', 'name', 'added'],
  logins: ['token', 'email', 'created'],
  keys: ['key', 'email', 'created'],
};
const ROLES = ['teach', 'learn', 'organize'];
// A skill is ripe, ready for a session, with this many teachers and learners: its bubble hops and it
// is news in the morning email. (Anyone can organise a skill at any time.) The page reads it from getState.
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
// How long an emailed sign-in link works.
const LINK_MINUTES = 30;
// Anyone can verify an address, so links to addresses not on the list are capped (per ~6 hours): the
// app cannot be used to flood someone's inbox or the daily email allowance.
const NEW_LINKS = 10;
// Approval requests a newcomer may send to members, and how long an Approve link works.
const MAX_ASKS = 3;
const APPROVE_DAYS = 14;
// Of Google's daily email allowance (~100 recipients on a free account), emails to everyone leave this
// many for one-to-one emails (sign-in links, approvals, contacts), so a big announcement can never stop
// people from signing in that day.
const MAIL_RESERVE = 20;

// The page lives on GitHub Pages (index.html in the repository); emails link there. This script is
// only its server: the page calls it through doPost.
const PAGE_URL = 'https://just-meng.github.io/girls-learn-from-girls/';

// What the page may call. Everything else (sendDigest, setupDigest, helpers) cannot be reached from outside.
const API = { getState, requestLink, redeem, signOut, prefs, join, setPrefs, addSkill, editSkill, addCategory, toggle, removeSkill,
  check, publish, reactivate, askApproval, approve, addTask, removeTask, helpTask };

/**
 * The page's requests: a JSON body {fn, args}, answered with {ok, result} or {ok: false, error}. The page
 * sends them without any Google login, which is what makes the board work for people signed in to
 * several Google accounts (Google's own page channel fails for them).
 */
function doPost(e) {
  fresh_();
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request.' }); }
  const fn = Object.prototype.hasOwnProperty.call(API, req.fn) ? API[req.fn] : null;
  if (!fn) return json_({ ok: false, error: 'Unknown request.' });
  try {
    return json_({ ok: true, result: fn(...(Array.isArray(req.args) ? req.args : [])) });
  } catch (err) {
    return json_({ ok: false, error: err.message });
  }
}

const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

/** Opening the script's own address: point to the board. */
function doGet() {
  return HtmlService.createHtmlOutput('<p style="font:16px sans-serif">The board is at <a href="' + PAGE_URL + '" target="_top">'
    + PAGE_URL + '</a>.</p>').setTitle('girls* learn from girls*');
}

// ---------- reads ----------

// rules the page needs too, so they live in one place
const rules_ = () => ({ ripe: RIPE, checks: CHECKS, maxCategories: MAX_CATEGORIES, prefDefaults: PREF_DEFAULTS });

/**
 * The board as a JSON string: ripe rule, categories, names, skills, links, sessions, history. Anyone with
 * the page can see it; every action needs a key (see me_). Also says who is asking: access 'in' with me
 * (their name), 'join' (signed in, no name yet) or 'out'. Never emails.
 */
function getState(key) {
  // in: a member. join: verified, not registered yet. pending: registered, waiting for approval. out: no key.
  const email = keyEmail_(key), ok = !!email && allowed_(email), reg = email ? byEmail_(email) : null, p = ok ? reg : null;
  const access = !email ? 'out' : !reg ? 'join' : ok ? 'in' : 'pending';
  return '{"access":"' + access + '","admin":' + (ok && isAdmin_(email)) + ',"me":' + JSON.stringify(p ? String(p.name) : '')
    + ',' + (ok ? board_() : public_(board_())).slice(1);
}

/**
 * What people who are not approved see: the skills and how many teach, learn and organise each, so
 * the bubbles look the same; but no names, no host and no Zoom link.
 */
function public_(board) {
  const b = JSON.parse(board);
  b.people = [];
  b.tasks = [];
  b.skills = b.skills.map(k => ({ ...k, addedBy: '' }));
  b.links = b.links.map(l => ({ ...l, name: '' }));
  b.sessions = b.sessions.map(x => ({ ...x, host: '', zoom: '' }));
  b.history = b.history.map(h => ({ ...h, taught: h.taught.map(() => ''), organised: h.organised.map(() => ''), learned: h.learned.map(() => '') }));
  return JSON.stringify(b);
}

/** The whole board, cached for a minute. */
function board_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('state');
  if (hit) return hit;
  const state = JSON.stringify({
    ...rules_(),
    categories: categories_(),
    people: rows_('people').filter(p => allowed_(p.email)).map(p => String(p.name)),   // not those waiting for approval
    skills: rows_('skills').map(s => ({
      id: String(s.id), title: String(s.title),
      description: String(s.description), categoryId: String(s.categoryId || ''), addedBy: String(s.addedBy),
      formerly: names_(s.formerly),
    })),
    links: rows_('links').map(l => ({
      skillId: String(l.skillId), name: String(l.name), role: String(l.role),
    })),
    tasks: rows_('tasks').map(t => ({
      id: String(t.id), title: String(t.title), description: String(t.description),
      helpers: rows_('helpers').filter(h => String(h.taskId) === String(t.id)).map(h => String(h.name)),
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

// ---------- signing in: an emailed link, no passwords ----------

/**
 * Step 1: email a one-time sign-in link, if the address is on the allowed tab. The answer is the same
 * either way, so the page never reveals who is on the list. At most one link per address per minute.
 */
function requestLink(email) {
  email = clean_(email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email looks incomplete.');
  const cache = CacheService.getScriptCache();
  if (cache.get('link:' + email)) return true;
  if (!allowed_(email)) {
    const n = Number(cache.get('newlinks') || 0);
    if (n >= NEW_LINKS) return true;
    cache.put('newlinks', String(n + 1), 21600);
  }
  const token = secret_();
  withLock_(() => {
    // one live link per address; expired ones are tidied away
    const old = rows_('logins').filter(r => expired_(r) || key_(r.email) === email);
    old.map(r => r._row).sort((a, b) => b - a).forEach(r => sheet_('logins').deleteRow(r));
    sheet_('logins').appendRow(["'" + token, email, new Date()]);
  });
  mailTo_([email], 'Your sign-in link for girls* learn from girls*',
    'Open this link to sign in:\n' + PAGE_URL + '?login=' + token + '\n\n'
      + 'It works once, within ' + LINK_MINUTES + ' minutes, and signs in the browser you open it in. '
      + 'If you did not ask for it, you can ignore this email.\n');
  cache.put('link:' + email, '1', 60);
  return true;
}

/** Step 2: the page was opened from the link. Trade the token for a key that this browser keeps. */
function redeem(token) {
  return withLock_(() => {
    const row = rows_('logins').find(r => String(r.token) === String(token));
    if (row) sheet_('logins').deleteRow(row._row);   // works once
    if (!row || expired_(row)) throw new Error('This sign-in link has expired or was already used. Ask for a new one.');
    const key = secret_();
    sheet_('keys').appendRow(["'" + key, String(row.email), new Date()]);
    return { key };
  });
}

// ---------- approval: a verified newcomer is let in by a member, or by the admin ----------

/**
 * Ask a member to approve me, by their email; or, with no member, introduce myself to the admin. The
 * answer is the same whether or not the member exists, so nobody can test who is registered. Each
 * newcomer has MAX_ASKS requests to members (counting ones to non-members) and MAX_ASKS to the admin.
 */
function askApproval(key, member, intro) {
  const email = keyEmail_(key);
  if (!email) throw new Error('Please sign in again.');
  if (allowed_(email)) throw new Error('You are already in.');
  const me = byEmail_(email);
  if (!me) throw new Error('Please register first.');
  const who = String(me.name) + ' (' + email + ')';
  member = clean_(member).toLowerCase();
  intro = clean_(intro).slice(0, 300);
  if (!member && intro.length < 2) throw new Error('Introduce yourself in a line, please.');
  const admin = Session.getEffectiveUser().getEmail();
  const to = member ? (allowed_(member) && byEmail_(member) ? member : '') : admin;
  const token = secret_();
  withLock_(() => {
    const mine = rows_('requests').filter(r => key_(r.email) === email && (String(r.approver) === 'admin') === !member);
    if (mine.length >= MAX_ASKS) {
      throw new Error(member ? 'You have asked three times. If you know no one, introduce yourself to the admin instead.'
        : 'You have written to the admin three times. Please wait for an answer.');
    }
    sheet_('requests').appendRow(["'" + token, email, member || 'admin', safe_(intro), new Date(), to ? 'open' : 'nobody']);
  });
  if (!to) return true;
  try {
    mailTo_([to], who + ' asks to join girls* learn from girls*',
      who + ' has confirmed this address and asks to join.\n' + (intro ? '\nThey write: "' + intro + '"\n' : '')
        + '\nApprove only people you know and trust; every approval is recorded. To approve, open:\n'
        + PAGE_URL + '?approve=' + token + '\n\nOtherwise, just ignore this email.\n');
  } catch (e) {
    console.error('Approval request from ' + email + ' not sent: ' + e.message);   // the answer must not differ
  }
  return true;
}

/** Opened from an Approve link: let the newcomer in, record who approved, and tell them. */
function approve(token) {
  const req = withLock_(() => {
    const r = rows_('requests').find(x => String(x.token) === String(token) && x.status === 'open');
    if (!r || Date.now() - new Date(r.created).getTime() > APPROVE_DAYS * 864e5) {
      throw new Error('This approval link was already used or has expired.');
    }
    sheet_('requests').getRange(r._row, SHEETS.requests.indexOf('status') + 1, 1, 1).setValues([['approved']]);
    if (!allowed_(r.email)) sheet_('allowed').appendRow([String(r.email), 'approved by ' + r.approver, new Date()]);
    return r;
  });
  mailTo_([String(req.email)], "You're in: girls* learn from girls*",
    'You have been approved. You can now add skills, sign up to learn, teach or organise, and see who is taking part:\n'
      + PAGE_URL + '\n\nIn the browser you confirmed your address with, you are signed in already.\n');
  return { email: String(req.email) };
}

/** Sign this browser out: its key stops working. */
function signOut(key) {
  withLock_(() => {
    const row = key && rows_('keys').find(r => String(r.key) === String(key));
    if (row) sheet_('keys').deleteRow(row._row);
  });
  return true;
}

/** Someone's email choices (true/false each), for the page to show and change. */
function prefs(key) {
  const p = byEmail_(keyEmail_(key));
  if (!p) throw new Error('Please sign in first.');
  return { ready: wants_(p, 'ready'), published: wants_(p, 'published'), mine: wants_(p, 'mine') };
}

// ---------- writes (all serialised with a lock) ----------

/**
 * Registration, right after the first sign-in link: a unique name to show, which emails to get, and
 * agreeing to the code of conduct. The email is the one the link went to. Anyone verified can register;
 * taking part also needs approval (askApproval), unless the address is on the allowed tab. Left out,
 * the email choices are PREF_DEFAULTS.
 */
function join(key, name, agreed, ready, published, mine) {
  return locked_(key, () => {
    name = clean_(name);
    const email = keyEmail_(key);
    if (!email) throw new Error('Please sign in again.');
    if (agreed !== true) throw new Error('Please agree to the code of conduct.');
    if (name.length < 2 || name.length > 40) throw new Error('Name: 2–40 characters, please.');
    if (byEmail_(email)) throw new Error('You have already joined.');
    if (findPerson_(name)) throw new Error('"' + name + '" is taken — add an initial or surname.');
    const pick = (v, k) => v === undefined ? PREF_DEFAULTS[k] : !!v;
    sheet_('people').appendRow([safe_(name), safe_(email), new Date(), pick(ready, 'ready'), pick(published, 'published'), pick(mine, 'mine'), new Date()]);
  });
}

/** Change which emails someone gets. */
function setPrefs(key, ready, published, mine) {
  return locked_(key, () => {
    const p = byEmail_(keyEmail_(key));
    if (!p) throw new Error('Please sign in first.');
    const col = SHEETS.people.indexOf('ready') + 1;
    sheet_('people').getRange(p._row, col, 1, 3).setValues([[!!ready, !!published, !!mine]]);
  });
}

/** Add a skill (or join the existing one with the same name, keeping its category) as teacher or learner. */
function addSkill(key, title, description, role, categoryId) {
  return locked_(key, () => {
    const who = me_(key);
    role = role_(role);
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
function addCategory(key, category) {
  return locked_(key, () => {
    const who = me_(key);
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
function toggle(key, skillId, role) {
  return locked_(key, () => {
    const who = me_(key);
    role = role_(role);
    if (!rows_('skills').some(s => String(s.id) === String(skillId))) throw new Error('That skill no longer exists.');
    if (past_(skillId)) throw new Error('That session is over. Reactivate it to start a new round.');
    const link = rows_('links').find(l =>
      String(l.skillId) === String(skillId) && key_(l.name) === key_(who) && l.role === role);
    if (link) sheet_('links').deleteRow(link._row);
    else {
      signUp_(who, skillId, role);
    }
    notifyRipe_(skillId);
  });
}

/**
 * Change a skill's name, description and category: anyone on it (learning, teaching or organising), and the
 * admin. Once its session is over, only the admin, so the record of what was held stays put. A new name
 * keeps the old one in formerly, so nobody's skill quietly becomes something else.
 */
function editSkill(key, skillId, title, description, categoryId) {
  return locked_(key, () => {
    const who = me_(key);
    const skill = rows_('skills').find(s => String(s.id) === String(skillId));
    if (!skill) throw new Error('That skill has been removed.');
    if (!isAdmin_(keyEmail_(key))) {
      if (past_(skillId)) throw new Error('That session is over: only the admin can edit it now.');
      if (!rows_('links').some(l => String(l.skillId) === String(skillId) && key_(l.name) === key_(who)))
        throw new Error('Only people on this skill can edit it.');
    }
    title = clean_(title);
    description = String(description || '').trim().slice(0, 400);
    if (!title || title.length > 30) throw new Error('Skill name: up to 30 characters, please.');
    if (rows_('skills').some(s => s !== skill && key_(s.title) === key_(title))) throw new Error(`There is already a skill called "${title}".`);
    if (!categories_().some(c => c.id === String(categoryId))) throw new Error('Pick a category.');
    const col = SHEETS.skills.indexOf('title') + 1;
    sheet_('skills').getRange(skill._row, col, 1, 3).setValues([[safe_(title), safe_(description), String(categoryId)]]);
    if (key_(skill.title) !== key_(title)) {   // a new name, not just new spelling or capitals
      sheet_('skills').getRange(skill._row, SHEETS.skills.indexOf('formerly') + 1, 1, 1)
        .setValues([[safe_([...names_(skill.formerly), String(skill.title)].join('\n'))]]);
    }
  });
}

/**
 * Remove a skill. Whoever added it can, while nobody else has joined it in any role; the admin can
 * always, which also removes everyone's sign-ups and its session and history.
 */
function removeSkill(key, skillId) {
  return locked_(key, () => {
    const who = me_(key);
    const skill = rows_('skills').find(s => String(s.id) === String(skillId));
    if (!skill) return;
    const links = rows_('links').filter(l => String(l.skillId) === String(skillId));
    if (!isAdmin_(keyEmail_(key))) {
      if (key_(skill.addedBy) !== key_(who)) throw new Error('Only the person who added it can remove it.');
      if (links.some(l => key_(l.name) !== key_(who))) throw new Error('Others have joined this skill already.');
    }
    const ofSkill = tab => rows_(tab).filter(r => String(r.skillId) === String(skillId)).map(r => [tab, r]);
    const rows = [['skills', skill], ...links.map(l => ['links', l]), ...ofSkill('sessions'), ...ofSkill('notified'), ...ofSkill('history')];
    // delete bottom-up within each tab so row numbers stay valid
    rows.sort((a, b) => b[1]._row - a[1]._row).forEach(([tab, r]) => sheet_(tab).deleteRow(r._row));
  });
}

// ---------- tasks: the admin asks for help ----------

/** The admin (the account the app runs as) posts a task. */
function addTask(key, title, description) {
  return locked_(key, () => {
    admin_(key);
    title = clean_(title);
    if (!title || title.length > 40) throw new Error('Task: up to 40 characters, please.');
    const id = Utilities.getUuid().slice(0, 8);
    sheet_('tasks').appendRow([id, safe_(title), safe_(String(description || '').trim().slice(0, 400)), new Date()]);
    queue_('task', id);   // the ad goes out in the morning email
  });
}

/** The admin removes a task (done, or no longer needed), with its helpers. */
function removeTask(key, taskId) {
  return locked_(key, () => {
    admin_(key);
    const rows = [...rows_('helpers').filter(h => String(h.taskId) === String(taskId)).map(h => ['helpers', h]),
      ...rows_('tasks').filter(t => String(t.id) === String(taskId)).map(t => ['tasks', t])];
    rows.sort((a, b) => b[1]._row - a[1]._row).forEach(([tab, r]) => sheet_(tab).deleteRow(r._row));
  });
}

/** "I'll help", tapped again to take it back. New helpers are in the admin's morning email, with their address. */
function helpTask(key, taskId) {
  return locked_(key, () => {
    const who = me_(key);
    const task = rows_('tasks').find(t => String(t.id) === String(taskId));
    if (!task) throw new Error('That task no longer exists.');
    const mine = rows_('helpers').find(h => String(h.taskId) === String(taskId) && key_(h.name) === key_(who));
    if (mine) { sheet_('helpers').deleteRow(mine._row); return; }
    sheet_('helpers').appendRow([String(taskId), safe_(who), new Date()]);
    queue_('help', taskId, who);
  });
}

const isAdmin_ = email => !!email && key_(email) === key_(Session.getEffectiveUser().getEmail());

function admin_(key) {
  me_(key);
  if (!isAdmin_(keyEmail_(key))) throw new Error('Only the admin can do that.');
}

// ---------- sessions (organisers only) ----------

/** Tick or untick one checklist item. */
function check(key, skillId, item, on) {
  return locked_(key, () => {
    organiser_(key, skillId);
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
function publish(key, skillId, when, host, zoom) {
  return locked_(key, () => {
    organiser_(key, skillId);
    const s = currentSession_(skillId);
    if (CHECKS.some(c => s.checks.indexOf(c) < 0)) throw new Error('Tick off the checklist first.');
    const t = new Date(when);
    if (isNaN(t.getTime())) throw new Error('Pick a date and time.');
    if (t <= new Date()) throw new Error('That time has already passed.');
    host = clean_(host);
    if (host.length < 2 || host.length > 40) throw new Error('Host: 2–40 characters, please.');
    zoom = clean_(zoom);
    if (!/^https:\/\/\S+$/.test(zoom)) throw new Error('The Zoom link should start with https://');
    if (t - new Date() < 864e5) {   // within a day: the morning email could come too late, so email at once
      const skill = rows_('skills').find(k => String(k.id) === String(skillId));
      const day = Utilities.formatDate(t, Session.getScriptTimeZone(), 'EEEE d MMMM yyyy, HH:mm z');
      mailAll_(subscribers_('published', skillId), (s.published ? 'Changed: ' : 'Invitation: ') + '"' + skill.title + '" on ' + day,
        (s.published ? 'The session has changed. ' : '') + 'You are invited to "' + skill.title + '".\n\n'
          + 'When: ' + day + '\nHosted by: ' + host + '\nJoin on Zoom: ' + zoom + '\n\n'
          + 'Who teaches and who signed up: ' + PAGE_URL + '\n');
    } else queue_('published', skillId, '', s.published ? 'changed' : 'new');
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
function reactivate(key, skillId, role) {
  return locked_(key, () => {
    const who = me_(key);
    if (role !== 'teach' && role !== 'learn') throw new Error('Choose whether you want to learn or can teach.');
    if (!past_(skillId)) throw new Error('Only a past session can be reactivated.');
    const links = rows_('links').filter(l => String(l.skillId) === String(skillId));
    // one name per line: names may contain commas
    const inRole = r => safe_(links.filter(l => l.role === r).map(l => String(l.name)).join('\n'));
    sheet_('history').appendRow([String(skillId), "'" + currentSession_(skillId).when, inRole('teach'), inRole('organize'), inRole('learn')]);
    const rows = [['sessions', sessionRow_(skillId)],
      ...links.map(l => ['links', l]),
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

function organiser_(key, skillId) {
  const who = me_(key);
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
  // Organisers get the contacts once the skill is ready (here, or in notifyRipe_ when it becomes ready);
  // until then sign-ups are no news for them, as the contacts will include them.
  const ready = ripe_(skillId);
  if (role === 'organize' && ready) sendContacts_(who, skillId);   // first, so a failed email leaves no half-made organiser
  if (drop) sheet_('links').deleteRow(drop._row);
  sheet_('links').appendRow([String(skillId), safe_(who), role, new Date()]);
  if (role !== 'organize' && ready) tellOrganisers_(who, skillId, role);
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
      + 'Anyone who signs up later is in your morning email.\n' + PAGE_URL + '\n');
}

/** A new teacher or learner is news for the skill's organisers (except the person themselves), in the morning email. */
function tellOrganisers_(who, skillId, role) {
  // only those organising now: anyone who starts later gets this person in their contacts email
  const organisers = rows_('links').filter(l => String(l.skillId) === String(skillId) && l.role === 'organize' && key_(l.name) !== key_(who));
  if (organisers.length) queue_('signup', skillId, who, role + ':' + organisers.map(l => String(l.name)).join('\n'));
}

const emailOf_ = name => String((findPerson_(name) || {}).email || '');

// ---------- ripe ----------

/** Has the skill enough teachers and learners for a session? */
function ripe_(skillId) {
  const links = rows_('links').filter(l => String(l.skillId) === String(skillId));
  return Object.keys(RIPE).every(role => links.filter(l => l.role === role).length >= RIPE[role]);
}

/**
 * The first time a skill is ripe, it is news for the morning email who signed up (in Bcc, so nobody sees the others'
 * addresses). Once per skill, even if it drops below and becomes ripe again. A failed send (e.g. the
 * daily quota) never fails the tap that triggered it; the skill is then not marked, so the next tap
 * on it tries again.
 */
function notifyRipe_(skillId) {
  if (!ripe_(skillId) || rows_('notified').some(n => String(n.skillId) === String(skillId))) return;
  sheet_('notified').appendRow([String(skillId), new Date()]);
  queue_('ready', skillId);
  // organisers who signed up before it was ready get the contacts now
  rows_('links').filter(l => String(l.skillId) === String(skillId) && l.role === 'organize').forEach(l => {
    try { sendContacts_(String(l.name), skillId); } catch (e) { console.error('No contacts email to ' + l.name + ': ' + e.message); }
  });
}

/** One email to these addresses (they see each other). Throws if it cannot go out. */
function mailTo_(emails, subject, body) {
  if (MailApp.getRemainingDailyQuota() < emails.length) throw new Error("Google's daily email limit is used up, so the email could not be sent. Try again tomorrow.");
  MailApp.sendEmail({ to: emails.join(','), name: 'girls* learn from girls*', subject, body });
}

/**
 * The addresses of everyone who wants this kind of email ('ready' or 'published') about this skill:
 * all of it, or only for skills they teach, learn or organise ('mine').
 */
function subscribers_(kind, skillId) {
  const involved = rows_('links').filter(l => String(l.skillId) === String(skillId)).map(l => key_(l.name));
  const invited = rows_('allowed').map(a => key_(a.email));   // taken off the list: no more emails
  return rows_('people')
    .filter(p => invited.indexOf(key_(p.email)) >= 0)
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
  if (MailApp.getRemainingDailyQuota() < emails.length + 1 + MAIL_RESERVE) {
    throw new Error("Google's daily email limit is nearly used up, so not everyone could be emailed. Try again tomorrow.");
  }
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),   // the admin, who deployed the app
    bcc: emails.join(','), name: 'girls* learn from girls*', subject, body,
  });
}

// ---------- the morning email ----------

const DIGEST_SUBJECT = 'News from girls* learn from girls*';

/** Save a piece of news for the next morning email. */
function queue_(kind, ref, name, detail) {
  sheet_('outbox').appendRow([kind, String(ref), safe_(name || ''), detail || '', new Date()]);
}

/**
 * Run every morning at 8 by a trigger (setupDigest). Each approved person gets one email with the news
 * for them, by their email choices; nobody with no news gets one. The outbox is emptied once sent. If
 * the emails would dip into MAIL_RESERVE, nothing is sent and the news waits for the next morning.
 * Calling it early only sends the news early: nothing is ever sent twice.
 */
function sendDigest() {
  withLock_(() => {   // (withLock_ starts with fresh reads)
    const items = rows_('outbox');
    if (!items.length) return;
    const of = kind => items.filter(i => i.kind === kind);
    const uniq = list => list.filter((x, i) => list.indexOf(x) === i);
    const skill = id => rows_('skills').find(k => String(k.id) === String(id));
    const task = id => rows_('tasks').find(t => String(t.id) === String(id));
    const links = rows_('links');
    const inSkill = (id, role) => links.filter(l => String(l.skillId) === String(id) && (!role || l.role === role)).map(l => String(l.name));
    const tz = Session.getScriptTimeZone();
    const url = PAGE_URL;
    const mails = [];
    rows_('people').filter(p => allowed_(p.email)).forEach(p => {
      const me = String(p.name), mine = id => inSkill(id).some(n => key_(n) === key_(me));
      const wants = (kind, id) => wants_(p, kind) && (!wants_(p, 'mine') || mine(id));
      const lines = [];
      uniq(of('ready').map(i => String(i.ref))).forEach(id => {
        const k = skill(id);
        if (!k || past_(id) || !wants('ready', id)) return;
        const t = inSkill(id, 'teach');
        lines.push('"' + k.title + '" is ready for a session: ' + t.join(', ') + (t.length > 1 ? ' teach, ' : ' teaches, ')
          + inSkill(id, 'learn').length + ' want to learn.');
      });
      uniq(of('published').map(i => String(i.ref))).forEach(id => {
        const k = skill(id), x = currentSession_(id);
        if (!k || !x.published || new Date(x.when) <= new Date() || !wants('published', id)) return;
        const day = Utilities.formatDate(new Date(x.when), tz, 'EEEE d MMMM yyyy, HH:mm z');
        const isNew = of('published').some(i => String(i.ref) === id && i.detail === 'new');
        lines.push((isNew ? 'Session: "' + k.title + '" on ' : 'Changed: "' + k.title + '" now on ') + day
          + ', hosted by ' + x.host + '. Zoom: ' + x.zoom);
      });
      of('signup').forEach(i => {
        const k = skill(i.ref);
        const [role, to] = String(i.detail).split(':');
        if (!k || !to.split('\n').some(n => key_(n) === key_(me))) return;
        lines.push('For "' + k.title + '", which you organise: ' + i.name + ' <' + emailOf_(i.name) + '> '
          + (role === 'teach' ? 'can teach.' : 'wants to learn.'));
      });
      if (isAdmin_(p.email)) {
        uniq(of('help').map(i => i.ref + '\n' + i.name)).forEach(x => {
          const [id, who] = x.split('\n'), t = task(id);
          if (!t || !rows_('helpers').some(h => String(h.taskId) === id && key_(h.name) === key_(who))) return;   // taken back
          lines.push(who + ' <' + emailOf_(who) + '> will help with "' + t.title + '".');
        });
      } else if (wants_(p, 'ready') || wants_(p, 'published')) {   // ads are for everyone who gets any news
        uniq(of('task').map(i => String(i.ref))).forEach(id => {
          const t = task(id);
          if (t) lines.push('Help wanted: "' + t.title + '".' + (t.description ? ' ' + t.description : ''));
        });
      }
      if (lines.length) mails.push({ to: String(p.email), body: 'Good morning! Here is the news for you:\n\n'
        + lines.map(l => '• ' + l).join('\n') + '\n\nOpen the board: ' + url + '\nTo change which emails you get, use the 👤 button there.\n' });
    });
    if (MailApp.getRemainingDailyQuota() < mails.length + MAIL_RESERVE) {
      console.error('Morning email postponed: not enough of the daily email allowance left.');
      return;
    }
    mails.forEach(m => mailTo_([m.to], DIGEST_SUBJECT, m.body));
    items.map(i => i._row).sort((a, b) => b - a).forEach(r => sheet_('outbox').deleteRow(r));
  });
}

/** Run once from the Apps Script editor after deploying: sends the morning email daily at 8. */
function setupDigest() {
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'sendDigest')) return 'already set up';
  ScriptApp.newTrigger('sendDigest').timeBased().everyDays(1).atHour(8).create();
  return 'set up: daily at 8';
}

// ---------- helpers ----------

const names_ = s => String(s || '').split('\n').map(n => n.trim()).filter(Boolean);

/** Run fn under the script lock and return its result. */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  fresh_();   // read again under the lock: another request may have written since
  try {
    const r = fn();
    SpreadsheetApp.flush();
    CacheService.getScriptCache().remove('state');
    return r;
  } finally {
    lock.releaseLock();
  }
}

/** Run a write under a lock, then return the fresh board as this key sees it. */
function locked_(key, fn) {
  withLock_(fn);
  return getState(key);
}

// Reading a tab is the slow part of every request, so each tab is read once per request and kept
// (memo_), and a write to a tab drops its copy. Apps Script starts every request afresh, so nothing is
// kept between requests; fresh_() starts over where one process serves many calls (tests, preview), and
// when a request takes the lock, so a write never builds on what another request changed meanwhile.
let memo_ = {}, sheets_ = {};
function fresh_() { memo_ = {}; sheets_ = {}; }

function sheet_(name) {
  if (sheets_[name]) return sheets_[name];
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(SHEETS[name]);
    sh.setFrozenRows(1);
    if (name === 'categories') DEFAULT_CATEGORIES.forEach((c, i) => sh.appendRow(['c' + (i + 1), c, '', new Date()]));
  }
  const drop = () => { delete memo_[name]; };
  return (sheets_[name] = {
    appendRow: r => { drop(); sh.appendRow(r); },
    deleteRow: n => { drop(); sh.deleteRow(n); },
    getRange: (...a) => { drop(); return sh.getRange(...a); },
    getDataRange: () => sh.getDataRange(),
  });
}

/** Sheet rows as objects keyed by header; _row = 1-based sheet row number. */
function rows_(name) {
  if (memo_[name]) return memo_[name];
  const sh = sheet_(name);
  const values = sh.getDataRange().getValues();
  const head = values.shift();
  // a tab made by an older version lacks newer columns: add their headers (cells below stay blank)
  if (head.length < SHEETS[name].length) {
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]);
    head.splice(0, head.length, ...SHEETS[name]);
  }
  return (memo_[name] = values
    .map((r, i) => Object.assign(Object.fromEntries(head.map((h, j) => [h, r[j]])), { _row: i + 2 }))
    .filter(o => head.some(h => o[h] !== '')));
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

const byEmail_ = email => email ? rows_('people').find(p => key_(p.email) === key_(email)) : undefined;

const allowed_ = email => rows_('allowed').some(a => key_(a.email) === key_(email));
const expired_ = r => Date.now() - new Date(r.created).getTime() > LINK_MINUTES * 60000;
/** A long random secret, for sign-in links and keys. */
const secret_ = () => (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');

/** The email a browser's key belongs to, while that address is on the allowed tab; else ''. */
function keyEmail_(key) {
  if (!key) return '';
  const k = rows_('keys').find(r => String(r.key) === String(key));
  return k ? String(k.email) : '';
}

/** The name of the person this key belongs to. Every write starts here: the page never says who it is. */
function me_(key) {
  const email = keyEmail_(key);
  if (!email) throw new Error('Please sign in again.');
  if (!allowed_(email)) throw new Error('You can take part once a member approves you.');
  const p = byEmail_(email);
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
