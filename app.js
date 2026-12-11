/* Sixth Year — study planner, homework diary and reminders for Leaving Cert students.
   Plain JavaScript, no build step. All data lives in localStorage on the device,
   and is copied to the student's other devices when they sign in to sync (sync.js). */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   * Constants
   * ------------------------------------------------------------------ */

  var STORAGE_KEY = 'sixth-year-v1';

  var LC_SUBJECTS = [
    'Irish', 'English', 'Mathematics', 'Biology', 'Chemistry', 'Physics',
    'Physics & Chemistry', 'Agricultural Science', 'Applied Maths', 'Geography',
    'History', 'Business', 'Accounting', 'Economics', 'French', 'German',
    'Spanish', 'Italian', 'Japanese', 'Polish', 'Home Economics', 'Art',
    'Music', 'Construction Studies', 'Engineering', 'Design & Communication Graphics',
    'Technology', 'Computer Science', 'Politics & Society', 'Religious Education',
    'Classical Studies', 'Latin', 'Link Modules (LCVP)', 'Physical Education'
  ];

  /* Subject colours, muted to sit beside the navy and gold of the logo. */
  var COLORS = ['#d9a441', '#3e5c97', '#2f8f8f', '#8a5a9e', '#c2663b',
                '#5e8c5a', '#b3567a', '#5b6bb5', '#b08a2e', '#4c7fa8'];

  /* The palette these replaced, so subjects made before the change move across
     instead of keeping colours from the old scheme. */
  var LEGACY_COLORS = ['#57d9a3', '#5b9dff', '#f2b544', '#c88bff', '#ff8a65',
                       '#4dd0e1', '#f06292', '#9ccc65', '#ffd54f', '#7986cb'];

  var POINTS = {
    H: { 1: 100, 2: 88, 3: 77, 4: 66, 5: 56, 6: 46, 7: 37, 8: 0 },
    O: { 1: 56, 2: 46, 3: 37, 4: 28, 5: 20, 6: 12, 7: 0, 8: 0 }
  };

  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first, the way a school week reads

  /* The Leaving Cert starts on the Wednesday after the June bank holiday Monday.
     Worked out for the coming June so a new user sees a sensible countdown. */
  function defaultExamDate() {
    var now = new Date();
    var year = now.getFullYear();
    var d = examStart(year);
    if (d.getTime() < now.getTime() - 14 * 864e5) d = examStart(year + 1);
    return ymd(d);
  }
  function examStart(year) {
    var d = new Date(year, 5, 1);                       // 1 June
    while (d.getDay() !== 1) d.setDate(d.getDate() + 1); // first Monday
    d.setDate(d.getDate() + 2);                          // the Wednesday after
    d.setHours(9, 30, 0, 0);
    return d;
  }

  function defaults() {
    return {
      version: 1,
      profile: {
        name: '',
        examDate: defaultExamDate(),
        dailyGoal: 120,
        studyStart: '17:00',
        studyEnd: '21:30',
        focusMins: 25,
        breakMins: 5,
        theme: 'system',
        textSize: 'normal',
        readableFont: false
      },
      notify: {
        homework: true,
        daily: true,
        dailyTime: '16:30',
        blocks: true,
        weekly: true,
        timer: true,
        lead: [1440, 120]
      },
      subjects: [
        mkSubject('Irish', 'H', 0),
        mkSubject('English', 'H', 1),
        mkSubject('Mathematics', 'H', 2)
      ],
      homework: [],
      sessions: [],
      plan: [],
      timetable: { slots: defaultSlots(), classes: {} },
      results: [],
      courses: [],
      topics: {},        // topicId → { conf: 0 not rated · 1 shaky · 2 getting there · 3 solid, last: ISO }
      books: {},         // subjectId → { book: catalogue id | 'custom' | '', custom: '', ch: { topicId: '12' } }
      customTopics: {},  // subjectId → [{ id, title, strand, weight }]
      skipStrands: {},   // subjectId → { strandId: true } for strands the class is not doing
      grades: {},
      timer: null,
      seeded: false
    };
  }

  /* A typical Irish school day: nine short periods with a break and lunch.
     Every one of these is editable — label, start, end and whether it is a break. */
  function defaultSlots() {
    function period(n, a, b) { return { id: uid(), label: 'Class ' + n, start: a, end: b, brk: false }; }
    function pause(name, a, b) { return { id: uid(), label: name, start: a, end: b, brk: true }; }
    return [
      period(1, '09:00', '09:40'), period(2, '09:40', '10:20'), period(3, '10:20', '11:00'),
      pause('Break', '11:00', '11:15'),
      period(4, '11:15', '11:55'), period(5, '11:55', '12:35'), period(6, '12:35', '13:15'),
      pause('Lunch', '13:15', '13:55'),
      period(7, '13:55', '14:35'), period(8, '14:35', '15:15'), period(9, '15:15', '15:55')
    ];
  }

  function mkSubject(name, level, i) {
    return { id: uid(), name: name, level: level || 'H', priority: 2, color: COLORS[i % COLORS.length] };
  }

  /* ------------------------------------------------------------------ *
   * Small helpers
   * ------------------------------------------------------------------ */

  function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* Mark the chosen button in a set, for the eye and for screen readers alike. */
  function pickOne(sel, isChosen) {
    $$(sel).forEach(function (b) {
      var on = isChosen(b);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function parseYmd(s) {
    var p = String(s || '').split('-');
    return new Date(+p[0], (+p[1] || 1) - 1, +p[2] || 1);
  }
  function atTime(day, hm) {
    var p = String(hm || '00:00').split(':');
    var d = startOfDay(day);
    d.setHours(+p[0] || 0, +p[1] || 0, 0, 0);
    return d;
  }
  function hm(mins) { return pad(Math.floor(mins / 60)) + ':' + pad(mins % 60); }
  function minsFrom(hmStr) { var p = String(hmStr).split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  function dur(mins) {
    mins = Math.round(mins);
    if (mins < 60) return mins + ' min';
    var h = Math.floor(mins / 60), m = mins % 60;
    return m ? h + 'h ' + m + 'm' : h + 'h';
  }
  function daysBetween(a, b) { return Math.round((startOfDay(b) - startOfDay(a)) / 864e5); }

  function fmtDue(iso) {
    var d = new Date(iso);
    var diff = daysBetween(new Date(), d);
    var time = pad(d.getHours()) + ':' + pad(d.getMinutes());
    if (diff === 0) return 'Today ' + time;
    if (diff === 1) return 'Tomorrow ' + time;
    if (diff === -1) return 'Yesterday ' + time;
    if (diff < 0) return Math.abs(diff) + ' days ago';
    if (diff < 7) return DAY_SHORT[d.getDay()] + ' ' + time;
    return DAY_SHORT[d.getDay()] + ' ' + d.getDate() + ' ' + d.toLocaleString('en-IE', { month: 'short' });
  }

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */

  /* Small per-device view choices (not part of the data, so not synced or
     backed up). Storage can be blocked, so a failed read just means defaults. */
  var MONTH_PREF = 'sixth-year-month-chart';
  function readPref(key) {
    try { var v = JSON.parse(localStorage.getItem(key)); return isObj(v) ? v : null; } catch (e) { return null; }
  }
  function writePref(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* not kept: fine */ }
  }

  var state = load();
  var ui = {
    view: 'today',
    showDone: false,
    planTab: 'timetable',
    pointsSource: 'target',
    sylSubject: null,
    openChaps: {},
    openSecs: {},      // syllabus sections the student has opened: 'contents|sub' or 'strand|sub|strand'
    ttDay: defaultTtDay(),
    syncEmail: '',     // sign-in to sync: the email typed, and whether the code step is showing
    syncStep: null,
    pairCode: null,    // a code this device is showing for linking a phone, and when it runs out
    pairUntil: 0,
    pairTimer: null,
    monthOpen: false,  // the Stats "Last 30 days" fold-out: open or not, bars or line, and the day tapped
    monthStyle: 'bar',
    monthPick: null
  };
  (function () {
    var p = readPref(MONTH_PREF);
    if (p) { ui.monthOpen = !!p.open; ui.monthStyle = p.style === 'line' ? 'line' : 'bar'; }
  })();

  /* Weekends land on Monday, since that is the next day with classes. */
  function defaultTtDay() {
    var d = new Date().getDay();
    return d >= 1 && d <= 5 ? d : 1;
  }

  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function num(x, fallback) { x = +x; return isFinite(x) ? x : fallback; }

  /* Bring saved or imported data up to the current shape: fill in what is
     missing and repair what is the wrong kind, so nothing further on has to
     guard against it. Data the app wrote itself comes through unchanged. */
  function normalise(s) {
    var d = defaults();
    s.profile = Object.assign(d.profile, isObj(s.profile) ? s.profile : {});
    s.notify = Object.assign(d.notify, isObj(s.notify) ? s.notify : {});
    if (!Array.isArray(s.notify.lead)) s.notify.lead = [1440, 120];
    ['subjects', 'homework', 'sessions', 'plan', 'results', 'courses'].forEach(function (k) {
      s[k] = Array.isArray(s[k]) ? s[k].filter(isObj) : d[k];
    });
    s.subjects.forEach(function (sub, i) {
      var old = LEGACY_COLORS.indexOf(String(sub.color).toLowerCase());
      if (old !== -1) sub.color = COLORS[old];
      if (!/^#[0-9a-f]{3,8}$/i.test(sub.color)) sub.color = COLORS[i % COLORS.length];
      sub.name = String(sub.name == null ? '' : sub.name);
      sub.level = sub.level === 'O' ? 'O' : 'H';
      sub.priority = [1, 2, 3].indexOf(sub.priority) !== -1 ? sub.priority : 2;
    });
    s.homework.forEach(function (h) { h.estMins = num(h.estMins, 0); });
    s.sessions.forEach(function (x) { x.mins = num(x.mins, 0); });
    s.plan.forEach(function (b) { b.mins = num(b.mins, 45); b.day = num(b.day, 1); });
    s.results.forEach(function (r) { r.percent = num(r.percent, 0); });
    s.courses.forEach(function (c) { c.points = num(c.points, 0); });
    if (!isObj(s.timetable) || !Array.isArray(s.timetable.slots)) s.timetable = d.timetable;
    s.timetable.slots = s.timetable.slots.filter(isObj);
    if (!isObj(s.timetable.classes)) s.timetable.classes = {};
    ['topics', 'books', 'customTopics', 'skipStrands', 'grades'].forEach(function (k) {
      if (!isObj(s[k])) s[k] = {};
    });
    if (!isObj(s.timer)) s.timer = null;
    return s;
  }

  function load() {
    var raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults();
      return normalise(JSON.parse(raw));
    } catch (e) {
      /* Data that cannot be read is set aside, not lost to the next save. */
      try { if (raw) localStorage.setItem(STORAGE_KEY + '-unreadable', raw); } catch (e2) { /* no room */ }
      return defaults();
    }
  }

  var saveTimer = null;
  function save(skipReminders) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { toast('Could not save — storage is full'); }
    if (window.Sync) Sync.changed();
    if (!skipReminders) {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(rebuildReminders, 400);
    }
  }

  function subject(id) {
    for (var i = 0; i < state.subjects.length; i++) if (state.subjects[i].id === id) return state.subjects[i];
    return null;
  }
  function subjectName(id) { var s = subject(id); return s ? s.name : 'General'; }
  function subjectColor(id) { var s = subject(id); return s ? s.color : '#93a1b3'; }
  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* Take a subject out, with everything that only makes sense alongside it: its
     ratings, book, own topics, target grade and plan blocks. Homework, sessions
     and results stay as history, and timetable periods keep its name. */
  function removeSubject(id) {
    var dropped = subject(id);
    Object.keys(state.topics).forEach(function (k) { if (k.indexOf(id + ':') === 0) delete state.topics[k]; });
    (state.customTopics[id] || []).forEach(function (t) { delete state.topics[t.id]; });
    delete state.customTopics[id];
    delete state.books[id];
    delete state.skipStrands[id];
    delete state.grades[id];
    Object.keys(state.timetable.classes).forEach(function (k) {
      var cl = state.timetable.classes[k];
      if (cl && cl.subjectId === id) { cl.subjectId = null; cl.name = dropped ? dropped.name : 'Class'; }
    });
    state.subjects = state.subjects.filter(function (x) { return x.id !== id; });
    state.plan = state.plan.filter(function (b) { return b.subjectId !== id; });
  }
  /* Has the student put work into this subject's syllabus that removing it would lose? */
  function subjectHasWork(id) {
    var bk = state.books[id];
    return Object.keys(state.topics).some(function (k) { return k.indexOf(id + ':') === 0; }) ||
      (state.customTopics[id] || []).length > 0 ||
      !!(bk && (bk.book || Object.keys(bk.ch || {}).length || Object.keys(bk.subs || {}).length));
  }
  /* Asks before removing subjects that have ratings or a book set up; empty ones go quietly. */
  function confirmRemoval(subs) {
    var names = subs.filter(function (s) { return s && subjectHasWork(s.id); }).map(function (s) { return s.name; });
    if (!names.length) return true;
    return confirm('Remove ' + names.join(', ') + '? ' + (names.length === 1 ? 'Its' : 'Their') +
      ' topic ratings, chapter numbers and study-plan blocks will be deleted.');
  }

  /* ------------------------------------------------------------------ *
   * Derived data
   * ------------------------------------------------------------------ */

  function openHomework() {
    return state.homework.filter(function (h) { return !h.done; })
      .sort(function (a, b) { return new Date(a.due) - new Date(b.due); });
  }

  /* Minutes studied per calendar day, keyed "2026-03-14", in one pass over the
     sessions. Anything that asks about several days builds this once. */
  function minutesByDay() {
    var map = {};
    state.sessions.forEach(function (s) {
      var k = ymd(new Date(s.at));
      map[k] = (map[k] || 0) + s.mins;
    });
    return map;
  }

  function minutesOn(dayDate, byDay) {
    return (byDay || minutesByDay())[ymd(dayDate)] || 0;
  }

  function minutesSince(days) {
    var cut = startOfDay(addDays(new Date(), -days + 1)).getTime();
    return state.sessions.filter(function (s) { return new Date(s.at).getTime() >= cut; });
  }

  function streak() {
    var byDay = minutesByDay();
    var n = 0, d = new Date();
    if (minutesOn(d, byDay) === 0) d = addDays(d, -1);          // today still has time left to count
    while (minutesOn(d, byDay) > 0 && n < 400) { n++; d = addDays(d, -1); }
    return n;
  }

  /* subjectId → when it was last studied (ms), for every subject at once. */
  function lastStudiedMap() {
    var map = {};
    state.sessions.forEach(function (s) {
      var t = new Date(s.at).getTime();
      if (map[s.subjectId] === undefined || t > map[s.subjectId]) map[s.subjectId] = t;
    });
    return map;
  }

  /* ------------------------------------------------------------------ *
   * Appearance
   * ------------------------------------------------------------------ */

  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function effectiveDark() {
    var choice = state.profile.theme || 'system';
    return choice === 'dark' || (choice === 'system' && !!(darkQuery && darkQuery.matches));
  }

  /* The header button flips straight between light and dark; Setup keeps the
     third option of following the phone. */
  function toggleTheme() {
    state.profile.theme = effectiveDark() ? 'light' : 'dark';
    applyTheme();
    save(true);
    renderHeader();
    if (ui.view === 'setup') renderSetup();
    toast(state.profile.theme === 'dark' ? 'Dark mode' : 'Light mode');
  }

  function applyTheme() {
    var choice = state.profile.theme || 'system';
    if (choice === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', choice);

    var size = state.profile.textSize || 'normal';
    if (size === 'normal') document.documentElement.removeAttribute('data-text');
    else document.documentElement.setAttribute('data-text', size);

    if (state.profile.readableFont) document.documentElement.setAttribute('data-font', 'readable');
    else document.documentElement.removeAttribute('data-font');
    var meta = document.getElementById('themeColor');
    if (meta) {
      meta.setAttribute('content', effectiveDark() ? '#0e1526' : '#f4f2ed');
    }
  }

  /* ------------------------------------------------------------------ *
   * Timetable
   * ------------------------------------------------------------------ */

  var SCHOOL_DAYS = [1, 2, 3, 4, 5];

  function slotList() {
    return state.timetable.slots.slice().sort(function (a, b) {
      return minsFrom(a.start) - minsFrom(b.start);
    });
  }
  function slotById(id) {
    for (var i = 0; i < state.timetable.slots.length; i++) {
      if (state.timetable.slots[i].id === id) return state.timetable.slots[i];
    }
    return null;
  }
  function classKey(day, slotId) { return day + ':' + slotId; }
  function classAt(day, slotId) { return state.timetable.classes[classKey(day, slotId)] || null; }
  function classLabel(c) { return c.subjectId ? subjectName(c.subjectId) : (c.name || 'Class'); }
  function classColour(c) { return c.subjectId ? subjectColor(c.subjectId) : '#6f7889'; }
  /* "12" reads as Room 12; "Lab 2" or "Gym" already says what it is. */
  function roomLabel(r) { return /^\d/.test(String(r).trim()) ? 'Room ' + r : r; }
  function classCount(day) {
    return slotList().filter(function (sl) { return !sl.brk && classAt(day, sl.id); }).length;
  }
  function hasClasses() {
    for (var k in state.timetable.classes) {
      if (Object.prototype.hasOwnProperty.call(state.timetable.classes, k)) return true;
    }
    return false;
  }
  function nowMins(d) { d = d || new Date(); return d.getHours() * 60 + d.getMinutes(); }

  /* What is on right now, and what is on after it — rolling into next week if need be. */
  function nowNext(ref) {
    ref = ref || new Date();
    var mins = nowMins(ref);
    var today = ref.getDay();
    var list = slotList();
    var current = null, next = null;

    if (SCHOOL_DAYS.indexOf(today) !== -1) {
      list.forEach(function (sl) {
        var c = classAt(today, sl.id);
        if (!c || sl.brk) return;
        var from = minsFrom(sl.start), to = minsFrom(sl.end);
        if (!current && mins >= from && mins < to) {
          current = { cls: c, slot: sl, day: today, pct: (mins - from) / Math.max(1, to - from) };
        }
        if (!next && from > mins) next = { cls: c, slot: sl, day: today, offset: 0 };
      });
    }
    for (var i = 1; i <= 7 && !next; i++) {
      var d = (today + i) % 7;
      if (SCHOOL_DAYS.indexOf(d) === -1) continue;
      for (var j = 0; j < list.length; j++) {
        var c2 = classAt(d, list[j].id);
        if (c2 && !list[j].brk) { next = { cls: c2, slot: list[j], day: d, offset: i }; break; }
      }
    }
    return { current: current, next: next };
  }

  /* The coming times this subject is on the timetable, soonest first, searched
     `days` days out (a fortnight unless told otherwise). */
  function classTimesFor(subjectId, from, limit, days) {
    from = from || new Date();
    var list = slotList(), out = [];
    for (var i = 0; i < (days || 14) && out.length < limit; i++) {
      var day = addDays(from, i);
      var wd = day.getDay();
      if (SCHOOL_DAYS.indexOf(wd) === -1) continue;
      for (var j = 0; j < list.length && out.length < limit; j++) {
        var c = classAt(wd, list[j].id);
        if (!c || list[j].brk || c.subjectId !== subjectId) continue;
        var when = atTime(day, list[j].start);
        if (when.getTime() > from.getTime()) out.push({ at: when, slot: list[j] });
      }
    }
    return out;
  }

  /* The next time this subject appears on the timetable, searched a fortnight out. */
  function nextClassFor(subjectId, from) {
    return classTimesFor(subjectId, from, 1)[0] || null;
  }

  /* Whether this subject has a class at any point on the given date. */
  function hasClassOn(subjectId, date) {
    var wd = date.getDay();
    if (SCHOOL_DAYS.indexOf(wd) === -1) return false;
    return slotList().some(function (sl) {
      var c = classAt(wd, sl.id);
      return !sl.brk && c && c.subjectId === subjectId;
    });
  }

  function classDetail(entry, withEnd) {
    var parts = [];
    if (entry.cls.room) parts.push(roomLabel(entry.cls.room));
    if (entry.cls.teacher) parts.push(entry.cls.teacher);
    if (withEnd) parts.push('until ' + entry.slot.end);
    else parts.push(entry.slot.label);
    return parts.join(' · ');
  }

  function renderNowBar() {
    var bar = $('#nowBar');
    if (!bar) return;
    if (!hasClasses()) { bar.hidden = true; return; }

    var nn = nowNext();
    var html;
    if (nn.current) {
      var left = minsFrom(nn.current.slot.end) - nowMins();
      bar.className = 'nowbar';
      html = '<span class="lead">Now</span>' +
        '<span class="info"><span class="nm">' + esc(classLabel(nn.current.cls)) + '</span>' +
        '<span class="sub2">' + esc(classDetail(nn.current, true)) + '</span></span>' +
        '<span class="til">' + left + ' min</span>' +
        '<i class="fill" style="width:' + Math.round(nn.current.pct * 100) + '%"></i>';
    } else if (nn.next) {
      var when = nn.next.offset === 0
        ? 'at ' + nn.next.slot.start
        : (nn.next.offset === 1 ? 'tomorrow' : DAY_SHORT[nn.next.day]) + ' ' + nn.next.slot.start;
      bar.className = 'nowbar upcoming';
      html = '<span class="lead">Next</span>' +
        '<span class="info"><span class="nm">' + esc(classLabel(nn.next.cls)) + '</span>' +
        '<span class="sub2">' + esc(classDetail(nn.next, false)) + '</span></span>' +
        '<span class="til">' + esc(when) + '</span>';
    } else {
      bar.hidden = true;
      return;
    }
    bar.innerHTML = html;
    bar.hidden = false;
  }

  function ttRow(day, sl, interactive) {
    var c = classAt(day, sl.id);
    var live = new Date().getDay() === day && nowMins() >= minsFrom(sl.start) && nowMins() < minsFrom(sl.end);
    var editable = interactive && !sl.brk;
    var tag = editable ? 'button' : 'div';
    var attrs = editable ? ' data-action="edit-class" data-day="' + day + '" data-slot="' + sl.id + '"' : '';
    var body;
    if (sl.brk) {
      body = '<span class="t">' + esc(sl.label) + '</span>';
    } else if (!c) {
      body = '<span class="t free">' + (interactive ? 'Free — tap to add' : 'Free') + '</span>';
    } else {
      body = '<span class="t"><i class="swatch" style="background:' + classColour(c) + '"></i>' + esc(classLabel(c)) + '</span>' +
        ((c.room || c.teacher)
          ? '<span class="meta">' +
              (c.room ? '<span class="pill">' + esc(roomLabel(c.room)) + '</span>' : '') +
              (c.teacher ? '<span class="pill">' + esc(c.teacher) + '</span>' : '') +
            '</span>'
          : '');
    }
    return '<' + tag + ' class="tt-row' + (sl.brk ? ' brk' : '') + (live ? ' live' : '') + '"' + attrs + '>' +
      '<span class="tt-time"><b>' + esc(sl.start) + '</b>' + esc(sl.end) + '</span>' +
      '<span class="tt-body">' + body + '</span>' +
      (editable ? '<span class="chev">›</span>' : '') +
      '</' + tag + '>';
  }

  function renderTimetable() {
    var day = ui.ttDay;
    $('#ttDays').innerHTML = SCHOOL_DAYS.map(function (d) {
      var n = classCount(d);
      return '<button class="chip-btn' + (d === day ? ' active' : '') + '" aria-pressed="' + (d === day) + '" data-action="tt-day" data-day="' + d + '">' +
        DAY_SHORT[d] + '<span class="n">' + (n ? n + (n === 1 ? ' class' : ' classes') : 'empty') + '</span></button>';
    }).join('');

    var list = slotList();
    $('#ttList').innerHTML = list.length
      ? '<div class="card flush">' + list.map(function (sl) { return ttRow(day, sl, true); }).join('') + '</div>'
      : '<div class="card"><div class="empty">No time slots yet — add your school periods below.</div></div>';
  }

  function renderTodayClasses() {
    var card = $('#cardTodayClasses');
    if (!card) return;
    var day = new Date().getDay();
    var rows = slotList().filter(function (sl) { return !sl.brk && classAt(day, sl.id); });
    if (!rows.length) { card.hidden = true; return; }
    card.hidden = false;
    $('#todayClasses').innerHTML = rows.map(function (sl) { return ttRow(day, sl, false); }).join('');
  }

  /* ------------------------------------------------------------------ *
   * Routing
   * ------------------------------------------------------------------ */

  var TITLES = {
    today: 'Today', homework: 'Homework', plan: 'Study plan',
    study: 'Study', stats: 'Progress', setup: 'Setup'
  };

  function go(view) {
    if (!TITLES[view]) view = 'today';
    if (view !== 'study' && document.body.classList.contains('focus-on')) focusMode(false);
    ui.view = view;
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + view); });
    $$('#tabs button').forEach(function (b) {
      var on = b.dataset.view === view;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    $('#hdrTitle').textContent = TITLES[view];
    if (history.replaceState) history.replaceState(null, '', '#' + view);
    render();
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------------ *
   * Rendering
   * ------------------------------------------------------------------ */

  function render() {
    renderHeader();
    renderNowBar();
    if (ui.view === 'today') { renderToday(); renderTodayClasses(); renderWeakSpots(); }
    if (ui.view === 'homework') renderHomework();
    if (ui.view === 'plan') renderPlan();
    if (ui.view === 'study') renderStudy();
    if (ui.view === 'stats') renderStats();
    if (ui.view === 'setup') renderSetup();
  }

  function renderHeader() {
    var now = new Date();
    var name = state.profile.name ? ', ' + state.profile.name.split(' ')[0] : '';
    var st = streak();
    $('#hdrSub').textContent = now.toLocaleDateString('en-IE', { weekday: 'long', day: 'numeric', month: 'long' }) +
      (st ? ' · ' + st + ' day streak' : name);
    var themeBtn = $('#btnTheme');
    if (themeBtn) {
      var isDark = effectiveDark();
      themeBtn.classList.toggle('is-dark', isDark);
      themeBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
      themeBtn.title = themeBtn.getAttribute('aria-label');
    }

    var perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    var bell = $('#btnBell');
    var label = perm === 'granted' ? 'Reminders are on' : 'Turn on reminders';
    bell.classList.toggle('on', perm === 'granted');
    bell.classList.toggle('alert', perm !== 'granted');
    bell.setAttribute('aria-label', label);
    bell.title = label;
  }

  function renderToday() {
    /* Countdown */
    var exam = atTime(parseYmd(state.profile.examDate), '09:30');
    var days = Math.max(0, Math.ceil((exam - new Date()) / 864e5));
    $('#examDays').textContent = days;
    $('#examUnit').textContent = days === 1 ? 'day to go' : 'days to go';
    $('#examDateLabel').textContent = parseYmd(state.profile.examDate)
      .toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
    var weeks = Math.floor(days / 7);
    var odd = days - weeks * 7;
    $('#examBreakdown').textContent = days > 0
      ? weeks + (weeks === 1 ? ' week' : ' weeks') + ' and ' + odd + (odd === 1 ? ' day' : ' days') +
        ' · about ' + Math.max(0, countSchoolDays(new Date(), exam)) + ' school days'
      : 'Best of luck.';

    /* Progress through sixth year: 1 September to the first exam */
    var yearStart = new Date(exam.getFullYear() - 1, 8, 1);
    var pct = Math.min(100, Math.max(0, ((new Date() - yearStart) / (exam - yearStart)) * 100));
    $('#yearBar').style.width = pct.toFixed(1) + '%';
    $('#yearLabel').textContent = Math.round(pct) + '% of sixth year gone';

    /* Daily goal */
    var doneMins = minutesOn(new Date());
    var goal = state.profile.dailyGoal || 0;
    $('#goalBar').style.width = (goal ? Math.min(100, (doneMins / goal) * 100) : 0) + '%';
    $('#goalLabel').textContent = dur(doneMins) + (goal ? ' of ' + dur(goal) : '');

    /* Due soon: everything open in the next 7 days, plus anything overdue */
    var cut = addDays(startOfDay(new Date()), 8).getTime();
    var soon = openHomework().filter(function (h) { return new Date(h.due).getTime() < cut; });
    $('#todayDue').innerHTML = soon.length
      ? soon.slice(0, 8).map(hwRow).join('')
      : '<div class="empty">Nothing due in the next week. Add homework from the Homework tab.</div>';

    renderStartCard();

    /* Planned blocks for today */
    var today = new Date().getDay();
    var blocks = state.plan.filter(function (b) { return b.day === today; })
      .sort(function (a, b) { return minsFrom(a.start) - minsFrom(b.start); });
    $('#todayPlan').innerHTML = blocks.length
      ? blocks.map(blockRow).join('')
      : '<div class="empty">No blocks planned for today. Try Auto-fill week on the Plan tab.</div>';

    /* Subjects going stale */
    var lastMap = lastStudiedMap();
    var stale = state.subjects.map(function (s) {
      var last = lastMap[s.id];
      return { s: s, days: last === undefined ? 999 : daysBetween(new Date(last), new Date()) };
    }).filter(function (x) { return x.days >= 5; })
      .sort(function (a, b) { return b.days - a.days; }).slice(0, 4);
    $('#neglected').innerHTML = stale.length
      ? stale.map(function (x) {
          return '<div class="item"><div class="body" style="cursor:default"><span class="t">' + esc(x.s.name) + '</span>' +
            '<span class="meta">' + (x.days === 999 ? 'Not studied yet' : 'Last studied ' + x.days + ' days ago') + '</span></div>' +
            '<button class="btn small subtle" data-action="quick-study" data-id="' + x.s.id + '">Study</button></div>';
        }).join('')
      : '<div class="empty">Every subject has had a look-in recently. Nice work.</div>';

    renderSetupBanner();
    renderDataGuard();
  }

  /* ---------------- Start: one button, no picking ----------------
     What a tap on Today's Start will do, in order of preference: tonight's next
     block; failing that the best use of the next twenty minutes (the planner's
     own weighting, then its most pressing topic); failing that where the last
     session left off. */
  function startTarget() {
    if (!state.subjects.length) return null;
    var now = new Date();
    var nowM = now.getHours() * 60 + now.getMinutes();
    var todayKey = ymd(now);
    var doneToday = {};
    state.sessions.forEach(function (s) { if (s.topicId && ymd(new Date(s.at)) === todayKey) doneToday[s.topicId] = true; });

    var block = state.plan.filter(function (b) { return b.day === now.getDay(); })
      .sort(function (a, b) { return minsFrom(a.start) - minsFrom(b.start); })
      .filter(function (b) { return minsFrom(b.start) + b.mins > nowM - 15 && !(b.topicId && doneToday[b.topicId]); })[0];
    if (block && subject(block.subjectId)) {
      var btp = block.topicId ? topicById(block.topicId) : null;
      return {
        subjectId: block.subjectId, topicId: btp ? btp.id : null, topic: btp ? '' : (block.topic || ''),
        label: btp ? topicRef(btp) : (block.topic || ''),
        why: (minsFrom(block.start) <= nowM ? 'tonight’s ' : 'next up, the ') + block.start + ' block · ' + dur(block.mins),
        focus: btp ? weakestSub(btp) : null
      };
    }

    var ranked = subjectWeights(now).sort(function (a, b) { return b.w - a.w; });
    for (var i = 0; i < ranked.length; i++) {
      var tp = pickTopic(ranked[i].s, {}, now);
      if (tp) {
        return {
          subjectId: tp.subjectId, topicId: tp.id, topic: tp.title, label: topicRef(tp),
          why: 'the best use of the next twenty minutes', focus: weakestSub(tp)
        };
      }
    }

    var last = state.sessions.length ? state.sessions[state.sessions.length - 1] : null;
    if (last && subject(last.subjectId)) {
      var ltp = last.topicId ? topicById(last.topicId) : null;
      return {
        subjectId: last.subjectId, topicId: ltp ? ltp.id : null, topic: ltp ? '' : (last.topic || ''),
        label: ltp ? topicRef(ltp) : (last.topic || ''), why: 'where you left off', focus: null
      };
    }
    return { subjectId: ranked[0].s.id, topicId: null, topic: '', label: '', why: 'your most pressing subject', focus: null };
  }

  function renderStartCard() {
    var el = $('#startNext'), btn = $('#btnQuickStart');
    if (!el || !btn) return;
    var t = timerState();
    if (t.running) {
      var label = timerLabel(t);
      el.innerHTML = '<span class="t">' + esc(subjectName(t.subjectId)) + (label ? ' · ' + esc(label) : '') + '</span>' +
        '<span class="meta">a session is running</span>';
      btn.textContent = 'Back to it';
      return;
    }
    var target = startTarget();
    btn.textContent = 'Start';
    if (!target) { el.innerHTML = ''; return; }
    el.innerHTML = '<span class="t">' + esc(subjectName(target.subjectId)) + (target.label ? ' · ' + esc(target.label) : '') + '</span>' +
      '<span class="meta">' + esc(target.why) + (target.focus ? ' · start with: ' + esc(target.focus.title) : '') + '</span>';
  }

  /* Start from Today: load the target into the timer and go straight into focus mode. */
  function quickStart() {
    var t = timerState();
    if (t.running) { go('study'); focusMode(true); return; }
    var target = startTarget();
    if (!target) { go('study'); return; }
    /* A block left paused part-way is banked to its own subject before the
       timer is handed to the new one. */
    if (t.kind !== 'stopwatch' && t.mode === 'focus') logElapsed();
    t.subjectId = target.subjectId;
    t.topicId = target.topicId;
    t.topic = target.topic || '';
    if (t.kind !== 'stopwatch') {
      t.mode = 'focus';
      t.remaining = (state.profile.focusMins || 25) * 60;
      t.startedAt = 0;
      t.done = 0;
      t.runStart = 0;
    }
    t.quick = true;
    save(true);
    go('study');
    focusMode(true);
    startTimer();
  }

  /* ---------------- Keeping the data safe ----------------
     Everything lives in this browser's storage. Safari clears a site's storage
     after seven days without a visit unless the app is on the Home Screen, and
     a phone can be lost any day, so Today says so when either risk is live. */
  function isIOS() {
    return /iP(hone|ad|od)/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }
  /* Is there enough in here to be worth a backup? */
  function worthBackingUp() {
    return state.sessions.length + state.homework.length + Object.keys(state.topics).length >= 15;
  }
  function backupAgeDays() {
    return state.profile.lastBackup ? daysBetween(new Date(state.profile.lastBackup), new Date()) : null;
  }
  function renderDataGuard() {
    var el = $('#dataGuard');
    if (!el) return;
    var age = backupAgeDays();
    if (isIOS() && !isStandalone()) {
      el.innerHTML = '<div class="banner warn"><span>Safari clears this app’s data after 7 days without a visit. ' +
        'Add it to your Home Screen (Share → Add to Home Screen) and it is kept.</span>' +
        '<button class="btn small subtle" data-action="backup-now">Back up</button></div>';
    } else if (worthBackingUp() && !syncedRecently() && (age === null || age >= 30)) {
      el.innerHTML = '<div class="banner"><span>' + (age === null ? 'No backup yet' : 'Last backup ' + age + ' days ago') +
        ' — a lost phone takes the year’s ratings with it.</span>' +
        '<button class="btn small primary" data-action="backup-now">Back up</button></div>';
    } else {
      el.innerHTML = '';
    }
  }
  /* Synced in the last week: the account holds a copy, so no nagging about backups. */
  function syncedRecently() {
    return !!(window.Sync && Sync.signedIn() && Date.now() - Sync.status().at < 7 * 864e5);
  }

  function renderDataStatus() {
    var st = $('#dataStatus'), inst = $('#installStatus'), hint = $('#dataHint');
    if (hint) {
      hint.textContent = window.Sync && Sync.signedIn()
        ? 'Your data is kept on this device and in your sync account. A backup file now and then is still a good idea.'
        : 'Everything stays on this device — nothing is uploaded unless you turn on sync above. Export a backup before changing phone or clearing your browser.';
    }
    if (st) {
      var age = backupAgeDays();
      var base = age === null ? 'No backup exported yet.' : 'Last backup: ' + (age === 0 ? 'today' : age === 1 ? 'yesterday' : age + ' days ago') + '.';
      st.textContent = base;
      if (navigator.storage && navigator.storage.persisted) {
        navigator.storage.persisted().then(function (yes) {
          st.textContent = base + (yes ? ' Storage is marked persistent, so the browser will not clear it to free space.'
            : ' Storage is best-effort: the browser may clear it if space runs low, so keep a backup.');
        }).catch(function () {});
      }
    }
    if (inst) {
      inst.textContent = isStandalone()
        ? 'Installed — running from the Home Screen, so the data is kept.'
        : isIOS() ? 'Running in Safari: data is cleared after 7 days without a visit. Add to Home Screen to keep it.'
        : 'Running in the browser tab.';
    }
  }

  function countSchoolDays(from, to) {
    var n = 0, d = startOfDay(from);
    while (d < to) {
      var wd = d.getDay();
      if (wd >= 1 && wd <= 5) n++;
      d = addDays(d, 1);
    }
    return n;
  }

  function renderSetupBanner() {
    var el = $('#setupBanner');
    if (state.subjects.length > 3 || state.seeded) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="banner"><span>Add the subjects you are sitting so your plan and stats make sense.</span>' +
      '<button class="btn small primary" data-action="seed-subjects">Add</button></div>';
  }

  function hwRow(h) {
    var d = new Date(h.due);
    var late = !h.done && d < new Date();
    var soon = !h.done && !late && d - new Date() < 36 * 3600e3;
    var cls = late ? 'late' : (soon ? 'soon' : '');
    return '<div class="item ' + (h.done ? 'done' : '') + '">' +
      '<button class="tick ' + (h.done ? 'on' : '') + '" data-action="toggle-hw" data-id="' + h.id + '" aria-label="Mark done"></button>' +
      '<button class="body" data-action="edit-hw" data-id="' + h.id + '">' +
        '<span class="t">' + esc(h.title) + '</span>' +
        '<span class="meta">' +
          '<span class="pill"><i class="dot" style="background:' + subjectColor(h.subjectId) + '"></i>' + esc(subjectName(h.subjectId)) + '</span>' +
          '<span class="pill ' + cls + '">' + (late ? 'Overdue · ' : '') + esc(fmtDue(h.due)) + '</span>' +
          (h.estMins ? '<span class="pill">' + dur(h.estMins) + '</span>' : '') +
        '</span>' +
        (h.notes ? '<span class="note">' + esc(h.notes) + '</span>' : '') +
      '</button>' +
      '</div>';
  }

  function blockRow(b) {
    return '<div class="block">' +
      '<span class="chip" style="background:' + subjectColor(b.subjectId) + '"></span>' +
      '<span class="time">' + esc(b.start) + '</span>' +
      '<span class="nm">' + esc(subjectName(b.subjectId)) + (b.topic ? ' <span class="muted small">· ' + esc(b.topic) + '</span>' : '') +
        (b.focus ? '<span class="focus">Start with: ' + esc(b.focus) + '</span>' : '') + '</span>' +
      '<span class="len">' + dur(b.mins) + '</span>' +
      '<button class="icon-btn" data-action="del-block" data-id="' + b.id + '" aria-label="Remove">&times;</button>' +
      '</div>';
  }

  /* ---------------- Syllabus ---------------- */

  var RAG_LABEL = ['Not rated — tap to rate', 'Shaky', 'Getting there', 'Solid'];

  function catalogueFor(name) {
    var cat = window.SYLLABUS;
    if (!cat) return null;
    var key = cat.aliases[name] || name;
    return cat.subjects[key] || null;
  }

  /* A catalogue topic as the app sees it: the id carries the subject so the same
     syllabus can back two subjects, and progress stays with the subject row. */
  function catTopic(sub, st, t) {
    return {
      id: sub.id + ':' + st.id + ':' + t.id, title: t.title, detail: t.detail || '',
      weight: t.weight || 1, strandId: st.id, strand: st.title, subjectId: sub.id, custom: false
    };
  }
  function ownTopic(sub, t) {
    var cat = catalogueFor(sub.name);
    return {
      id: t.id, title: t.title, detail: '', weight: t.weight || 2,
      strandId: t.strand || 'mine', strand: strandTitle(cat, t.strand), subjectId: sub.id, custom: true
    };
  }
  function strandTitle(cat, id) {
    if (cat && id) {
      for (var i = 0; i < cat.strands.length; i++) if (cat.strands[i].id === id) return cat.strands[i].title;
    }
    return 'My own topics';
  }

  /* Everything the planner may pick for a subject: catalogue topics at the right
     level, minus strands the class is not doing, plus the student's own. */
  function topicsFor(sub) {
    var out = [];
    var cat = catalogueFor(sub.name);
    var skip = state.skipStrands[sub.id] || {};
    if (cat) {
      cat.strands.forEach(function (st) {
        if (skip[st.id]) return;
        st.topics.forEach(function (t) {
          if (t.hl && sub.level !== 'H') return;
          out.push(catTopic(sub, st, t));
        });
      });
    }
    (state.customTopics[sub.id] || []).forEach(function (t) {
      if (t.strand && skip[t.strand]) return;
      out.push(ownTopic(sub, t));
    });
    return out;
  }
  function allTopics() {
    var out = [];
    state.subjects.forEach(function (sub) { out = out.concat(topicsFor(sub)); });
    return out;
  }
  /* Catalogue ids start with their subject's id ("subject:strand:topic"), so only
     that subject's list is built; the student's own topics ("c_…") are looked for
     in the subject whose custom list holds them. The timer asks this every tick. */
  function topicById(id) {
    if (!id) return null;
    var cut = id.indexOf(':');
    var subs = cut !== -1 ? [subject(id.slice(0, cut))] : state.subjects.filter(function (sub) {
      return (state.customTopics[sub.id] || []).some(function (t) { return t.id === id; });
    });
    for (var i = 0; i < subs.length; i++) {
      if (!subs[i]) continue;
      var list = topicsFor(subs[i]);
      for (var j = 0; j < list.length; j++) if (list[j].id === id) return list[j];
    }
    return null;
  }
  function topicProgress(id) { return state.topics[id] || { conf: 0, last: null }; }
  function markStudied(topicId, whenIso) {
    if (!topicId) return;
    var p = state.topics[topicId] || { conf: 0, last: null };
    if (!p.last || new Date(whenIso) > new Date(p.last)) p.last = whenIso;
    state.topics[topicId] = p;
  }

  function bookFor(subjectId) {
    if (!state.books[subjectId]) state.books[subjectId] = { book: '', custom: '', ch: {} };
    if (!state.books[subjectId].ch) state.books[subjectId].ch = {};
    return state.books[subjectId];
  }
  function bookTitle(subjectId) {
    var b = state.books[subjectId];
    if (!b || !b.book) return '';
    if (b.book === 'custom') return b.custom || '';
    var cat = catalogueFor(subjectName(subjectId));
    var hit = cat ? byId(cat.books, b.book) : null;
    return hit ? hit.title : '';
  }
  /* "Active Maths 4 (Books 1 & 2)" → "Active Maths 4"; "Less Stress More Success — Maths" → "Less Stress More Success" */
  function bookEntry(subjectId) {
    var b = state.books[subjectId];
    if (!b || !b.book || b.book === 'custom') return null;
    var cat = catalogueFor(subjectName(subjectId));
    return cat ? byId(cat.books, b.book) : null;
  }
  function bookShort(subjectId) {
    var entry = bookEntry(subjectId);
    if (entry && entry.short) return entry.short;
    return bookTitle(subjectId).replace(/\s*\(.*?\)/g, '').replace(/\s+—.*$/, '').trim();
  }

  /* Books whose chapter list is in the catalogue can fill the chapter fields
     themselves. Only empty fields are touched unless `overwrite` is set, so a
     student's own corrections survive re-picking the book. Returns how many. */
  function applyBookChapters(subjectId, overwrite) {
    var entry = bookEntry(subjectId);
    if (!entry || !entry.chapters) return 0;
    var b = bookFor(subjectId);
    var refs = bookChapterRefs(subjectId, entry);
    var n = 0;
    Object.keys(refs).forEach(function (id) {
      if (overwrite || !b.ch[id]) { b.ch[id] = refs[id]; n++; }
    });
    return n;
  }
  /* Changing book: chapter fields still holding the old book's own fill are cleared
     so the new book can fill them; anything the student typed is left alone. */
  function clearBookChapters(subjectId, entry) {
    if (!entry || !entry.chapters) return;
    var b = bookFor(subjectId);
    var refs = bookChapterRefs(subjectId, entry);
    Object.keys(refs).forEach(function (id) { if (b.ch[id] === refs[id]) delete b.ch[id]; });
  }
  /* topicId → "ch. 8 & 10" for every topic a book's chapters cover. */
  function bookChapterRefs(subjectId, entry) {
    var refs = {};
    entry.chapters.forEach(function (c) {
      (c.topics || []).forEach(function (t) {
        var id = subjectId + ':' + t.replace('.', ':');
        (refs[id] = refs[id] || []).push(c.ref);
      });
    });
    /* "ch. 7" + "ch. 9" → "ch. 7 & 9"; runs of three or more become "ch. 1–6";
       mixed prefixes (two volumes, say) stay separate. */
    function joinRefs(list) {
      var groups = {}, order = [];
      list.forEach(function (r) {
        var m = r.match(/^(.*?)(\d+)$/);
        var key = m ? m[1] : r;
        if (!groups[key]) { groups[key] = []; order.push(key); }
        if (m && groups[key].indexOf(+m[2]) === -1) groups[key].push(+m[2]);
      });
      return order.map(function (prefix) {
        var nums = groups[prefix].sort(function (a, b) { return a - b; });
        if (!nums.length) return prefix;
        var parts = [], i = 0;
        while (i < nums.length) {
          var j = i;
          while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
          if (j - i >= 2) parts.push(nums[i] + '–' + nums[j]);
          else for (var k = i; k <= j; k++) parts.push(String(nums[k]));
          i = j + 1;
        }
        if (parts.length === 1) return prefix + parts[0];
        return prefix + parts.slice(0, -1).join(', ') + ' & ' + parts[parts.length - 1];
      }).join('; ');
    }
    var out = {};
    Object.keys(refs).forEach(function (id) { out[id] = joinRefs(refs[id]); });
    return out;
  }
  function chapterFor(topic) {
    var b = state.books[topic.subjectId];
    return (b && b.ch && b.ch[topic.id]) || '';
  }
  /* ---- The parts of a chapter ----
     A chapter's parts are whatever the book breaks it into: its own section
     headings, the specification's learning outcomes, or the pieces of the
     syllabus it covers. Each part takes a rating; ratings live with the book
     (state.books[subject].subs) so switching books keeps them. */
  var SUB_LABEL = ['Not rated', 'Shaky', 'Getting there', 'Solid'];

  function chapterSubs(c, subjectId, entry) {
    if (c.subs) return c.subs;
    if (c.covers) return splitParts(c.covers);
    /* No contents for this chapter in the catalogue: fall back to what the
       specification lists under the topics the chapter covers. Where several
       chapters share a topic, its points go under the first of them only. */
    var cat = subjectId ? catalogueFor(subjectName(subjectId)) : null;
    if (!cat) return [];
    var out = [];
    (c.topics || []).forEach(function (ref) {
      if (entry && entry.chapters.filter(function (x) { return (x.topics || []).indexOf(ref) !== -1; })[0] !== c) return;
      var bits = ref.split('.');
      cat.strands.forEach(function (st) {
        if (st.id !== bits[0]) return;
        st.topics.forEach(function (t) { if (t.id === bits[1] && t.detail) out = out.concat(splitParts(t.detail)); });
      });
    });
    return out;
  }
  /* "a; b; c" or "a · b · c" → parts; a list with only commas splits on those. */
  function splitParts(text) {
    var sep = /[;·]/.test(text) ? /\s*[;·]\s*/ : /\s*,\s*/;
    return text.split(sep).map(function (x) { x = x.trim(); return x.charAt(0).toUpperCase() + x.slice(1); }).filter(Boolean);
  }
  function subKey(entry, c, i) { return entry.id + '|' + c.ref + '|' + i; }
  function subConf(subjectId, key) {
    var b = state.books[subjectId];
    return (b && b.subs && b.subs[key]) || 0;
  }
  function setSubConf(subjectId, key, conf) {
    var b = bookFor(subjectId);
    if (!b.subs) b.subs = {};
    if (conf) b.subs[key] = conf; else delete b.subs[key];
  }
  function subConfs(subjectId, entry, c) {
    return chapterSubs(c, subjectId, entry).map(function (_, i) { return subConf(subjectId, subKey(entry, c, i)); });
  }
  function chapterTopicIds(subjectId, c) {
    return (c.topics || []).map(function (t) { return subjectId + ':' + t.replace('.', ':'); });
  }
  /* Chapters of the student's book that cover a topic. */
  function chaptersForTopic(topic) {
    var entry = bookEntry(topic.subjectId);
    if (!entry || !entry.chapters) return [];
    return entry.chapters.filter(function (c) { return chapterTopicIds(topic.subjectId, c).indexOf(topic.id) !== -1; });
  }
  /* A topic's rating follows the average of the parts rated under it, across every
     chapter of the book that covers it. Tapping the topic's circle still overrides. */
  function rollUpSubs(subjectId, entry, c) {
    chapterTopicIds(subjectId, c).forEach(function (topicId) {
      var rated = [];
      entry.chapters.forEach(function (ch) {
        if (chapterTopicIds(subjectId, ch).indexOf(topicId) === -1) return;
        subConfs(subjectId, entry, ch).forEach(function (v) { if (v) rated.push(v); });
      });
      if (!rated.length) return;
      var p = state.topics[topicId] || { conf: 0, last: null };
      p.conf = Math.round(rated.reduce(function (a, b) { return a + b; }, 0) / rated.length);
      state.topics[topicId] = p;
    });
  }
  /* The lowest-rated part of a topic that is not yet solid, for the planner to point at. */
  function weakestSub(topic) {
    var entry = bookEntry(topic.subjectId);
    if (!entry) return null;
    var best = null;
    chaptersForTopic(topic).forEach(function (c) {
      var subs = chapterSubs(c, topic.subjectId, entry);
      subConfs(topic.subjectId, entry, c).forEach(function (v, i) {
        if (v && v < 3 && (!best || v < best.conf)) best = { conf: v, title: subs[i], chapter: c };
      });
    });
    return best;
  }
  /* "3/5 solid" once anything in the chapter has been rated. */
  function subsSummary(subjectId, entry, c) {
    var confs = subConfs(subjectId, entry, c);
    if (!confs.some(Boolean)) return '';
    return confs.filter(function (v) { return v === 3; }).length + '/' + confs.length + ' solid';
  }
  /* One row per part, each with a rating menu. `ci` is the chapter's index in the book. */
  function subsHtml(subjectId, entry, c, ci) {
    var subs = chapterSubs(c, subjectId, entry);
    if (!subs.length) return '<div class="day-free">This chapter has no parts listed; rate the topic itself instead.</div>';
    return '<div class="subs">' + subs.map(function (title, i) {
      var key = subKey(entry, c, i), v = subConf(subjectId, key);
      return '<label class="sub-row"><span class="t">' + esc(title) + '</span>' +
        '<select class="sub-rate c' + v + '" data-sub="' + esc(key) + '" data-subject="' + esc(subjectId) + '" data-ci="' + ci + '" aria-label="Rate: ' + esc(title) + '">' +
        SUB_LABEL.map(function (l, k) { return '<option value="' + k + '"' + (k === v ? ' selected' : '') + '>' + l + '</option>'; }).join('') +
        '</select></label>';
    }).join('') + '</div>';
  }

  /* What a plan block or reminder calls the topic: "Photosynthesis · Biology Plus ch. 12" */
  function topicRef(topic) {
    var ch = chapterFor(topic);
    if (!ch) return topic.title;
    var bk = bookShort(topic.subjectId);
    return topic.title + ' · ' + (bk ? bk + ' ' : '') + (/^\d/.test(ch) ? 'ch. ' : '') + ch;
  }

  /* How badly a topic wants a study block: shaky and unrated topics first, then
     anything not seen for a while, nudged by how heavily the exam leans on it. */
  function topicScore(topic, now) {
    var p = topicProgress(topic.id);
    var base = [2.2, 3, 1.6, 0.5][p.conf] || 2.2;
    var days = p.last ? daysBetween(new Date(p.last), now) : 30;
    var recency = 0.4 + Math.min(21, days) / 21;
    var weight = 0.7 + 0.3 * (topic.weight || 1);
    return base * recency * weight;
  }
  function pickTopic(sub, used, now) {
    var list = topicsFor(sub);
    if (!list.length) return null;
    var best = null, bestScore = -1;
    list.forEach(function (t) {
      var sc = topicScore(t, now);
      if (used[t.id]) sc *= 0.15;                   // already planned this week
      if (used['strand:' + t.strandId]) sc *= 0.75; // spread the week across strands
      if (sc > bestScore) { bestScore = sc; best = t; }
    });
    return best;
  }

  /* <select> contents for a subject's topics, grouped by strand. */
  function topicOptions(subjectId, selected) {
    var html = '<option value="">Not a syllabus topic</option>';
    var sub = subject(subjectId);
    if (!sub) return html;
    var groups = {}, order = [];
    topicsFor(sub).forEach(function (t) {
      if (!groups[t.strand]) { groups[t.strand] = []; order.push(t.strand); }
      groups[t.strand].push(t);
    });
    order.forEach(function (g) {
      html += '<optgroup label="' + esc(g) + '">' + groups[g].map(function (t) {
        var ch = chapterFor(t);
        return '<option value="' + esc(t.id) + '"' + (t.id === selected ? ' selected' : '') + '>' +
          esc(t.title) + (ch ? ' (' + (/^\d/.test(ch) ? 'ch. ' : '') + esc(ch) + ')' : '') + '</option>';
      }).join('') + '</optgroup>';
    });
    return html;
  }

  /* The topic's text gets the row's full width; when it was last studied and the
     chapter field share the line underneath. */
  function topicRow(t, off, own) {
    var p = topicProgress(t.id);
    var ch = chapterFor(t);
    var last = p.last ? 'Studied ' + fmtDue(p.last).toLowerCase() : 'Not studied yet';
    return '<div class="topic-row">' +
      '<button class="rag c' + p.conf + '" data-action="cycle-conf" data-id="' + esc(t.id) + '" aria-label="' + RAG_LABEL[p.conf] + '" title="' + RAG_LABEL[p.conf] + '"></button>' +
      '<div class="body"><div class="t">' + esc(t.title) + '</div>' +
      (t.detail ? '<div class="meta">' + esc(t.detail) + '</div>' : '') +
      '<div class="foot"><span class="status">' + last + (t.weight >= 3 ? ' · <span class="hx">heavily examined</span>' : '') + '</span>' +
      '<label class="ch"><input data-chapter="' + esc(t.id) + '" value="' + esc(ch) + '" placeholder="ch." aria-label="Chapter in your book"' + (off ? ' disabled' : '') + '></label>' +
      '</div></div>' +
      (own ? '<button class="icon-btn" data-action="del-topic" data-id="' + esc(t.id) + '" aria-label="Remove">&times;</button>' : '') +
      '</div>';
  }

  /* The book's contents and each strand fold down to one line that still shows
     how it is going; `key` is remembered in ui.openSecs. Title and meta are HTML. */
  function secHead(key, title, meta) {
    var open = !!ui.openSecs[key];
    return '<button class="sec-head" data-action="toggle-sec" data-id="' + esc(key) + '" aria-expanded="' + open + '">' +
      '<span class="sec-main"><span class="sec-t">' + title + '</span><span class="sec-meta">' + meta + '</span></span>' +
      '<span class="chev" aria-hidden="true"></span></button>';
  }
  function secClass(key, extra) {
    return 'sec card flush' + (ui.openSecs[key] ? ' open' : '') + (extra ? ' ' + extra : '');
  }

  /* One row per chapter of the contents, opening onto its parts — the same row
     the Study screen uses. */
  function contentsChapter(sub, entry, c, byTopic) {
    var mapped = (c.topics || []).map(function (t) { return byTopic[sub.id + ':' + t.replace('.', ':')]; }).filter(Boolean);
    var ci = entry.chapters.indexOf(c);
    var subs = chapterSubs(c, sub.id, entry);
    var openKey = entry.id + '|' + ci;
    var head = '<span class="n">' + esc(String(c.n)) + '</span>' +
      '<span class="t">' + esc(c.title) +
        (mapped.length ? '<span class="maps">→ ' + mapped.map(esc).join(' · ') + '</span>' : '') + '</span>';
    if (!subs.length) return '<div class="subs-chap"><div class="subs-head static">' + head + '</div></div>';
    var open = !!ui.openChaps[openKey];
    var sum = subsSummary(sub.id, entry, c);
    return '<div class="subs-chap' + (open ? ' open' : '') + '">' +
      '<button class="subs-head" data-action="toggle-chap" data-id="' + esc(openKey) + '" aria-expanded="' + open + '">' + head +
        '<span class="side">' + (sum || subs.length + (subs.length === 1 ? ' part' : ' parts')) + '</span>' +
        '<span class="chev" aria-hidden="true"></span>' +
      '</button>' +
      (open ? subsHtml(sub.id, entry, c, ci) : '') + '</div>';
  }

  function renderSyllabus() {
    if (!ui.sylSubject || !subject(ui.sylSubject)) ui.sylSubject = state.subjects.length ? state.subjects[0].id : null;

    $('#sylSubjects').innerHTML = state.subjects.map(function (sub) {
      var list = topicsFor(sub);
      var solid = list.filter(function (t) { return topicProgress(t.id).conf === 3; }).length;
      return '<button class="chip-btn' + (sub.id === ui.sylSubject ? ' active' : '') + '" aria-pressed="' + (sub.id === ui.sylSubject) + '" data-action="syl-subject" data-id="' + sub.id + '">' +
        esc(sub.name) + '<span class="n">' + (list.length ? solid + '/' + list.length + ' solid' : 'no topics yet') + '</span></button>';
    }).join('');

    var sub = subject(ui.sylSubject);
    if (!sub) {
      $('#sylBody').innerHTML = '<div class="card"><div class="empty">Add your subjects in Setup first.</div></div>';
      return;
    }
    var cat = catalogueFor(sub.name);
    var list = topicsFor(sub);
    var conf = [0, 0, 0, 0];
    list.forEach(function (t) { conf[topicProgress(t.id).conf]++; });
    var b = state.books[sub.id] || { book: '', custom: '', ch: {} };
    var mine = state.customTopics[sub.id] || [];
    var skip = state.skipStrands[sub.id] || {};
    var entry = bookEntry(sub.id);
    var hasChapters = !!(entry && entry.chapters);

    /* One bar for all three ratings, and a legend that leaves out the empty ones. */
    var RATED = [[3, 'solid', 'var(--good)'], [2, 'getting there', 'var(--gold)'], [1, 'shaky', 'var(--danger)']];
    var legend = RATED.filter(function (r) { return conf[r[0]]; }).map(function (r) {
      return '<span><i style="background:' + r[2] + '"></i>' + conf[r[0]] + ' ' + r[1] + '</span>';
    });
    if (conf[0]) legend.push('<span><i style="border:2px solid var(--border-strong);width:8px;height:8px"></i>' + conf[0] + ' not rated</span>');

    var html = '<div class="card">' +
      '<div class="card-head"><h2>' + esc(sub.name) + '</h2><span class="side">' + (sub.level === 'H' ? 'Higher' : 'Ordinary') + ' Level</span></div>' +
      (list.length
        ? '<div class="rag-bar" aria-hidden="true">' + RATED.map(function (r) {
            return conf[r[0]] ? '<i class="c' + r[0] + '" style="width:' + (conf[r[0]] / list.length * 100).toFixed(2) + '%"></i>' : '';
          }).join('') + '</div>' +
          '<div class="rag-legend">' + legend.join('') + '</div>'
        : '') +
      '<label class="field" style="margin-top:14px"><span>Your textbook</span><select id="sylBook">' +
        '<option value="">No book set</option>' +
        (cat ? cat.books.map(function (bk) {
          return '<option value="' + esc(bk.id) + '"' + (b.book === bk.id ? ' selected' : '') + '>' +
            esc(bk.title) + (bk.publisher ? ' — ' + esc(bk.publisher) : '') + '</option>';
        }).join('') : '') +
        '<option value="custom"' + (b.book === 'custom' ? ' selected' : '') + '>Another book…</option>' +
      '</select></label>' +
      (b.book === 'custom'
        ? '<label class="field"><span>Book title</span><input id="sylBookCustom" value="' + esc(b.custom || '') + '" placeholder="Whatever is on the cover"></label>'
        : '') +
      '<p class="hint" style="margin:10px 0 0">' + (hasChapters
        ? 'Tap a circle to rate a topic. The chapters are filled in from your book.'
        : 'Tap a circle to rate a topic, and type in the chapter from your own book so the planner can name it.') + '</p>' +
      (cat && cat.note ? '<p class="hint" style="margin:6px 0 0">' + esc(cat.note) + '</p>' : '') +
      '</div>';

    if (hasChapters) {
      var byTopic = {};
      list.forEach(function (t) { byTopic[t.id] = t.title; });
      var cKey = 'contents|' + sub.id;
      var parts = 0, rated = 0;
      entry.chapters.forEach(function (c) {
        subConfs(sub.id, entry, c).forEach(function (v) { parts++; if (v) rated++; });
      });
      html += '<section class="' + secClass(cKey) + '">' +
        secHead(cKey, esc(entry.short || entry.title) + ' — contents',
          '<span>' + entry.chapters.length + ' chapters' +
            (parts ? ' · ' + (rated ? rated + ' of ' + parts + ' parts rated' : parts + ' parts to rate') : '') + '</span>') +
        '<div class="sec-body"><div class="sec-intro"><p class="hint">' + (entry.sectioned
          ? 'Chapters and section headings from the book’s own contents pages.'
          : 'Chapters from the current edition, with the syllabus topics each one covers.') +
          ' Rate a chapter’s parts and the topic’s circle follows their average.</p>' +
          '<button class="link" data-action="fill-chapters" title="Put the book’s chapter numbers back in every topic, including any you have changed">Refill chapters</button></div>';
      (entry.volumes || ['']).forEach(function (volName, vi) {
        var chaps = entry.chapters.filter(function (c) { return (c.vol || 0) === vi; });
        if (!chaps.length) return;
        if (volName) html += '<div class="vol-head">' + esc(volName) + '</div>';
        html += '<div class="chapters">' + chaps.map(function (c) { return contentsChapter(sub, entry, c, byTopic); }).join('') + '</div>';
      });
      html += '</div></section>';
    }

    if (cat) {
      cat.strands.forEach(function (st) {
        var off = !!skip[st.id];
        var topics = st.topics.filter(function (t) { return !(t.hl && sub.level !== 'H'); })
          .map(function (t) { return { t: catTopic(sub, st, t), own: false }; });
        mine.filter(function (t) { return t.strand === st.id; })
          .forEach(function (t) { topics.push({ t: ownTopic(sub, t), own: true }); });
        var key = 'strand|' + sub.id + '|' + st.id;
        var solid = topics.filter(function (x) { return topicProgress(x.t.id).conf === 3; }).length;
        var meta = '<span>' + (st.paper ? esc(st.paper) + ' · ' : '') +
            (off ? 'not on my course' : solid + ' of ' + topics.length + ' solid') + '</span>' +
          (off || !topics.length ? '' : '<span class="dots" aria-hidden="true">' + topics.map(function (x) {
            return '<i class="c' + topicProgress(x.t.id).conf + '"></i>';
          }).join('') + '</span>');
        html += '<section class="' + secClass(key, off ? 'off' : '') + '">' + secHead(key, esc(st.title), meta) +
          '<div class="sec-body">' +
            '<label class="sec-toggle"><span>On my course</span><input type="checkbox" data-action="toggle-strand" data-strand="' + esc(st.id) + '"' + (off ? '' : ' checked') + '></label>' +
            topics.map(function (x) { return topicRow(x.t, off, x.own); }).join('') +
          '</div></section>';
      });
    }

    var loose = mine.filter(function (t) { return !t.strand || !cat; });
    html += '<section class="sec card flush open">' +
      '<div class="sec-head static"><span class="sec-main"><span class="sec-t">My own topics</span></span>' +
        '<button class="link" data-action="add-topic">+ Add topic</button></div>' +
      '<div class="sec-body">' + (loose.length
        ? loose.map(function (t) { return topicRow(ownTopic(sub, t), false, true); }).join('')
        : '<p class="empty">' + (cat && cat.strands.length
            ? 'Your set texts, poets, case studies — anything your class covers that is not listed above.'
            : 'There is no built-in topic list for ' + esc(sub.name) + ' yet. Add the topics your class covers and the planner will use them.') + '</p>') +
      '</div></section>';

    if (cat && cat.source) {
      html += '<p class="hint" style="margin-top:14px">' + esc(cat.source) + '. Headings follow the specification; switch off anything your teacher is leaving out.</p>';
    }
    $('#sylBody').innerHTML = html;
  }

  function topicModal() {
    var sub = subject(ui.sylSubject);
    if (!sub) return;
    var cat = catalogueFor(sub.name);
    openModal('Add a topic to ' + sub.name,
      '<label class="field"><span>Topic</span><input id="tpTitle" placeholder="e.g. King Lear, Sylvia Plath, the 1913 Lockout"></label>' +
      '<label class="field"><span>Where it belongs</span><select id="tpStrand"><option value="">My own topics</option>' +
        (cat ? cat.strands.map(function (st) { return '<option value="' + esc(st.id) + '">' + esc(st.title) + '</option>'; }).join('') : '') +
      '</select></label>' +
      '<label class="field"><span>How heavily is it examined?</span><select id="tpWeight">' +
        '<option value="1">Lightly</option><option value="2" selected>Normally</option><option value="3">Heavily</option></select></label>',
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-topic">Add</button>'
    );
  }

  /* Today: the topics rated shaky, worst first. */
  function renderWeakSpots() {
    var card = $('#cardWeakSpots');
    if (!card) return;
    var now = new Date();
    var weak = allTopics().filter(function (t) { return topicProgress(t.id).conf === 1; })
      .sort(function (a, b) { return topicScore(b, now) - topicScore(a, now); }).slice(0, 5);
    if (!weak.length) { card.hidden = true; return; }
    card.hidden = false;
    $('#weakSpots').innerHTML = weak.map(function (t) {
      var ch = chapterFor(t);
      return '<div class="item"><div class="body" style="cursor:default"><span class="t">' + esc(t.title) + '</span>' +
        '<span class="meta"><span class="pill"><i class="dot" style="background:' + subjectColor(t.subjectId) + '"></i>' + esc(subjectName(t.subjectId)) + '</span>' +
        (ch ? '<span class="pill">' + esc((bookShort(t.subjectId) ? bookShort(t.subjectId) + ' ' : '') + (/^\d/.test(ch) ? 'ch. ' : '') + ch) + '</span>' : '') +
        '</span></div>' +
        '<button class="btn small subtle" data-action="study-topic" data-id="' + esc(t.id) + '">Study</button></div>';
    }).join('');
  }

  /* ---------------- Homework ---------------- */

  function renderHomework() {
    var now = new Date();
    var open = openHomework();
    var groups = [
      { name: 'Overdue', items: [] },
      { name: 'Today', items: [] },
      { name: 'Tomorrow', items: [] },
      { name: 'This week', items: [] },
      { name: 'Later', items: [] }
    ];
    open.forEach(function (h) {
      var d = new Date(h.due), diff = daysBetween(now, d);
      if (d < now) groups[0].items.push(h);
      else if (diff === 0) groups[1].items.push(h);
      else if (diff === 1) groups[2].items.push(h);
      else if (diff <= 7) groups[3].items.push(h);
      else groups[4].items.push(h);
    });

    var html = groups.filter(function (g) { return g.items.length; }).map(function (g) {
      var mins = g.items.reduce(function (a, h) { return a + (h.estMins || 0); }, 0);
      return '<section class="group"><div class="section-title">' + g.name + ' · ' + g.items.length +
        (mins ? ' · ' + dur(mins) : '') + '</div><div class="card">' + g.items.map(hwRow).join('') + '</div></section>';
    }).join('');

    if (!open.length) {
      html = '<section class="group"><div class="card"><div class="empty">No homework outstanding. Either you are on top of it, or it is time to add some.</div></div></section>';
    }

    var done = state.homework.filter(function (h) { return h.done; })
      .sort(function (a, b) { return new Date(b.doneAt || b.due) - new Date(a.doneAt || a.due); });
    $('#btnToggleDone').textContent = ui.showDone ? 'Hide' : 'Done ' + done.length;
    if (ui.showDone && done.length) {
      html += '<section class="group"><div class="section-title">Done</div><div class="card">' +
        done.slice(0, 40).map(hwRow).join('') + '</div></section>';
    }
    $('#hwList').innerHTML = html;
  }

  /* ---------------- Plan ---------------- */

  function renderPlan() {
    pickOne('#planSeg button', function (b) { return b.dataset.plantab === ui.planTab; });
    $('#planTimetable').hidden = ui.planTab !== 'timetable';
    $('#planStudy').hidden = ui.planTab !== 'study';
    $('#planSyllabus').hidden = ui.planTab !== 'syllabus';
    $('#hdrTitle').textContent = ui.planTab === 'timetable' ? 'Timetable'
      : (ui.planTab === 'syllabus' ? 'Syllabus' : 'Study plan');
    /* Only the sub-tab on screen is drawn; switching tabs comes back through here. */
    if (ui.planTab === 'timetable') renderTimetable();
    if (ui.planTab === 'syllabus') renderSyllabus();
    if (ui.planTab === 'study') renderStudyPlan();
  }

  function renderStudyPlan() {
    var total = state.plan.reduce(function (a, b) { return a + b.mins; }, 0);
    $('#planTotal').textContent = total ? dur(total) + ' a week' : '';
    var today = new Date().getDay();
    $('#planList').innerHTML = WEEK_ORDER.map(function (day) {
      var blocks = state.plan.filter(function (b) { return b.day === day; })
        .sort(function (a, b) { return minsFrom(a.start) - minsFrom(b.start); });
      var mins = blocks.reduce(function (a, b) { return a + b.mins; }, 0);
      return '<section class="group"><div class="day-head"><span class="d">' + DAY_NAMES[day] +
        (day === today ? '<em> · today</em>' : '') + '</span>' +
        '<span class="side">' + (mins ? dur(mins) : '—') + '</span></div>' +
        (blocks.length ? '<div class="card flush">' + blocks.map(blockRow).join('') + '</div>'
          : '<div class="day-free">Free</div>') + '</section>';
    }).join('');
  }

  /* Weight each subject: its own priority, how long since it was studied,
     and whether homework is due for it in the next week. */
  function subjectWeights(now) {
    var soonCut = addDays(now, 7).getTime();
    var lastMap = lastStudiedMap();
    return state.subjects.map(function (s) {
      var last = lastMap[s.id];
      var neglect = last === undefined ? 14 : Math.min(14, daysBetween(new Date(last), now));
      var hwDue = state.homework.some(function (h) {
        return !h.done && h.subjectId === s.id && new Date(h.due).getTime() < soonCut;
      });
      return { s: s, w: (s.priority || 2) * (1 + neglect / 14) * (hwDue ? 1.4 : 1), count: 0 };
    });
  }

  function autoPlan() {
    if (!state.subjects.length) { toast('Add your subjects first'); return; }
    var startM = minsFrom(state.profile.studyStart || '17:00');
    var endM = minsFrom(state.profile.studyEnd || '21:30');
    var goal = state.profile.dailyGoal || 120;
    var BLOCK = 45, GAP = 15;

    var now = new Date();
    var weights = subjectWeights(now);

    var plan = [];
    var used = {};                                   // topics and strands already placed this week
    WEEK_ORDER.forEach(function (day) {
      var perDay = day === 0 || day === 6 ? Math.round(goal * 1.25) : goal;   // weekends take a bit more
      var slots = Math.max(0, Math.floor(perDay / BLOCK));
      var t = startM, lastPick = null;
      for (var i = 0; i < slots; i++) {
        if (t + BLOCK > endM) break;
        var pick = null, best = -1;
        weights.forEach(function (x) {
          if (x.s.id === lastPick && weights.length > 1) return;              // no back-to-back repeats
          var score = x.w / (x.count + 0.6);
          if (score > best) { best = score; pick = x; }
        });
        if (!pick) break;
        pick.count++;
        lastPick = pick.s.id;
        var block = { id: uid(), day: day, start: hm(t), mins: BLOCK, subjectId: pick.s.id, topic: '', topicId: null };
        var tp = pickTopic(pick.s, used, now);
        if (tp) {
          used[tp.id] = true;
          used['strand:' + tp.strandId] = true;
          block.topicId = tp.id;
          block.topic = topicRef(tp);
          var weak = weakestSub(tp);
          if (weak) block.focus = weak.title;
        }
        plan.push(block);
        t += BLOCK + GAP;
      }
    });

    state.plan = plan;
    save();
    render();
    toast('Week planned — ' + dur(plan.length * BLOCK));
  }

  /* ---------------- Study timer ---------------- */

  var tickHandle = null;

  var DEFAULT_TITLE = 'Sixth Year — Leaving Cert Study Planner';

  function timerState() {
    if (!state.timer) {
      state.timer = {
        running: false, mode: 'focus', remaining: (state.profile.focusMins || 25) * 60,
        endsAt: 0, subjectId: state.subjects.length ? state.subjects[0].id : null, topic: '', startedAt: 0
      };
    }
    var t = state.timer;
    if (t.kind !== 'stopwatch') t.kind = t.kind || 'pomodoro';
    if (t.topicId === undefined) t.topicId = null;
    if (typeof t.swAccum !== 'number') t.swAccum = 0;
    if (typeof t.swStart !== 'number') t.swStart = 0;
    /* Pomodoro time is counted directly (see focusSecs). A timer saved by an
       older version is given the figures it implied. */
    if (typeof t.done !== 'number') {
      var full = (t.mode === 'focus' ? state.profile.focusMins : state.profile.breakMins) * 60;
      t.done = Math.max(0, full - t.remaining) || 0;
      t.runStart = t.running ? t.endsAt - t.remaining * 1000 : 0;
    }
    /* The subject may have been deleted since it was picked. */
    if (t.subjectId && !subject(t.subjectId)) {
      t.subjectId = state.subjects.length ? state.subjects[0].id : null;
      t.topicId = null;
    }
    /* Older versions copied the picked topic's title into the free-text box. */
    if (t.topicId && t.topic) {
      var picked = topicById(t.topicId);
      if (picked && picked.title === t.topic) t.topic = '';
    }
    return t;
  }

  /* What a session is called: the syllabus topic, then anything typed in
     "Or describe it" after it — or just the typed text when no topic is picked. */
  function timerLabel(t) {
    var tp = t.topicId ? topicById(t.topicId) : null;
    if (!tp) return t.topic || '';
    return tp.title + (t.topic ? ' · ' + t.topic : '');
  }

  /* Seconds on the stopwatch, counting the stretch since it was last started. */
  function stopwatchSecs() {
    var t = timerState();
    return Math.floor(t.swAccum + (t.running && t.swStart ? (Date.now() - t.swStart) / 1000 : 0));
  }

  function clockText(secs) {
    var h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60), sec = secs % 60;
    return h ? h + ':' + pad(m) + ':' + pad(sec) : pad(m) + ':' + pad(sec);
  }

  function setTimerKind(kind) {
    var t = timerState();
    if (t.kind === kind) return;
    if (t.running) pauseTimer();
    t.kind = kind;
    save(true);
    renderStudy();
  }

  function timerRemaining() {
    var t = timerState();
    return t.running ? Math.max(0, Math.round((t.endsAt - Date.now()) / 1000)) : t.remaining;
  }

  /* Seconds of this Pomodoro block actually done: what was banked at each pause
     plus the stretch running now. That stretch stops counting when the block
     ends, however much later the app is next opened. Counting it, rather than
     working back from the settings, stays right when a block is paused, reset
     or has its length changed half way. */
  function focusSecs() {
    var t = timerState();
    var live = t.running && t.runStart ? (Math.min(Date.now(), t.endsAt) - t.runStart) / 1000 : 0;
    return Math.max(0, t.done + live);
  }

  /* Study: the parts of the chosen topic's chapter(s) in the student's book, each
     with a rating menu, so a session can end with an honest update. */
  function renderTimerSubs() {
    var box = $('#timerSubs');
    if (!box) return;
    var t = timerState();
    var topic = t.topicId ? topicById(t.topicId) : null;
    if (!topic || topic.custom) { box.innerHTML = ''; box.hidden = true; return; }
    box.hidden = false;
    box.dataset.topic = topic.id;
    box.innerHTML = subsListHtml(topic);
  }
  function subsListHtml(topic) {
    if (topic.custom) return '';
    var entry = bookEntry(topic.subjectId);
    var bk = bookShort(topic.subjectId);
    if (!entry || !entry.chapters) {
      return '<p class="hint">' + (bookTitle(topic.subjectId)
        ? 'The chapter list for ' + esc(bk) + ' is not built in yet, so there are no parts to rate here. Rate the topic itself under Plan → Syllabus.'
        : 'Pick your textbook under Plan → Syllabus and the parts of the matching chapter will appear here to rate.') + '</p>';
    }
    var chaps = chaptersForTopic(topic);
    if (!chaps.length) return '<p class="hint">No chapter of ' + esc(bk) + ' is mapped to this topic yet.</p>';
    return '<div class="subs-title"><span>Rate the parts of ' + (chaps.length > 1 ? 'these ' + chaps.length + ' chapters' : 'this chapter') + '</span>' +
      '<span class="side">sets the topic’s rating</span></div>' +
      chaps.map(function (c) {
        var ci = entry.chapters.indexOf(c);
        var key = entry.id + '|' + ci;
        var open = ui.openChaps[key] !== undefined ? ui.openChaps[key] : chaps.length <= 2;
        return '<div class="subs-chap' + (open ? ' open' : '') + '">' +
          '<button class="subs-head" data-action="toggle-chap" data-id="' + esc(key) + '" data-open="' + (open ? 1 : 0) + '" aria-expanded="' + open + '">' +
            '<span class="n">' + esc(String(c.n)) + '</span>' +
            '<span class="t">' + esc(c.title) + '</span>' +
            '<span class="side">' + esc(subsSummary(topic.subjectId, entry, c) || c.ref) + '</span>' +
            '<span class="chev" aria-hidden="true"></span>' +
          '</button>' +
          (open ? subsHtml(topic.subjectId, entry, c, ci) : '') + '</div>';
      }).join('');
  }

  function renderStudy() {
    var t = timerState();
    var sel = $('#timerSubject');
    sel.innerHTML = state.subjects.map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === t.subjectId ? ' selected' : '') + '>' + esc(s.name) + '</option>';
    }).join('') || '<option value="">Add a subject in Setup</option>';
    $('#timerTopic').value = t.topic || '';
    $('#timerTopicPick').innerHTML = topicOptions(t.subjectId, t.topicId);
    renderTimerSubs();
    $('#focusMins').value = state.profile.focusMins;
    $('#breakMins').value = state.profile.breakMins;
    pickOne('#timerModeSeg button', function (b) { return b.dataset.tmode === t.kind; });
    $('#pomoSettings').hidden = t.kind === 'stopwatch';
    paintTimer();

    var recent = state.sessions.slice(-12).reverse();
    $('#sessionList').innerHTML = recent.length ? recent.map(function (s) {
      var d = new Date(s.at);
      return '<div class="item"><button class="body" data-action="edit-session" data-id="' + s.id + '">' +
        '<span class="t">' + esc(subjectName(s.subjectId)) +
        (s.topic ? ' <span class="muted small">· ' + esc(s.topic) + '</span>' : '') + '</span>' +
        '<span class="meta">' + dur(s.mins) + ' · ' + fmtDue(s.at) + '</span>' +
        (s.note ? '<span class="note">' + esc(s.note) + '</span>' : '') +
        '</button>' +
        '<button class="icon-btn" data-action="del-session" data-id="' + s.id + '" aria-label="Delete">&times;</button></div>';
    }).join('') : '<div class="empty">No sessions logged yet.</div>';
  }

  function paintTimer() {
    var t = timerState();
    var circumference = 2 * Math.PI * 52;

    if (t.kind === 'stopwatch') {
      var run = stopwatchSecs();
      $('#dialTime').textContent = clockText(run);
      $('#dialMode').textContent = 'Stopwatch';
      $('#dial').classList.remove('break');
      /* The ring sweeps once an hour, so a long session still reads as progress. */
      $('#dialProg').style.strokeDashoffset = (circumference * (1 - (run % 3600) / 3600)).toFixed(1);
      $('#btnTimer').textContent = t.running ? 'Pause' : (run ? 'Resume' : 'Start');
      $('#btnTimerReset').textContent = 'Stop & log';
      if (document.body.classList.contains('focus-on')) renderFocusSubject();
      document.title = t.running ? clockText(run) + ' · Studying' : DEFAULT_TITLE;
      return;
    }

    var secs = timerRemaining();
    var totalSecs = (t.mode === 'focus' ? state.profile.focusMins : state.profile.breakMins) * 60 || 1;
    $('#dialTime').textContent = pad(Math.floor(secs / 60)) + ':' + pad(secs % 60);
    $('#dialMode').textContent = t.mode === 'focus' ? 'Focus' : 'Break';
    $('#dial').classList.toggle('break', t.mode === 'break');
    $('#dialProg').style.strokeDashoffset = (circumference * (1 - Math.min(1, secs / totalSecs))).toFixed(1);
    $('#btnTimer').textContent = t.running ? 'Pause' : 'Start';
    $('#btnTimerReset').textContent = 'Reset';
    document.title = t.running
      ? pad(Math.floor(secs / 60)) + ':' + pad(secs % 60) + ' · ' + (t.mode === 'focus' ? 'Focus' : 'Break')
      : DEFAULT_TITLE;
  }

  function startTimer() {
    var t = timerState();
    if (!t.subjectId && state.subjects.length) t.subjectId = state.subjects[0].id;
    if (t.kind === 'stopwatch') {
      t.running = true;
      t.swStart = Date.now();
      save(true);
      runTicker();
      return;
    }
    if (t.remaining <= 0) t.remaining = (t.mode === 'focus' ? state.profile.focusMins : state.profile.breakMins) * 60;
    t.running = true;
    t.runStart = Date.now();
    t.endsAt = t.runStart + t.remaining * 1000;
    if (!t.startedAt) t.startedAt = t.runStart;
    save(true);
    runTicker();
  }

  function pauseTimer() {
    var t = timerState();
    if (t.kind === 'stopwatch') {
      t.swAccum = stopwatchSecs();
      t.swStart = 0;
      t.running = false;
      save(true);
      stopTicker();
      paintTimer();
      return;
    }
    t.remaining = timerRemaining();
    t.done = focusSecs();
    t.runStart = 0;
    t.running = false;
    save(true);
    stopTicker();
    paintTimer();
  }

  /* Reset banks whatever focus time the block had, running or paused. */
  function resetTimer(keepMode) {
    var t = timerState();
    var ses = t.mode === 'focus' ? logElapsed() : null;
    t.running = false;
    t.done = 0;
    t.runStart = 0;
    if (!keepMode) t.mode = 'focus';
    t.remaining = (t.mode === 'focus' ? state.profile.focusMins : state.profile.breakMins) * 60;
    t.startedAt = 0;
    stopTicker();
    save(true);
    paintTimer();
    if (ses) wrapUp(ses);
  }

  /* Stopwatch: bank whatever has run, then go back to zero. */
  function stopStopwatch() {
    var t = timerState();
    var mins = Math.round(stopwatchSecs() / 60);
    t.running = false;
    t.swStart = 0;
    t.swAccum = 0;
    stopTicker();
    var ses = null;
    if (mins >= 1) {
      ses = logSession(t.subjectId, timerLabel(t), mins, t.topicId);
      toast(dur(mins) + ' logged to ' + subjectName(t.subjectId));
    } else {
      save(true);
      toast('Under a minute — nothing logged');
    }
    if (ui.view === 'study') renderStudy(); else paintTimer();
    if (ses) wrapUp(ses);
  }

  function logElapsed() {
    var t = timerState();
    var elapsed = Math.round(focusSecs() / 60);
    return elapsed >= 1 ? logSession(t.subjectId, timerLabel(t), elapsed, t.topicId) : null;
  }

  /* `when` (ms) is when the session ended, if that was not just now. */
  function logSession(subjectId, topic, mins, topicId, when) {
    var at = new Date(when || Date.now()).toISOString();
    var ses = { id: uid(), subjectId: subjectId, topic: topic || '', mins: mins, at: at, topicId: topicId || null };
    state.sessions.push(ses);
    markStudied(topicId, at);
    save();
    return ses;
  }

  /* ---------------- Wrap-up: recall first, then rate ----------------
     Every timed session ends on one card: a recall prompt (retrieval is the
     study, and rating after recalling keeps the rating honest), then the parts
     of the topic's chapter with their rating menus. Done goes back to Today if
     the session was launched from there. */
  function wrapUp(ses) {
    if (!ses || ses.mins < 1) return;
    var topic = ses.topicId ? topicById(ses.topicId) : null;
    var body = '<p class="hint">' + dur(ses.mins) + ' of ' + esc(subjectName(ses.subjectId)) + (topic ? ' on ' + esc(topic.title) : '') + ' logged.</p>' +
      '<label class="field"><span>Before you rate: without looking, what can you recall?</span>' +
      '<textarea id="wrapNote" placeholder="Three things from the last ' + dur(ses.mins) + ' — a definition, a step, a formula, a date…"></textarea></label>' +
      (topic
        ? '<div class="subs-wrap" data-topic="' + esc(topic.id) + '">' + subsListHtml(topic) + '</div>'
        : '<p class="hint">Pick a syllabus topic before the next session and the parts of its chapter will be here to rate.</p>');
    openModal('Session done', body,
      '<button class="btn primary" data-action="wrap-done" data-id="' + ses.id + '">Done</button>');
  }
  function finishWrapUp() {
    var ta = $('#wrapNote');
    var btn = $('[data-action="wrap-done"]');
    if (btn) {
      var ses = byId(state.sessions, btn.dataset.id);
      var note = ta ? ta.value.trim() : '';
      if (ses && note) ses.note = note;
      save(true);
    }
    closeModal();
    var t = timerState();
    if (t.quick) {
      t.quick = false;
      save(true);
      focusMode(false);
      go('today');
    } else if (ui.view === 'study') {
      renderStudy();
    }
  }

  function runTicker() {
    stopTicker();
    tickHandle = setInterval(function () {
      var t = timerState();
      if (!t.running) return stopTicker();
      if (t.kind === 'stopwatch') {
        if (ui.view === 'study' || document.visibilityState === 'visible') paintTimer();
        return;
      }
      if (timerRemaining() <= 0) {
        completePhase();
      } else if (ui.view === 'study' || document.visibilityState === 'visible') {
        paintTimer();
      }
    }, 500);
    paintTimer();
  }
  function stopTicker() { if (tickHandle) { clearInterval(tickHandle); tickHandle = null; } }

  function completePhase() {
    var t = timerState();
    /* The block is logged at its real length, and at the moment it ended: the
       phone may have been asleep since, and this may be the next morning. */
    var doneMins = Math.max(1, Math.round(focusSecs() / 60));
    var endedAt = Math.min(Date.now(), t.endsAt || Date.now());
    t.running = false;
    t.done = 0;
    t.runStart = 0;
    stopTicker();
    var ses = null;
    if (t.mode === 'focus') {
      ses = logSession(t.subjectId, timerLabel(t), doneMins, t.topicId, endedAt);
      t.mode = 'break';
      t.remaining = state.profile.breakMins * 60;
      if (state.notify.timer) notifyNow('Focus block done', dur(doneMins) + ' of ' + subjectName(t.subjectId) + ' logged. Take a ' + state.profile.breakMins + ' minute break.', 'study');
      beep();
    } else {
      t.mode = 'focus';
      t.remaining = state.profile.focusMins * 60;
      if (state.notify.timer) notifyNow('Break over', 'Back to it — ' + dur(state.profile.focusMins) + ' on ' + subjectName(t.subjectId) + '.', 'study');
      beep();
    }
    t.startedAt = 0;
    save();
    if (ui.view === 'study') renderStudy(); else paintTimer();
    if (ses) wrapUp(ses);
  }

  function beep() {
    try {
      var ac = new (window.AudioContext || window.webkitAudioContext)();
      var o = ac.createOscillator(), g = ac.createGain();
      o.connect(g); g.connect(ac.destination);
      o.frequency.value = 660; g.gain.value = 0.001;
      g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.7);
      o.start(); o.stop(ac.currentTime + 0.75);
      setTimeout(function () { ac.close(); }, 1200);
    } catch (e) { /* no audio, no harm */ }
  }

  /* ---------------- Focus mode ---------------- */

  var wakeLock = null;

  function focusMode(on) {
    document.body.classList.toggle('focus-on', on);
    if (on) {
      renderFocusSubject();
      requestWakeLock();
      window.scrollTo(0, 0);
    } else {
      releaseWakeLock();
    }
  }

  function renderFocusSubject() {
    var t = timerState();
    var el = $('#focusSubject');
    var label = timerLabel(t);
    if (el) el.textContent = subjectName(t.subjectId) + (label ? ' · ' + label : '');
  }

  /* Keep the screen awake while a focus block runs, where the browser allows it. */
  function requestWakeLock() {
    if (!navigator.wakeLock || wakeLock) return;
    navigator.wakeLock.request('screen').then(function (lock) {
      wakeLock = lock;
      lock.addEventListener('release', function () { wakeLock = null; });
    }).catch(function () { /* denied or unsupported */ });
  }
  function releaseWakeLock() {
    if (!wakeLock) return;
    try { wakeLock.release(); } catch (e) { /* already gone */ }
    wakeLock = null;
  }

  /* ---------------- Stats ---------------- */

  function renderStats() {
    /* Current week, Monday to Sunday */
    var now = new Date();
    var monday = startOfDay(addDays(now, -((now.getDay() + 6) % 7)));
    var byDay = minutesByDay();
    var vals = [], labels = [];
    for (var i = 0; i < 7; i++) {
      var d = addDays(monday, i);
      vals.push(minutesOn(d, byDay));
      labels.push(DAY_SHORT[d.getDay()][0]);
    }
    var max = Math.max(60, Math.max.apply(null, vals));
    $('#weekChart').innerHTML = vals.map(function (v, i) {
      var isToday = ymd(addDays(monday, i)) === ymd(now);
      return '<div class="col' + (isToday ? ' today' : '') + '" title="' + dur(v) + '">' +
        '<div class="stem' + (v ? ' has' : '') + '" style="height:' + Math.max(3, (v / max) * 100) + '%"></div>' +
        '<div class="lbl">' + labels[i] + '</div></div>';
    }).join('');
    var weekMins = vals.reduce(function (a, b) { return a + b; }, 0);
    $('#weekTotal').textContent = dur(weekMins);
    renderMonth(byDay);

    var last30 = minutesSince(30);
    var mins30 = last30.reduce(function (a, s) { return a + s.mins; }, 0);
    var doneHw = state.homework.filter(function (h) { return h.done; }).length;
    var tiles = [
      { v: streak(), l: 'day streak' },
      { v: dur(Math.round(mins30 / 30)), l: 'daily average' },
      { v: Math.round(mins30 / 60) + 'h', l: 'last 30 days' },
      { v: last30.length, l: 'sessions (30d)' },
      { v: doneHw, l: 'homework done' },
      { v: openHomework().length, l: 'still open' }
    ];
    $('#statTiles').innerHTML = tiles.map(function (t) {
      return '<div class="stat"><b>' + esc(t.v) + '</b><span>' + t.l + '</span></div>';
    }).join('');

    var per = {};
    last30.forEach(function (s) { per[s.subjectId] = (per[s.subjectId] || 0) + s.mins; });
    var rows = state.subjects.map(function (s) { return { s: s, m: per[s.id] || 0 }; })
      .sort(function (a, b) { return b.m - a.m; });
    var top = Math.max.apply(null, rows.map(function (r) { return r.m; }).concat([1]));
    $('#subjectBars').innerHTML = rows.length ? rows.map(function (r) {
      return '<div class="subject-row"><span class="nm">' + esc(r.s.name) + '</span>' +
        '<span class="track"><i style="width:' + ((r.m / top) * 100) + '%;background:' + r.s.color + '"></i></span>' +
        '<span class="val">' + (r.m ? dur(r.m) : '—') + '</span></div>';
    }).join('') : '<div class="empty">Add subjects in Setup.</div>';

    renderResults();
    renderPoints();
    renderCourses();
  }

  /* The last 30 days, ending today, folded away under the week chart. Bars are
     plain blocks like the week; the line is an SVG stretched to the box, with
     the dots laid over it in HTML so they stay round at any width. */
  function monthDays(byDay) {
    var today = startOfDay(new Date()), days = [];
    for (var i = 29; i >= 0; i--) {
      var d = addDays(today, -i);
      days.push({ d: d, m: minutesOn(d, byDay) });
    }
    return days;
  }

  function dayName(d) {
    var diff = daysBetween(d, new Date());
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return DAY_SHORT[d.getDay()] + ' ' + d.getDate() + ' ' + d.toLocaleString('en-IE', { month: 'short' });
  }

  function renderMonth(byDay) {
    var days = monthDays(byDay || minutesByDay());
    var total = days.reduce(function (a, x) { return a + x.m; }, 0);
    $('#monthTotal').textContent = total ? dur(total) : '';
    $('.month-toggle').setAttribute('aria-expanded', String(ui.monthOpen));
    $('#monthBody').hidden = !ui.monthOpen;
    if (!ui.monthOpen) return;

    $$('.month-seg button').forEach(function (b) {
      var on = b.dataset.id === ui.monthStyle;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });

    var n = days.length, pick = ui.monthPick;
    if (pick != null && (pick < 0 || pick >= n)) pick = ui.monthPick = null;
    var most = Math.max.apply(null, days.map(function (x) { return x.m; }));
    var top = Math.max(60, Math.ceil(most / 30) * 30);   // whole half-hours, at least an hour
    var pct = function (m) { return (m / top) * 100; };
    var xPct = function (i) { return ((i + 0.5) / n) * 100; };

    var plot = '<div class="month-grid" style="top:0"><span>' + dur(top) + '</span></div>' +
      '<div class="month-grid" style="top:50%"><span>' + dur(top / 2) + '</span></div>';

    if (ui.monthStyle === 'line') {
      var pts = days.map(function (x, i) { return ((i + 0.5) * 10) + ',' + (100 - pct(x.m)).toFixed(2); });
      plot += '<svg class="month-svg" viewBox="0 0 300 100" preserveAspectRatio="none" aria-hidden="true">' +
        '<polygon class="area" points="5,100 ' + pts.join(' ') + ' 295,100"></polygon>' +
        '<polyline class="ln" vector-effect="non-scaling-stroke" points="' + pts.join(' ') + '"></polyline></svg>';
      if (pick != null) plot += '<div class="month-guide" style="left:' + xPct(pick) + '%"></div>';
      plot += '<div class="month-dot" style="left:' + xPct(n - 1) + '%;bottom:' + pct(days[n - 1].m) + '%"></div>';
      if (pick != null && pick !== n - 1) {
        plot += '<div class="month-dot sel" style="left:' + xPct(pick) + '%;bottom:' + pct(days[pick].m) + '%"></div>';
      }
    } else {
      plot += '<div class="month-bars" aria-hidden="true">' + days.map(function (x, i) {
        var cls = i === pick ? 'sel' : i === n - 1 ? 'today' : x.m ? 'has' : '';
        return '<i class="' + cls + '" style="height:' + Math.max(2, pct(x.m)) + '%"></i>';
      }).join('') + '</div>';
    }
    plot += '<div class="month-hits">' + days.map(function (x, i) {
      return '<span data-action="month-pick" data-id="' + i + '" title="' + esc(dayName(x.d) + ': ' + (x.m ? dur(x.m) : 'nothing')) + '"></span>';
    }).join('') + '</div>';

    var axis = [0, 7, 14, 21, n - 1].map(function (i) {
      var d = days[i].d;
      var txt = i === n - 1 ? 'Today' : d.getDate() + ' ' + d.toLocaleString('en-IE', { month: 'short' });
      return '<span style="left:' + xPct(i) + '%">' + txt + '</span>';
    }).join('');

    var chart = $('#monthChart');
    chart.innerHTML = '<div class="month-plot">' + plot + '</div><div class="month-axis" aria-hidden="true">' + axis + '</div>';
    var studied = days.filter(function (x) { return x.m; }).length;
    chart.setAttribute('role', 'img');
    chart.setAttribute('tabindex', '0');
    chart.setAttribute('aria-label', 'Study over the last 30 days: ' + (total ? dur(total) + ' across ' + studied + ' days' : 'none logged') +
      '. Use the left and right arrow keys to read each day.');

    var read;
    if (pick != null) {
      var p = days[pick];
      read = '<b>' + esc(dayName(p.d)) + '</b> · ' + (p.m ? dur(p.m) : 'nothing logged');
    } else if (most) {
      var best = days.reduce(function (a, x) { return x.m > a.m ? x : a; });
      read = 'Best day: <b>' + esc(dayName(best.d)) + '</b> · ' + dur(best.m) + ' · Daily average ' + dur(total / n) + '. Tap a day to see it.';
    } else {
      read = 'No study logged in the last 30 days yet.';
    }
    $('#monthRead').innerHTML = read;
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    var out = d.getDate() + ' ' + d.toLocaleString('en-IE', { month: 'short' });
    return d.getFullYear() === new Date().getFullYear() ? out : out + ' ' + d.getFullYear();
  }

  function previousResult(r) {
    var list = resultsFor(r.subjectId);
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === r.id) return i > 0 ? list[i - 1] : null;
    }
    return null;
  }

  function renderResults() {
    var list = state.results.slice().sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
    $('#resultsList').innerHTML = list.length
      ? list.slice(0, 25).map(function (r) {
          var sub = subject(r.subjectId);
          var prev = previousResult(r);
          var delta = prev ? r.percent - prev.percent : null;
          return '<button class="res-row" data-action="edit-result" data-id="' + r.id + '">' +
            '<span class="body"><span class="t">' + esc(subjectName(r.subjectId)) + '</span>' +
            '<span class="meta"><span class="pill">' + esc(r.label) + '</span>' +
            '<span class="pill">' + esc(fmtDate(r.date)) + '</span>' +
            (delta !== null ? '<span class="trend ' + (delta >= 0 ? 'up' : 'down') + '">' +
              (delta >= 0 ? '+' : '') + delta + '% on last</span>' : '') +
            '</span></span>' +
            '<span class="score">' + r.percent + '%<small>' + gradeFromPercent(sub ? sub.level : 'H', r.percent) + '</small></span>' +
            '</button>';
        }).join('')
      : '<div class="empty">No results yet. Add a mock, Christmas test or class test and the points estimate can follow your real marks.</div>';
  }

  function pointsEstimate() {
    var scores = state.subjects.map(function (sub) {
      var g = gradeForPoints(sub);
      if (!g) return null;
      return POINTS[sub.level][+g.slice(1)] + (bonusFor(sub, g) ? 25 : 0);
    }).filter(function (x) { return x !== null; }).sort(function (a, b) { return b - a; });
    return { total: scores.slice(0, 6).reduce(function (a, b) { return a + b; }, 0), counted: scores.length };
  }

  function renderCourses() {
    var est = pointsEstimate().total;
    var list = state.courses.slice().sort(function (a, b) { return (b.points || 0) - (a.points || 0); });
    $('#coursesList').innerHTML = list.length
      ? list.map(function (c) {
          var gap = est - (c.points || 0);
          var cls = gap >= 0 ? 'hit' : (gap >= -20 ? 'near' : 'miss');
          return '<button class="res-row course-row" data-action="edit-course" data-id="' + c.id + '">' +
            '<span class="body"><span class="t">' + esc(c.title) + '</span>' +
            '<span class="meta">' +
              (c.code ? '<span class="pill">' + esc(c.code) + '</span>' : '') +
              (c.college ? '<span class="pill">' + esc(c.college) + '</span>' : '') +
            '</span></span>' +
            '<span class="score">' + (c.points || 0) +
            '<small class="gap ' + cls + '">' + (gap >= 0 ? '+' : '') + gap + '</small></span></button>';
        }).join('')
      : '<div class="empty">No courses yet. Add the ones you are aiming for to see the gap.</div>';
  }

  function renderPoints() {
    pickOne('#pointsSrc button', function (b) { return b.dataset.psrc === ui.pointsSource; });
    $('#pointsHint').textContent = ui.pointsSource === 'results'
      ? 'Using the latest test result for each subject, converted to a grade. Subjects with no result yet fall back to your target.'
      : 'Set the grade you are realistically working towards. Best six count, plus 25 bonus points for H6 or better in Higher Level Maths.';

    var rows = state.subjects.map(function (s) {
      var target = state.grades[s.id] || '';
      var eff = gradeForPoints(s);
      var mid;
      if (ui.pointsSource === 'results') {
        var r = latestResult(s.id);
        mid = '<span class="grow small muted">' + (r
          ? esc(r.label) + ' · ' + r.percent + '% · ' + gradeFromPercent(s.level, r.percent)
          : 'no result — target ' + esc(target || 'not set')) + '</span>';
      } else {
        var opts = ['<option value="">—</option>'];
        for (var i = 1; i <= 8; i++) {
          var code = s.level + i;
          opts.push('<option value="' + code + '"' + (target === code ? ' selected' : '') + '>' + code + '</option>');
        }
        mid = '<select data-action="grade" data-id="' + s.id + '">' + opts.join('') + '</select>';
      }
      return '<div class="subject-row"><span class="nm">' + esc(s.name) + '</span>' +
        '<span class="lvl">' + s.level + 'L</span>' + mid +
        '<span class="val">' + (eff ? POINTS[s.level][+eff.slice(1)] + (bonusFor(s, eff) ? '+25' : '') : '—') + '</span></div>';
    });
    $('#pointsRows').innerHTML = rows.join('') || '<div class="empty">Add subjects in Setup.</div>';

    var est = pointsEstimate();
    $('#pointsTotal').textContent = est.counted
      ? est.total + ' points'
      : (ui.pointsSource === 'results' ? 'no results logged yet' : 'set your target grades');
  }

  /* 25 bonus points for H6 or better in Higher Level Maths. */
  function bonusFor(s, grade) {
    return s.level === 'H' && isMaths(s.name) && +grade.slice(1) <= 6;
  }
  function isMaths(name) { return /^(maths|mathematics)$/i.test(String(name).trim()); }

  /* SEC grade bands: H1/O1 from 90%, then every ten points down to a fail under 30%. */
  function gradeFromPercent(level, pct) {
    var n = pct >= 90 ? 1 : pct >= 80 ? 2 : pct >= 70 ? 3 : pct >= 60 ? 4
          : pct >= 50 ? 5 : pct >= 40 ? 6 : pct >= 30 ? 7 : 8;
    return level + n;
  }

  function resultsFor(subjectId) {
    return state.results.filter(function (r) { return r.subjectId === subjectId; })
      .sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
  }
  function latestResult(subjectId) {
    var list = resultsFor(subjectId);
    return list.length ? list[list.length - 1] : null;
  }

  /* The grade a subject counts as, from whichever source the user picked. */
  function gradeForPoints(sub) {
    if (ui.pointsSource === 'results') {
      var r = latestResult(sub.id);
      if (r) return gradeFromPercent(sub.level, r.percent);
    }
    return state.grades[sub.id] || '';
  }

  /* ---------------- Setup ---------------- */

  /* ------------------------------------------------------------------ *
   * Sync between devices (the work itself is in sync.js)
   * ------------------------------------------------------------------ */

  function agoText(t) {
    var s = Math.round((Date.now() - t) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    var d = new Date(t);
    return (daysBetween(d, new Date()) === 0 ? 'today' : fmtDate(d.toISOString())) + ' at ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function renderSync() {
    var el = $('#syncBody');
    if (!el) return;
    if (!window.Sync) { el.innerHTML = '<p class="hint">Sync could not load. Check your connection and reopen the app.</p>'; return; }
    var st = Sync.status();
    if (Sync.signedIn()) {
      var line = st.phase === 'syncing' ? 'Syncing…'
        : st.phase === 'offline' ? 'Offline — changes will sync when you are back online.'
        : st.phase === 'error' ? 'Could not sync: ' + st.error
        : st.at ? 'Last synced ' + agoText(st.at) + '.' : 'Not synced yet.';
      var showCode = ui.pairCode && Date.now() < ui.pairUntil;
      var email = Sync.email();
      el.innerHTML =
        (email
          ? '<p class="hint">Signed in as <b>' + esc(email) + '</b>. What you add here shows up on your other signed-in devices within seconds, and theirs here.</p>'
          : '<p class="hint">Syncing is on, with a private account that has no email. What you add here shows up on your linked devices within seconds, and theirs here.</p>' +
            '<p class="hint sync-warn">With no email, the only way into this account is from a device already linked to it. Link a second device so a lost or reset phone does not take your synced data with it.</p>') +
        '<p class="sync-line' + (st.phase === 'error' ? ' bad' : '') + '">' + esc(line) + '</p>' +
        (showCode
          ? '<div class="pair-box"><p class="hint">On your other device, open the app → <b>Setup</b> → <b>Sync your devices</b> → <b>I have a code</b>, and type:</p>' +
              '<div class="pair-code" aria-label="Code ' + esc(ui.pairCode.split('').join(' ')) + '">' + esc(ui.pairCode.slice(0, 4) + '-' + ui.pairCode.slice(4)) + '</div>' +
              '<p class="hint" style="margin:0">It works once, for 10 minutes.</p>' +
              '<div class="row" style="margin-top:10px"><button class="btn subtle block" data-action="sync-hide-code">Done</button></div></div>'
          : '<div class="row" style="margin-bottom:8px"><button class="btn primary block" data-action="sync-make-code">Link another device</button></div>') +
        '<div class="row"><button class="btn subtle grow" data-action="sync-now">Sync now</button>' +
        '<button class="btn ghost" data-action="sync-signout">Sign out</button></div>';
    } else if (ui.syncStep === 'pair') {
      el.innerHTML =
        '<p class="hint">On the device that is already syncing, go to <b>Setup</b> → <b>Sync your devices</b> → <b>Link another device</b>. Type the code it shows:</p>' +
        '<label class="field"><span>Code</span><input id="syncPair" class="pair-input" autocomplete="one-time-code" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12" placeholder="ABCD-EFGH"></label>' +
        '<div class="row" style="margin-top:12px"><button class="btn primary grow" data-action="sync-pair">Link this device</button>' +
        '<button class="btn ghost" data-action="sync-restart">Back</button></div>';
    } else if (ui.syncStep === 'link') {
      el.innerHTML =
        '<p class="hint">We emailed a sign-in link to <b>' + esc(ui.syncEmail) + '</b>. It can take a minute — check spam too.</p>' +
        '<ul class="sync-steps">' +
          '<li>Open the email <b>on this computer</b> and click <i>Sign in</i>. The app opens, signed in.</li>' +
          '<li>For your phone, skip the email: once this computer is signed in, tap <i>Link another device</i> here and type the code into the phone.</li>' +
        '</ul>' +
        '<label class="field"><span>Or paste the link from the email</span><input id="syncLink" type="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste the link here"></label>' +
        '<div class="row" style="margin-top:12px"><button class="btn primary grow" data-action="sync-verify">Sign in</button>' +
        '<button class="btn ghost" data-action="sync-restart">Different email</button></div>';
    } else {
      el.innerHTML =
        '<p class="hint">Keep your phone, computer and any other device the same, live.' + (st.error ? ' <b>' + esc(st.error) + '</b>' : '') + '</p>' +
        '<p class="sync-sub">Already syncing on another device?</p>' +
        '<div class="row" style="margin-bottom:16px"><button class="btn subtle block" data-action="sync-code-step">I have a code</button></div>' +
        '<p class="sync-sub">Starting on this device?</p>' +
        '<p class="hint">Saves what is on this device to a new private sync account. No email or password needed — you add your other devices with a code.</p>' +
        '<div class="row" style="margin-bottom:16px"><button class="btn primary block" data-action="sync-start">Start syncing</button></div>' +
        '<details class="sync-more"' + (ui.syncEmail ? ' open' : '') + '><summary>Sign in with email instead</summary>' +
          '<label class="field"><span>Email</span><input id="syncEmail" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" value="' + esc(ui.syncEmail || '') + '"></label>' +
          '<div class="row" style="margin-top:12px"><button class="btn subtle block" data-action="sync-send">Email me a sign-in link</button></div>' +
        '</details>';
    }
  }

  function syncError(e) {
    if (!e || e instanceof TypeError || !navigator.onLine) return 'No internet connection — try again when you are online.';
    if (e.status === 429) return 'Too many tries — wait a few minutes, then try again.';
    if (e.status === 400 || e.status === 403) return /expired|invalid/i.test(e.message) ? 'That link has expired or was already used — send a new one.' : e.message;
    return e.message || 'Something went wrong — try again.';
  }

  /* First sign-in on a device whose account already has data from elsewhere. */
  var syncChoice = null;
  function askSyncChoice() {
    return new Promise(function (resolve) {
      openModal('Your account already has data',
        '<p class="hint">Another device has already saved its data to this account. What should this device have?</p>' +
        '<p class="hint"><b>Use the account’s data</b> — replace what is on this device with it. Best for a new phone.</p>' +
        '<p class="hint"><b>Combine both</b> — keep this device’s things as well and add them to the account. Subjects set up on both can then appear twice.</p>',
        '<button class="btn ghost" data-action="sync-choice" data-choice="">Cancel</button>' +
        '<button class="btn subtle" data-action="sync-choice" data-choice="combine">Combine</button>' +
        '<button class="btn primary" data-action="sync-choice" data-choice="replace">Use account’s data</button>');
      syncChoice = resolve;   // set after opening, which settles any earlier question
    });
  }
  function settleSyncChoice(choice) {
    var f = syncChoice;
    syncChoice = null;
    if (f) f(choice);
  }

  /* Has this device got anything of the student's own on it? */
  function hasOwnData(s) {
    return !!(s.homework.length || s.sessions.length || s.results.length || s.courses.length || s.plan.length ||
      Object.keys(s.topics).length || Object.keys(s.timetable.classes).length || s.seeded || s.profile.name);
  }

  /* An empty app, keeping only what belongs to this device. */
  function blankState(cur) {
    var b = defaults();
    b.subjects = [];
    Sync.deviceKeys.forEach(function (k) { if (k in cur.profile) b.profile[k] = cur.profile[k]; });
    b.timer = cur.timer;
    return b;
  }

  function adoptSynced(s) {
    adoptState(normalise(s));
    save();
  }

  function startSync() {
    if (!window.Sync) return;
    Sync.init({
      getState: function () { return state; },
      adopt: adoptSynced,
      blank: blankState,
      hasContent: hasOwnData,
      askFirst: askSyncChoice,
      toast: toast,
      /* Typing on the page: new data would redraw it under the student's fingers. */
      isBusy: function () {
        var a = document.activeElement;
        return !!(a && a.matches && a.matches('main input:not([type=checkbox]), main textarea, main select'));
      },
      onStatus: function () {
        if (ui.view === 'setup') { renderSync(); renderDataStatus(); }
        if (ui.view === 'today') renderDataGuard();
      }
    });
  }

  function renderSetup() {
    var p = state.profile, n = state.notify;
    renderSync();
    renderDataStatus();
    $('#setName').value = p.name;
    $('#setExam').value = p.examDate;
    $('#setGoal').value = p.dailyGoal;
    $('#setStudyStart').value = p.studyStart;
    $('#setStudyEnd').value = p.studyEnd;
    $('#setTheme').value = p.theme || 'system';
    $('#setTextSize').value = p.textSize || 'normal';
    $('#setFont').checked = !!p.readableFont;
    $('#ntfHomework').checked = n.homework;
    $('#ntfDaily').checked = n.daily;
    $('#ntfDailyTime').value = n.dailyTime;
    $('#ntfBlocks').checked = n.blocks;
    $('#ntfWeekly').checked = n.weekly;
    $('#ntfTimer').checked = n.timer;
    $('#ntfLead').value = n.lead.join(',');

    $('#subjectList').innerHTML = state.subjects.map(function (s) {
      return '<div class="item">' +
        '<button class="body" data-action="edit-subject" data-id="' + s.id + '">' +
        '<span class="t">' + esc(s.name) + '</span>' +
        '<span class="meta"><span class="pill"><i class="dot" style="background:' + s.color + '"></i>' +
        (s.level === 'H' ? 'Higher' : 'Ordinary') + '</span>' +
        '<span class="pill">' + ['', 'low', 'normal', 'high'][s.priority || 2] + ' priority</span></span>' +
        '</button>' +
        '<button class="icon-btn" data-action="edit-subject" data-id="' + s.id + '" aria-label="Edit">&rsaquo;</button></div>';
    }).join('') || '<div class="empty">No subjects yet.</div>';

    var slots = slotList();
    var teaching = slots.filter(function (sl) { return !sl.brk; }).length;
    var breaks = slots.length - teaching;
    $('#slotSummary').textContent = slots.length
      ? teaching + ' class periods and ' + breaks + ' break' + (breaks === 1 ? '' : 's') +
        ', ' + slots[0].start + ' to ' + slots[slots.length - 1].end + '.'
      : 'No time slots set up yet.';

    var perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    var msg = {
      granted: 'Notifications are on for this device.',
      denied: 'Notifications are blocked. Turn them back on in your browser or phone settings for this site.',
      default: 'Notifications are not switched on yet.',
      unsupported: 'This browser does not support notifications.'
    }[perm];
    if (perm === 'unsupported' && isIOS() && !isStandalone()) {
      msg = 'On iPhone, reminders need the app on your Home Screen (Share → Add to Home Screen). Open it from there and turn them on here.';
    } else if (perm === 'granted' && !navigator.serviceWorker) {
      msg += ' Serve the app over http(s) for background reminders.';
    } else if (perm === 'granted') {
      msg = {
        on: 'Notifications are on. Reminders reach this device even when the app is closed.',
        error: 'Notifications are on, but the reminder server could not be reached, so for now they only arrive while the app is open. It tries again next time you open the app.',
        off: pushSupported() ? 'Notifications are on. Connecting to the reminder server…'
          : 'Notifications are on. This browser only shows them while the app is open.'
      }[pushState];
    }
    $('#permState').textContent = msg;
  }

  /* ------------------------------------------------------------------ *
   * Modals
   * ------------------------------------------------------------------ */

  /* Sheets are built as grab handle + scrolling body + a footer that stays put,
     so Save is always reachable with the keyboard up on a phone. */
  var sheetOpener = null;   // what had the focus when the sheet opened, to hand it back

  /* While a sheet is up, the page behind it is out of reach of the keyboard and
     of screen readers as well as of touch. */
  function setBackgroundInert(on) {
    ['.shell-top', 'main', '#tabs'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.inert = on;
    });
  }

  function openModal(title, body, foot, onOpen) {
    settleSyncChoice(null);   // another sheet replacing the sync question counts as Cancel
    var modal = $('#modal');
    if ($('#modalBack').hidden) sheetOpener = document.activeElement;
    modal.innerHTML =
      '<div class="grab"></div>' +
      '<div class="sheet-body"><h2 id="sheetTitle">' + esc(title) + '</h2>' + body + '</div>' +
      '<div class="sheet-foot">' + foot + '</div>';
    $('#modalBack').hidden = false;
    document.body.style.overflow = 'hidden';
    document.body.classList.add('sheet-open');   // moves messages clear of the sheet
    setBackgroundInert(true);
    modal.focus({ preventScroll: true });
    if (onOpen) onOpen(modal);
  }
  function closeModal() {
    settleSyncChoice(null);   // closed any other way than its buttons: Cancel
    $('#modalBack').hidden = true;
    $('#modal').innerHTML = '';
    document.body.style.overflow = '';
    document.body.classList.remove('sheet-open');
    setBackgroundInert(false);
    /* Back to the button that opened it, if it is still there. */
    if (sheetOpener && sheetOpener.tagName === 'BUTTON' && document.contains(sheetOpener)) {
      sheetOpener.focus({ preventScroll: true });
    }
    sheetOpener = null;
  }

  function subjectOptions(selected) {
    return state.subjects.map(function (s) {
      return '<option value="' + s.id + '"' + (s.id === selected ? ' selected' : '') + '>' + esc(s.name) + '</option>';
    }).join('');
  }

  function localDatetimeValue(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /* Quick due-date buttons, the first of which is the next time this subject
     is actually on — which is when the homework is really wanted. */
  function dueQuickHtml(subjectId) {
    function chip(date, label) {
      return '<button class="btn small subtle" data-action="set-due" data-at="' + date.getTime() + '">' +
        esc(label) + '</button>';
    }
    var out = [];
    var nc = subjectId ? nextClassFor(subjectId, new Date()) : null;
    if (nc) {
      out.push(chip(nc.at, 'Next ' + subjectName(subjectId) + ' class · ' +
        DAY_SHORT[nc.at.getDay()] + ' ' + nc.slot.start));
    }
    out.push(chip(atTime(addDays(new Date(), 1), '09:00'), 'Tomorrow'));
    out.push(chip(atTime(addDays(new Date(), 7), '09:00'), 'Next week'));
    return out.join('');
  }

  /* When the due date chosen falls on a day this subject has no class, a panel
     drops down under it listing the subject's next classes to pick from instead.
     Nothing shows for a subject that is not on the timetable at all. */
  function duePickHtml(subjectId, due) {
    if (!subjectId || !due || isNaN(due.getTime()) || hasClassOn(subjectId, due)) return '';
    var times = classTimesFor(subjectId, new Date(), 5, 21);
    if (!times.length) return '';
    function day(d) { return DAY_SHORT[d.getDay()] + ' ' + fmtDate(d); }
    return '<div class="due-pick">' +
      '<p class="due-pick-head" id="duePickHead">No ' + esc(subjectName(subjectId)) + ' class on ' + esc(day(due)) +
        '. Make it due at one of the next classes?</p>' +
      '<div class="due-pick-list" role="group" aria-labelledby="duePickHead">' +
        times.map(function (t, i) {
          return '<button type="button" class="due-pick-opt" data-action="pick-class-due" data-at="' + t.at.getTime() + '">' +
            '<span>' + esc(day(t.at)) + '</span>' +
            '<span class="due-pick-time">' + esc(t.slot.start) + (i === 0 ? ' · next class' : '') + '</span></button>';
        }).join('') +
      '</div>' +
      '<button type="button" class="btn small ghost" data-action="keep-due">Keep ' + esc(day(due)) + '</button>' +
    '</div>';
  }

  /* Re-checks the chosen due date against the timetable and opens or closes the panel. */
  function checkDueDate() {
    var box = $('#duePick'), dueEl = $('#mDue'), subj = $('#mSubject');
    if (!box || !dueEl || !subj) return;
    box.innerHTML = dueEl.value ? duePickHtml(subj.value, new Date(dueEl.value)) : '';
  }

  /* The subject of the class on the timetable right now, if it is one of the
     student's subjects — homework is usually written down in the class that set it. */
  function currentClassSubject() {
    var cur = nowNext().current;
    return cur && cur.cls.subjectId && subject(cur.cls.subjectId) ? cur.cls.subjectId : null;
  }

  function homeworkModal(id, preset) {
    preset = preset || {};
    var h = id ? byId(state.homework, id) : null;
    var due = h ? new Date(h.due)
      : (preset.due ? new Date(preset.due) : atTime(addDays(new Date(), 1), '09:00'));
    /* New homework takes the class that is on now; with nothing on, the subject
       starts blank rather than guessing. */
    var fromClass = !h && !preset.subjectId ? currentClassSubject() : null;
    var subjectId = h ? h.subjectId : (preset.subjectId || fromClass);
    openModal(h ? 'Edit homework' : 'Add homework',
      '<label class="field"><span>What is it?</span><input id="mTitle" placeholder="e.g. Essay on Macbeth, Ch.7 questions" value="' + esc(h ? h.title : '') + '"></label>' +
      '<label class="field"><span>Subject</span><select id="mSubject">' +
        '<option value="">Choose a subject…</option>' + subjectOptions(subjectId) + '</select></label>' +
      (fromClass ? '<p class="hint" id="mSubjectNote" style="margin:-4px 0 12px">Filled in from the class on now.</p>' : '') +
      '<div class="grid2">' +
        '<label class="field"><span>Due</span><input type="datetime-local" id="mDue" value="' + localDatetimeValue(due) + '"></label>' +
        '<label class="field"><span>Minutes</span><input type="number" id="mEst" min="0" step="15" inputmode="numeric" value="' + (h && h.estMins ? h.estMins : 30) + '"></label>' +
      '</div>' +
      '<div id="duePick" aria-live="polite"></div>' +
      '<div class="row" id="dueQuick" style="margin:8px 0 12px">' + dueQuickHtml(subjectId) + '</div>' +
      '<label class="field"><span>Notes</span><textarea id="mNotes" placeholder="Page numbers, what the teacher said, anything else">' + esc(h ? h.notes : '') + '</textarea></label>',
      (h ? '<button class="btn danger" data-action="delete-hw" data-id="' + h.id + '">Delete</button>' : '') +
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-hw" data-id="' + (h ? h.id : '') + '">Save</button>',
      function (m) { if (!h) { var f = $('#mTitle', m); if (f) f.focus(); } }
    );
  }

  function saveHomework(id) {
    var title = $('#mTitle').value.trim();
    if (!title) { toast('Give it a name first'); return; }
    if (!$('#mSubject').value && state.subjects.length) { toast('Pick a subject first'); return; }
    var dueVal = $('#mDue').value;
    var due = dueVal ? new Date(dueVal) : atTime(addDays(new Date(), 1), '09:00');
    if (isNaN(due.getTime())) due = atTime(addDays(new Date(), 1), '09:00');
    var rec = id ? byId(state.homework, id) : null;
    if (!rec) {
      rec = { id: uid(), done: false, createdAt: new Date().toISOString() };
      state.homework.push(rec);
    }
    rec.title = title;
    rec.subjectId = $('#mSubject').value || null;
    rec.due = due.toISOString();
    rec.estMins = Math.max(0, Math.round(+$('#mEst').value) || 0);
    rec.notes = $('#mNotes').value.trim();
    save();
    closeModal();
    render();
    toast('Saved');
  }

  function blockModal() {
    openModal('Add a study block',
      '<label class="field"><span>Subject</span><select id="bSubject">' + subjectOptions(null) + '</select></label>' +
      '<label class="field"><span>Day</span><select id="bDay">' +
        WEEK_ORDER.map(function (d) { return '<option value="' + d + '"' + (d === new Date().getDay() ? ' selected' : '') + '>' + DAY_NAMES[d] + '</option>'; }).join('') +
      '</select></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>Start</span><input type="time" id="bStart" value="' + esc(state.profile.studyStart) + '"></label>' +
        '<label class="field"><span>Minutes</span><input type="number" id="bMins" min="15" step="15" inputmode="numeric" value="45"></label>' +
      '</div>' +
      '<label class="field"><span>Syllabus topic</span><select id="bTopicPick">' +
        topicOptions(state.subjects.length ? state.subjects[0].id : null, null) + '</select></label>' +
      '<label class="field"><span>Or describe it</span><input id="bTopic" placeholder="e.g. Past paper 2019 Q3"></label>',
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-block">Add block</button>'
    );
  }

  function subjectModal(id) {
    var s = id ? subject(id) : null;
    openModal(s ? 'Edit subject' : 'Add subject',
      '<label class="field"><span>Subject</span><input id="sName" list="lcSubjects" value="' + esc(s ? s.name : '') + '" placeholder="Start typing…">' +
      '<datalist id="lcSubjects">' + LC_SUBJECTS.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>Level</span><select id="sLevel">' +
          '<option value="H"' + (!s || s.level === 'H' ? ' selected' : '') + '>Higher</option>' +
          '<option value="O"' + (s && s.level === 'O' ? ' selected' : '') + '>Ordinary</option>' +
        '</select></label>' +
        '<label class="field"><span>Priority</span><select id="sPriority">' +
          [1, 2, 3].map(function (p) {
            return '<option value="' + p + '"' + ((s ? s.priority : 2) === p ? ' selected' : '') + '>' + ['', 'Low', 'Normal', 'High'][p] + '</option>';
          }).join('') +
        '</select></label>' +
      '</div>',
      (s ? '<button class="btn danger" data-action="delete-subject" data-id="' + s.id + '">Delete</button>' : '') +
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-subject" data-id="' + (s ? s.id : '') + '">Save</button>'
    );
  }

  function seedModal() {
    openModal('Your subjects',
      '<p class="hint">Tick the ones you are sitting. Levels and priorities are set afterwards in Setup.</p>' +
      '<div class="pick-list">' +
      LC_SUBJECTS.map(function (n) {
        var have = state.subjects.some(function (s) { return s.name === n; });
        return '<label class="pick"><span>' + esc(n) + '</span>' +
          '<input type="checkbox" class="seedbox" value="' + esc(n) + '"' + (have ? ' checked' : '') + '></label>';
      }).join('') +
      '</div>',
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-seed">Save subjects</button>'
    );
  }

  function classModal(day, slotId) {
    var sl = slotById(slotId);
    var existing = classAt(day, slotId);
    var c = existing || {};
    openModal(DAY_NAMES[day] + (sl ? ' · ' + sl.start + '–' + sl.end : ''),
      '<label class="field"><span>Subject</span><select id="cSubject">' +
        '<option value="">Something else…</option>' + subjectOptions(c.subjectId || null) +
      '</select></label>' +
      '<label class="field"><span>Or type it in</span><input id="cName" value="' + esc(c.name || '') +
        '" placeholder="e.g. PE, Religion, Study hall"></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>Room</span><input id="cRoom" value="' + esc(c.room || '') + '" placeholder="e.g. 12 or Lab 2"></label>' +
        '<label class="field"><span>Teacher</span><input id="cTeacher" value="' + esc(c.teacher || '') + '" placeholder="e.g. Ms Ryan"></label>' +
      '</div>' +
      (existing && existing.subjectId
        ? '<button class="link" data-action="hw-from-class" data-id="' + esc(existing.subjectId) + '">+ Add homework for this class</button>'
        : ''),
      (existing ? '<button class="btn danger" data-action="clear-class" data-day="' + day + '" data-slot="' + slotId + '">Clear</button>' : '') +
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-class" data-day="' + day + '" data-slot="' + slotId + '">Save</button>'
    );
  }

  function slotsModal() {
    openModal('Time slots',
      '<p class="hint">These times apply to every school day. Tap one to change it.</p>' +
      slotList().map(function (sl) {
        return '<button class="slot-row" data-action="edit-slot" data-id="' + sl.id + '">' +
          '<span class="nm">' + esc(sl.label) + (sl.brk ? ' <span class="muted small">· break</span>' : '') + '</span>' +
          '<span class="tm">' + esc(sl.start) + '–' + esc(sl.end) + '</span>' +
          '<span class="chev">›</span></button>';
      }).join(''),
      '<button class="btn ghost" data-action="close-modal">Done</button>' +
      '<button class="btn primary" data-action="edit-slot" data-id="">+ Add slot</button>'
    );
  }

  function slotModal(id) {
    var sl = id ? slotById(id) : null;
    openModal(sl ? 'Edit slot' : 'Add slot',
      '<label class="field"><span>Name</span><input id="slName" value="' + esc(sl ? sl.label : '') +
        '" placeholder="e.g. Class 1, Break, Lunch"></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>Starts</span><input type="time" id="slStart" value="' + esc(sl ? sl.start : '09:00') + '"></label>' +
        '<label class="field"><span>Ends</span><input type="time" id="slEnd" value="' + esc(sl ? sl.end : '09:40') + '"></label>' +
      '</div>' +
      '<label class="pick"><span>Break or lunch — no class here</span>' +
        '<input type="checkbox" id="slBrk"' + (sl && sl.brk ? ' checked' : '') + '></label>',
      (sl ? '<button class="btn danger" data-action="delete-slot" data-id="' + sl.id + '">Delete</button>' : '') +
      '<button class="btn ghost" data-action="edit-slots">Back</button>' +
      '<button class="btn primary" data-action="save-slot" data-id="' + (sl ? sl.id : '') + '">Save</button>'
    );
  }

  function sessionModal(id) {
    var ses = byId(state.sessions, id);
    if (!ses) return;
    openModal('Study session',
      '<label class="field"><span>Subject</span><select id="sesSubject">' + subjectOptions(ses.subjectId) + '</select></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>Minutes</span><input type="number" id="sesMins" min="1" step="5" inputmode="numeric" value="' + ses.mins + '"></label>' +
        '<label class="field"><span>When</span><input type="datetime-local" id="sesWhen" value="' + localDatetimeValue(new Date(ses.at)) + '"></label>' +
      '</div>' +
      '<label class="field"><span>Syllabus topic</span><select id="sesTopicPick">' + topicOptions(ses.subjectId, ses.topicId || null) + '</select></label>' +
      '<label class="field"><span>Or describe it</span><input id="sesTopic" value="' + esc(ses.topic || '') + '" placeholder="e.g. Trigonometry"></label>' +
      '<label class="field"><span>Notes</span><textarea id="sesNote" placeholder="What you covered, what tripped you up, what to redo">' + esc(ses.note || '') + '</textarea></label>',
      '<button class="btn danger" data-action="del-session" data-id="' + ses.id + '">Delete</button>' +
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-session" data-id="' + ses.id + '">Save</button>'
    );
  }

  var RESULT_KINDS = ['Mock', 'Christmas test', 'Summer test', 'Class test', 'Oral', 'Practical', 'Other'];

  function resultModal(id) {
    var r = id ? byId(state.results, id) : null;
    openModal(r ? 'Edit result' : 'Add a result',
      '<label class="field"><span>Subject</span><select id="rSubject">' + subjectOptions(r ? r.subjectId : null) + '</select></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>What was it?</span><select id="rLabel">' +
          RESULT_KINDS.map(function (k) {
            return '<option value="' + esc(k) + '"' + (r && r.label === k ? ' selected' : '') + '>' + esc(k) + '</option>';
          }).join('') +
        '</select></label>' +
        '<label class="field"><span>Percentage</span><input type="number" id="rPct" min="0" max="100" inputmode="numeric" value="' + (r ? r.percent : '') + '"></label>' +
      '</div>' +
      '<label class="field"><span>Date</span><input type="date" id="rDate" value="' + esc(r ? r.date : ymd(new Date())) + '"></label>' +
      '<label class="field"><span>Notes</span><textarea id="rNote" placeholder="Where the marks went, what to fix">' + esc(r ? r.note || '' : '') + '</textarea></label>',
      (r ? '<button class="btn danger" data-action="delete-result" data-id="' + r.id + '">Delete</button>' : '') +
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-result" data-id="' + (r ? r.id : '') + '">Save</button>'
    );
  }

  function courseModal(id) {
    var c = id ? byId(state.courses, id) : null;
    openModal(c ? 'Edit course' : 'Add a CAO course',
      '<label class="field"><span>Course</span><input id="coTitle" value="' + esc(c ? c.title : '') + '" placeholder="e.g. Computer Science"></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>Code</span><input id="coCode" value="' + esc(c ? c.code || '' : '') + '" placeholder="e.g. TR033"></label>' +
        '<label class="field"><span>Points last year</span><input type="number" id="coPoints" min="0" max="625" inputmode="numeric" value="' + (c ? c.points : '') + '"></label>' +
      '</div>' +
      '<label class="field"><span>College</span><input id="coCollege" value="' + esc(c ? c.college || '' : '') + '" placeholder="e.g. University of Galway"></label>' +
      '<label class="field"><span>Notes</span><textarea id="coNote" placeholder="Entry requirements, open day, anything to remember">' + esc(c ? c.note || '' : '') + '</textarea></label>',
      (c ? '<button class="btn danger" data-action="delete-course" data-id="' + c.id + '">Delete</button>' : '') +
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-course" data-id="' + (c ? c.id : '') + '">Save</button>'
    );
  }

  function manualLogModal() {
    openModal('Log study time',
      '<label class="field"><span>Subject</span><select id="lSubject">' + subjectOptions(timerState().subjectId) + '</select></label>' +
      '<div class="grid2">' +
        '<label class="field"><span>Minutes</span><input type="number" id="lMins" min="5" step="5" inputmode="numeric" value="45"></label>' +
        '<label class="field"><span>When</span><input type="datetime-local" id="lWhen" value="' + localDatetimeValue(new Date()) + '"></label>' +
      '</div>' +
      '<label class="field"><span>Syllabus topic</span><select id="lTopicPick">' + topicOptions(timerState().subjectId, timerState().topicId) + '</select></label>' +
      '<label class="field"><span>Or describe it</span><input id="lTopic"></label>' +
      '<label class="field"><span>Notes (optional)</span><textarea id="lNote" placeholder="What you covered"></textarea></label>',
      '<button class="btn ghost" data-action="close-modal">Cancel</button>' +
      '<button class="btn primary" data-action="save-log">Log it</button>'
    );
  }

  /* ------------------------------------------------------------------ *
   * Notifications
   * ------------------------------------------------------------------ */

  var swReg = null;

  function initServiceWorker() {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:') return Promise.resolve(null);
    return navigator.serviceWorker.register('./sw.js').then(function (reg) {
      swReg = reg;
      return navigator.serviceWorker.ready;
    }).then(function (reg) {
      swReg = reg || swReg;
      requestPeriodicSync();
      return swReg;
    }).catch(function () { return null; });
  }

  /* An installed app can sit open for days without ever loading a page, which
     is when the browser would look for a new version; so ask whenever it comes
     back to the front (an iPhone mostly resumes the app rather than reopening
     it), at most every few minutes. */
  var lastUpdateCheck = 0;
  function checkForUpdate() {
    if (!swReg || !swReg.update || Date.now() - lastUpdateCheck < 5 * 60e3) return;
    lastUpdateCheck = Date.now();
    swReg.update().catch(function () { /* offline: try again next time */ });
  }

  /* When a new version has installed and taken over, load it there and then if
     nothing is in progress. Mid-session or with a sheet open it waits, and is
     loaded the next time the app comes back to the front with nothing going on. */
  var updateWaiting = false, reloading = false;
  function applyUpdate() {
    if (!updateWaiting || reloading) return;
    if (!$('#modalBack').hidden || document.body.classList.contains('focus-on') || timerState().running) return;
    reloading = true;
    flushTyping();
    location.reload();
  }
  function watchForUpdates() {
    if (!navigator.serviceWorker) return;
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController) { hadController = true; return; }   // first install: nothing to update from
      updateWaiting = true;
      applyUpdate();
    });
  }

  /* The version this page was loaded as, from app.js's ?v=, so Setup can show it. */
  function appVersion() {
    var s = document.querySelector('script[src*="app.js"]');
    var m = s && /[?&]v=(\d+)/.exec(s.src);
    return m ? m[1] : '';
  }

  function requestPeriodicSync() {
    if (!swReg || !swReg.periodicSync || !navigator.permissions) return;
    navigator.permissions.query({ name: 'periodic-background-sync' }).then(function (st) {
      if (st.state === 'granted') {
        swReg.periodicSync.register('reminders', { minInterval: 60 * 60 * 1000 }).catch(function () {});
      }
    }).catch(function () {});
  }

  function askPermission() {
    if (!('Notification' in window)) { toast('This browser has no notifications'); return Promise.resolve('unsupported'); }
    if (Notification.permission === 'granted') {
      toast('Reminders are already on');
      syncPush(true);
      return Promise.resolve('granted');
    }
    /* iPhone only allows subscribing from a tap, so it starts here and not later. */
    return Notification.requestPermission().then(function (p) {
      if (p === 'granted') syncPush(true);
      renderHeader();
      if (ui.view === 'setup') renderSetup();
      if (p === 'granted') {
        toast('Reminders on');
        rebuildReminders();
        requestPeriodicSync();
      } else {
        toast('Reminders blocked — check your browser settings');
      }
      return p;
    });
  }

  function notifyNow(title, body, view) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    var opts = {
      body: body, icon: './icon-192.png', badge: './badge-96.png',
      tag: 'now-' + view, renotify: true, data: { view: view || 'today' }
    };
    if (swReg) swReg.showNotification(title, opts);
    else try { new Notification(title, opts); } catch (e) { /* ignore */ }
  }

  /* Build every reminder for the next fortnight and hand it to the queue. */
  function buildReminders() {
    var out = [], now = Date.now(), n = state.notify;
    var horizon = now + 14 * 864e5;

    function push(key, at, title, body, view, allowLate) {
      if (at > horizon) return;
      if (at <= now && !allowLate) return;                 // the moment has gone, let it go
      if (at <= now - ReminderQueue.LATE_LIMIT_MS) return; // and never send one more than ten minutes late
      out.push({ key: key, at: at, title: title, body: body, tag: key, view: view || 'today' });
    }

    if (n.homework) {
      state.homework.filter(function (h) { return !h.done; }).forEach(function (h) {
        var due = new Date(h.due).getTime();
        (n.lead || []).forEach(function (lead) {
          var when = lead >= 1440
            ? atTime(addDays(new Date(due), -Math.round(lead / 1440)), '17:00').getTime()
            : due - lead * 60000;
          var days = Math.round(lead / 1440);
          var whenLabel = lead >= 1440 ? (days === 1 ? 'tomorrow' : 'in ' + days + ' days') : 'in ' + dur(lead);
          push('hw:' + h.id + ':' + lead, when,
            subjectName(h.subjectId) + ' due ' + whenLabel,
            h.title + (h.estMins ? ' · about ' + dur(h.estMins) : ''), 'homework');
        });
        push('hw:' + h.id + ':due', due, 'Due now: ' + subjectName(h.subjectId), h.title, 'homework', true);
        /* A nudge each morning while it stays overdue */
        for (var i = 0; i < 3; i++) {
          var day = addDays(new Date(due), i + 1);
          push('hw:' + h.id + ':late:' + ymd(day), atTime(day, '08:00').getTime(),
            'Still outstanding: ' + subjectName(h.subjectId), h.title + ' was due ' + fmtDue(h.due), 'homework', true);
        }
      });
    }

    if (n.daily) {
      for (var d = 0; d < 14; d++) {
        var day = addDays(new Date(), d);
        var at = atTime(day, n.dailyTime || '16:30').getTime();
        var dayEnd = atTime(addDays(day, 1), '00:00').getTime();
        var dueThatDay = state.homework.filter(function (h) {
          var t = new Date(h.due).getTime();
          return !h.done && t < dayEnd;
        });
        var blocks = state.plan.filter(function (b) { return b.day === day.getDay(); });
        var planMins = blocks.reduce(function (a, b) { return a + b.mins; }, 0);
        var parts = [];
        if (dueThatDay.length) parts.push(dueThatDay.length + ' piece' + (dueThatDay.length === 1 ? '' : 's') + ' of homework outstanding');
        parts.push(planMins ? dur(planMins) + ' of study planned' : 'no study planned');
        push('daily:' + ymd(day), at, 'Plan for this evening', parts.join(' · '), 'today');
      }
    }

    if (n.blocks) {
      for (var k = 0; k < 14; k++) {
        var dd = addDays(new Date(), k);
        state.plan.filter(function (b) { return b.day === dd.getDay(); }).forEach(function (b) {
          var at = atTime(dd, b.start).getTime() - 10 * 60000;
          push('block:' + b.id + ':' + ymd(dd), at, subjectName(b.subjectId) + ' in 10 minutes',
            dur(b.mins) + ' block at ' + b.start + (b.topic ? ' · ' + b.topic : ''), 'study');
        });
      }
    }

    if (n.weekly) {
      var byDay = minutesByDay();
      for (var w = 0; w < 14; w++) {
        var sd = addDays(new Date(), w);
        if (sd.getDay() !== 0) continue;
        var exam = atTime(parseYmd(state.profile.examDate), '09:30');
        var left = Math.ceil((exam - startOfDay(sd)) / 864e5);
        if (left <= 0) continue;
        var mins = 0;
        for (var i2 = 0; i2 < 7; i2++) mins += minutesOn(addDays(sd, -i2), byDay);
        var wks = Math.floor(left / 7);
        push('week:' + ymd(sd), atTime(sd, '19:00').getTime(),
          (wks >= 1 ? wks + (wks === 1 ? ' week' : ' weeks') : left + (left === 1 ? ' day' : ' days')) + ' to the Leaving Cert',
          'You did ' + dur(mins) + ' of study this week. Set up the week ahead.', 'plan');
      }
    }

    return out.sort(function (a, b) { return a.at - b.at; });
  }

  /* Most saves (a rating, a note, a result) change no reminder at all, so the
     queue and the scheduled notifications are only rewritten when the list, the
     permission or the service worker is different from last time. */
  var lastReminderSig = null;

  function rebuildReminders() {
    if (!window.ReminderQueue || !window.indexedDB) return Promise.resolve();
    var items = buildReminders();
    var sig = JSON.stringify(items) + '|' + (('Notification' in window) ? Notification.permission : '') + '|' + !!swReg;
    if (sig === lastReminderSig) return fireDueReminders();
    lastReminderSig = sig;
    queuePushSync();
    return ReminderQueue.sync(items)
      .then(scheduleTriggers)
      .then(fireDueReminders)
      .catch(function () { lastReminderSig = null; });
  }

  /* Chrome supports notifications scheduled ahead of time; use it where present
     so reminders arrive even with the browser fully closed. */
  function scheduleTriggers() {
    if (!swReg || !('TimestampTrigger' in window) || Notification.permission !== 'granted') return;
    return swReg.getNotifications({ includeTriggered: true }).then(function (list) {
      list.forEach(function (nt) { if (nt.data && nt.data.scheduled) nt.close(); });
      return ReminderQueue.all();
    }).then(function (items) {
      var now = Date.now();
      items.filter(function (r) { return !r.fired && r.at > now + 5000; })
        .sort(function (a, b) { return a.at - b.at; })
        .slice(0, 60)
        .forEach(function (r) {
          try {
            swReg.showNotification(r.title, {
              body: r.body, tag: r.tag, icon: './icon-192.png', badge: './badge-96.png',
              showTrigger: new window.TimestampTrigger(r.at),
              data: { view: r.view, key: r.key, scheduled: true }
            });
          } catch (e) { /* trigger unsupported after all */ }
        });
    }).catch(function () {});
  }

  function fireDueReminders() {
    if (!window.ReminderQueue || !('Notification' in window) || Notification.permission !== 'granted') return Promise.resolve();
    return ReminderQueue.due(Date.now()).then(function (items) {
      if (!items.length) return;
      items.forEach(function (r) { notifyQueued(r); });
      return ReminderQueue.markFired(items.map(function (r) { return r.key; }));
    }).catch(function () {});
  }

  function notifyQueued(r) {
    var opts = {
      body: r.body, icon: './icon-192.png', badge: './badge-96.png',
      tag: r.tag, renotify: true, data: { view: r.view, key: r.key }
    };
    if (swReg) swReg.showNotification(r.title, opts);
    else try { new Notification(r.title, opts); } catch (e) { /* ignore */ }
  }

  /* Push: this device's reminders for the next fortnight are kept on the
     server, which sends each one at its time, so they arrive with the app
     closed (on an iPhone that is the only way). No account is needed: the
     subscription itself is what the server knows the device by. */
  var pushKey = null;        // the server's public key, fetched once per load
  var pushSent = null;       // what was last uploaded, to skip uploads that change nothing
  var pushState = 'off';     // off | on | error
  var pushTimer = 0;
  var pushAt = 0;            // when the server was last brought up to date

  function pushSupported() {
    return !!(swReg && swReg.pushManager && window.Sync && Sync.rpc && ('Notification' in window));
  }

  function base64urlBytes(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var raw = atob(s), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function sameKey(buf, bytes) {
    if (!buf) return false;
    var a = new Uint8Array(buf);
    if (a.length !== bytes.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== bytes[i]) return false;
    return true;
  }

  /* This device's subscription, made (or remade, if it was made with another key) as needed. */
  function pushSubscription() {
    var keyReady = pushKey ? Promise.resolve(pushKey) : Sync.rpc('push_public_key').then(function (k) {
      if (!k) throw new Error('The reminder server has no key yet');
      pushKey = k;
      return k;
    });
    return keyReady.then(function (k) {
      var bytes = base64urlBytes(k);
      return swReg.pushManager.getSubscription().then(function (sub) {
        if (sub && sameKey(sub.options && sub.options.applicationServerKey, bytes)) return sub;
        return (sub ? sub.unsubscribe().catch(function () {}) : Promise.resolve()).then(function () {
          return swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
        });
      });
    });
  }

  function setPushState(s) {
    if (pushState === s) return;
    pushState = s;
    if (ui.view === 'setup') renderSetup();
  }

  /* Hand the server this device's upcoming reminders. */
  function syncPush(force) {
    clearTimeout(pushTimer);
    if (!pushSupported() || Notification.permission !== 'granted') { setPushState('off'); return Promise.resolve(null); }
    var items = buildReminders();
    return pushSubscription().then(function (sub) {
      var json = sub.toJSON();
      var sig = json.endpoint + '|' + JSON.stringify(items);
      if (!force && sig === pushSent) { setPushState('on'); return json; }
      return Sync.rpc('set_push_schedule', { sub: json, items: items }).then(function () {
        pushSent = sig;
        pushAt = Date.now();
        setPushState('on');
        return json;
      });
    }).catch(function () {
      pushSent = null;
      setPushState('error');
      return null;
    });
  }

  /* Many edits come in a burst; upload once they settle. */
  function queuePushSync() {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(syncPush, 2000);
  }

  function sendTestPush() {
    return syncPush().then(function (sub) {
      if (!sub) return false;
      return Sync.rpc('push_test', { sub: sub }).then(function () { return true; }, function () { return false; });
    });
  }

  /* ------------------------------------------------------------------ *
   * Import / export / install
   * ------------------------------------------------------------------ */

  function exportData() {
    state.profile.lastBackup = new Date().toISOString();
    save(true);
    if (ui.view === 'today') renderDataGuard();
    if (ui.view === 'setup') renderDataStatus();
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'sixth-year-backup-' + ymd(new Date()) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  /* A backup may have come from someone else, so it is not trusted the way the
     app's own data is: ids go straight into the page, and anything that is not
     a plain id means the file is refused. */
  function plainIds(s) {
    var lists = [s.subjects, s.homework, s.sessions, s.plan, s.results, s.courses, s.timetable.slots];
    Object.keys(s.customTopics).forEach(function (k) { lists.push(s.customTopics[k]); });
    return lists.every(function (list) {
      return Array.isArray(list) && list.every(function (x) { return isObj(x) && typeof x.id === 'string' && /^[\w-]+$/.test(x.id); });
    });
  }

  /* Swap in a whole new state (a restored backup, a reset, a save made in
     another tab) and bring the theme, the timer and the screen into line. */
  function adoptState(next) {
    state = next;
    applyTheme();
    if (timerState().running) runTicker(); else { stopTicker(); paintTimer(); }
    render();
  }

  function importData(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var incoming;
      try {
        incoming = JSON.parse(fr.result);
        if (!isObj(incoming) || !Array.isArray(incoming.subjects)) throw new Error('bad file');
        incoming = normalise(Object.assign(defaults(), incoming));
        if (!plainIds(incoming)) throw new Error('bad file');
      } catch (e) { toast('That file could not be read'); return; }

      var made = incoming.profile.lastBackup ? ' from ' + fmtDate(incoming.profile.lastBackup) : '';
      if (!confirm('Replace everything in the app with this backup' + made + '? What is here now will be gone' +
        (window.Sync && Sync.signedIn() ? ', here and on your other synced devices.' : '.'))) return;

      /* A timer that was running when the backup was made is not still running. */
      if (incoming.timer) {
        incoming.timer.running = false;
        incoming.timer.swStart = 0;
        incoming.timer.runStart = 0;
        incoming.timer.quick = false;
      }
      adoptState(incoming);
      save();
      toast('Backup restored');
    };
    fr.readAsText(file);
  }

  var installPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    installPrompt = e;
    var b = $('#btnInstall');
    if (b) b.hidden = false;
  });

  /* ------------------------------------------------------------------ *
   * Toast
   * ------------------------------------------------------------------ */

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    t.hidden = false;         // shown first, so screen readers announce the new text
    t.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2400);
  }

  /* ------------------------------------------------------------------ *
   * Events
   * ------------------------------------------------------------------ */

  document.addEventListener('click', function (e) {
    var goBtn = e.target.closest('[data-go]');
    if (goBtn) { go(goBtn.dataset.go); return; }

    var tab = e.target.closest('#tabs button');
    if (tab) { go(tab.dataset.view); return; }

    var el = e.target.closest('[data-action]');
    if (!el) {
      if (e.target.id === 'modalBack') { if ($('#wrapNote')) finishWrapUp(); else closeModal(); }
      return;
    }
    var id = el.dataset.id;

    switch (el.dataset.action) {
      case 'close-modal': closeModal(); break;

      case 'open-timetable':
        ui.planTab = 'timetable';
        if (SCHOOL_DAYS.indexOf(new Date().getDay()) !== -1) ui.ttDay = new Date().getDay();
        go('plan');
        break;
      case 'tt-day':
        ui.ttDay = +el.dataset.day;
        renderTimetable();
        break;
      case 'edit-class': classModal(+el.dataset.day, el.dataset.slot); break;
      case 'save-class': {
        var cDay = +el.dataset.day, cSlot = el.dataset.slot;
        var subjId = $('#cSubject').value;
        var freeName = $('#cName').value.trim();
        if (!subjId && !freeName) { toast('Pick a subject or type a name'); break; }
        state.timetable.classes[classKey(cDay, cSlot)] = {
          subjectId: subjId || null,
          name: subjId ? '' : freeName,
          room: $('#cRoom').value.trim(),
          teacher: $('#cTeacher').value.trim()
        };
        save(); closeModal(); render(); toast('Saved');
        break;
      }
      case 'clear-class':
        delete state.timetable.classes[classKey(+el.dataset.day, el.dataset.slot)];
        save(); closeModal(); render();
        break;

      case 'edit-slots': slotsModal(); break;
      case 'edit-slot': slotModal(el.dataset.id || null); break;
      case 'save-slot': {
        var name = $('#slName').value.trim();
        var from = $('#slStart').value || '09:00';
        var to = $('#slEnd').value || '09:40';
        if (!name) { toast('Give the slot a name'); break; }
        if (minsFrom(to) <= minsFrom(from)) { toast('The end time has to be after the start'); break; }
        var slot = id ? slotById(id) : null;
        if (!slot) { slot = { id: uid() }; state.timetable.slots.push(slot); }
        slot.label = name;
        slot.start = from;
        slot.end = to;
        slot.brk = $('#slBrk').checked;
        save(); render(); slotsModal();
        break;
      }
      case 'delete-slot':
        state.timetable.slots = state.timetable.slots.filter(function (sl) { return sl.id !== id; });
        Object.keys(state.timetable.classes).forEach(function (k) {
          if (k.split(':')[1] === id) delete state.timetable.classes[k];
        });
        save(); render(); slotsModal();
        break;

      case 'toggle-hw': {
        var h = byId(state.homework, id);
        if (h) {
          h.done = !h.done;
          h.doneAt = h.done ? new Date().toISOString() : null;
          save();
          render();
          if (h.done) toast('Nice — ticked off');
        }
        break;
      }
      case 'edit-hw': homeworkModal(id); break;
      case 'save-hw': saveHomework(id || null); break;
      case 'delete-hw':
        state.homework = state.homework.filter(function (x) { return x.id !== id; });
        save(); closeModal(); render(); toast('Deleted');
        break;

      case 'del-block':
        state.plan = state.plan.filter(function (b) { return b.id !== id; });
        save(); render();
        break;
      case 'save-block': {
        var bTopicId = $('#bTopicPick').value || null;
        var bTopic = topicById(bTopicId);
        state.plan.push({
          id: uid(), day: +$('#bDay').value, start: $('#bStart').value || '17:00',
          mins: Math.max(5, Math.round(+$('#bMins').value) || 45), subjectId: $('#bSubject').value || null,
          topic: $('#bTopic').value.trim() || (bTopic ? topicRef(bTopic) : ''),
          topicId: bTopic ? bTopic.id : null
        });
        save(); closeModal(); render();
        break;
      }

      case 'edit-subject': subjectModal(id); break;
      case 'save-subject': {
        var nameVal = $('#sName').value.trim();
        if (!nameVal) { toast('Name the subject first'); break; }
        var s = id ? subject(id) : null;
        if (!s) { s = mkSubject(nameVal, 'H', state.subjects.length); state.subjects.push(s); }
        s.name = nameVal;
        s.level = $('#sLevel').value;
        s.priority = +$('#sPriority').value;
        save(); closeModal(); render();
        break;
      }
      case 'syl-subject': ui.sylSubject = id; renderSyllabus(); break;
      case 'open-syllabus':
        ui.planTab = 'syllabus';
        if (el.dataset.subject) ui.sylSubject = el.dataset.subject;
        go('plan');
        break;
      case 'cycle-conf': {
        var prog = state.topics[id] || { conf: 0, last: null };
        prog.conf = (prog.conf + 1) % 4;
        state.topics[id] = prog;
        save(true);
        renderSyllabus();
        break;
      }
      case 'add-topic': topicModal(); break;
      case 'toggle-chap': {
        ui.openChaps[id] = el.dataset.open !== undefined ? el.dataset.open !== '1' : !ui.openChaps[id];
        var wrapList = el.closest('#modal .subs-wrap');
        if (wrapList) {
          var wrapTopic = topicById(wrapList.dataset.topic);
          if (wrapTopic) wrapList.innerHTML = subsListHtml(wrapTopic);
        } else if (ui.view === 'study') renderTimerSubs();
        else renderSyllabus();
        break;
      }
      case 'toggle-month':
        ui.monthOpen = !ui.monthOpen;
        ui.monthPick = null;
        writePref(MONTH_PREF, { open: ui.monthOpen, style: ui.monthStyle });
        renderMonth();
        break;
      case 'month-style':
        ui.monthStyle = id === 'line' ? 'line' : 'bar';
        writePref(MONTH_PREF, { open: ui.monthOpen, style: ui.monthStyle });
        renderMonth();
        break;
      case 'month-pick':
        ui.monthPick = ui.monthPick === +id ? null : +id;
        renderMonth();
        break;

      case 'toggle-sec': {
        ui.openSecs[id] = !ui.openSecs[id];
        var sec = el.closest('.sec');
        if (sec) sec.classList.toggle('open', ui.openSecs[id]);
        el.setAttribute('aria-expanded', String(ui.openSecs[id]));
        break;
      }
      case 'wrap-done': finishWrapUp(); break;
      case 'backup-now': exportData(); break;
      case 'fill-chapters': {
        var refilled = applyBookChapters(ui.sylSubject, true);
        save(true); renderSyllabus();
        toast(refilled ? refilled + ' chapters set from the book' : 'This book has no chapter list');
        break;
      }
      case 'save-topic': {
        var tpTitle = $('#tpTitle').value.trim();
        if (!tpTitle) { toast('Name the topic first'); break; }
        var list = state.customTopics[ui.sylSubject] = state.customTopics[ui.sylSubject] || [];
        list.push({ id: 'c_' + uid(), title: tpTitle, strand: $('#tpStrand').value || '', weight: +$('#tpWeight').value || 2 });
        save(true); closeModal(); renderSyllabus();
        break;
      }
      case 'del-topic': {
        state.customTopics[ui.sylSubject] = (state.customTopics[ui.sylSubject] || []).filter(function (t) { return t.id !== id; });
        delete state.topics[id];
        if (state.books[ui.sylSubject] && state.books[ui.sylSubject].ch) delete state.books[ui.sylSubject].ch[id];
        save(true); renderSyllabus();
        break;
      }
      case 'study-topic': {
        var target = topicById(id);
        if (target) {
          var tm = timerState();
          if (tm.running) pauseTimer();
          tm.subjectId = target.subjectId;
          tm.topicId = target.id;
          tm.topic = '';
          save(true);
        }
        go('study');
        break;
      }

      case 'delete-subject': {
        if (!confirmRemoval([subject(id)])) break;
        removeSubject(id);
        save(); closeModal(); render();
        break;
      }

      case 'seed-subjects': seedModal(); break;
      case 'save-seed': {
        var picked = $$('.seedbox').filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
        /* Only a subject that had a box to untick can be unticked: one typed in
           under its own name ("Maths", "Ag Science") is not on the list and stays. */
        var unticked = state.subjects.filter(function (s2) {
          return LC_SUBJECTS.indexOf(s2.name) !== -1 && picked.indexOf(s2.name) === -1;
        });
        if (!confirmRemoval(unticked)) break;
        unticked.forEach(function (s2) { removeSubject(s2.id); });
        var kept = state.subjects;
        picked.forEach(function (nm, i) {
          if (!kept.some(function (s3) { return s3.name === nm; })) kept.push(mkSubject(nm, 'H', kept.length + i));
        });
        state.seeded = true;
        save(); closeModal(); render();
        toast(kept.length + ' subjects saved');
        break;
      }

      case 'quick-study': {
        /* A different subject also drops the topic picked for the old one, or the
           session would be logged against a topic from another subject. */
        var qt = timerState();
        if (qt.subjectId !== id) { qt.subjectId = id; qt.topicId = null; qt.topic = ''; }
        save(true);
        go('study');
        break;
      }
      case 'edit-session': sessionModal(id); break;
      case 'save-session': {
        var ses = byId(state.sessions, id);
        if (ses) {
          ses.subjectId = $('#sesSubject').value || null;
          ses.mins = Math.max(1, Math.round(+$('#sesMins').value) || 1);
          var sesWhen = $('#sesWhen').value ? new Date($('#sesWhen').value) : null;
          if (sesWhen && !isNaN(sesWhen.getTime())) ses.at = sesWhen.toISOString();
          var sesTopic = topicById($('#sesTopicPick').value || null);
          ses.topicId = sesTopic ? sesTopic.id : null;
          ses.topic = $('#sesTopic').value.trim() || (sesTopic ? sesTopic.title : '');
          ses.note = $('#sesNote').value.trim();
          markStudied(ses.topicId, ses.at);
          save();
        }
        closeModal(); render(); toast('Saved');
        break;
      }
      case 'del-session': {
        /* One tap on a small × should not be able to erase a record of work done. */
        var doomed = byId(state.sessions, id);
        if (doomed && !confirm('Delete this ' + dur(doomed.mins) + ' ' + subjectName(doomed.subjectId) + ' session?')) break;
        state.sessions = state.sessions.filter(function (s4) { return s4.id !== id; });
        save();
        if (!$('#modalBack').hidden) closeModal();
        render();
        break;
      }

      case 'set-due':
        $('#mDue').value = localDatetimeValue(new Date(+el.dataset.at));
        $('#mDue').dataset.touched = '1';
        checkDueDate();
        break;
      case 'sync-send': {
        var em = $('#syncEmail').value.trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) { toast('Type your email address first'); break; }
        el.disabled = true;
        el.textContent = 'Sending…';
        Sync.sendLink(em).then(function () {
          ui.syncEmail = em;
          ui.syncStep = 'link';
          renderSync();
        }, function (e) {
          el.disabled = false;
          el.textContent = 'Email me a sign-in link';
          toast(e && e.body && e.body.error_code === 'email_address_not_authorized'
            ? 'Email sign-in is not available for that address — use Start syncing instead.' : syncError(e));
        });
        break;
      }
      case 'sync-start':
        el.disabled = true;
        el.textContent = 'Starting…';
        Sync.start().then(function () {
          renderSync();
          renderDataStatus();
        }, function (e) {
          if (Sync.signedIn()) { renderSync(); return; }   // started; the first sync failed and will retry
          el.disabled = false;
          el.textContent = 'Start syncing';
          toast(e && e.body && e.body.error_code === 'anonymous_provider_disabled'
            ? 'Syncing without an email is not switched on yet.' : syncError(e));
        });
        break;
      case 'sync-verify': {
        var link = $('#syncLink').value.trim();
        if (!link) { toast('Paste the link from the email first'); break; }
        el.disabled = true;
        el.textContent = 'Signing in…';
        Sync.useLink(link).then(function () {
          ui.syncStep = null;
          renderSync();
        }, function (e) {
          if (Sync.signedIn()) { ui.syncStep = null; renderSync(); return; }   // signed in; the first sync failed and will retry
          el.disabled = false;
          el.textContent = 'Sign in';
          toast(syncError(e));
        });
        break;
      }
      case 'sync-restart':
        ui.syncStep = null;
        renderSync();
        break;
      case 'sync-code-step':
        ui.syncStep = 'pair';
        renderSync();
        $('#syncPair').focus();
        break;
      case 'sync-pair': {
        var pc = $('#syncPair').value;
        if (pc.replace(/[^A-Za-z0-9]/g, '').length !== 8) { toast('Type the 8-character code from your other device'); break; }
        el.disabled = true;
        el.textContent = 'Linking…';
        Sync.useCode(pc).then(function () {
          ui.syncStep = null;
          renderSync();
        }, function (e) {
          if (Sync.signedIn()) { ui.syncStep = null; renderSync(); return; }
          el.disabled = false;
          el.textContent = 'Link this device';
          toast(e && e.body && e.body.error_code === 'anonymous_provider_disabled'
            ? 'Linking with a code is not switched on yet — sign in with email instead.' : syncError(e));
        });
        break;
      }
      case 'sync-make-code':
        el.disabled = true;
        el.textContent = 'Getting a code…';
        Sync.makeCode().then(function (code) {
          ui.pairCode = code;
          ui.pairUntil = Date.now() + 10 * 60e3;
          renderSync();
          clearTimeout(ui.pairTimer);
          ui.pairTimer = setTimeout(function () { ui.pairCode = null; if (ui.view === 'setup') renderSync(); }, 10 * 60e3);
        }, function (e) {
          el.disabled = false;
          el.textContent = 'Link another device';
          toast(syncError(e));
        });
        break;
      case 'sync-hide-code':
        ui.pairCode = null;
        renderSync();
        break;
      case 'sync-now':
        Sync.now();
        break;
      case 'sync-signout':
        if (confirm(Sync.email()
          ? 'Sign out of sync on this device? Your data stays here, but changes stop syncing.'
          : 'Sign out of sync on this device? Your data stays here, but changes stop syncing.\n\n' +
            'This account has no email: once a device signs out it cannot get back in, except with a code from another linked device. ' +
            'If this is your only linked device, the synced copy is lost for good.')) {
          Sync.signOut();
          renderSync();
          renderDataStatus();
        }
        break;
      case 'sync-choice': {
        var pick = el.dataset.choice || null;
        var f = syncChoice;
        syncChoice = null;   // so closing the sheet does not count as Cancel
        closeModal();
        if (f) f(pick);
        break;
      }

      case 'pick-class-due':
        $('#mDue').value = localDatetimeValue(new Date(+el.dataset.at));
        $('#duePick').innerHTML = '';
        $('#modal').focus();   // not the date box: on iPhone that reopens the picker
        break;
      case 'keep-due':
        $('#duePick').innerHTML = '';
        $('#modal').focus();
        break;
      case 'hw-from-class': {
        var nc = nextClassFor(id, new Date());
        closeModal();
        homeworkModal(null, { subjectId: id, due: nc ? nc.at : null });
        break;
      }

      case 'add-result': resultModal(null); break;
      case 'edit-result': resultModal(id); break;
      case 'save-result': {
        var pct = +$('#rPct').value;
        if (!$('#rSubject').value) { toast('Pick a subject'); break; }
        if (isNaN(pct) || pct < 0 || pct > 100) { toast('Give a percentage between 0 and 100'); break; }
        var res = id ? byId(state.results, id) : null;
        if (!res) { res = { id: uid() }; state.results.push(res); }
        res.subjectId = $('#rSubject').value;
        res.label = $('#rLabel').value;
        res.percent = Math.round(pct);
        res.date = $('#rDate').value || ymd(new Date());
        res.note = $('#rNote').value.trim();
        save(true); closeModal(); render(); toast('Result saved');
        break;
      }
      case 'delete-result':
        state.results = state.results.filter(function (x) { return x.id !== id; });
        save(true); closeModal(); render();
        break;

      case 'add-course': courseModal(null); break;
      case 'edit-course': courseModal(id); break;
      case 'save-course': {
        var title = $('#coTitle').value.trim();
        if (!title) { toast('Name the course first'); break; }
        var crs = id ? byId(state.courses, id) : null;
        if (!crs) { crs = { id: uid() }; state.courses.push(crs); }
        crs.title = title;
        crs.code = $('#coCode').value.trim();
        crs.college = $('#coCollege').value.trim();
        crs.points = Math.max(0, +$('#coPoints').value || 0);
        crs.note = $('#coNote').value.trim();
        save(true); closeModal(); render(); toast('Course saved');
        break;
      }
      case 'delete-course':
        state.courses = state.courses.filter(function (x) { return x.id !== id; });
        save(true); closeModal(); render();
        break;
      case 'save-log': {
        var lMins = Math.round(+$('#lMins').value);
        if (!(lMins >= 1)) { toast('How many minutes did you do?'); break; }
        var when = $('#lWhen').value ? new Date($('#lWhen').value) : new Date();
        if (isNaN(when.getTime())) when = new Date();
        var lTopicId = $('#lTopicPick').value || null;
        var lTopic = topicById(lTopicId);
        state.sessions.push({
          id: uid(), subjectId: $('#lSubject').value || null,
          topic: $('#lTopic').value.trim() || (lTopic ? lTopic.title : ''),
          mins: lMins, at: when.toISOString(),
          note: $('#lNote').value.trim(), topicId: lTopic ? lTopic.id : null
        });
        markStudied(lTopic ? lTopic.id : null, when.toISOString());
        save(); closeModal(); render(); toast('Logged');
        break;
      }
    }
  });

  document.addEventListener('change', function (e) {
    var subjPick = e.target.closest('#mSubject');
    if (subjPick) {
      var quick = $('#dueQuick');
      if (quick) quick.innerHTML = dueQuickHtml(subjPick.value);
      var fillNote = $('#mSubjectNote');
      if (fillNote) fillNote.remove();
      /* Only once a date has been chosen: the default date is not the student's pick. */
      var dueField = $('#mDue');
      if (dueField && dueField.dataset.touched) checkDueDate();
    }
    if (e.target.id === 'mDue') {
      e.target.dataset.touched = '1';
      checkDueDate();
    }
    var el = e.target.closest('[data-action="grade"]');
    if (el) {
      if (el.value) state.grades[el.dataset.id] = el.value;
      else delete state.grades[el.dataset.id];
      save(true);
      renderPoints();
    }

    /* Syllabus screen */
    var chap = e.target.closest('[data-chapter]');
    if (chap) {
      var bk = bookFor(ui.sylSubject);
      var v = chap.value.trim();
      if (v) bk.ch[chap.dataset.chapter] = v; else delete bk.ch[chap.dataset.chapter];
      save(true);
    }
    if (e.target.id === 'sylBook') {
      clearBookChapters(ui.sylSubject, bookEntry(ui.sylSubject));
      bookFor(ui.sylSubject).book = e.target.value;
      var filled = applyBookChapters(ui.sylSubject, false);
      save(true);
      renderSyllabus();
      if (filled) toast(filled + ' chapter' + (filled === 1 ? '' : 's') + ' filled in from the book');
    }
    if (e.target.id === 'sylBookCustom') {
      bookFor(ui.sylSubject).custom = e.target.value.trim();
      save(true);
    }
    var subSel = e.target.closest('select[data-sub]');
    if (subSel) {
      var subSubject = subSel.dataset.subject;
      var subEntry = bookEntry(subSubject);
      var subChap = subEntry && subEntry.chapters ? subEntry.chapters[+subSel.dataset.ci] : null;
      if (subChap) {
        setSubConf(subSubject, subSel.dataset.sub, +subSel.value);
        rollUpSubs(subSubject, subEntry, subChap);
        save(true);
        subSel.className = 'sub-rate c' + subSel.value;
        var wrap = subSel.closest('.subs-chap');
        if (wrap) wrap.querySelector('.subs-head .side').textContent = subsSummary(subSubject, subEntry, subChap) || subChap.ref;
        if (ui.view === 'plan') renderSyllabus();
        if (ui.view === 'today') renderWeakSpots();
      }
      return;
    }
    var strandToggle = e.target.closest('[data-action="toggle-strand"]');
    if (strandToggle) {
      var sk = state.skipStrands[ui.sylSubject] = state.skipStrands[ui.sylSubject] || {};
      if (strandToggle.checked) delete sk[strandToggle.dataset.strand];
      else sk[strandToggle.dataset.strand] = true;
      save();
      renderSyllabus();
    }

    /* Topic pickers follow their subject picker */
    if (e.target.id === 'timerTopicPick') {
      var tmr = timerState();
      tmr.topicId = e.target.value || null;
      tmr.topic = '';
      $('#timerTopic').value = '';
      save(true);
      renderTimerSubs();
    }
    if (e.target.id === 'lSubject' && $('#lTopicPick')) $('#lTopicPick').innerHTML = topicOptions(e.target.value, null);
    if (e.target.id === 'sesSubject' && $('#sesTopicPick')) $('#sesTopicPick').innerHTML = topicOptions(e.target.value, null);
    if (e.target.id === 'bSubject' && $('#bTopicPick')) $('#bTopicPick').innerHTML = topicOptions(e.target.value, null);
  });

  var typingSave = null;
  function flushTyping() {
    if (!typingSave) return;
    clearTimeout(typingSave);
    typingSave = null;
    save(true);
  }

  function wire() {
    $('#btnTheme').addEventListener('click', toggleTheme);
    $('#btnBell').addEventListener('click', askPermission);
    $('#planSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-plantab]');
      if (!b) return;
      ui.planTab = b.dataset.plantab;
      renderPlan();
    });
    $('#btnAddHw').addEventListener('click', function () { homeworkModal(null); });
    /* Arrow keys step through the 30-day chart a day at a time. */
    $('#monthChart').addEventListener('keydown', function (e) {
      var step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (e.key === 'Home') step = -99;
      if (e.key === 'End') step = 99;
      if (!step) return;
      e.preventDefault();
      var cur = ui.monthPick == null ? (step < 0 ? 30 : -1) : ui.monthPick;
      ui.monthPick = Math.max(0, Math.min(29, cur + step));
      renderMonth();
    });
    $('#btnToggleDone').addEventListener('click', function () { ui.showDone = !ui.showDone; renderHomework(); });
    $('#btnAddBlock').addEventListener('click', blockModal);
    $('#btnAutoPlan').addEventListener('click', autoPlan);
    $('#btnClearPlan').addEventListener('click', function () {
      if (!state.plan.length || confirm('Clear the whole weekly plan?')) { state.plan = []; save(); render(); }
    });
    $('#btnAddSubject').addEventListener('click', function () { subjectModal(null); });
    $('#btnLogManual').addEventListener('click', manualLogModal);

    $('#btnTimer').addEventListener('click', function () {
      var t = timerState();
      if (t.running) pauseTimer(); else startTimer();
      paintTimer();
    });
    $('#btnFocus').addEventListener('click', function () { focusMode(true); });
    $('#btnQuickStart').addEventListener('click', quickStart);
    $('#btnFocusExit').addEventListener('click', function () { focusMode(false); });
    $('#pointsSrc').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-psrc]');
      if (!b) return;
      ui.pointsSource = b.dataset.psrc;
      renderPoints();
      renderCourses();
    });
    $('#btnTimerReset').addEventListener('click', function () {
      if (timerState().kind === 'stopwatch') stopStopwatch(); else resetTimer(false);
    });
    $('#timerModeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tmode]');
      if (b) setTimerKind(b.dataset.tmode);
    });
    $('#timerSubject').addEventListener('change', function () {
      var tm = timerState();
      tm.subjectId = this.value;
      tm.topicId = null;
      tm.topic = '';
      $('#timerTopic').value = '';
      $('#timerTopicPick').innerHTML = topicOptions(tm.subjectId, null);
      save(true);
      renderTimerSubs();
    });
    /* Writing all of the app's data on every keystroke made typing lag on a phone;
       save once the typing pauses (and on leaving the page, below). */
    $('#timerTopic').addEventListener('input', function () {
      timerState().topic = this.value;
      clearTimeout(typingSave);
      typingSave = setTimeout(flushTyping, 500);
    });
    $('#focusMins').addEventListener('change', function () {
      state.profile.focusMins = Math.max(5, Math.min(120, +this.value || 25));
      if (!timerState().running && timerState().mode === 'focus') timerState().remaining = state.profile.focusMins * 60;
      save(true); paintTimer();
    });
    $('#breakMins').addEventListener('change', function () {
      state.profile.breakMins = Math.max(1, Math.min(30, +this.value || 5));
      save(true); paintTimer();
    });

    /* Setup fields */
    var bind = function (sel, fn) { $(sel).addEventListener('change', fn); };
    bind('#setName', function () { state.profile.name = this.value.trim(); save(true); renderHeader(); });
    bind('#setExam', function () {
      /* Cleared, it goes back to the usual start date rather than leaving the countdown with no date. */
      state.profile.examDate = this.value || defaultExamDate();
      this.value = state.profile.examDate;
      save();
    });
    bind('#setGoal', function () { state.profile.dailyGoal = Math.max(0, +this.value || 0); save(); });
    bind('#setStudyStart', function () { state.profile.studyStart = this.value; save(); });
    bind('#setStudyEnd', function () { state.profile.studyEnd = this.value; save(); });
    bind('#setTheme', function () { state.profile.theme = this.value; applyTheme(); save(true); });
    bind('#setTextSize', function () { state.profile.textSize = this.value; applyTheme(); save(true); });
    bind('#setFont', function () { state.profile.readableFont = this.checked; applyTheme(); save(true); });
    bind('#ntfHomework', function () { state.notify.homework = this.checked; save(); });
    bind('#ntfDaily', function () { state.notify.daily = this.checked; save(); });
    bind('#ntfDailyTime', function () { state.notify.dailyTime = this.value; save(); });
    bind('#ntfBlocks', function () { state.notify.blocks = this.checked; save(); });
    bind('#ntfWeekly', function () { state.notify.weekly = this.checked; save(); });
    bind('#ntfTimer', function () { state.notify.timer = this.checked; save(true); });
    bind('#ntfLead', function () {
      state.notify.lead = this.value.split(',').map(Number).filter(function (x) { return x > 0; });
      save();
    });

    $('#btnEnableNtf').addEventListener('click', askPermission);
    $('#btnTestNtf').addEventListener('click', function () {
      askPermission().then(function (p) {
        if (p !== 'granted') return;
        notifyNow('Test reminder', 'This is what your homework reminders will look like.', 'today');
        if (pushSupported()) sendTestPush().then(function (ok) {
          toast(ok ? 'A second test comes from the server within a minute — close the app to see it'
                   : 'Could not reach the reminder server — reminders only arrive while the app is open');
        });
      });
    });

    $('#btnExport').addEventListener('click', exportData);
    $('#btnImport').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function () { if (this.files[0]) importData(this.files[0]); this.value = ''; });
    $('#btnReset').addEventListener('click', function () {
      if (confirm(window.Sync && Sync.signedIn()
        ? 'Delete all subjects, homework, sessions and plans — on this device and on every device signed in to sync?'
        : 'Delete all subjects, homework, sessions and plans on this device?')) {
        adoptState(defaults());
        save();
        toast('Everything cleared');
      }
    });
    $('#btnInstall').addEventListener('click', function () {
      if (!installPrompt) return;
      installPrompt.prompt();
      installPrompt = null;
      this.hidden = true;
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      /* The end-of-session card closes the same way however it is dismissed,
         so its note is kept and a session started from Today returns there. */
      if (!$('#modalBack').hidden) { if ($('#wrapNote')) finishWrapUp(); else closeModal(); }
      else if (document.body.classList.contains('focus-on')) focusMode(false);
    });

    /* Enter in the sync sign-in boxes does what the button beside them does. */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || !e.target.id) return;
      var act = { syncEmail: 'sync-send', syncLink: 'sync-verify', syncPair: 'sync-pair' }[e.target.id];
      var btn = act && $('[data-action="' + act + '"]');
      if (btn && !btn.disabled) { e.preventDefault(); btn.click(); }
    });

    window.addEventListener('pagehide', flushTyping);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flushTyping();
      if (document.visibilityState === 'visible') {
        fireDueReminders();
        render();
        if (timerState().running) runTicker();
        if (document.body.classList.contains('focus-on')) requestWakeLock();
        applyUpdate();
        checkForUpdate();
        /* Keep the server's fortnight of reminders topped up. */
        if (Date.now() - pushAt > 6 * 3600e3) syncPush();
      }
    });

    /* The app open twice (a browser tab and the installed app, say): each holds
       its own copy of the data, and whichever saved last used to overwrite the
       other's work. A save made in one is now picked up by the other. */
    window.addEventListener('storage', function (e) {
      if (e.key === STORAGE_KEY && e.newValue) adoptState(load());
    });

    if (navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', function (e) {
        if (e.data && e.data.type === 'go') go(e.data.view);
      });
    }
  }

  /* ------------------------------------------------------------------ *
   * Start
   * ------------------------------------------------------------------ */

  function init() {
    applyTheme();
    if (darkQuery && darkQuery.addEventListener) {
      darkQuery.addEventListener('change', function () { applyTheme(); renderHeader(); });
    }
    wire();
    go((location.hash || '#today').slice(1));
    if (timerState().running) runTicker(); else paintTimer();

    /* Ask the browser not to evict this origin's storage when space runs low.
       Installed apps usually get it without asking; a tab may not. */
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(function () {});
    }

    var ver = $('#appVersion');
    if (ver && appVersion()) ver.textContent = 'App version ' + appVersion() + '.';
    watchForUpdates();
    initServiceWorker().then(rebuildReminders);
    startSync();

    /* Foreground safety net: check reminders every half minute. The page does it
       alone — asking the worker to check the same queue as well only risked the
       same reminder firing twice. The worker still covers the app being closed. */
    setInterval(fireDueReminders, 30000);

    /* Keep the header and the now/next bar honest as periods tick over. */
    setInterval(function () {
      if (document.visibilityState !== 'visible') return;
      renderHeader();
      renderNowBar();
      if (ui.view === 'today') renderTodayClasses();
      if (ui.view === 'plan' && ui.planTab === 'timetable') renderTimetable();
    }, 30000);

    var lastDay = ymd(new Date());
    setInterval(function () {
      var d = ymd(new Date());
      if (d !== lastDay) { lastDay = d; rebuildReminders(); render(); }
    }, 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
