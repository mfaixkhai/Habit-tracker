/**
 * Habit Tracker backend: a Google Apps Script web app that stores everything in this Google Sheet.
 *
 * Setup (see docs/google-sheets-setup.md):
 *   1. Paste this file into Extensions → Apps Script of a blank Google Sheet.
 *   2. Run `setup` once. It creates the tabs below.
 *   3. Deploy → New deployment → Web app, execute as "Me", access "Anyone". Copy the link.
 *
 * The app sends POST requests whose body is JSON: {action, token?, ...}. Every answer is JSON:
 *   {ok: true, ...}   or   {ok: false, error: "plain-language message"}
 *
 * Security: PINs and recovery codes are kept only as salted SHA-256 hashes. Every action except
 * signup/signin/recover needs a session token, and the server checks who may do what
 * (only a group's leader can rename it, remove members or delete it; nobody can reset anyone else's PIN).
 */

var TABS = {
  Members:      ['id', 'name', 'color', 'salt', 'pinHash', 'recoveryHash', 'code', 'joined', 'goalMeta', 'photo'],
  Sessions:     ['token', 'memberId', 'created'],
  Habits:       ['id', 'memberId', 'name', 'emoji', 'points', 'days', 'created', 'shared', 'goal', 'groups'],   // groups: '' = every group, '-' = none, else ids
  Checkins:     ['memberId', 'date', 'habitId', 'points'],
  Groups:       ['id', 'name', 'code', 'leaderId', 'created', 'photo'],
  GroupMembers: ['groupId', 'memberId', 'joined'],
  Friends:      ['fromId', 'toId', 'status', 'created'],   // status: pending | accepted
};

/* ------------------------------------------------------------------ setup */

function setup() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(TABS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var header = TABS[name];
    sh.getRange(1, 1, sh.getMaxRows(), header.length).setNumberFormat('@');   // keep dates and codes as plain text
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  return 'Habit Tracker tabs are ready.';
}

/* ------------------------------------------------------------- web entry */

function doGet() {
  return json_({ ok: true, app: 'habit-tracker', message: 'Backend is running. The app talks to this link with POST requests.' });
}

function doPost(e) {
  var req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'Bad request.' }); }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return json_(handle_(req));
  } catch (err) {
    return json_({ ok: false, error: err && err.userMessage ? err.userMessage : 'Something went wrong. Try again.' });
  } finally {
    lock.releaseLock();
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(msg) { var e = new Error(msg); e.userMessage = msg; throw e; }

var PUBLIC_ACTIONS = { signup: 1, signin: 1, recover: 1 };

function handle_(req) {
  var action = String(req.action || '');
  var fn = ACTIONS[action];
  if (!fn) fail_('Unknown action.');
  var me = null;
  if (!PUBLIC_ACTIONS[action]) {
    me = memberForToken_(req.token);
    if (!me) return { ok: false, error: 'Please sign in again.', signedOut: true };
  }
  var out = fn(req, me) || {};
  out.ok = true;
  return out;
}

/* --------------------------------------------------------- sheet helpers */

function sheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) fail_('The Sheet is not set up yet. Run setup in Apps Script.');
  return sh;
}
function all_(name) {
  var sh = sheet_(name), header = TABS[name], last = sh.getLastRow();
  if (last < 2) return [];
  var values = sh.getRange(2, 1, last - 1, header.length).getValues();
  return values.map(function (row, i) {
    var o = { _row: i + 2 };
    header.forEach(function (h, c) { o[h] = text_(row[c]); });
    return o;
  });
}
function text_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  return v === null || v === undefined ? '' : String(v);
}
function insert_(name, obj) {
  sheet_(name).appendRow(TABS[name].map(function (h) { return obj[h] === undefined ? '' : String(obj[h]); }));
}
function update_(name, row, patch) {
  var sh = sheet_(name), header = TABS[name];
  Object.keys(patch).forEach(function (k) {
    var c = header.indexOf(k);
    if (c >= 0) sh.getRange(row._row, c + 1).setValue(String(patch[k]));
  });
}
function removeRows_(name, rows) {   // delete bottom-up so row numbers stay valid
  var sh = sheet_(name);
  rows.map(function (r) { return r._row; }).sort(function (a, b) { return b - a; })
    .forEach(function (r) { sh.deleteRow(r); });
}

/* ------------------------------------------------------- small utilities */

function hash_(salt, secret) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + secret, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function id_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function randomFrom_(alphabet, n) {
  var s = '';
  for (var i = 0; i < n; i++) s += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
  return s;
}
function today_(req) {
  var t = String(req.today || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}
function dow_(key) { var p = key.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).getDay(); }
function addDays_(key, n) {
  var p = key.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2] + n);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function pinProblem_(pin) {
  pin = String(pin || '');
  if (!/^\d{4}$/.test(pin)) return 'PIN must be exactly 4 digits.';
  if (/^(\d)\1{3}$/.test(pin) || '0123456789'.indexOf(pin) >= 0 || '9876543210'.indexOf(pin) >= 0) return 'Too easy to guess. Try another.';
  return '';
}
function cleanName_(n, max) { return String(n || '').replace(/\s+/g, ' ').trim().slice(0, max); }
function sameName_(a, b) { return a.toLowerCase() === b.toLowerCase(); }
function publicMe_(m) {
  return { id: m.id, name: m.name, color: m.color, code: m.code, joined: m.joined, photo: m.photo || '', goalMeta: goalMeta_(m) };
}
function goalMeta_(m) { try { return m.goalMeta ? JSON.parse(m.goalMeta) : { order: [], meta: {} }; } catch (e) { return { order: [], meta: {} }; } }
// which groups a habit counts for: null = every group (habits from before this setting), [] = none
function habitGroups_(h) { return h.groups === '' || h.groups === undefined ? null : h.groups === '-' ? [] : h.groups.split(','); }
function habitInGroup_(h, gid) { var g = habitGroups_(h); return g === null || g.indexOf(gid) >= 0; }
function photoOk_(p) { p = String(p || ''); return p === '' || (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(p) && p.length <= 45000); }

function memberForToken_(token) {
  if (!token) return null;
  var s = all_('Sessions').filter(function (x) { return x.token === String(token); })[0];
  if (!s) return null;
  return all_('Members').filter(function (m) { return m.id === s.memberId; })[0] || null;
}
function newSession_(memberId) {
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  insert_('Sessions', { token: token, memberId: memberId, created: new Date().toISOString() });
  return token;
}
function memberByName_(name) {
  return all_('Members').filter(function (m) { return sameName_(m.name, name); })[0] || null;
}

/* ---------------------------------------------------------------- actions */

var ACTIONS = {};

ACTIONS.signup = function (req) {
  var name = cleanName_(req.name, 20);
  if (name.length < 2) fail_('Name needs at least 2 letters.');
  if (memberByName_(name)) fail_('That name is taken. Add a letter or your surname.');
  var p = pinProblem_(req.pin); if (p) fail_(p);
  var color = /^#[0-9a-fA-F]{6}$/.test(String(req.color)) ? String(req.color) : '#e8623a';
  var codes = all_('Members').map(function (m) { return m.code; });
  var code;
  do { code = (name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'USER') + '-' + randomFrom_('0123456789', 4); }
  while (codes.indexOf(code) >= 0);
  var recovery = randomFrom_('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 4) + '-' + randomFrom_('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 4);
  var salt = Utilities.getUuid();
  var m = { id: id_('m'), name: name, color: color, salt: salt, pinHash: hash_(salt, req.pin),
            recoveryHash: hash_(salt, recovery), code: code, joined: today_(req) };
  insert_('Members', m);
  return { token: newSession_(m.id), me: publicMe_(m), recoveryCode: recovery };
};

ACTIONS.signin = function (req) {
  var m = memberByName_(cleanName_(req.name, 20));
  if (!m) fail_('No account with that name.');
  if (hash_(m.salt, String(req.pin || '')) !== m.pinHash) fail_('Wrong PIN. Try again.');
  return { token: newSession_(m.id), me: publicMe_(m) };
};

ACTIONS.recover = function (req) {
  var m = memberByName_(cleanName_(req.name, 20));
  var code = String(req.recoveryCode || '').toUpperCase().replace(/\s/g, '');
  if (!m || hash_(m.salt, code) !== m.recoveryHash) fail_('Name or recovery code is wrong.');
  var p = pinProblem_(req.newPin); if (p) fail_(p);
  update_('Members', m, { pinHash: hash_(m.salt, req.newPin) });
  removeRows_('Sessions', all_('Sessions').filter(function (s) { return s.memberId === m.id; }));  // sign out old phones
  return { token: newSession_(m.id), me: publicMe_(m) };
};

ACTIONS.signout = function (req) {
  removeRows_('Sessions', all_('Sessions').filter(function (s) { return s.token === String(req.token); }));
  return {};
};

ACTIONS.changePin = function (req, me) {
  if (hash_(me.salt, String(req.oldPin || '')) !== me.pinHash) fail_('Current PIN is wrong.');
  var p = pinProblem_(req.newPin); if (p) fail_(p);
  update_('Members', me, { pinHash: hash_(me.salt, req.newPin) });
  return {};
};

ACTIONS.updateProfile = function (req, me) {
  var name = cleanName_(req.name, 20);
  if (name.length < 2) fail_('Name needs at least 2 letters.');
  var other = memberByName_(name);
  if (other && other.id !== me.id) fail_('That name is taken. Add a letter or your surname.');
  var color = /^#[0-9a-fA-F]{6}$/.test(String(req.color)) ? String(req.color) : me.color;
  update_('Members', me, { name: name, color: color });
  me.name = name; me.color = color;
  return { me: publicMe_(me) };
};

/**
 * sync: apply the phone's queued changes in order. Each op is one of
 *   {op:'saveHabit', habit:{id,name,emoji,points,days:[0-6],created,shared,goal}}
 *   {op:'deleteHabit', id}
 *   {op:'tick', date, habitId, points}      {op:'untick', date, habitId}
 * Ops that refer to habits you don't own are skipped. Returns how many were applied.
 */
ACTIONS.sync = function (req, me) {
  var ops = Array.isArray(req.ops) ? req.ops.slice(0, 500) : [];
  var applied = 0;
  ops.forEach(function (op) {
    var habits = all_('Habits').filter(function (h) { return h.memberId === me.id; });
    var mine = function (id) { return habits.filter(function (h) { return h.id === String(id); })[0]; };
    if (op.op === 'saveHabit' && op.habit) {
      var h = op.habit, name = cleanName_(h.name, 40);
      var days = (h.days || []).map(Number).filter(function (d) { return d >= 0 && d <= 6; });
      if (!name || !days.length || !/^[\w-]{1,40}$/.test(String(h.id))) return;
      var row = { name: name, emoji: String(h.emoji || '✅').slice(0, 8), points: Math.max(1, Math.min(999, Math.round(Number(h.points) || 1))),
                  days: days.join(','), shared: h.shared === false ? 'no' : 'yes', goal: cleanName_(h.goal, 30) || 'Personal',
                  groups: Array.isArray(h.groups) ? (h.groups.filter(function (g) { return /^[\w-]{1,40}$/.test(String(g)); }).join(',') || '-') : '' };
      var existing = mine(h.id);
      if (existing) update_('Habits', existing, row);
      else {
        if (all_('Habits').some(function (x) { return x.id === String(h.id); })) return;   // someone else's id
        row.id = String(h.id); row.memberId = me.id; row.created = /^\d{4}-\d{2}-\d{2}$/.test(String(h.created)) ? h.created : today_(req);
        insert_('Habits', row);
      }
      applied++;
    } else if (op.op === 'deleteHabit') {
      var hd = mine(op.id); if (!hd) return;
      removeRows_('Checkins', all_('Checkins').filter(function (c) { return c.memberId === me.id && c.habitId === hd.id; }));
      removeRows_('Habits', [hd]);
      applied++;
    } else if (op.op === 'tick' || op.op === 'untick') {
      var ht = mine(op.habitId); if (!ht || !/^\d{4}-\d{2}-\d{2}$/.test(String(op.date))) return;
      var same = all_('Checkins').filter(function (c) { return c.memberId === me.id && c.habitId === ht.id && c.date === op.date; });
      if (op.op === 'tick' && !same.length)
        insert_('Checkins', { memberId: me.id, date: op.date, habitId: ht.id, points: Math.max(0, Math.round(Number(op.points) || Number(ht.points))) });
      if (op.op === 'untick' && same.length) removeRows_('Checkins', same);
      applied++;
    }
  });
  return { applied: applied };
};

/* ---- goal settings and pictures ---- */

// goalMeta = {order: [goal names], meta: {goalName: {emoji, collapsed, share: 'all' | 'none' | [friend ids]}}}
ACTIONS.saveGoalMeta = function (req, me) {
  var g = req.goalMeta || {}, out = { order: [], meta: {} };
  (Array.isArray(g.order) ? g.order : []).slice(0, 50).forEach(function (n) { n = cleanName_(n, 30); if (n) out.order.push(n); });
  Object.keys(g.meta || {}).slice(0, 50).forEach(function (n) {
    var v = g.meta[n] || {}, name = cleanName_(n, 30); if (!name) return;
    var share = Array.isArray(v.share) ? v.share.map(String).filter(function (x) { return /^[\w-]{1,40}$/.test(x); }).slice(0, 200)
              : (v.share === 'all' ? 'all' : 'none');
    out.meta[name] = { emoji: String(v.emoji || '').slice(0, 8), collapsed: !!v.collapsed, share: share };
  });
  var text = JSON.stringify(out);
  if (text.length > 40000) fail_('Too many goal settings.');
  update_('Members', me, { goalMeta: text });
  return { goalMeta: out };
};

ACTIONS.setPhoto = function (req, me) {
  if (!photoOk_(req.photo)) fail_('That picture is too big or not a picture. Try another one.');
  update_('Members', me, { photo: String(req.photo || '') });
  return {};
};

ACTIONS.groupPhoto = function (req, me) {
  var g = leaderGroup_(req, me);
  if (!photoOk_(req.photo)) fail_('That picture is too big or not a picture. Try another one.');
  update_('Groups', g, { photo: String(req.photo || '') });
  return {};
};

/* ---- weekly backup (run setupBackups once from the Apps Script editor) ---- */

var BACKUP_FOLDER = 'Habit Tracker backups', BACKUP_KEEP = 8;
function setupBackups() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'backupWeekly') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('backupWeekly').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
  backupWeekly();
  return 'Weekly backup is on (Sundays about 3am). The first copy is in Drive → ' + BACKUP_FOLDER + '.';
}
function backupWeekly() {
  var ss = SpreadsheetApp.getActive(), it = DriveApp.getFoldersByName(BACKUP_FOLDER);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  DriveApp.getFileById(ss.getId()).makeCopy(ss.getName() + ' backup ' + stamp, folder);
  var files = [], f = folder.getFiles();
  while (f.hasNext()) files.push(f.next());
  files.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  files.slice(BACKUP_KEEP).forEach(function (x) { x.setTrashed(true); });   // keep the newest copies only
}

/* ---- friends ---- */

ACTIONS.friendRequest = function (req, me) {
  var other;
  if (req.id) {   // "Add friend" on someone in one of your groups
    var gm = all_('GroupMembers'), mine = gm.filter(function (x) { return x.memberId === me.id; }).map(function (x) { return x.groupId; });
    var shares = gm.some(function (x) { return x.memberId === String(req.id) && mine.indexOf(x.groupId) >= 0; });
    other = shares ? all_('Members').filter(function (m) { return m.id === String(req.id); })[0] : null;
    if (!other || other.id === me.id) fail_('You can only add people from your groups this way. Use their friend code instead.');
  } else {
    var code = String(req.code || '').trim().toUpperCase();
    if (code === me.code) fail_("That's your own code.");
    other = all_('Members').filter(function (m) { return m.code === code; })[0];
    if (!other) fail_('No one has that code. Check the spelling.');
  }
  var links = all_('Friends').filter(function (f) {
    return (f.fromId === me.id && f.toId === other.id) || (f.fromId === other.id && f.toId === me.id);
  });
  if (links.some(function (f) { return f.status === 'accepted'; })) fail_(other.name + ' is already your friend.');
  var theirs = links.filter(function (f) { return f.fromId === other.id; })[0];
  if (theirs) { update_('Friends', theirs, { status: 'accepted' }); return { accepted: true, name: other.name }; }   // they asked first
  if (!links.length) insert_('Friends', { fromId: me.id, toId: other.id, status: 'pending', created: today_(req) });
  return { sent: true, name: other.name };
};

ACTIONS.friendRespond = function (req, me) {
  var f = all_('Friends').filter(function (x) { return x.fromId === String(req.fromId) && x.toId === me.id && x.status === 'pending'; })[0];
  if (!f) fail_('That request is gone.');
  if (req.accept) update_('Friends', f, { status: 'accepted' }); else removeRows_('Friends', [f]);
  return {};
};

ACTIONS.unfriend = function (req, me) {
  var id = String(req.id);
  removeRows_('Friends', all_('Friends').filter(function (f) {
    return (f.fromId === me.id && f.toId === id) || (f.fromId === id && f.toId === me.id);
  }));
  return {};
};

/* ---- groups ---- */

function group_(id) { return all_('Groups').filter(function (g) { return g.id === String(id); })[0]; }
function inGroup_(groupId, memberId) {
  return all_('GroupMembers').filter(function (x) { return x.groupId === groupId && x.memberId === memberId; })[0];
}
function leaderGroup_(req, me) {
  var g = group_(req.groupId);
  if (!g) fail_('That group is gone.');
  if (g.leaderId !== me.id) fail_('Only the team leader can do that.');
  return g;
}

ACTIONS.groupCreate = function (req, me) {
  var name = cleanName_(req.name, 30);
  if (!name) fail_('Give the group a name.');
  var codes = all_('Groups').map(function (g) { return g.code; }), code;
  do { code = (name.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'GROUP') + '-' + randomFrom_('0123456789', 3); }
  while (codes.indexOf(code) >= 0);
  var g = { id: id_('g'), name: name, code: code, leaderId: me.id, created: today_(req) };
  insert_('Groups', g);
  insert_('GroupMembers', { groupId: g.id, memberId: me.id, joined: today_(req) });
  return { group: { id: g.id, name: g.name, code: g.code } };
};

ACTIONS.groupJoin = function (req, me) {
  var code = String(req.code || '').trim().toUpperCase();
  var g = all_('Groups').filter(function (x) { return x.code === code; })[0];
  if (!g) fail_('No group with that code. Check with your team leader.');
  if (inGroup_(g.id, me.id)) fail_("You're already in this group.");
  insert_('GroupMembers', { groupId: g.id, memberId: me.id, joined: today_(req) });
  return { group: { id: g.id, name: g.name, code: g.code } };
};

ACTIONS.groupLeave = function (req, me) {
  var g = group_(req.groupId);
  if (!g) fail_('That group is gone.');
  if (g.leaderId === me.id) fail_('Team leaders delete the group instead of leaving it.');
  var row = inGroup_(g.id, me.id);
  if (row) removeRows_('GroupMembers', [row]);
  return {};   // habits and check-ins are untouched
};

ACTIONS.groupRename = function (req, me) {
  var g = leaderGroup_(req, me), name = cleanName_(req.name, 30);
  if (!name) fail_("Name can't be empty.");
  update_('Groups', g, { name: name });
  return {};
};

ACTIONS.groupRemove = function (req, me) {
  var g = leaderGroup_(req, me);
  if (String(req.memberId) === me.id) fail_("You can't remove yourself.");
  var row = inGroup_(g.id, String(req.memberId));
  if (row) removeRows_('GroupMembers', [row]);
  return {};
};

ACTIONS.groupDelete = function (req, me) {
  var g = leaderGroup_(req, me);
  removeRows_('GroupMembers', all_('GroupMembers').filter(function (x) { return x.groupId === g.id; }));
  removeRows_('Groups', [g]);
  return {};   // everyone keeps their habits and history
};

/* ---- read everything the app needs in one call ---- */

ACTIONS.state = function (req, me) {
  var today = today_(req), days = Math.max(1, Math.min(120, Number(req.days) || 90)), from = addDays_(today, -(days - 1));
  var members = all_('Members'), habits = all_('Habits'), checkins = all_('Checkins').filter(function (c) { return c.date >= from && c.date <= today; });
  var friendsRows = all_('Friends'), gm = all_('GroupMembers'), groups = all_('Groups');
  var byId = {}; members.forEach(function (m) { byId[m.id] = m; });

  var myHabits = habits.filter(function (h) { return h.memberId === me.id; }).map(function (h) {
    return { id: h.id, name: h.name, emoji: h.emoji, points: Number(h.points), created: h.created,
             days: h.days === '' ? [] : h.days.split(',').map(Number), shared: h.shared !== 'no', goal: h.goal || 'Personal',
             groups: habitGroups_(h) === null ? undefined : habitGroups_(h) };
  });
  var log = {};
  checkins.filter(function (c) { return c.memberId === me.id; }).forEach(function (c) {
    (log[c.date] = log[c.date] || {})[c.habitId] = Number(c.points);
  });

  var friends = [], requests = [], sent = [];
  friendsRows.forEach(function (f) {
    if (f.status === 'accepted' && (f.fromId === me.id || f.toId === me.id)) friends.push(f.fromId === me.id ? f.toId : f.fromId);
    if (f.status === 'pending' && f.toId === me.id) requests.push(f.fromId);
    if (f.status === 'pending' && f.fromId === me.id) sent.push(f.toId);
  });

  var myGroupIds = gm.filter(function (x) { return x.memberId === me.id; }).map(function (x) { return x.groupId; });
  var myGroups = groups.filter(function (g) { return myGroupIds.indexOf(g.id) >= 0; }).map(function (g) {
    return { id: g.id, name: g.name, code: g.code, leader: g.leaderId === me.id, leaderId: g.leaderId, photo: g.photo || '',
             members: gm.filter(function (x) { return x.groupId === g.id && x.memberId !== me.id; }).map(function (x) { return x.memberId; }) };
  });

  // people I can see: friends, people who asked to be friends, and everyone in my groups
  var seen = {};
  friends.concat(requests, sent).forEach(function (id) { seen[id] = 1; });
  myGroups.forEach(function (g) { g.members.forEach(function (id) { seen[id] = 1; }); });
  var people = {};
  Object.keys(seen).forEach(function (id) {
    var m = byId[id]; if (!m) return;
    var hs = habits.filter(function (h) { return h.memberId === id; });
    var cs = checkins.filter(function (c) { return c.memberId === id; });
    var scores = {}; cs.forEach(function (c) { scores[c.date] = (scores[c.date] || 0) + Number(c.points); });
    var doneOn = {}; cs.forEach(function (c) { doneOn[c.habitId + '|' + c.date] = 1; });
    var todayDow = dow_(today);
    var scheduledToday = hs.filter(function (h) { return h.created <= today && h.days.split(',').map(Number).indexOf(todayDow) >= 0; });
    var view = function (h) {
      var dset = h.days.split(',').map(Number), streak = 0, d = today;
      if (dset.indexOf(dow_(d)) >= 0 && !doneOn[h.id + '|' + d]) d = addDays_(d, -1);
      while (d >= h.created && d >= from) {
        if (dset.indexOf(dow_(d)) >= 0) { if (doneOn[h.id + '|' + d]) streak++; else break; }
        d = addDays_(d, -1);
      }
      return { name: h.name, emoji: h.emoji, points: Number(h.points), done: !!doneOn[h.id + '|' + today], streak: streak };
    };
    var sharedGroupIds = myGroups.filter(function (g) { return g.members.indexOf(id) >= 0; }).map(function (g) { return g.id; });
    // habits switched on for a group you share with them
    var groupHabits = hs.filter(function (h) { return h.shared !== 'no' && sharedGroupIds.some(function (gid) { return habitInGroup_(h, gid); }); });
    // goals they share with you (friends only)
    var goals = [], seenIds = {};
    if (friends.indexOf(id) >= 0) {
      var gmeta = goalMeta_(m), order = gmeta.order || [];
      var names = []; hs.forEach(function (h) { var n = h.goal || 'Personal'; if (names.indexOf(n) < 0) names.push(n); });
      names.sort(function (a, b) { var ia = order.indexOf(a), ib = order.indexOf(b); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); });
      names.forEach(function (n) {
        var st = (gmeta.meta || {})[n] || {}, sh = st.share;
        if (!(sh === 'all' || (Array.isArray(sh) && sh.indexOf(me.id) >= 0))) return;
        var gh = hs.filter(function (h) { return (h.goal || 'Personal') === n; }), ids = gh.map(function (h) { return h.id; });
        var gs = {}; cs.forEach(function (c) { if (ids.indexOf(c.habitId) >= 0) gs[c.date] = (gs[c.date] || 0) + Number(c.points); });
        gh.forEach(function (h) { seenIds[h.id] = 1; });
        goals.push({ name: n, emoji: st.emoji || '🎯', habits: gh.map(view), scores: gs,
                     max: gh.filter(function (h) { return h.created <= today && h.days.split(',').map(Number).indexOf(todayDow) >= 0; })
                            .reduce(function (a, h) { return a + Number(h.points); }, 0) });
      });
    }
    groupHabits.forEach(function (h) { seenIds[h.id] = 1; });
    // their points per group, counting only habits switched on for that group
    var groupScores = {};
    sharedGroupIds.forEach(function (gid) {
      var ids = hs.filter(function (h) { return habitInGroup_(h, gid); }).map(function (h) { return h.id; }), s = {};
      cs.forEach(function (c) { if (ids.indexOf(c.habitId) >= 0) s[c.date] = (s[c.date] || 0) + Number(c.points); });
      groupScores[gid] = { scores: s, max: scheduledToday.filter(function (h) { return habitInGroup_(h, gid); }).reduce(function (a, h) { return a + Number(h.points); }, 0) };
    });
    people[id] = {
      name: m.name, color: m.color, photo: m.photo || '',
      habits: groupHabits.map(view), goals: goals, groupScores: groupScores,
      private: hs.filter(function (h) { return !seenIds[h.id]; }).length, scores: scores,
      today: { score: scores[today] || 0, max: scheduledToday.reduce(function (a, h) { return a + Number(h.points); }, 0) },
    };
  });

  return { me: publicMe_(me), habits: myHabits, log: log, friends: friends, requests: requests, sent: sent,
           groups: myGroups, people: people, from: from, today: today };
};
