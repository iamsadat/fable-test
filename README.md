# ⏰ WakeUp! — Mission Alarm Clock

A fully functional, **privacy-first Alarmy-style alarm clock**, built as an installable Progressive Web App with zero dependencies, zero build step, and **zero data collection**.

> No accounts. No analytics. No trackers. No servers. Everything lives in your browser's local storage.

## ✨ Features

### Alarms
- Unlimited alarms with repeat days (once / weekdays / weekends / custom), labels
- Per-alarm sound, volume, **gradually increasing volume**, vibration
- Configurable snooze: interval, max count, or disabled entirely
- **Quick alarm** (power-nap timer): one tap for 1 min – 90 min
- Next-alarm countdown banner, alarm preview before saving
- Ring guard: blocks closing the tab while an alarm is ringing; screen wake-lock while ringing

### 🧗 Dismiss Missions (prove you're awake)
| Mission | How it works |
|---|---|
| 🧮 Math | Solve equations on a keypad — 3 difficulty levels, multiple rounds |
| 🧠 Memory | Memorize and repeat a lit-tile pattern on a grid |
| ⌨️ Typing | Retype a wake-up phrase exactly |
| 📳 Shake | Shake your phone N times (device motion; tap fallback on desktop) |
| 🚶 Steps | Walk N steps detected via motion sensors |
| 🏋️ Squats | Do squats detected via vertical motion cycles |
| 📷 QR / Barcode | Scan any code with your camera (e.g. the toothpaste in your bathroom) |
| 🖼️ Photo | Register a photo of a spot (coffee machine, sink…) and re-shoot it to dismiss |

All sensor missions degrade gracefully to tap/type fallbacks when hardware isn't available.

### ⏰ Wake-Up Check
After dismissing, WakeUp! can check on you a few minutes later — confirm you're still awake within 60 seconds or the alarm rings again.

### 🌙 Sleep
- 7 synthesized sleep sounds (white/pink/brown noise, rain, ocean, fan, crickets) — generated live with the Web Audio API, no audio files
- Sleep timer (stop after 15 min – 2 h)
- Bedtime reminder notification

### ☀️ Morning Briefing
- Greeting, date, wake-up stats (7-day wake-ups, day streak, snoozes)
- Weather — **opt-in only**, fetched directly from the free Open-Meteo API using your device's geolocation; nothing is sent anywhere else
- Daily horoscope (generated locally & deterministically — same sign + day = same reading)
- Quote of the day

### 📊 History & Stats
Full wake-up log: rings, dismissals (with time-to-dismiss), snoozes, misses, wake-up check passes/fails.

### 🔒 Privacy-first "backup"
Instead of cloud sync: export your entire state (alarms, settings, history) as a JSON file and import it on any device. Your data never leaves your hands.

### 📱 PWA
Offline-capable via a service worker, installable to your home screen, dark theme.

## 🚀 Run it

Any static file server works:

```bash
python3 -m http.server 8080
# or: npx serve
```

Then open http://localhost:8080. For camera/motion missions on a phone, serve over HTTPS (sensors and getUserMedia require a secure context).

## 🏗️ Architecture

Plain HTML/CSS/JS — no framework, no bundler.

```
index.html          app shell (all screens & sheets)
css/style.css       dark theme
js/store.js         localStorage persistence + backup import/export
js/engine.js        alarm scheduler: triggers, snooze, wake-up check, quick alarms
js/missions.js      all 8 dismiss missions + photo/QR setup
js/sounds.js        Web-Audio-synthesized alarm & sleep sounds
js/briefing.js      morning briefing (stats, weather, horoscope, quote)
js/app.js           main controller wiring everything to the DOM
sw.js               offline cache
```

## ⚠️ Honest limitations of a web alarm

A browser can't do everything a native app can: alarms fire reliably while the tab is open (foreground or background); a closed browser can't ring. Install it as a PWA and leave it open on your nightstand for best results. That's the price of an alarm that can't spy on you. 🙂

## License

MIT
