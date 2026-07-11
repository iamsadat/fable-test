# ⏰ WakeUp! — Mission Alarm Clock

A fully functional, **privacy-first Alarmy-style alarm clock**, built as an installable Progressive Web App with zero dependencies, zero build step, and **zero data collection**.

> No accounts. No analytics. No trackers. No servers. Everything lives in your browser's local storage.

## ✨ Features

### Alarms
- Unlimited alarms with repeat days (once / weekdays / weekends / custom) and labels
- Per-alarm sound, volume, **gradually increasing volume**, vibration
- Configurable snooze: interval, max count, or disabled entirely
- **Quick alarm** (power-nap timer): one tap for 1 min – 90 min
- Next-alarm countdown banner, sound & mission preview before saving
- Ring guard (blocks closing the tab while ringing) + screen wake lock

### 🧗 Dismiss Missions
| Mission | How it works |
|---|---|
| 🧮 Math | Solve equations on a keypad — 3 difficulty levels, multiple rounds |
| 🧠 Memory | Memorize and repeat a lit-tile pattern on a grid |
| ⌨️ Typing | Retype a wake-up phrase exactly |
| 📳 Shake | Shake your phone N times (device motion; tap fallback) |
| 🚶 Steps | Walk N steps detected via motion sensors |
| 🏋️ Squats | Squats detected via vertical motion cycles |
| 📷 QR / Barcode | Scan any code with your camera |
| 🖼️ Photo | Register a photo of a spot, re-shoot it to dismiss |

All sensor missions degrade gracefully to tap/type fallbacks when hardware isn't available.

### Beyond alarms
- **Wake-Up Check** — confirm you're awake N minutes after dismissing, or the alarm rings again
- **Sleep sounds** — 7 Web-Audio-synthesized loops (white/pink/brown noise, rain, ocean, fan, crickets) + sleep timer + bedtime reminder
- **Morning briefing** — wake stats & streak, opt-in weather (Open-Meteo, no API key), locally generated horoscope, quote of the day
- **History** — full wake-up log with streaks and time-to-dismiss
- **Backup** — export/import all state as a local JSON file instead of cloud sync

## 🚀 Quick start

```bash
git clone https://github.com/iamsadat/fable-test.git
cd fable-test
python3 -m http.server 8080     # or: npx serve
```

Open http://localhost:8080. No install, no build — it's plain HTML/CSS/JS.

> **Secure context matters:** camera (QR/photo missions), motion sensors, notifications, and the service worker require HTTPS (or `localhost`). On a phone, use the deployed HTTPS URL, not a LAN IP over plain HTTP.

## 📦 Deployment

The site is fully static — any static host works.

### GitHub Pages (wired up)
`.github/workflows/deploy.yml` deploys the repo root to GitHub Pages on every push to `main` (or manually via **Actions → Deploy to GitHub Pages → Run workflow**). The workflow auto-enables Pages; after the first run the app is live at:

```
https://iamsadat.github.io/fable-test/
```

All asset paths, the service worker, and the manifest (`start_url: "."`, `scope: "."`) are relative, so the app works from any subpath.

### Anywhere else
Upload the repo contents as-is (Netlify, Vercel, Cloudflare Pages, S3, nginx…). No build command, output directory = repo root. The only external request the app ever makes is the opt-in weather fetch to `api.open-meteo.com`.

## 🏗️ Architecture

```
index.html              app shell: all screens, sheets, overlays (defines every DOM id)
css/style.css           dark theme, mobile-first, max-width 480px "phone frame" on desktop
js/store.js             persistence layer (localStorage)
js/engine.js            alarm scheduler (1 s tick loop)
js/missions.js          all 8 dismiss missions + photo registration
js/sounds.js            Web Audio synthesis: alarm sounds, sleep sounds, vibration
js/briefing.js          morning briefing rendering
js/app.js               main controller wiring modules to the DOM
sw.js                   cache-first offline service worker
manifest.webmanifest    PWA manifest (relative scope/start_url)
.github/workflows/      GitHub Pages deploy
```

Script load order (plain `<script>` tags, each module is an IIFE exposing one global): `Store → Sounds → Missions → AlarmEngine → Briefing → app.js`.

### Module APIs

**`Store`** (`js/store.js`) — all localStorage access, keys prefixed `wakeup.`
- `newAlarm()` / `getAlarms()` / `getAlarm(id)` / `upsertAlarm(a)` / `deleteAlarm(id)` / `saveAlarms(list)`
- `getSettings()` / `saveSettings(partial)` — merged over defaults
- `getHistory()` / `addHistory(entry)` / `clearHistory()` — capped at 500 entries
- `exportData()` / `importData(json)` — full-state backup as JSON
- `getRaw(key)` / `setRaw(key, value)` — generic access used by other modules

**`AlarmEngine`** (`js/engine.js`) — pure scheduling; never touches DOM or audio
- `init({onRing, onWakeUpCheckDue, onTick})` — starts the 1 s tick loop
- `computeNext(alarm, from)` / `nextAlarmInfo()` / `formatCountdown(date)`
- `getRinging()` / `snooze()` / `dismiss()` / `confirmWakeUpCheck()`
- `setQuickAlarm(minutes)` — one-shot alarm with sub-minute precision
- Handles snooze limits, missed-alarm tolerance (3 min), one-ring-at-a-time queueing, and wake-up-check deadlines (60 s to confirm or it re-rings). Runtime state persists, so reloads don't lose pending checks.

**`Missions`** (`js/missions.js`)
- `list()` — mission metadata for pickers
- `start(containerEl, {type, difficulty, rounds}, {onComplete, onProgress, preview})` → `{destroy()}`
- `needsSetup(type)` / `setup(containerEl, type, onDone)` — photo mission registration
- `destroy()` releases all listeners, timers, sensors, and camera streams

**`Sounds`** (`js/sounds.js`) — everything synthesized with Web Audio, no audio files
- `alarmList()` / `playAlarm(id, {volume, gradual})` / `stopAlarm()` / `previewAlarm(id, vol)`
- `sleepList()` / `playSleep(id)` / `stopSleep()` / `currentSleep()`
- `startVibration()` / `stopVibration()` / `stopAll()`

**`Briefing`** (`js/briefing.js`)
- `render(containerEl)` — greeting, stats from history, opt-in weather, deterministic horoscope, quote of the day

### Alarm object shape

```js
{
  id, time: "HH:MM", label, enabled, repeatDays: [0-6],   // empty = one-shot
  sound, volume, gradualVolume, vibrate,
  snooze:      { enabled, intervalMin, maxCount },
  mission:     { type, difficulty: 1|2|3, rounds },
  wakeUpCheck: { enabled, delayMin },
  snoozedUntil, snoozeCount, lastFired, isQuick, createdAt // runtime state
}
```

## 🧪 Testing

There is no test framework dependency; the app was verified end-to-end in headless Chromium (Playwright driving a local static server): module loading with zero console errors, alarm CRUD, ring → mission → dismiss → history, wake-up check pass/fail paths, sleep sounds, briefing, backup roundtrip, and `computeNext` correctness. To sanity-check changes quickly:

```bash
for f in js/*.js sw.js; do node --check "$f"; done   # syntax
python3 -m http.server 8080                          # then click through the app
```

Tip for manually testing a ring without waiting: create a quick alarm for 1 minute, or in DevTools run
`const a = AlarmEngine.setQuickAlarm(1); a.snoozedUntil = Date.now(); Store.upsertAlarm(a);`

## 🔒 Privacy model

- All state is in `localStorage` under `wakeup.*` keys — nothing is ever transmitted
- Weather is strictly opt-in and calls Open-Meteo directly from the browser; disable it and the app makes zero network requests after load
- Camera frames (QR/photo missions) are processed in-memory; the photo mission stores only a 64×64 grayscale hash locally
- "Backup" is a JSON file download you control

## ⚠️ Honest limitations of a web alarm

Browsers can't ring when they're closed. Alarms fire reliably while the tab is open (foreground or background); install as a PWA and leave it open on your nightstand for best results. `BarcodeDetector` (QR mission) is Chromium-only — other browsers get the typing fallback automatically.

## License

MIT
