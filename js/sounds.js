window.Sounds = (function() {
  let audioContext = null;
  let masterGain = null;

  // State tracking
  let currentAlarmOscillators = [];
  let currentAlarmGains = [];
  let currentAlarmSource = null;
  let alarmLoopTimer = null;
  let alarmGainRampTimer = null;

  let currentSleepId = null;
  let currentSleepOscillators = [];
  let currentSleepGains = [];
  let currentSleepSource = null;
  let sleepLoopTimer = null;

  let previewTimeout = null;
  let vibrationInterval = null;

  // Seeded random for deterministic synthesis variations
  function seededRandom(seed) {
    const x = Math.sin(seed) * 10000;
    return x - Math.floor(x);
  }

  // Initialize AudioContext on first use
  function ensureContext() {
    if (!audioContext) {
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      masterGain = audioContext.createGain();
      masterGain.connect(audioContext.destination);
      masterGain.gain.value = 0.8;
    }
    if (audioContext.state === 'suspended') {
      audioContext.resume().catch(() => {});
    }
    return audioContext;
  }

  // Stop and clean up all active nodes
  function stopAllNodes() {
    currentAlarmOscillators.forEach(osc => {
      try { osc.stop(); } catch(e) {}
    });
    currentAlarmGains.forEach(g => {
      try { g.disconnect(); } catch(e) {}
    });
    currentAlarmOscillators = [];
    currentAlarmGains = [];

    currentSleepOscillators.forEach(osc => {
      try { osc.stop(); } catch(e) {}
    });
    currentSleepGains.forEach(g => {
      try { g.disconnect(); } catch(e) {}
    });
    currentSleepOscillators = [];
    currentSleepGains = [];

    if (currentAlarmSource) {
      try { currentAlarmSource.stop(); } catch(e) {}
      currentAlarmSource = null;
    }
    if (currentSleepSource) {
      try { currentSleepSource.stop(); } catch(e) {}
      currentSleepSource = null;
    }
  }

  // Create noise buffer (white, pink, or brown)
  function createNoiseBuffer(type = 'white', duration = 2) {
    const ctx = ensureContext();
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * duration;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    if (type === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    } else if (type === 'pink') {
      let b0, b1, b2, b3, b4, b5, b6;
      b0 = b1 = b2 = b3 = b4 = b5 = b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.049922035 * white + 0.950124990 * b0;
        b1 = 0.246413903 * white + 0.753586097 * b1;
        b2 = 0.248075045 * white + 0.751924955 * b2;
        b3 = 0.033434327 * white + 0.966565673 * b3;
        b4 = 0.023279077 * white + 0.976720923 * b4;
        b5 = 0.011959969 * white + 0.988040031 * b5;
        b6 = 0.006979235 * white + 0.993020765 * b6;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6) * 0.5;
      }
    } else if (type === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + white * 0.02) * 0.98;
        data[i] = Math.max(-1, Math.min(1, lastOut));
      }
    }
    return buffer;
  }

  // ALARM SOUNDS

  function playClassicBell(gain, time) {
    const ctx = ensureContext();
    const start = time || ctx.currentTime;

    // Bell strike with exponential decay
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const g1 = ctx.createGain();
    const g2 = ctx.createGain();

    osc1.frequency.value = 800 + seededRandom(1234) * 100;
    osc2.frequency.value = 600 + seededRandom(5678) * 80;
    osc1.type = 'sine';
    osc2.type = 'sine';

    g1.gain.setValueAtTime(0.3, start);
    g1.gain.exponentialRampToValueAtTime(0.01, start + 0.8);
    g2.gain.setValueAtTime(0.2, start);
    g2.gain.exponentialRampToValueAtTime(0.005, start + 0.8);

    osc1.connect(g1);
    osc2.connect(g2);
    g1.connect(masterGain);
    g2.connect(masterGain);

    osc1.start(start);
    osc2.start(start);
    osc1.stop(start + 0.8);
    osc2.stop(start + 0.8);

    currentAlarmOscillators.push(osc1, osc2);
    currentAlarmGains.push(g1, g2);
  }

  function playDigitalBeep(gain, time) {
    const ctx = ensureContext();
    const start = time || ctx.currentTime;

    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = 'square';
      osc.frequency.value = 880;

      const beepStart = start + i * 0.15;
      g.gain.setValueAtTime(0.25, beepStart);
      g.gain.setValueAtTime(0, beepStart + 0.1);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(beepStart);
      osc.stop(beepStart + 0.1);

      currentAlarmOscillators.push(osc);
      currentAlarmGains.push(g);
    }
  }

  function playSiren(gain, time) {
    const ctx = ensureContext();
    const start = time || ctx.currentTime;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const g = ctx.createGain();
    const lfoGain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.value = 900;

    lfo.frequency.value = 4;
    lfoGain.gain.value = 300;

    g.gain.setValueAtTime(0.3, start);
    g.gain.exponentialRampToValueAtTime(0.05, start + 1.5);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    osc.connect(g);
    g.connect(masterGain);

    osc.start(start);
    lfo.start(start);
    osc.stop(start + 1.5);
    lfo.stop(start + 1.5);

    currentAlarmOscillators.push(osc, lfo);
    currentAlarmGains.push(g, lfoGain);
  }

  function playMorningChime(gain, time) {
    const ctx = ensureContext();
    const start = time || ctx.currentTime;

    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6 pentatonic

    for (let i = 0; i < notes.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.value = notes[i];

      const noteStart = start + i * 0.25;
      g.gain.setValueAtTime(0.2, noteStart);
      g.gain.exponentialRampToValueAtTime(0.01, noteStart + 1);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(noteStart);
      osc.stop(noteStart + 1);

      currentAlarmOscillators.push(osc);
      currentAlarmGains.push(g);
    }
  }

  function playRooster(gain, time) {
    const ctx = ensureContext();
    const start = time || ctx.currentTime;

    // "Cock-a-doodle" pattern
    const pitches = [
      { freq: 900, duration: 0.2 },
      { freq: 1100, duration: 0.15 },
      { freq: 1300, duration: 0.25 },
      { freq: 1200, duration: 0.2 },
      { freq: 900, duration: 0.3 }
    ];

    let time_ = start;
    pitches.forEach(p => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.value = p.freq;

      g.gain.setValueAtTime(0.25, time_);
      g.gain.exponentialRampToValueAtTime(0.02, time_ + p.duration);

      osc.connect(g);
      g.connect(masterGain);
      osc.start(time_);
      osc.stop(time_ + p.duration);

      currentAlarmOscillators.push(osc);
      currentAlarmGains.push(g);

      time_ += p.duration + 0.05;
    });
  }

  function playGentleRise(gain, time) {
    const ctx = ensureContext();
    const start = time || ctx.currentTime;

    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const g = ctx.createGain();
    const lfoGain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = 300;

    lfo.frequency.value = 1; // slow pulse
    lfoGain.gain.value = 0.15;

    g.gain.setValueAtTime(0.05, start);
    g.gain.linearRampToValueAtTime(0.25, start + 2);

    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    osc.connect(g);
    g.connect(masterGain);

    osc.start(start);
    lfo.start(start);
    osc.stop(start + 2);
    lfo.stop(start + 2);

    currentAlarmOscillators.push(osc, lfo);
    currentAlarmGains.push(g, lfoGain);
  }

  const alarmSynthesizers = {
    classic: playClassicBell,
    beep: playDigitalBeep,
    siren: playSiren,
    chime: playMorningChime,
    rooster: playRooster,
    gentle: playGentleRise
  };

  // SLEEP SOUNDS

  function playWhiteNoise(volume) {
    const ctx = ensureContext();
    const buffer = createNoiseBuffer('white', 4);
    const source = ctx.createBufferSource();
    const g = ctx.createGain();

    source.buffer = buffer;
    source.loop = true;
    g.gain.value = volume;

    source.connect(g);
    g.connect(masterGain);
    source.start(0);

    currentSleepSource = source;
    currentSleepGains.push(g);
  }

  function playPinkNoise(volume) {
    const ctx = ensureContext();
    const buffer = createNoiseBuffer('pink', 4);
    const source = ctx.createBufferSource();
    const g = ctx.createGain();

    source.buffer = buffer;
    source.loop = true;
    g.gain.value = volume;

    source.connect(g);
    g.connect(masterGain);
    source.start(0);

    currentSleepSource = source;
    currentSleepGains.push(g);
  }

  function playBrownNoise(volume) {
    const ctx = ensureContext();
    const buffer = createNoiseBuffer('brown', 4);
    const source = ctx.createBufferSource();
    const g = ctx.createGain();

    source.buffer = buffer;
    source.loop = true;
    g.gain.value = volume;

    source.connect(g);
    g.connect(masterGain);
    source.start(0);

    currentSleepSource = source;
    currentSleepGains.push(g);
  }

  function playRain(volume) {
    const ctx = ensureContext();
    const g = ctx.createGain();
    g.gain.value = volume;

    // Base filtered noise
    const buffer = createNoiseBuffer('white', 4);
    const noiseSource = ctx.createBufferSource();
    const noiseGain = ctx.createGain();
    const noiseFilter = ctx.createBiquadFilter();

    noiseSource.buffer = buffer;
    noiseSource.loop = true;
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 500;
    noiseGain.gain.value = 0.5;

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(g);

    // Random droplet blips
    let lastDropTime = ctx.currentTime;
    const dropInterval = setInterval(() => {
      if (ctx.currentTime - lastDropTime > 0.05) {
        const osc = ctx.createOscillator();
        const dropGain = ctx.createGain();
        osc.frequency.value = 4000 + Math.random() * 2000;
        osc.type = 'sine';
        dropGain.gain.setValueAtTime(0.1, ctx.currentTime);
        dropGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
        osc.connect(dropGain);
        dropGain.connect(g);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.05);
        currentSleepOscillators.push(osc);
        currentSleepGains.push(dropGain);
        lastDropTime = ctx.currentTime;
      }
    }, 100);

    noiseSource.start(0);
    g.connect(masterGain);
    currentSleepSource = noiseSource;
    currentSleepGains.push(g, noiseGain, noiseFilter);
    sleepLoopTimer = dropInterval;
  }

  function playOcean(volume) {
    const ctx = ensureContext();
    const buffer = createNoiseBuffer('brown', 4);
    const source = ctx.createBufferSource();
    const g = ctx.createGain();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();

    source.buffer = buffer;
    source.loop = true;

    lfo.frequency.value = 0.3; // very slow swell
    lfoGain.gain.value = 0.15;

    g.gain.value = volume;

    lfo.connect(lfoGain);
    lfoGain.connect(g.gain);
    source.connect(g);
    g.connect(masterGain);

    source.start(0);
    lfo.start(0);

    currentSleepSource = source;
    currentSleepOscillators.push(lfo);
    currentSleepGains.push(g, lfoGain);
  }

  function playFan(volume) {
    const ctx = ensureContext();
    const buffer = createNoiseBuffer('white', 4);
    const source = ctx.createBufferSource();
    const g = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const hum = ctx.createOscillator();
    const humGain = ctx.createGain();

    source.buffer = buffer;
    source.loop = true;
    filter.type = 'lowpass';
    filter.frequency.value = 1000;

    hum.frequency.value = 60; // faint 60Hz hum
    humGain.gain.value = 0.05;

    g.gain.value = volume;

    source.connect(filter);
    filter.connect(g);
    hum.connect(humGain);
    humGain.connect(g);
    g.connect(masterGain);

    source.start(0);
    hum.start(0);

    currentSleepSource = source;
    currentSleepOscillators.push(hum);
    currentSleepGains.push(g, filter, humGain);
  }

  function playCrickets(volume) {
    const ctx = ensureContext();
    const g = ctx.createGain();
    g.gain.value = volume;

    // Periodic chirps
    const chirpInterval = setInterval(() => {
      const chirpFreq = 4500 + Math.random() * 1000;
      const osc = ctx.createOscillator();
      const chirpGain = ctx.createGain();

      osc.frequency.value = chirpFreq;
      osc.type = 'sine';
      chirpGain.gain.setValueAtTime(0.15, ctx.currentTime);
      chirpGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);

      osc.connect(chirpGain);
      chirpGain.connect(g);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);

      currentSleepOscillators.push(osc);
      currentSleepGains.push(chirpGain);
    }, 800);

    g.connect(masterGain);
    currentSleepGains.push(g);
    sleepLoopTimer = chirpInterval;
  }

  const sleepSynthesizers = {
    white: playWhiteNoise,
    pink: playPinkNoise,
    brown: playBrownNoise,
    rain: playRain,
    ocean: playOcean,
    fan: playFan,
    crickets: playCrickets
  };

  // PUBLIC API

  return {
    alarmList: function() {
      return [
        { id: 'classic', name: 'Classic Bell' },
        { id: 'beep', name: 'Digital Beep' },
        { id: 'siren', name: 'Siren' },
        { id: 'chime', name: 'Morning Chime' },
        { id: 'rooster', name: 'Rooster' },
        { id: 'gentle', name: 'Gentle Rise' }
      ];
    },

    playAlarm: function(id, opts) {
      opts = opts || {};
      const volume = opts.volume !== undefined ? opts.volume : 0.8;
      const gradual = opts.gradual || false;

      ensureContext();
      this.stopAlarm();

      if (gradual) {
        masterGain.gain.setValueAtTime(0.05, audioContext.currentTime);
        masterGain.gain.linearRampToValueAtTime(volume, audioContext.currentTime + 30);
      } else {
        masterGain.gain.value = volume;
      }

      const synthesizer = alarmSynthesizers[id];
      if (!synthesizer) return;

      const playOnce = () => {
        synthesizer(volume, audioContext.currentTime);
      };

      playOnce();

      // Repeat depending on sound type
      const interval = id === 'rooster' ? 3500 : id === 'gentle' ? 2500 : 1200;
      alarmLoopTimer = setInterval(playOnce, interval);
    },

    stopAlarm: function() {
      if (alarmLoopTimer) {
        clearInterval(alarmLoopTimer);
        alarmLoopTimer = null;
      }
      if (alarmGainRampTimer) {
        clearTimeout(alarmGainRampTimer);
        alarmGainRampTimer = null;
      }
      stopAllNodes();
      if (masterGain && audioContext) {
        masterGain.gain.value = 0.8;
      }
    },

    previewAlarm: function(id, volume) {
      volume = volume !== undefined ? volume : 0.8;

      ensureContext();
      this.stopAlarm();
      masterGain.gain.value = volume;

      const synthesizer = alarmSynthesizers[id];
      if (!synthesizer) return;

      synthesizer(volume);

      previewTimeout = setTimeout(() => this.stopAlarm(), 2000);
    },

    sleepList: function() {
      return [
        { id: 'white', name: 'White Noise' },
        { id: 'pink', name: 'Pink Noise' },
        { id: 'brown', name: 'Brown Noise' },
        { id: 'rain', name: 'Rain' },
        { id: 'ocean', name: 'Ocean Waves' },
        { id: 'fan', name: 'Fan' },
        { id: 'crickets', name: 'Crickets' }
      ];
    },

    playSleep: function(id) {
      ensureContext();
      this.stopSleep();

      const synthesizer = sleepSynthesizers[id];
      if (!synthesizer) return;

      masterGain.gain.value = 0.3;
      synthesizer(0.3);
      currentSleepId = id;
    },

    stopSleep: function() {
      if (sleepLoopTimer) {
        clearInterval(sleepLoopTimer);
        sleepLoopTimer = null;
      }
      stopAllNodes();
      if (masterGain && audioContext) {
        masterGain.gain.value = 0.8;
      }
      currentSleepId = null;
    },

    currentSleep: function() {
      return currentSleepId || null;
    },

    startVibration: function() {
      if (!navigator.vibrate) return;

      this.stopVibration();
      vibrationInterval = setInterval(() => {
        navigator.vibrate([500, 300, 500]);
      }, 1600);
    },

    stopVibration: function() {
      if (vibrationInterval) {
        clearInterval(vibrationInterval);
        vibrationInterval = null;
      }
      if (navigator.vibrate) {
        navigator.vibrate(0);
      }
    },

    stopAll: function() {
      this.stopAlarm();
      this.stopSleep();
      this.stopVibration();
    }
  };
})();
