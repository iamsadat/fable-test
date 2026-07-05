/**
 * WakeUp! — Alarm Engine
 * -----------------------------------------------------------------------
 * Pure scheduling logic. Depends only on window.Store. Runs a 1-second
 * tick loop that decides when alarms should ring, manages snooze and
 * wake-up-check state, and reports back through callbacks. Never touches
 * the DOM and never plays audio itself — the app layer owns UI/sound.
 * -----------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var TICK_MS = 1000;
  var MISSED_TOLERANCE_MS = 180 * 1000; // 180s: how "late" a trigger may be and still ring
  var WUC_DEADLINE_MS = 60 * 1000;      // 60s window to confirm a wake-up check
  var PENDING_WUC_KEY = 'pendingWuc';

  var callbacks = { onRing: null, onWakeUpCheckDue: null, onTick: null };

  var state = {
    intervalId: null,
    ringing: null,   // { alarm, startedAt, isWakeUpCheckFollowup }
    queue: []        // [{ alarmId, isWakeUpCheckFollowup }]
  };

  // ---------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function safeCall(fn, args) {
    if (typeof fn !== 'function') return;
    try {
      fn.apply(null, args || []);
    } catch (e) {
      /* callbacks are app-layer code; never let them kill the tick loop */
    }
  }

  function maybeNotify(alarm) {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        /* eslint-disable no-new */
        new Notification(alarm.label || 'Alarm', { body: alarm.time });
      }
    } catch (e) {
      /* notifications are best-effort only */
    }
  }

  // ---------------------------------------------------------------------
  // Pending wake-up-check persistence (survives reload)
  // shape: { alarmId, dueAt, deadlineAt, status: 'waiting-due'|'awaiting-confirm' }
  // ---------------------------------------------------------------------

  function getPendingWuc() {
    if (!global.Store || typeof global.Store.getRaw !== 'function') return null;
    var raw = global.Store.getRaw(PENDING_WUC_KEY);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
      return null;
    } catch (e) {
      return null;
    }
  }

  function savePendingWuc(obj) {
    if (!global.Store || typeof global.Store.setRaw !== 'function') return;
    try {
      global.Store.setRaw(PENDING_WUC_KEY, JSON.stringify(obj));
    } catch (e) {
      /* ignore */
    }
  }

  function clearPendingWuc() {
    if (!global.Store || typeof global.Store.setRaw !== 'function') return;
    try {
      global.Store.setRaw(PENDING_WUC_KEY, '');
    } catch (e) {
      /* ignore */
    }
  }

  // ---------------------------------------------------------------------
  // Scheduling math
  // ---------------------------------------------------------------------

  // Returns the epoch ms for the *next* time this alarm should ring,
  // or null if it has nothing scheduled (disabled, bad data, etc).
  function computeNext(alarm, fromDate) {
    if (!alarm) return null;
    var from = fromDate instanceof Date ? fromDate : new Date();
    if (!alarm.enabled) return null;

    if (typeof alarm.snoozedUntil === 'number' && alarm.snoozedUntil > from.getTime()) {
      return new Date(alarm.snoozedUntil);
    }

    var parts = (alarm.time || '07:00').split(':');
    var h = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return null;

    var repeatDays = Array.isArray(alarm.repeatDays) ? alarm.repeatDays : [];

    if (repeatDays.length === 0) {
      // one-shot: today at HH:MM if still ahead, else tomorrow
      var t = new Date(from);
      t.setHours(h, m, 0, 0);
      if (t.getTime() <= from.getTime()) {
        t.setDate(t.getDate() + 1);
      }
      return t;
    }

    // repeating: soonest matching weekday, strictly after `from`
    for (var i = 0; i < 8; i++) {
      var cand = new Date(from);
      cand.setDate(cand.getDate() + i);
      cand.setHours(h, m, 0, 0);
      if (repeatDays.indexOf(cand.getDay()) !== -1 && cand.getTime() > from.getTime()) {
        return cand;
      }
    }
    return null;
  }

  function nextAlarmInfo() {
    if (!global.Store) return null;
    var alarms = global.Store.getAlarms().filter(function (a) { return a.enabled; });
    var now = new Date();
    var best = null;
    var bestWhen = null;
    alarms.forEach(function (a) {
      var when = computeNext(a, now);
      if (when && (!bestWhen || when.getTime() < bestWhen.getTime())) {
        best = a;
        bestWhen = when;
      }
    });
    if (!best) return null;
    return { alarm: best, when: bestWhen };
  }

  function formatCountdown(date) {
    var target = date instanceof Date ? date.getTime() : Number(date);
    var diffMs = target - Date.now();
    if (isNaN(diffMs) || diffMs < 0) diffMs = 0;
    var totalSec = Math.round(diffMs / 1000);
    var h = Math.floor(totalSec / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    if (h > 0) return 'Rings in ' + h + 'h ' + m + 'm';
    if (m > 0) return 'Rings in ' + m + 'm';
    return 'Rings in ' + s + 's';
  }

  // Determine the scheduled trigger instant "for right now" — i.e. the
  // occurrence that is either already due or due today — used by the
  // tick loop to decide whether an alarm should ring. Independent from
  // computeNext(), which always looks *forward*.
  function getDueTrigger(alarm, now) {
    if (!alarm || !alarm.enabled) return null;

    if (typeof alarm.snoozedUntil === 'number' && alarm.snoozedUntil !== null) {
      return alarm.snoozedUntil;
    }

    var parts = (alarm.time || '07:00').split(':');
    var h = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    if (isNaN(h) || isNaN(m)) return null;

    var t = new Date(now);
    t.setHours(h, m, 0, 0);

    var repeatDays = Array.isArray(alarm.repeatDays) ? alarm.repeatDays : [];
    if (repeatDays.length > 0 && repeatDays.indexOf(t.getDay()) === -1) {
      return null; // not scheduled today
    }
    return t.getTime();
  }

  // ---------------------------------------------------------------------
  // Ring / queue lifecycle
  // ---------------------------------------------------------------------

  function queueHas(alarmId) {
    return state.queue.some(function (q) { return q.alarmId === alarmId; });
  }

  function fireAlarm(alarm, triggerTime, opts) {
    var isFollowup = !!(opts && opts.isWakeUpCheckFollowup);
    alarm.lastFired = triggerTime;
    alarm.snoozedUntil = null;
    global.Store.upsertAlarm(alarm);
    global.Store.addHistory({
      ts: Date.now(),
      alarmId: alarm.id,
      label: alarm.label,
      event: 'ring'
    });

    state.ringing = {
      alarm: alarm,
      startedAt: Date.now(),
      isWakeUpCheckFollowup: isFollowup
    };

    maybeNotify(alarm);
    safeCall(callbacks.onRing, [alarm, { isWakeUpCheckFollowup: isFollowup }]);
  }

  function popQueueAndRing(now) {
    while (state.queue.length) {
      var item = state.queue.shift();
      var alarm = global.Store.getAlarm(item.alarmId);
      if (!alarm) continue;
      if (!item.isWakeUpCheckFollowup && !alarm.enabled) continue;
      fireAlarm(alarm, now, { isWakeUpCheckFollowup: item.isWakeUpCheckFollowup });
      return;
    }
  }

  function checkAlarms(now) {
    var alarms = global.Store.getAlarms();
    for (var i = 0; i < alarms.length; i++) {
      var alarm = alarms[i];
      var t = getDueTrigger(alarm, now);
      if (t === null) continue;
      if (now < t) continue; // not due yet

      // already handled this exact scheduled slot
      if (typeof alarm.lastFired === 'number' && alarm.lastFired >= t && alarm.lastFired < t + 60000) {
        continue;
      }

      var lateBy = now - t;
      if (lateBy > MISSED_TOLERANCE_MS) {
        global.Store.addHistory({
          ts: now,
          alarmId: alarm.id,
          label: alarm.label,
          event: 'missed'
        });
        alarm.lastFired = t;
        alarm.snoozedUntil = null;
        global.Store.upsertAlarm(alarm);
        continue;
      }

      // due now
      if (state.ringing) {
        if (!queueHas(alarm.id)) state.queue.push({ alarmId: alarm.id, isWakeUpCheckFollowup: false });
        continue;
      }
      fireAlarm(alarm, t, { isWakeUpCheckFollowup: false });
      // only start one ring per tick; remaining due alarms will be
      // caught by the queue check above on the very next tick since
      // state.ringing is now set.
      return;
    }
  }

  // ---------------------------------------------------------------------
  // Wake-up check
  // ---------------------------------------------------------------------

  function processWakeUpCheck(now) {
    var pending = getPendingWuc();
    if (!pending || !pending.alarmId) return;

    // Prefer the live record (may have been edited since), but fall back to
    // the snapshot taken at dismiss time — this matters for quick/one-shot
    // alarms, which get deleted from the store the moment they're dismissed.
    var alarm = global.Store.getAlarm(pending.alarmId) || pending.alarmSnapshot || null;
    if (!alarm) {
      clearPendingWuc();
      return;
    }

    if (pending.status === 'awaiting-confirm') {
      if (typeof pending.deadlineAt === 'number' && now >= pending.deadlineAt) {
        global.Store.addHistory({
          ts: now,
          alarmId: alarm.id,
          label: alarm.label,
          event: 'wuc-fail'
        });
        clearPendingWuc();
        if (state.ringing) {
          if (!queueHas(alarm.id)) state.queue.push({ alarmId: alarm.id, isWakeUpCheckFollowup: true });
        } else {
          fireAlarm(alarm, now, { isWakeUpCheckFollowup: true });
        }
      }
      return;
    }

    // status === 'waiting-due' (or unset/legacy)
    if (typeof pending.dueAt === 'number' && now >= pending.dueAt) {
      pending.status = 'awaiting-confirm';
      pending.deadlineAt = now + WUC_DEADLINE_MS;
      savePendingWuc(pending);
      safeCall(callbacks.onWakeUpCheckDue, [alarm]);
    }
  }

  function confirmWakeUpCheck() {
    var pending = getPendingWuc();
    if (!pending || pending.status !== 'awaiting-confirm') return false;
    var alarm = global.Store.getAlarm(pending.alarmId) || pending.alarmSnapshot || null;
    clearPendingWuc();
    global.Store.addHistory({
      ts: Date.now(),
      alarmId: pending.alarmId,
      label: alarm ? alarm.label : '',
      event: 'wuc-pass'
    });
    return true;
  }

  // ---------------------------------------------------------------------
  // Public actions
  // ---------------------------------------------------------------------

  function snooze() {
    if (!state.ringing) return false;
    var ringing = state.ringing;
    var alarm = global.Store.getAlarm(ringing.alarm.id) || ringing.alarm;
    var cfg = alarm.snooze || { enabled: true, intervalMin: 5, maxCount: 3 };

    if (!cfg.enabled || alarm.snoozeCount >= cfg.maxCount) {
      return false;
    }

    var now = Date.now();
    alarm.snoozedUntil = now + cfg.intervalMin * 60000;
    alarm.snoozeCount = (alarm.snoozeCount || 0) + 1;
    global.Store.upsertAlarm(alarm);
    global.Store.addHistory({
      ts: now,
      alarmId: alarm.id,
      label: alarm.label,
      event: 'snooze'
    });

    var remaining = cfg.maxCount - alarm.snoozeCount;
    state.ringing = null;
    return { remaining: remaining };
  }

  function dismiss() {
    if (!state.ringing) return false;
    var ringing = state.ringing;
    var alarm = global.Store.getAlarm(ringing.alarm.id) || ringing.alarm;
    var now = Date.now();
    var durationSec = Math.round((now - ringing.startedAt) / 1000);

    alarm.snoozedUntil = null;
    alarm.snoozeCount = 0;
    alarm.lastFired = now;

    var repeatDays = Array.isArray(alarm.repeatDays) ? alarm.repeatDays : [];
    var deleted = false;
    if (repeatDays.length === 0) {
      if (alarm.isQuick) {
        global.Store.deleteAlarm(alarm.id);
        deleted = true;
      } else {
        alarm.enabled = false;
      }
    }

    if (!deleted) {
      global.Store.upsertAlarm(alarm);
    }

    global.Store.addHistory({
      ts: now,
      alarmId: alarm.id,
      label: alarm.label,
      event: 'dismiss',
      missionType: alarm.mission && alarm.mission.type,
      durationSec: durationSec
    });

    // a dismissed wake-up-check follow-up ring never re-schedules another check
    if (!ringing.isWakeUpCheckFollowup && alarm.wakeUpCheck && alarm.wakeUpCheck.enabled) {
      savePendingWuc({
        alarmId: alarm.id,
        dueAt: now + alarm.wakeUpCheck.delayMin * 60000,
        deadlineAt: null,
        status: 'waiting-due',
        // snapshot so the check still resolves even if the alarm record
        // itself gets deleted right away (e.g. a dismissed quick alarm)
        alarmSnapshot: alarm
      });
    }

    state.ringing = null;
    return true;
  }

  function getRinging() {
    if (!state.ringing) return null;
    return global.Store.getAlarm(state.ringing.alarm.id) || state.ringing.alarm;
  }

  function setQuickAlarm(minutes) {
    var mins = Number(minutes);
    if (isNaN(mins) || mins <= 0) mins = 1;

    var triggerMs = Date.now() + Math.round(mins * 60000);
    var target = new Date(triggerMs);

    var alarm = global.Store.newAlarm();
    alarm.time = pad2(target.getHours()) + ':' + pad2(target.getMinutes());
    alarm.label = 'Quick alarm';
    alarm.enabled = true;
    alarm.repeatDays = [];
    alarm.isQuick = true;
    alarm.mission = { type: 'none', difficulty: 1, rounds: 1 };
    // sub-minute precision: exact epoch trigger, engine treats snoozedUntil
    // as the authoritative "due at" instant when present.
    alarm.snoozedUntil = triggerMs;

    global.Store.upsertAlarm(alarm);
    return alarm;
  }

  // ---------------------------------------------------------------------
  // Tick loop
  // ---------------------------------------------------------------------

  function tick() {
    var now = Date.now();

    try {
      processWakeUpCheck(now);
    } catch (e) {
      /* keep the loop alive no matter what */
    }

    try {
      if (!state.ringing) {
        if (state.queue.length) {
          popQueueAndRing(now);
        } else {
          checkAlarms(now);
        }
      }
    } catch (e) {
      /* keep the loop alive no matter what */
    }

    safeCall(callbacks.onTick);
  }

  function init(cb) {
    callbacks = {
      onRing: cb && cb.onRing,
      onWakeUpCheckDue: cb && cb.onWakeUpCheckDue,
      onTick: cb && cb.onTick
    };
    if (state.intervalId) {
      clearInterval(state.intervalId);
    }
    state.intervalId = setInterval(tick, TICK_MS);
    return true;
  }

  function stop() {
    if (state.intervalId) {
      clearInterval(state.intervalId);
      state.intervalId = null;
    }
  }

  // ---------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------

  global.AlarmEngine = {
    init: init,
    stop: stop,
    computeNext: computeNext,
    nextAlarmInfo: nextAlarmInfo,
    formatCountdown: formatCountdown,
    getRinging: getRinging,
    snooze: snooze,
    dismiss: dismiss,
    confirmWakeUpCheck: confirmWakeUpCheck,
    setQuickAlarm: setQuickAlarm
  };
})(window);
