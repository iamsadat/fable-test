/**
 * WakeUp! — Store
 * -----------------------------------------------------------------------
 * Single source of truth for all persisted data. Wraps localStorage with
 * a `wakeup.` key prefix, defensive JSON parsing, schema migration/defaults,
 * and import/export helpers.
 *
 * No external libraries. No network calls. Everything stays on-device.
 * -----------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var PREFIX = 'wakeup.';

  var KEY_ALARMS = 'alarms';
  var KEY_SETTINGS = 'settings';
  var KEY_HISTORY = 'history';

  var HISTORY_CAP = 500;

  // ---------------------------------------------------------------------
  // Low-level, defensive localStorage helpers
  // ---------------------------------------------------------------------

  function hasLocalStorage() {
    try {
      return typeof window !== 'undefined' && !!window.localStorage;
    } catch (e) {
      return false;
    }
  }

  function rawGet(key) {
    if (!hasLocalStorage()) return null;
    try {
      return window.localStorage.getItem(PREFIX + key);
    } catch (e) {
      return null;
    }
  }

  function rawSet(key, value) {
    if (!hasLocalStorage()) return false;
    try {
      window.localStorage.setItem(PREFIX + key, value);
      return true;
    } catch (e) {
      return false;
    }
  }

  function readJSON(key, fallback) {
    var raw = rawGet(key);
    if (raw === null || raw === undefined || raw === '') return fallback;
    try {
      var parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      return rawSet(key, JSON.stringify(value));
    } catch (e) {
      return false;
    }
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  // Shallow-ish merge used for filling in missing default fields without
  // clobbering nested objects the caller explicitly provided.
  function deepDefaults(target, defaults) {
    if (!isPlainObject(target)) target = {};
    var out = {};
    Object.keys(defaults).forEach(function (k) {
      var dv = defaults[k];
      var tv = target[k];
      if (isPlainObject(dv)) {
        out[k] = deepDefaults(tv, dv);
      } else if (Array.isArray(dv)) {
        out[k] = Array.isArray(tv) ? tv.slice() : dv.slice();
      } else if (tv === undefined || tv === null) {
        out[k] = dv;
      } else {
        out[k] = tv;
      }
    });
    // preserve any extra caller fields not present in defaults
    Object.keys(target || {}).forEach(function (k) {
      if (!(k in out)) out[k] = target[k];
    });
    return out;
  }

  function genId() {
    return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // ---------------------------------------------------------------------
  // Alarm schema
  // ---------------------------------------------------------------------

  function defaultAlarm() {
    return {
      id: genId(),
      time: '07:00',
      label: '',
      enabled: true,
      repeatDays: [],
      sound: 'classic',
      volume: 0.8,
      gradualVolume: true,
      vibrate: true,
      snooze: { enabled: true, intervalMin: 5, maxCount: 3 },
      mission: { type: 'none', difficulty: 2, rounds: 1 },
      wakeUpCheck: { enabled: false, delayMin: 5 },
      snoozedUntil: null,
      snoozeCount: 0,
      lastFired: null,
      isQuick: false,
      createdAt: Date.now()
    };
  }

  function clampVolume(v) {
    var n = parseFloat(v);
    if (isNaN(n)) return 0.8;
    if (n < 0.1) return 0.1;
    if (n > 1) return 1;
    return n;
  }

  function normalizeAlarm(raw) {
    var defaults = defaultAlarm();
    if (!isPlainObject(raw)) raw = {};

    var out = deepDefaults(raw, defaults);

    // id must always exist and be a string
    if (typeof out.id !== 'string' || !out.id) out.id = genId();

    // time must be "HH:MM"
    if (typeof out.time !== 'string' || !/^\d{1,2}:\d{2}$/.test(out.time)) {
      out.time = defaults.time;
    }

    out.label = typeof out.label === 'string' ? out.label : '';
    out.enabled = !!out.enabled;

    out.repeatDays = Array.isArray(out.repeatDays)
      ? out.repeatDays.filter(function (d) {
          return typeof d === 'number' && d >= 0 && d <= 6;
        })
      : [];

    out.sound = typeof out.sound === 'string' && out.sound ? out.sound : 'classic';
    out.volume = clampVolume(out.volume);
    out.gradualVolume = out.gradualVolume === undefined ? true : !!out.gradualVolume;
    out.vibrate = out.vibrate === undefined ? true : !!out.vibrate;

    out.snooze = isPlainObject(out.snooze) ? out.snooze : {};
    out.snooze = {
      enabled: out.snooze.enabled === undefined ? true : !!out.snooze.enabled,
      intervalMin: typeof out.snooze.intervalMin === 'number' && out.snooze.intervalMin > 0
        ? out.snooze.intervalMin
        : 5,
      maxCount: typeof out.snooze.maxCount === 'number' && out.snooze.maxCount >= 0
        ? out.snooze.maxCount
        : 3
    };

    out.mission = isPlainObject(out.mission) ? out.mission : {};
    var validMissionTypes = ['none', 'math', 'memory', 'typing', 'shake', 'steps', 'squats', 'qr', 'photo'];
    out.mission = {
      type: validMissionTypes.indexOf(out.mission.type) !== -1 ? out.mission.type : 'none',
      difficulty: [1, 2, 3].indexOf(out.mission.difficulty) !== -1 ? out.mission.difficulty : 2,
      rounds: typeof out.mission.rounds === 'number' && out.mission.rounds > 0 ? out.mission.rounds : 1
    };

    out.wakeUpCheck = isPlainObject(out.wakeUpCheck) ? out.wakeUpCheck : {};
    out.wakeUpCheck = {
      enabled: !!out.wakeUpCheck.enabled,
      delayMin: typeof out.wakeUpCheck.delayMin === 'number' && out.wakeUpCheck.delayMin > 0
        ? out.wakeUpCheck.delayMin
        : 5
    };

    out.snoozedUntil = typeof out.snoozedUntil === 'number' ? out.snoozedUntil : null;
    out.snoozeCount = typeof out.snoozeCount === 'number' && out.snoozeCount >= 0 ? out.snoozeCount : 0;
    out.lastFired = typeof out.lastFired === 'number' ? out.lastFired : null;
    out.isQuick = !!out.isQuick;
    out.createdAt = typeof out.createdAt === 'number' ? out.createdAt : Date.now();

    return out;
  }

  function getAlarms() {
    var arr = readJSON(KEY_ALARMS, []);
    if (!Array.isArray(arr)) arr = [];
    var normalized = arr.map(normalizeAlarm);
    // if migration changed anything shape-wise, persist the cleaned version
    writeJSON(KEY_ALARMS, normalized);
    return normalized;
  }

  function saveAlarms(alarms) {
    if (!Array.isArray(alarms)) return false;
    var normalized = alarms.map(normalizeAlarm);
    return writeJSON(KEY_ALARMS, normalized);
  }

  function upsertAlarm(alarm) {
    if (!isPlainObject(alarm)) return false;
    var norm = normalizeAlarm(alarm);
    var all = getAlarms();
    var idx = -1;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === norm.id) { idx = i; break; }
    }
    if (idx === -1) {
      all.push(norm);
    } else {
      all[idx] = norm;
    }
    return saveAlarms(all);
  }

  function deleteAlarm(id) {
    var all = getAlarms();
    var filtered = all.filter(function (a) { return a.id !== id; });
    return saveAlarms(filtered);
  }

  function getAlarm(id) {
    if (!id) return null;
    var all = getAlarms();
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === id) return all[i];
    }
    return null;
  }

  function newAlarm() {
    return defaultAlarm();
  }

  // ---------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------

  function defaultSettings() {
    return {
      use24h: true,
      preventClose: true,
      bedtime: { enabled: false, time: '22:30' },
      sleepTimerMin: 30,
      weatherOptIn: false,
      zodiac: 'aries',
      notified: false
    };
  }

  function getSettings() {
    var raw = readJSON(KEY_SETTINGS, {});
    return deepDefaults(raw, defaultSettings());
  }

  function saveSettings(partial) {
    if (!isPlainObject(partial)) partial = {};
    var current = getSettings();
    var merged = Object.assign({}, current, partial);
    return writeJSON(KEY_SETTINGS, merged);
  }

  // ---------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------

  var VALID_EVENTS = ['ring', 'dismiss', 'snooze', 'missed', 'wuc-pass', 'wuc-fail'];

  function getHistory() {
    var arr = readJSON(KEY_HISTORY, []);
    if (!Array.isArray(arr)) return [];
    return arr;
  }

  function addHistory(entry) {
    if (!isPlainObject(entry)) return false;
    var clean = {
      ts: typeof entry.ts === 'number' ? entry.ts : Date.now(),
      alarmId: entry.alarmId || null,
      label: typeof entry.label === 'string' ? entry.label : '',
      event: VALID_EVENTS.indexOf(entry.event) !== -1 ? entry.event : 'ring'
    };
    if (typeof entry.missionType === 'string') clean.missionType = entry.missionType;
    if (typeof entry.durationSec === 'number') clean.durationSec = entry.durationSec;

    var history = getHistory();
    history.unshift(clean);
    if (history.length > HISTORY_CAP) history.length = HISTORY_CAP;
    writeJSON(KEY_HISTORY, history);
    return true;
  }

  function clearHistory() {
    return writeJSON(KEY_HISTORY, []);
  }

  // ---------------------------------------------------------------------
  // Generic raw access (for other modules, e.g. missions.js photoRef,
  // engine.js pending wake-up-check state)
  // ---------------------------------------------------------------------

  function getRaw(key) {
    return rawGet(key);
  }

  function setRaw(key, stringValue) {
    return rawSet(key, stringValue);
  }

  // ---------------------------------------------------------------------
  // Export / Import
  // ---------------------------------------------------------------------

  function knownKeys() {
    return [KEY_ALARMS, KEY_SETTINGS, KEY_HISTORY];
  }

  function listAllWakeupKeys() {
    var keys = [];
    if (!hasLocalStorage()) return keys;
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (typeof k === 'string' && k.indexOf(PREFIX) === 0) {
          keys.push(k.slice(PREFIX.length));
        }
      }
    } catch (e) {
      /* ignore */
    }
    return keys;
  }

  function exportData() {
    var extras = {};
    try {
      var all = listAllWakeupKeys();
      var known = knownKeys();
      all.forEach(function (suffix) {
        if (known.indexOf(suffix) !== -1) return;
        var val = rawGet(suffix);
        if (val !== null && val !== undefined) extras[suffix] = val;
      });
    } catch (e) {
      /* ignore, extras stays partial */
    }

    var payload = {
      version: 1,
      exportedAt: Date.now(),
      alarms: getAlarms(),
      settings: getSettings(),
      history: getHistory(),
      extras: extras
    };

    try {
      return JSON.stringify(payload, null, 2);
    } catch (e) {
      return '';
    }
  }

  function importData(jsonString) {
    if (typeof jsonString !== 'string' || !jsonString.trim()) return false;
    var parsed;
    try {
      parsed = JSON.parse(jsonString);
    } catch (e) {
      return false;
    }
    if (!isPlainObject(parsed)) return false;

    // Validate minimal expected shape; be lenient about missing pieces.
    var alarms = Array.isArray(parsed.alarms) ? parsed.alarms : [];
    var settings = isPlainObject(parsed.settings) ? parsed.settings : {};
    var history = Array.isArray(parsed.history) ? parsed.history : [];
    var extras = isPlainObject(parsed.extras) ? parsed.extras : {};

    try {
      saveAlarms(alarms);
      writeJSON(KEY_SETTINGS, deepDefaults(settings, defaultSettings()));
      writeJSON(KEY_HISTORY, history.slice(0, HISTORY_CAP));

      Object.keys(extras).forEach(function (suffix) {
        var val = extras[suffix];
        if (typeof val === 'string') {
          rawSet(suffix, val);
        }
      });
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------

  global.Store = {
    newAlarm: newAlarm,
    getAlarms: getAlarms,
    saveAlarms: saveAlarms,
    upsertAlarm: upsertAlarm,
    deleteAlarm: deleteAlarm,
    getAlarm: getAlarm,

    getSettings: getSettings,
    saveSettings: saveSettings,

    getHistory: getHistory,
    addHistory: addHistory,
    clearHistory: clearHistory,

    exportData: exportData,
    importData: importData,

    getRaw: getRaw,
    setRaw: setRaw
  };
})(window);
