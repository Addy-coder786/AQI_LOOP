// SiltLoop login API. Vercel serverless function, no dependencies. Accounts and sessions: lib/auth.js.
//
//   GET  /api/auth                      {user: {u, name, role, boxes} | null, setup: true while no admin exists, setupKey: true when SETUP_KEY is set}
//   GET  /api/auth?users=1              (admin) every account, without password hashes
//   POST /api/auth {"action":"login","user":"..","pass":"..","as":"admin"|"user"}    sets the login cookie
//   POST /api/auth {"action":"logout"}
//   POST /api/auth {"action":"setup","user":"..","name":"..","pass":"..","code":"<SETUP_KEY; anything while it is not set>"}   first admin only
//   POST /api/auth {"action":"password","old":"..","pass":".."}                       change your own password
//   (admin) {"action":"user-add","user":"..","name":"..","pass":"..","role":"user"|"admin","boxes":["dustbox-1"]}
//   (admin) {"action":"user-boxes","user":"..","boxes":[..]}   {"action":"user-pass","user":"..","pass":".."}   {"action":"user-remove","user":".."}

const A = require('../lib/auth.js');

module.exports = async function handler(req, res) {
  if (!A.kv.ready()) return A.send(res, 503, { ok: false, error: 'no database yet' });
  const url = new URL(req.url, 'http://x');
  try {
    const users = await A.loadUsers(), me = await A.whoAmI(req, users);
    if (req.method === 'GET') {
      const out = { ok: true, user: me, open: A.OPEN_LOGIN, setup: !A.OPEN_LOGIN && !A.hasAdmin(users), setupKey: A.setupKeySet() };
      if (me && me.role === 'admin' && url.searchParams.has('users')) out.users = Object.values(users).map(A.pub).sort((a, b) => (a.t || 0) - (b.t || 0));
      return A.send(res, 200, out);
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return A.send(res, 405, { ok: false, error: 'use GET or POST' }); }
    if (!A.sameOrigin(req)) return A.send(res, 403, { ok: false, error: 'request from another site refused' });
    const b = await A.readJson(req);
    if (!b || typeof b !== 'object') return A.send(res, 400, { ok: false, error: 'body must be JSON' });

    if (b.action === 'login' && A.OPEN_LOGIN) {                // open demo sign-in: any name and password (lib/auth.js)
      const name = A.clean(String(b.user || ''), 40) || 'Guest';
      const u = name.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'guest', role = b.as === 'admin' ? 'admin' : 'user';
      const boxes = role === 'admin' ? [] : (await A.loadBoxes()).map(x => x.id);
      return A.send(res, 200, { ok: true, user: await A.startOpenSession(req, res, { u, name, role, boxes }) });
    }
    if (b.action === 'login') {
      if (await A.tooManyFails(req, b.user)) return A.send(res, 429, { ok: false, error: 'too many wrong tries for this username: wait 15 minutes' });
      const u = A.normUser(b.user), rec = u ? users[u] : null;
      if (!A.passOK(rec, b.pass)) { await A.addFail(req, b.user); return A.send(res, 401, { ok: false, error: 'wrong username or password' }); }
      if (b.as === 'admin' && rec.role !== 'admin') return A.send(res, 403, { ok: false, error: 'this is a user account: use User login' });
      await A.startSession(req, res, rec);
      return A.send(res, 200, { ok: true, user: A.pub(rec) });
    }
    if (b.action === 'logout') { await A.endSession(req, res); return A.send(res, 200, { ok: true }); }

    if (b.action === 'setup') {
      if (A.OPEN_LOGIN) return A.send(res, 400, { ok: false, error: 'sign-in is open for now: no setup needed' });
      if (A.hasAdmin(users)) return A.send(res, 403, { ok: false, error: 'an admin already exists: log in instead' });
      if (await A.tooManyFails(req, '#setup')) return A.send(res, 429, { ok: false, error: 'too many wrong tries from here: wait 15 minutes' });
      if (!A.setupKeyOK(b.code)) { await A.addFail(req, '#setup'); return A.send(res, 401, { ok: false, error: 'wrong setup key' }); }
      const u = A.normUser(b.user), name = A.clean(b.name, 40) || u;
      if (!u) return A.send(res, 400, { ok: false, error: 'username: 3 to 24 letters, digits, dot, dash or underscore' });
      const bad = A.passProblem(b.pass); if (bad) return A.send(res, 400, { ok: false, error: bad });
      users[u] = A.makeUser({ u, name, role: 'admin', pass: b.pass });
      await A.saveUsers(users); await A.startSession(req, res, users[u]);
      return A.send(res, 200, { ok: true, user: A.pub(users[u]) });
    }

    if (!me) return A.send(res, 401, { ok: false, error: 'log in first' });
    if (b.action === 'password') {
      if (me.open) return A.send(res, 400, { ok: false, error: 'open demo sign-in: there is no password to change yet' });
      const rec = users[me.u];
      if (!A.passOK(rec, b.old)) return A.send(res, 401, { ok: false, error: 'your current password is not right' });
      const bad = A.passProblem(b.pass); if (bad) return A.send(res, 400, { ok: false, error: bad });
      Object.assign(rec, A.hashPass(b.pass)); rec.v = (rec.v || 1) + 1;   // other logins of this account end
      await A.saveUsers(users); await A.startSession(req, res, rec);
      return A.send(res, 200, { ok: true, user: A.pub(rec) });
    }

    if (me.role !== 'admin') return A.send(res, 403, { ok: false, error: 'admins only' });
    const list = () => Object.values(users).map(A.pub).sort((a, c) => (a.t || 0) - (c.t || 0));
    const known = new Set((await A.loadBoxes()).map(x => x.id));
    const boxesOf = v => (Array.isArray(v) ? v : []).filter(id => typeof id === 'string' && known.has(id)).slice(0, 50);
    if (b.action === 'user-add') {
      if (Object.keys(users).length >= A.MAX_USERS) return A.send(res, 400, { ok: false, error: 'at most ' + A.MAX_USERS + ' accounts' });
      const u = A.normUser(b.user), name = A.clean(b.name, 40) || u;
      if (!u) return A.send(res, 400, { ok: false, error: 'username: 3 to 24 letters, digits, dot, dash or underscore' });
      if (users[u]) return A.send(res, 409, { ok: false, error: 'that username is taken' });
      const bad = A.passProblem(b.pass); if (bad) return A.send(res, 400, { ok: false, error: bad });
      users[u] = A.makeUser({ u, name, role: b.role === 'admin' ? 'admin' : 'user', boxes: boxesOf(b.boxes), pass: b.pass });
      await A.saveUsers(users);
      return A.send(res, 200, { ok: true, users: list() });
    }
    const target = users[A.normUser(b.user) || ''];
    if (!target) return A.send(res, 404, { ok: false, error: 'no such account' });
    if (b.action === 'user-boxes') {
      if (target.role === 'admin') return A.send(res, 400, { ok: false, error: 'admins see every box already' });
      target.boxes = boxesOf(b.boxes); await A.saveUsers(users);
      return A.send(res, 200, { ok: true, users: list() });
    }
    if (b.action === 'user-pass') {
      const bad = A.passProblem(b.pass); if (bad) return A.send(res, 400, { ok: false, error: bad });
      Object.assign(target, A.hashPass(b.pass)); target.v = (target.v || 1) + 1;
      await A.saveUsers(users);
      if (target.u === me.u) await A.startSession(req, res, target);
      return A.send(res, 200, { ok: true, users: list() });
    }
    if (b.action === 'user-remove') {
      if (target.u === me.u) return A.send(res, 400, { ok: false, error: 'you cannot remove your own account' });
      delete users[target.u]; await A.saveUsers(users);
      return A.send(res, 200, { ok: true, users: list() });
    }
    return A.send(res, 400, { ok: false, error: 'unknown action' });
  } catch (e) {
    return A.send(res, 502, { ok: false, error: String(e.message || e) });
  }
};
