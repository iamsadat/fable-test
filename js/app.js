/* WakeUp! — main controller. Glues Store, AlarmEngine, Missions, Sounds, Briefing to the DOM. */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  let editingAlarm = null;        // alarm object currently in the editor
  let activeMission = null;       // handle returned by Missions.start on the ring screen
  let previewMission = null;      // handle for the preview overlay
  let ringGuardArmed = false;
  let wakeLock = null;
  let wucTimer = null;
  let sleepStopTimer = null;
  let lastBedtimeReminderDay = null;

  /* ---------- helpers ---------- */

  function toast(msg, ms = 2500) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.classList.add('hidden'), 300);
    }, ms);
  }

  function fmtTime(hhmm, withDate) {
    const use24 = Store.getSettings().use24h;
    const [h, m] = hhmm.split(':').map(Number);
    if (use24) return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + String(m).padStart(2, '0') + ' ' + ampm;
  }

  function fmtClock(date) {
    const use24 = Store.getSettings().use24h;
    let h = date.getHours();
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    if (use24) return String(h).padStart(2, '0') + ':' + m + ':' + s;
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 === 0 ? 12 : h % 12;
    return h + ':' + m + ':' + s + ' ' + ampm;
  }

  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function repeatText(days) {
    if (!days || days.length === 0) return 'Once';
    if (days.length === 7) return 'Every day';
    const wk = [1, 2, 3, 4, 5];
    if (days.length === 5 && wk.every((d) => days.includes(d))) return 'Weekdays';
    if (days.length === 2 && days.includes(0) && days.includes(6)) return 'Weekends';
    return days.slice().sort((a, b) => a - b).map((d) => DAY_NAMES[d]).join(' ');
  }

  function missionInfo(type) {
    return Missions.list().find((m) => m.type === type) || Missions.list()[0];
  }

  /* ---------- tabs ---------- */

  function initTabs() {
    $$('#tabbar .tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        $$('#tabbar .tab').forEach((b) => b.classList.toggle('active', b === btn));
        const tab = btn.dataset.tab;
        $$('.panel').forEach((p) => p.classList.toggle('active', p.id === 'panel-' + tab));
        $('#header-title').textContent = btn.dataset.title;
        const showAdd = tab === 'alarms';
        $('#btn-add-alarm').style.visibility = showAdd ? 'visible' : 'hidden';
        $('#btn-quick-alarm').style.visibility = showAdd ? 'visible' : 'hidden';
        if (tab === 'briefing') Briefing.render($('#briefing-container'));
        if (tab === 'history') renderHistory();
      });
    });
  }

  /* ---------- alarm list ---------- */

  function renderAlarms() {
    const list = $('#alarm-list');
    const alarms = Store.getAlarms().slice().sort((a, b) => a.time.localeCompare(b.time));
    list.innerHTML = '';
    $('#alarm-empty').classList.toggle('hidden', alarms.length > 0);

    alarms.forEach((alarm) => {
      const li = document.createElement('li');
      li.className = 'alarm-item' + (alarm.enabled ? '' : ' disabled');

      const left = document.createElement('div');
      left.className = 'alarm-info';
      const time = document.createElement('div');
      time.className = 'alarm-time';
      time.textContent = fmtTime(alarm.time);
      const meta = document.createElement('div');
      meta.className = 'alarm-meta';
      const mi = missionInfo(alarm.mission.type);
      meta.textContent = (alarm.label || 'Alarm') + ' · ' + repeatText(alarm.repeatDays);
      const badge = document.createElement('span');
      badge.className = 'alarm-mission-badge';
      badge.textContent = mi.icon + ' ' + mi.name;
      if (alarm.snoozedUntil && alarm.snoozedUntil > Date.now()) {
        badge.textContent += ' · 😴 snoozed';
      }
      left.appendChild(time);
      left.appendChild(meta);
      left.appendChild(badge);
      left.addEventListener('click', () => openEditor(alarm));

      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.className = 'switch';
      toggle.checked = alarm.enabled;
      toggle.addEventListener('change', () => {
        alarm.enabled = toggle.checked;
        alarm.snoozedUntil = null;
        alarm.snoozeCount = 0;
        Store.upsertAlarm(alarm);
        renderAlarms();
        renderNextBanner();
      });

      li.appendChild(left);
      li.appendChild(toggle);
      list.appendChild(li);
    });
    renderNextBanner();
  }

  function renderNextBanner() {
    const banner = $('#next-alarm-banner');
    const info = AlarmEngine.nextAlarmInfo();
    if (!info) {
      banner.classList.add('hidden');
      return;
    }
    banner.classList.remove('hidden');
    banner.textContent = '⏰ ' + AlarmEngine.formatCountdown(info.when) +
      ' — ' + (info.alarm.label || 'Alarm') + ' at ' + fmtTime(info.alarm.time);
  }

  /* ---------- editor ---------- */

  function openEditor(alarm) {
    editingAlarm = alarm ? JSON.parse(JSON.stringify(alarm)) : Store.newAlarm();
    const isNew = !alarm;
    $('#editor-title').textContent = isNew ? 'Add alarm' : 'Edit alarm';
    $('#editor-delete').classList.toggle('hidden', isNew);

    $('#editor-time').value = editingAlarm.time;
    $('#editor-label').value = editingAlarm.label || '';
    $$('#editor-days button').forEach((b) => {
      b.classList.toggle('on', editingAlarm.repeatDays.includes(Number(b.dataset.day)));
    });
    renderMissionPicker();
    $('#editor-difficulty').value = String(editingAlarm.mission.difficulty);
    $('#editor-rounds').value = String(editingAlarm.mission.rounds);
    $('#editor-sound').value = editingAlarm.sound;
    $('#editor-volume').value = String(editingAlarm.volume);
    $('#editor-gradual').checked = editingAlarm.gradualVolume;
    $('#editor-vibrate').checked = editingAlarm.vibrate;
    $('#editor-snooze-enabled').checked = editingAlarm.snooze.enabled;
    $('#editor-snooze-interval').value = String(editingAlarm.snooze.intervalMin);
    $('#editor-snooze-max').value = String(editingAlarm.snooze.maxCount);
    $('#editor-wuc-enabled').checked = editingAlarm.wakeUpCheck.enabled;
    $('#editor-wuc-delay').value = String(editingAlarm.wakeUpCheck.delayMin);

    $('#editor-overlay').classList.remove('hidden');
  }

  function renderMissionPicker() {
    const wrap = $('#editor-missions');
    wrap.innerHTML = '';
    Missions.list().forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mission-opt' + (editingAlarm.mission.type === m.type ? ' selected' : '');
      btn.innerHTML = '<span class="mission-icon">' + m.icon + '</span><span>' + m.name + '</span>';
      btn.title = m.desc;
      btn.addEventListener('click', () => {
        editingAlarm.mission.type = m.type;
        renderMissionPicker();
        if (Missions.needsSetup(m.type)) {
          openPreview(true); // setup mode
        }
      });
      wrap.appendChild(btn);
    });
  }

  function closeEditor() {
    $('#editor-overlay').classList.add('hidden');
    Sounds.stopAlarm();
    editingAlarm = null;
  }

  function saveEditor() {
    const a = editingAlarm;
    a.time = $('#editor-time').value || '07:00';
    a.label = $('#editor-label').value.trim();
    a.repeatDays = $$('#editor-days button.on').map((b) => Number(b.dataset.day));
    a.mission.difficulty = Number($('#editor-difficulty').value);
    a.mission.rounds = Number($('#editor-rounds').value);
    a.sound = $('#editor-sound').value;
    a.volume = Number($('#editor-volume').value);
    a.gradualVolume = $('#editor-gradual').checked;
    a.vibrate = $('#editor-vibrate').checked;
    a.snooze.enabled = $('#editor-snooze-enabled').checked;
    a.snooze.intervalMin = Number($('#editor-snooze-interval').value);
    a.snooze.maxCount = Number($('#editor-snooze-max').value);
    a.wakeUpCheck.enabled = $('#editor-wuc-enabled').checked;
    a.wakeUpCheck.delayMin = Number($('#editor-wuc-delay').value);
    a.enabled = true;
    a.snoozedUntil = null;
    a.snoozeCount = 0;
    Store.upsertAlarm(a);
    closeEditor();
    renderAlarms();
    const next = AlarmEngine.computeNext(a, new Date());
    if (next) toast(AlarmEngine.formatCountdown(next));
  }

  function initEditor() {
    $('#btn-add-alarm').addEventListener('click', () => openEditor(null));
    $('#editor-cancel').addEventListener('click', closeEditor);
    $('#editor-save').addEventListener('click', saveEditor);
    $('#editor-delete').addEventListener('click', () => {
      if (editingAlarm && confirm('Delete this alarm?')) {
        Store.deleteAlarm(editingAlarm.id);
        closeEditor();
        renderAlarms();
      }
    });
    $$('#editor-days button').forEach((b) => {
      b.addEventListener('click', () => b.classList.toggle('on'));
    });
    // populate sound options
    const sel = $('#editor-sound');
    Sounds.alarmList().forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name;
      sel.appendChild(opt);
    });
    $('#editor-sound-preview').addEventListener('click', () => {
      Sounds.previewAlarm($('#editor-sound').value, Number($('#editor-volume').value));
    });
    $('#editor-mission-preview').addEventListener('click', () => openPreview(false));
  }

  /* ---------- mission preview / setup overlay ---------- */

  function openPreview(setupMode) {
    const container = $('#preview-container');
    container.innerHTML = '';
    $('#preview-overlay').classList.remove('hidden');
    const cfg = editingAlarm ? editingAlarm.mission : { type: 'math', difficulty: 2, rounds: 1 };
    if (setupMode) {
      previewMission = Missions.setup(container, cfg.type, () => {
        toast('Mission set up ✓');
        closePreview();
      });
    } else if (cfg.type === 'none') {
      container.innerHTML = '<p class="m-status">No mission — the alarm dismisses with one tap.</p>';
    } else {
      previewMission = Missions.start(container, cfg, {
        preview: true,
        onProgress: () => {},
        onComplete: () => {
          container.innerHTML = '<p class="m-status">✅ Mission complete! You would be awake now.</p>';
        },
      });
    }
  }

  function closePreview() {
    if (previewMission && previewMission.destroy) previewMission.destroy();
    previewMission = null;
    $('#preview-overlay').classList.add('hidden');
    $('#preview-container').innerHTML = '';
  }

  /* ---------- quick alarm ---------- */

  function initQuickAlarm() {
    $('#btn-quick-alarm').addEventListener('click', () => $('#quick-overlay').classList.remove('hidden'));
    $('#quick-cancel').addEventListener('click', () => $('#quick-overlay').classList.add('hidden'));
    $$('#quick-presets button').forEach((b) => {
      b.addEventListener('click', () => {
        const min = Number(b.dataset.min);
        AlarmEngine.setQuickAlarm(min);
        $('#quick-overlay').classList.add('hidden');
        renderAlarms();
        toast('⚡ Quick alarm in ' + (min >= 60 ? min / 60 + 'h' : min + ' min'));
      });
    });
  }

  /* ---------- ring screen ---------- */

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) { /* not critical */ }
  }

  function releaseWakeLock() {
    try { if (wakeLock) wakeLock.release(); } catch (e) {}
    wakeLock = null;
  }

  function armRingGuard() {
    if (ringGuardArmed || !Store.getSettings().preventClose) return;
    window.addEventListener('beforeunload', ringGuardHandler);
    ringGuardArmed = true;
  }
  function disarmRingGuard() {
    window.removeEventListener('beforeunload', ringGuardHandler);
    ringGuardArmed = false;
  }
  function ringGuardHandler(e) {
    e.preventDefault();
    e.returnValue = 'Alarm is ringing!';
    return e.returnValue;
  }

  function onRing(alarm, opts) {
    opts = opts || {};
    $('#wuc-screen').classList.add('hidden');
    clearInterval(wucTimer);

    const screen = $('#ring-screen');
    screen.classList.remove('hidden');
    $('#ring-label').textContent = (opts.isWakeUpCheckFollowup ? '⚠️ Wake-Up Check failed — ' : '') +
      (alarm.label || 'Alarm');
    $('#ring-mission-container').innerHTML = '';
    $('#ring-actions').classList.remove('hidden');

    const mi = missionInfo(alarm.mission.type);
    $('#ring-hint').textContent = alarm.mission.type === 'none'
      ? 'Tap dismiss to stop.'
      : mi.icon + ' ' + mi.name + ' mission required to dismiss.';

    // snooze availability
    const canSnooze = alarm.snooze.enabled && alarm.snoozeCount < alarm.snooze.maxCount;
    $('#btn-snooze').classList.toggle('hidden', !canSnooze);
    if (canSnooze && alarm.snooze.maxCount < 99) {
      $('#btn-snooze').textContent = 'Snooze (' + (alarm.snooze.maxCount - alarm.snoozeCount) + ' left)';
    } else {
      $('#btn-snooze').textContent = 'Snooze';
    }

    Sounds.playAlarm(alarm.sound, { volume: alarm.volume, gradual: alarm.gradualVolume });
    if (alarm.vibrate) Sounds.startVibration();
    requestWakeLock();
    armRingGuard();
  }

  function endRingUI() {
    if (activeMission && activeMission.destroy) activeMission.destroy();
    activeMission = null;
    Sounds.stopAlarm();
    Sounds.stopVibration();
    releaseWakeLock();
    disarmRingGuard();
    $('#ring-screen').classList.add('hidden');
    $('#ring-mission-container').innerHTML = '';
    renderAlarms();
  }

  function initRingScreen() {
    $('#btn-snooze').addEventListener('click', () => {
      const res = AlarmEngine.snooze();
      if (res) {
        endRingUI();
        toast('😴 Snoozed');
      } else {
        toast('No snoozes left!');
      }
    });

    $('#btn-dismiss').addEventListener('click', () => {
      const alarm = AlarmEngine.getRinging();
      if (!alarm) { endRingUI(); return; }
      if (alarm.mission.type === 'none') {
        AlarmEngine.dismiss();
        endRingUI();
        toast('Good morning! ☀️');
        return;
      }
      // start the mission; keep snooze available, hide dismiss
      $('#ring-actions').classList.add('hidden');
      const container = $('#ring-mission-container');
      if (activeMission && activeMission.destroy) activeMission.destroy();
      activeMission = Missions.start(container, alarm.mission, {
        onProgress: () => {},
        onComplete: () => {
          AlarmEngine.dismiss();
          endRingUI();
          toast('Mission complete — good morning! ☀️');
        },
      });
    });
  }

  /* ---------- wake-up check ---------- */

  function onWakeUpCheckDue(alarm) {
    const screen = $('#wuc-screen');
    screen.classList.remove('hidden');
    let left = 60;
    $('#wuc-countdown').textContent = left;
    try { Sounds.previewAlarm(alarm.sound, Math.min(alarm.volume, 0.5)); } catch (e) {}
    if (navigator.vibrate) { try { navigator.vibrate([300, 100, 300]); } catch (e) {} }
    clearInterval(wucTimer);
    wucTimer = setInterval(() => {
      left -= 1;
      $('#wuc-countdown').textContent = Math.max(left, 0);
      if (left <= 0) {
        clearInterval(wucTimer);
        screen.classList.add('hidden');
        // engine will fire onRing(alarm, {isWakeUpCheckFollowup:true}) on its own deadline
      }
    }, 1000);
  }

  function initWakeUpCheck() {
    $('#btn-wuc-confirm').addEventListener('click', () => {
      AlarmEngine.confirmWakeUpCheck();
      clearInterval(wucTimer);
      $('#wuc-screen').classList.add('hidden');
      toast('✅ Confirmed awake');
    });
  }

  /* ---------- sleep tab ---------- */

  function renderSleepGrid() {
    const grid = $('#sleep-sounds-grid');
    grid.innerHTML = '';
    const current = Sounds.currentSleep();
    const icons = { white: '📻', pink: '🌸', brown: '🟤', rain: '🌧️', ocean: '🌊', fan: '🌀', crickets: '🦗' };
    Sounds.sleepList().forEach((s) => {
      const tile = document.createElement('button');
      tile.className = 'sleep-tile' + (current === s.id ? ' playing' : '');
      tile.innerHTML = '<span class="sleep-icon">' + (icons[s.id] || '🎵') + '</span><span>' + s.name + '</span>';
      tile.addEventListener('click', () => {
        clearTimeout(sleepStopTimer);
        if (Sounds.currentSleep() === s.id) {
          Sounds.stopSleep();
        } else {
          Sounds.playSleep(s.id);
          const min = Number($('#sleep-timer-select').value);
          if (min > 0) {
            sleepStopTimer = setTimeout(() => { Sounds.stopSleep(); renderSleepGrid(); }, min * 60000);
          }
        }
        renderSleepGrid();
      });
      grid.appendChild(tile);
    });
  }

  function initSleepTab() {
    renderSleepGrid();
    const st = Store.getSettings();
    $('#sleep-timer-select').value = String(st.sleepTimerMin);
    $('#sleep-timer-select').addEventListener('change', (e) => {
      Store.saveSettings({ sleepTimerMin: Number(e.target.value) });
    });
    $('#bedtime-enabled').checked = st.bedtime.enabled;
    $('#bedtime-time').value = st.bedtime.time;
    $('#bedtime-enabled').addEventListener('change', (e) => {
      Store.saveSettings({ bedtime: { enabled: e.target.checked, time: $('#bedtime-time').value } });
    });
    $('#bedtime-time').addEventListener('change', (e) => {
      Store.saveSettings({ bedtime: { enabled: $('#bedtime-enabled').checked, time: e.target.value } });
    });
  }

  function checkBedtimeReminder(now) {
    const st = Store.getSettings();
    if (!st.bedtime.enabled) return;
    const [h, m] = st.bedtime.time.split(':').map(Number);
    const dayKey = now.toDateString();
    if (now.getHours() === h && now.getMinutes() === m && lastBedtimeReminderDay !== dayKey) {
      lastBedtimeReminderDay = dayKey;
      toast('🌙 Bedtime! Time to wind down.', 6000);
      try {
        if (Notification.permission === 'granted') {
          new Notification('WakeUp! 🌙', { body: 'Bedtime! Time to wind down.' });
        }
      } catch (e) {}
    }
  }

  /* ---------- history ---------- */

  const EVENT_META = {
    ring: ['🔔', 'Rang'],
    dismiss: ['✅', 'Dismissed'],
    snooze: ['😴', 'Snoozed'],
    missed: ['❌', 'Missed'],
    'wuc-pass': ['🙌', 'Wake-up check passed'],
    'wuc-fail': ['⚠️', 'Wake-up check failed'],
  };

  function timeAgo(ts) {
    const s = Math.floor((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }

  function renderHistory() {
    const hist = Store.getHistory();
    const stats = $('#history-stats');
    const week = hist.filter((h) => h.event === 'dismiss' && Date.now() - h.ts < 7 * 86400000);
    const snoozes = hist.filter((h) => h.event === 'snooze' && Date.now() - h.ts < 7 * 86400000);
    // streak: consecutive days (ending today or yesterday) with a dismiss
    const days = new Set(hist.filter((h) => h.event === 'dismiss').map((h) => new Date(h.ts).toDateString()));
    let streak = 0;
    const d = new Date();
    if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
    while (days.has(d.toDateString())) { streak++; d.setDate(d.getDate() - 1); }

    stats.innerHTML =
      '<div class="stat"><div class="stat-num">' + week.length + '</div><div class="stat-label">wake-ups (7d)</div></div>' +
      '<div class="stat"><div class="stat-num">' + streak + '</div><div class="stat-label">day streak</div></div>' +
      '<div class="stat"><div class="stat-num">' + snoozes.length + '</div><div class="stat-label">snoozes (7d)</div></div>';

    const list = $('#history-list');
    list.innerHTML = '';
    if (hist.length === 0) {
      list.innerHTML = '<li class="history-item"><span class="muted">Nothing yet — your wake-up log will appear here.</span></li>';
      return;
    }
    hist.slice(0, 50).forEach((h) => {
      const meta = EVENT_META[h.event] || ['•', h.event];
      const li = document.createElement('li');
      li.className = 'history-item';
      li.innerHTML = '<span class="history-icon">' + meta[0] + '</span>' +
        '<span class="history-text">' + meta[1] + ' — ' + (h.label || 'Alarm') +
        (h.durationSec ? ' <span class="muted">(' + h.durationSec + 's)</span>' : '') + '</span>' +
        '<span class="muted">' + timeAgo(h.ts) + '</span>';
      list.appendChild(li);
    });
  }

  /* ---------- settings ---------- */

  function initSettings() {
    const st = Store.getSettings();
    $('#setting-24h').checked = st.use24h;
    $('#setting-prevent-close').checked = st.preventClose;

    $('#setting-24h').addEventListener('change', (e) => {
      Store.saveSettings({ use24h: e.target.checked });
      renderAlarms();
    });
    $('#setting-prevent-close').addEventListener('change', (e) => {
      Store.saveSettings({ preventClose: e.target.checked });
    });

    const notifBtn = $('#btn-notif-perm');
    function refreshNotifBtn() {
      if (!('Notification' in window)) { notifBtn.textContent = 'Unavailable'; notifBtn.disabled = true; return; }
      notifBtn.textContent = Notification.permission === 'granted' ? 'Enabled ✓' : 'Enable';
      notifBtn.disabled = Notification.permission === 'granted';
    }
    refreshNotifBtn();
    notifBtn.addEventListener('click', async () => {
      try { await Notification.requestPermission(); } catch (e) {}
      refreshNotifBtn();
    });

    $('#btn-export').addEventListener('click', () => {
      const blob = new Blob([Store.exportData()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'wakeup-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('Backup exported 📦');
    });
    $('#btn-import').addEventListener('click', () => $('#import-file').click());
    $('#import-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (Store.importData(String(reader.result))) {
          renderAlarms();
          initSleepTab();
          toast('Backup restored ✓');
        } else {
          toast('⚠️ Invalid backup file');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
  }

  /* ---------- tick ---------- */

  function onTick() {
    const now = new Date();
    if (!$('#ring-screen').classList.contains('hidden')) {
      $('#ring-clock').textContent = fmtClock(now);
    }
    if (now.getSeconds() === 0) {
      renderNextBanner();
      checkBedtimeReminder(now);
    }
  }

  /* ---------- boot ---------- */

  function init() {
    initTabs();
    initEditor();
    initQuickAlarm();
    initRingScreen();
    initWakeUpCheck();
    initSleepTab();
    initSettings();
    $('#preview-close').addEventListener('click', closePreview);
    renderAlarms();

    AlarmEngine.init({ onRing, onWakeUpCheckDue, onTick });

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    // re-acquire wake lock if tab becomes visible while ringing
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && AlarmEngine.getRinging()) requestWakeLock();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
