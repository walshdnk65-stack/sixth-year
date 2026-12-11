/* Sixth Year — live sync between a student's devices, through Supabase.

   The app's data is split into small records (one per homework, session,
   subject, rating, timetable class...), and only the records that changed are
   sent. Each device remembers what it last agreed with the server (the "base"),
   so it can tell its own edits from other devices' edits:
     - push: anything that differs from the base goes up;
     - pull: anything newer on the server comes down, unless this device has
       changed that same record since, in which case this device's edit wins
       and goes up on the next push.
   Deletes go up as tombstones so other devices hear about them.

   No library: sign-in, the database and the live channel are plain fetch and
   WebSocket calls. Nothing runs until the student signs in. */
(function () {
  'use strict';

  var SERVER = 'https://ddrsyoopohcimgphrnvv.supabase.co';
  var API_KEY = 'sb_publishable_tCY4N_JuxbYHHVCUDZlRoQ_xRVmF3r7';   // public by design; the database only lets you see your own rows

  var AUTH_KEY = 'sixth-year-auth';
  var META_KEY = 'sixth-year-sync';

  var LISTS = ['subjects', 'homework', 'sessions', 'plan', 'results', 'courses'];
  var MAPS = ['topics', 'books', 'customTopics', 'skipStrands', 'grades'];
  /* Settings that belong to the device, not the student: a big font on the phone
     need not mean a big font on the laptop. The timer is per device too. */
  var DEVICE_PROFILE = ['theme', 'textSize', 'readableFont', 'lastBackup'];

  var PAGE = 1000;     // the most rows the server hands back at once
  var OVERLAP = 30e3;  // re-read the last 30 s each pull, in case two writes landed out of order

  var app = null;      // hooks into app.js, set by init()
  var status = { phase: 'off', at: 0, error: '' };

  /* ------------------------------------------------------------------ *
   * Storage
   * ------------------------------------------------------------------ */

  function readJSON(key) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : null; } catch (e) { return null; }
  }
  function writeJSON(key, v) {
    try { if (v) localStorage.setItem(key, JSON.stringify(v)); else localStorage.removeItem(key); } catch (e) { /* full */ }
  }
  function auth() { return readJSON(AUTH_KEY); }
  function signedIn() { var a = auth(); return !!(a && a.refresh_token && a.user && a.user.id); }
  /* The account whose data this device shares: its own, or — for a device
     linked with a code — the account of the device that made the code. */
  function accountId(a) { a = a || auth(); return a ? (a.account || a.user.id) : null; }

  function readMeta() {
    var a = auth(), m = readJSON(META_KEY);
    /* A different account, or none recorded: start the comparison afresh. */
    if (!m || !a || m.uid !== accountId(a) || typeof m.base !== 'object') {
      m = { uid: accountId(a), base: {}, cursor: null, synced: false, at: 0 };
    }
    return m;
  }
  function writeMeta(m) { writeJSON(META_KEY, m); }

  /* ------------------------------------------------------------------ *
   * Records
   * ------------------------------------------------------------------ */

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }

  /* JSON with the keys in a fixed order: the server hands objects back with
     their keys reordered, and the comparison must not see that as a change. */
  function canon(v) {
    if (v === null || v === undefined) return 'null';
    if (typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined && typeof v[k] !== 'function'; })
      .map(function (k) { return JSON.stringify(k) + ':' + canon(v[k]); }).join(',') + '}';
  }

  /* Ids go into the page as attributes, so only plain ones are taken in. */
  var PLAIN_ID = /^[\w-]+$/;
  var PLAIN_KEY = /^[\w:.-]+$/;

  function toRecords(s) {
    var out = {}, prof = {};
    Object.keys(s.profile).forEach(function (k) { if (DEVICE_PROFILE.indexOf(k) === -1) prof[k] = s.profile[k]; });
    out.profile = prof;
    out.notify = s.notify;
    out.meta = { seeded: !!s.seeded };
    out.slots = s.timetable.slots;
    LISTS.forEach(function (l) {
      s[l].forEach(function (x) { if (x && typeof x.id === 'string' && PLAIN_ID.test(x.id)) out[l + '/' + x.id] = x; });
    });
    MAPS.forEach(function (m) {
      Object.keys(s[m]).forEach(function (k) { if (PLAIN_KEY.test(k)) out[m + '/' + k] = s[m][k]; });
    });
    Object.keys(s.timetable.classes).forEach(function (k) {
      if (PLAIN_KEY.test(k)) out['classes/' + k] = s.timetable.classes[k];
    });
    return out;
  }

  function plainList(a) {
    return Array.isArray(a) && a.every(function (x) { return isObj(x) && typeof x.id === 'string' && PLAIN_ID.test(x.id); });
  }

  /* Write one record from the server into the app's data. Anything that does
     not look right is skipped rather than let in. Returns true if applied. */
  function applyRecord(s, key, data, deleted) {
    var cut = key.indexOf('/');
    var kind = cut === -1 ? key : key.slice(0, cut);
    var id = cut === -1 ? '' : key.slice(cut + 1);

    if (kind === 'profile') {
      if (deleted || !isObj(data)) return false;
      Object.keys(data).forEach(function (k) { if (DEVICE_PROFILE.indexOf(k) === -1) s.profile[k] = data[k]; });
      return true;
    }
    if (kind === 'notify') { if (deleted || !isObj(data)) return false; s.notify = data; return true; }
    if (kind === 'meta') { if (deleted || !isObj(data)) return false; s.seeded = !!data.seeded; return true; }
    if (kind === 'slots') { if (deleted || !plainList(data)) return false; s.timetable.slots = data; return true; }

    if (!PLAIN_KEY.test(id)) return false;
    if (kind === 'classes') {
      if (deleted) delete s.timetable.classes[id];
      else if (isObj(data)) s.timetable.classes[id] = data;
      else return false;
      return true;
    }
    if (LISTS.indexOf(kind) !== -1) {
      if (!PLAIN_ID.test(id)) return false;
      var list = s[kind], at = -1;
      for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) { at = i; break; }
      if (deleted) { if (at !== -1) list.splice(at, 1); return true; }
      if (!isObj(data) || data.id !== id) return false;
      if (at !== -1) list[at] = data; else list.push(data);
      return true;
    }
    if (MAPS.indexOf(kind) !== -1) {
      if (deleted) { delete s[kind][id]; return true; }
      if (kind === 'customTopics' && !plainList(data)) return false;
      if (data === null || data === undefined) return false;
      s[kind][id] = data;
      return true;
    }
    return false;   // a kind from a newer version of the app: leave it alone
  }

  /* ------------------------------------------------------------------ *
   * Talking to the server
   * ------------------------------------------------------------------ */

  function HttpError(status, body) {
    this.status = status;
    this.body = body || {};
    this.message = (this.body && (this.body.msg || this.body.message || this.body.error_description || this.body.error)) || ('Error ' + status);
  }

  function request(path, opts, token) {
    opts = opts || {};
    var headers = { apikey: API_KEY, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    Object.keys(opts.headers || {}).forEach(function (k) { headers[k] = opts.headers[k]; });
    return fetch(SERVER + path, {
      method: opts.method || 'GET', headers: headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: 'no-store'
    }).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { body = { message: text }; }
        if (!res.ok) throw new HttpError(res.status, body);
        return body;
      });
    });
  }

  function keepSession(res, link) {
    if (!res || !res.access_token || !res.refresh_token || !res.user) throw new HttpError(500, { message: 'No session came back' });
    var prev = auth();
    var a = {
      access_token: res.access_token,
      refresh_token: res.refresh_token,
      expires_at: res.expires_at || Math.floor(Date.now() / 1000) + (res.expires_in || 3600),
      user: { id: res.user.id, email: res.user.email || '' }
    };
    if (link) { a.account = link.account_id; a.accountEmail = link.email || ''; }
    else if (prev && prev.user && prev.user.id === a.user.id && prev.account) { a.account = prev.account; a.accountEmail = prev.accountEmail; }
    writeJSON(AUTH_KEY, a);
    return a;
  }

  /* A token that is good for at least another minute, refreshed if need be.
     Shared, so several calls at once refresh only once. */
  var refreshing = null;
  function token() {
    var a = auth();
    if (!a) return Promise.reject(new HttpError(401, { message: 'Not signed in' }));
    if (a.expires_at * 1000 - Date.now() > 60e3) return Promise.resolve(a.access_token);
    if (refreshing) return refreshing;
    refreshing = request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: a.refresh_token } })
      .then(function (res) { var s = keepSession(res); sendLiveToken(s.access_token); return s.access_token; })
      .catch(function (e) {
        /* Another tab may have refreshed with the same token a moment ago. */
        var now = auth();
        if (now && now.refresh_token !== a.refresh_token) return now.access_token;
        if (e.status === 400 || e.status === 401 || e.status === 403) dropSession('Signed out — sign in again to keep syncing.');
        throw e;
      })
      .then(function (t) { refreshing = null; return t; }, function (e) { refreshing = null; throw e; });
    return refreshing;
  }

  /* An authorised call, retried once with a fresh token if the old one was turned down. */
  function api(path, opts) {
    return token().then(function (t) {
      return request(path, opts, t).catch(function (e) {
        if (e.status !== 401) throw e;
        var a = auth();
        if (a) { a.expires_at = 0; writeJSON(AUTH_KEY, a); }
        return token().then(function (t2) { return request(path, opts, t2); });
      });
    });
  }

  function fetchAll(since) {
    var rows = [];
    function page(offset) {
      var q = '/rest/v1/records?select=key,data,deleted,updated_at&order=updated_at.asc,key.asc' +
        '&limit=' + PAGE + '&offset=' + offset + (since ? '&updated_at=gt.' + encodeURIComponent(since) : '');
      return api(q).then(function (got) {
        got = Array.isArray(got) ? got : [];
        rows = rows.concat(got);
        return got.length === PAGE ? page(offset + PAGE) : rows;
      });
    }
    return page(0);
  }

  /* ------------------------------------------------------------------ *
   * Sync
   * ------------------------------------------------------------------ */

  function setStatus(phase, error) {
    status.phase = phase;
    status.error = error || '';
    if (phase === 'ok') status.at = Date.now();
    if (app && app.onStatus) app.onStatus();
  }

  function push(meta) {
    var uid = meta.uid;
    var local = toRecords(app.getState());
    var json = {}, rows = [];
    Object.keys(local).forEach(function (k) {
      json[k] = canon(local[k]);
      if (meta.base[k] !== json[k]) rows.push({ user_id: uid, key: k, data: JSON.parse(json[k]), deleted: false });
    });
    Object.keys(meta.base).forEach(function (k) {
      if (!(k in local)) rows.push({ user_id: uid, key: k, data: null, deleted: true });
    });
    var chunks = [];
    for (var i = 0; i < rows.length; i += 500) chunks.push(rows.slice(i, i + 500));
    return chunks.reduce(function (p, chunk) {
      return p.then(function () {
        return api('/rest/v1/records?on_conflict=user_id,key', {
          method: 'POST', body: chunk,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
        }).then(function () {
          chunk.forEach(function (r) { if (r.deleted) delete meta.base[r.key]; else meta.base[r.key] = json[r.key]; });
          writeMeta(meta);
        });
      });
    }, Promise.resolve()).then(function () { return rows.length; });
  }

  /* Bring server rows into the app's data. Returns how many were taken in. */
  function absorb(rows, meta, s) {
    var local = null, taken = 0;
    rows.forEach(function (r) {
      if (!meta.cursor || r.updated_at > meta.cursor) meta.cursor = r.updated_at;
      var incoming = r.deleted ? undefined : canon(r.data);
      var base = meta.base[r.key];
      if (incoming === base) return;                       // nothing new (often this device's own write)
      local = local || toRecords(s);
      var mine = r.key in local ? canon(local[r.key]) : undefined;
      if (mine !== base && mine !== incoming) {
        /* Changed here since the last sync: keep this device's edit. Moving the
           base on means the next push sends it up over the other one. */
      } else if (mine !== incoming) {
        if (!applyRecord(s, r.key, r.data, r.deleted)) return;   // not something this version understands
        taken++;
      }
      if (r.deleted) delete meta.base[r.key]; else meta.base[r.key] = incoming;
    });
    return taken;
  }

  /* The server's times carry microseconds, which some Safari versions cannot read. */
  function since(cursor) {
    var t = cursor ? Date.parse(String(cursor).replace(/(\.\d{3})\d+/, '$1')) : NaN;
    return isNaN(t) ? null : new Date(t - OVERLAP).toISOString();
  }

  function pull(meta) {
    return fetchAll(since(meta.cursor)).then(function (rows) {
      var s = app.getState();
      var taken = absorb(rows, meta, s);
      writeMeta(meta);
      if (taken) app.adopt(s);
      return taken;
    });
  }

  /* The first sync on a device. With nothing in the account yet, this device's
     data goes up. With data already there, the student chooses: take the
     account's data, or combine the two. */
  function firstSync(meta) {
    return fetchAll(null).then(function (rows) {
      var live = rows.filter(function (r) { return !r.deleted; });
      if (!live.length) {
        meta.base = {};
        rows.forEach(function (r) { if (!meta.cursor || r.updated_at > meta.cursor) meta.cursor = r.updated_at; });
        return push(meta).then(function () { meta.synced = true; writeMeta(meta); app.toast('This device’s data is now saved to your account'); });
      }
      var s = app.getState();
      var ask = app.hasContent(s) ? app.askFirst() : Promise.resolve('replace');
      return ask.then(function (choice) {
        if (choice !== 'replace' && choice !== 'combine') { signOut(); return; }
        if (choice === 'replace') s = app.blank(s);
        /* The account's copy wins wherever both have the same thing, deletions
           included; what only this device has goes up in the push below. */
        meta.base = {};
        rows.forEach(function (r) {
          if (!meta.cursor || r.updated_at > meta.cursor) meta.cursor = r.updated_at;
          if (applyRecord(s, r.key, r.data, r.deleted) && !r.deleted) meta.base[r.key] = canon(r.data);
        });
        meta.synced = true;
        writeMeta(meta);
        app.adopt(s);
        return push(meta).then(function () {
          writeMeta(meta);
          app.toast(choice === 'replace' ? 'Your data is on this device now' : 'Combined — both devices have everything');
        });
      });
    });
  }

  var running = null, again = false, timer = null;

  function syncNow() {
    clearTimeout(timer);
    if (!app || !signedIn()) return Promise.resolve();
    if (running) { again = true; return running; }
    /* Hold back while the student is typing on the page: new data redraws it. */
    if (app.isBusy()) { schedule(4000); return Promise.resolve(); }
    setStatus('syncing');
    var meta = readMeta();
    var work = meta.synced ? push(meta).then(function () { return pull(meta); }) : firstSync(meta);
    running = work.then(function () {
      if (signedIn()) { meta.at = Date.now(); writeMeta(meta); setStatus('ok'); }
      connectLive();
    }, function (e) {
      if (!signedIn()) setStatus('off');
      else if (!navigator.onLine || e instanceof TypeError) setStatus('offline');
      else setStatus('error', e.message || 'Sync failed');
    }).then(function () {
      running = null;
      if (again) { again = false; schedule(500); }
    });
    return running;
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(syncNow, ms);
  }

  /* ------------------------------------------------------------------ *
   * Live channel: the server says when a record changes, and this device
   * pulls. If the channel is down, a pull every minute still catches up.
   * ------------------------------------------------------------------ */

  var ws = null, beat = null, wsRef = 0, wsRetry = 0, wsWait = null;
  var TOPIC = 'realtime:sixth-year';

  function wsSend(msg) {
    if (ws && ws.readyState === 1) { msg.ref = String(++wsRef); ws.send(JSON.stringify(msg)); }
  }
  function sendLiveToken(t) { wsSend({ topic: TOPIC, event: 'access_token', payload: { access_token: t } }); }

  function connectLive() {
    if (ws || !signedIn() || !('WebSocket' in window) || document.visibilityState === 'hidden') return;
    clearTimeout(wsWait);
    token().then(function (t) {
      if (ws || !signedIn()) return;
      var uid = accountId();
      ws = new WebSocket(SERVER.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(API_KEY) + '&vsn=1.0.0');
      ws.onopen = function () {
        wsRetry = 0;
        wsSend({
          topic: TOPIC, event: 'phx_join', join_ref: '1',
          payload: {
            config: {
              broadcast: { self: false }, presence: { key: '' }, private: false,
              postgres_changes: [{ event: '*', schema: 'public', table: 'records', filter: 'user_id=eq.' + uid }]
            },
            access_token: t
          }
        });
        beat = setInterval(function () { wsSend({ topic: 'phoenix', event: 'heartbeat', payload: {} }); }, 25e3);
      };
      ws.onmessage = function (e) {
        var m;
        try { m = JSON.parse(e.data); } catch (err) { return; }
        if (m.event === 'postgres_changes') schedule(600);
      };
      ws.onclose = function () {
        clearInterval(beat);
        ws = null;
        if (signedIn() && document.visibilityState !== 'hidden') {
          wsWait = setTimeout(connectLive, Math.min(60e3, 2000 * Math.pow(2, wsRetry++)));
        }
      };
      ws.onerror = function () { /* onclose follows */ };
    }).catch(function () { /* offline or signed out: the next sync tries again */ });
  }

  function closeLive() {
    clearTimeout(wsWait);
    if (ws) { var w = ws; ws = null; clearInterval(beat); w.onclose = null; try { w.close(); } catch (e) { /* closed */ } }
  }

  /* ------------------------------------------------------------------ *
   * Signing in and out
   * ------------------------------------------------------------------ */

  function cleanEmail(e) { return String(e || '').trim().toLowerCase(); }

  /* Supabase emails a "Sign in" link. Tapped, it opens the app with the session
     in the address (handled at the bottom of this file). Copied and pasted into
     the app instead — needed on an iPhone, where a tapped link opens Safari
     rather than the installed app — the app trades it for a session itself. */
  function sendLink(email) {
    /* Say exactly where the link should come back to. Left out, Supabase falls back
       on the page that asked — and the browser only tells it the site's root
       (walshdnk65-stack.github.io/), not the app's own folder, which is a 404. */
    var back = location.origin + location.pathname.replace(/[^/]*$/, '');
    return request('/auth/v1/otp?redirect_to=' + encodeURIComponent(back),
      { method: 'POST', body: { email: cleanEmail(email), create_user: true } });
  }

  function linkError(msg) { return new HttpError(400, { message: msg }); }

  function signedInWith(res) {
    keepSession(res);
    writeMeta(null);          // a fresh comparison for this account
    setStatus('syncing');
    return syncNow();
  }

  /* A session straight from tokens (the app's own address after a tapped link). */
  function sessionFromTokens(access, refreshTok, expiresIn) {
    return request('/auth/v1/user', {}, access).then(function (user) {
      return { access_token: access, refresh_token: refreshTok, expires_in: +expiresIn || 3600, user: user };
    });
  }

  function useLink(text) {
    var url;
    try { url = new URL(String(text || '').trim()); } catch (e) { return Promise.reject(linkError('That is not the link from the email — copy the Sign in link and paste it here.')); }
    var hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    if (hash.get('access_token') && hash.get('refresh_token')) {
      return sessionFromTokens(hash.get('access_token'), hash.get('refresh_token'), hash.get('expires_in')).then(signedInWith);
    }
    var tokenHash = url.searchParams.get('token');
    if (!tokenHash || url.origin !== SERVER) return Promise.reject(linkError('That is not the link from the email — copy the Sign in link and paste it here.'));
    var type = url.searchParams.get('type') || 'magiclink';
    return request('/auth/v1/verify', { method: 'POST', body: { type: type, token_hash: tokenHash } }).catch(function (e) {
      if (type === 'email' || (e.status !== 400 && e.status !== 403)) throw e;
      return request('/auth/v1/verify', { method: 'POST', body: { type: 'email', token_hash: tokenHash } }).catch(function () { throw e; });
    }).then(signedInWith);
  }

  /* Linking a phone with a code from a device that is already signed in — no
     email needed, which matters on an iPhone: anything opened from an email
     lands in Safari, whose storage is separate from the installed app.
     The signed-in device asks the server for a one-use code (10 minutes). */
  function makeCode() {
    return api('/rest/v1/rpc/create_pair_code', { method: 'POST', body: {} }).then(function (code) {
      if (typeof code !== 'string' || code.length !== 8) throw new HttpError(500, { message: 'No code came back' });
      return code;
    });
  }

  /* The new device gets a sign-in of its own with no email (an anonymous one),
     then trades the code for a link to the account. A wrong code keeps that
     sign-in, so trying again does not make another. */
  var pendingDevice = null;
  function useCode(code) {
    var clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length !== 8) return Promise.reject(linkError('Type the 8-character code shown on your other device.'));
    var start = pendingDevice && pendingDevice.expires_at * 1000 - Date.now() > 60e3
      ? Promise.resolve(pendingDevice)
      : request('/auth/v1/signup', { method: 'POST', body: {} }).then(function (res) {
          pendingDevice = {
            access_token: res.access_token, refresh_token: res.refresh_token, user: res.user,
            expires_at: res.expires_at || Math.floor(Date.now() / 1000) + (res.expires_in || 3600)
          };
          return pendingDevice;
        });
    return start.then(function (device) {
      return request('/rest/v1/rpc/claim_pair_code', { method: 'POST', body: { code: clean } }, device.access_token)
        .then(function (link) {
          pendingDevice = null;
          keepSession(device, link);
          writeMeta(null);
          setStatus('syncing');
          return syncNow();
        });
    });
  }

  /* Syncing with no email at all: this device gets a sign-in of its own (an
     anonymous one), and that becomes a new, empty account that this device's
     data goes up to. Other devices join it with codes. With no email there is
     no way back in from a fresh device, so the app warns about signing out. */
  var starting = null;
  function startAccount() {
    if (signedIn()) return Promise.resolve();
    if (starting) return starting;
    starting = request('/auth/v1/signup', { method: 'POST', body: {} }).then(signedInWith);
    starting.then(clearStart, clearStart);
    return starting;
  }
  function clearStart() { starting = null; }

  function dropSession(message) {
    closeLive();
    writeJSON(AUTH_KEY, null);
    writeMeta(null);
    setStatus('off', message || '');
  }

  function signOut() {
    var a = auth();
    if (a) request('/auth/v1/logout', { method: 'POST' }, a.access_token).catch(function () {});
    dropSession('');
  }

  /* ------------------------------------------------------------------ *
   * Start
   * ------------------------------------------------------------------ */

  /* Arriving from a tapped sign-in link: Supabase puts the session (or what went
     wrong) after the # in the address. Taken out before the app reads the # as
     the screen to show, and swapped for Setup, where the result appears. */
  var arrived = null;
  (function () {
    var h = location.hash.replace(/^#/, '');
    if (!/(^|&)(access_token|error_code|error)=/.test(h)) return;
    var p = new URLSearchParams(h);
    arrived = p.get('access_token') && p.get('refresh_token')
      ? { access: p.get('access_token'), refresh: p.get('refresh_token'), expiresIn: p.get('expires_in') }
      : { error: /expired|invalid/i.test(p.get('error_description') || p.get('error_code') || '')
          ? 'That sign-in link has expired or was already used — send a new one.'
          : (p.get('error_description') || 'Sign-in did not work — send a new link.').replace(/\+/g, ' ') };
    try { history.replaceState(null, '', location.pathname + location.search + '#setup'); } catch (e) { location.hash = '#setup'; }
  })();

  function init(hooks) {
    app = hooks;
    status.at = readMeta().at || 0;
    status.phase = signedIn() ? 'ok' : 'off';
    if (arrived) {
      var a = arrived;
      arrived = null;
      if (a.error) { setStatus('off', a.error); return; }
      setStatus('syncing');
      sessionFromTokens(a.access, a.refresh, a.expiresIn).then(signedInWith).then(function () {
        if (signedIn()) app.toast('Signed in — syncing is on');
      }, function () {
        if (!signedIn()) setStatus('off', 'Sign-in did not work — send a new link.');
      });
      return;
    }
    if (!signedIn()) return;
    syncNow();
  }

  document.addEventListener('visibilitychange', function () {
    if (!app || !signedIn()) return;
    if (document.visibilityState === 'visible') { syncNow(); connectLive(); }
    else closeLive();
  });
  window.addEventListener('online', function () { if (app && signedIn()) syncNow(); });
  setInterval(function () {
    if (app && signedIn() && document.visibilityState === 'visible') syncNow();
  }, 60e3);
  /* Signed in or out in another tab of the app. */
  window.addEventListener('storage', function (e) {
    if (e.key !== AUTH_KEY || !app) return;
    /* A moment's grace: a tab that has just signed in runs its own first sync. */
    if (!signedIn()) { closeLive(); setStatus('off'); } else { setStatus('syncing'); schedule(3000); }
  });

  window.Sync = {
    init: init,
    changed: function () { if (app && signedIn()) schedule(1500); },
    now: syncNow,
    sendLink: sendLink,
    useLink: useLink,
    signOut: signOut,
    signedIn: signedIn,
    email: function () { var a = auth(); return a && a.user ? (a.user.email || a.accountEmail || '') : ''; },
    makeCode: makeCode,
    useCode: useCode,
    start: startAccount,
    /* Public server functions that need no account (push reminders). */
    rpc: function (name, body) { return request('/rest/v1/rpc/' + name, { method: 'POST', body: body || {} }); },
    status: function () { return status; },
    deviceKeys: DEVICE_PROFILE.slice(),
    /* For tests and for the curious. */
    _records: toRecords, _canon: canon
  };
})();
