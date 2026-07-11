/* WakeUp! — missions.js
 * Mission mini-games that must be completed to dismiss an alarm.
 * Vanilla JS, no build step, no external libs, no network calls.
 * Exposes window.Missions
 */
(function () {
  'use strict';

  // ---------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function clearContainer(container) {
    while (container.firstChild) container.removeChild(container.firstChild);
  }

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function safeCall(fn) {
    try { if (typeof fn === 'function') fn.apply(null, Array.prototype.slice.call(arguments, 1)); }
    catch (e) { /* never throw from a callback */ }
  }

  function noop() {}

  function getStore() {
    return (typeof window !== 'undefined' && window.Store) ? window.Store : {
      getRaw: function () { return null; },
      setRaw: function () {}
    };
  }

  // ---------------------------------------------------------------------
  // Mission catalog
  // ---------------------------------------------------------------------

  var CATALOG = [
    { type: 'none',   name: 'Off',        icon: '🔕', desc: 'Just press dismiss' },
    { type: 'math',   name: 'Math',       icon: '🧮', desc: 'Solve equations' },
    { type: 'memory', name: 'Memory',     icon: '🧠', desc: 'Repeat the pattern' },
    { type: 'typing', name: 'Typing',     icon: '⌨️', desc: 'Retype the phrase' },
    { type: 'shake',  name: 'Shake',      icon: '📳', desc: 'Shake your phone' },
    { type: 'steps',  name: 'Steps',      icon: '🚶', desc: 'Walk it off' },
    { type: 'squats', name: 'Squats',     icon: '🏋️', desc: 'Get moving' },
    { type: 'qr',     name: 'QR/Barcode', icon: '📷', desc: 'Scan a code' },
    { type: 'photo',  name: 'Photo',      icon: '🖼️', desc: 'Snap a registered spot' }
  ];

  // Original motivational phrases for the typing mission (not quotes).
  var PHRASES = [
    'Get up and greet the morning',
    'Today is a fresh start for me',
    'Small steps lead to big mornings',
    'I choose to rise with purpose',
    'The bed is warm but the day is calling',
    'One more minute becomes one more hour',
    'My future self thanks me for waking up',
    'Sunlight is better than snoozing',
    'Discipline beats motivation every morning',
    'I am building a life, one morning at a time',
    'The alarm rings, and so do I',
    'Comfort zones do not make coffee',
    'Wake up, the world is waiting',
    'Every sunrise is a second chance',
    'I get up because my goals do not sleep in'
  ];
  // Punctuation-heavy variants for difficulty 3
  var PHRASES_HARD = [
    "Rise, shine, and don't look back!",
    "It's 7 a.m. — time to move, not snooze.",
    "Wake up: your goals won't wait, will they?",
    "No excuses today; let's go!",
    "Coffee's ready — are you?",
    "Get up, get dressed, get going!",
    "Today's motto: move first, think later.",
    "Alarm's off — now it's on you!",
    "Rise & grind, no ifs or buts.",
    "Sunrise waits for no one, does it?",
    "Out of bed, into the day — now!",
    "Snooze is a trap; don't fall for it.",
    "Morning's here; excuses aren't welcome.",
    "Feet on the floor, mind in gear!",
    "Let's do this, one step at a time."
  ];

  // ---------------------------------------------------------------------
  // Shared: progress indicator
  // ---------------------------------------------------------------------

  function makeProgress(container) {
    var p = el('div', 'm-progress');
    container.appendChild(p);
    return {
      set: function (text) { p.textContent = text; },
      el: p
    };
  }

  function makeStatus(container) {
    var s = el('div', 'm-status');
    container.appendChild(s);
    return {
      set: function (text, kind) {
        s.textContent = text || '';
        s.className = 'm-status' + (kind ? ' m-status-' + kind : '');
      },
      el: s
    };
  }

  function flashWrong(elToShake) {
    elToShake.classList.add('m-shake', 'm-flash-error');
    setTimeout(function () {
      elToShake.classList.remove('m-shake', 'm-flash-error');
    }, 400);
  }

  function flashRight(elToFlash) {
    elToFlash.classList.add('m-flash-ok');
    setTimeout(function () {
      elToFlash.classList.remove('m-flash-ok');
    }, 400);
  }

  // ---------------------------------------------------------------------
  // Generic handle factory: collects cleanup functions
  // ---------------------------------------------------------------------

  function makeHandle() {
    var cleanups = [];
    return {
      addCleanup: function (fn) { cleanups.push(fn); },
      destroy: function () {
        while (cleanups.length) {
          var fn = cleanups.pop();
          try { fn(); } catch (e) { /* ignore */ }
        }
      }
    };
  }

  // =======================================================================
  // MATH MISSION
  // =======================================================================

  function genMathProblem(difficulty) {
    var a, b, c, expr, answer;
    if (difficulty <= 1) {
      a = randInt(10, 99);
      b = randInt(10, 99);
      expr = a + ' + ' + b;
      answer = a + b;
    } else if (difficulty === 2) {
      a = randInt(10, 99);
      b = randInt(2, 9);
      c = randInt(2, 9);
      expr = a + ' + ' + b + ' × ' + c;
      answer = a + b * c;
    } else {
      if (Math.random() < 0.5) {
        a = randInt(100, 999);
        b = randInt(100, 999);
        expr = a + ' + ' + b;
        answer = a + b;
      } else {
        a = randInt(10, 99);
        b = randInt(10, 99);
        expr = a + ' × ' + b;
        answer = a * b;
      }
    }
    return { expr: expr, answer: answer };
  }

  function startMath(container, cfg, opts, handle) {
    var rounds = Math.max(1, cfg.rounds || 1);
    var current = 0;
    var problem = genMathProblem(cfg.difficulty || 1);
    var inputStr = '';

    var wrap = el('div', 'm-mission m-math');
    container.appendChild(wrap);

    var progress = makeProgress(wrap);
    if (opts.preview) {
      var note = el('div', 'm-note', 'Preview mode');
      wrap.appendChild(note);
    }

    var exprEl = el('div', 'm-prompt');
    var displayEl = el('div', 'm-input');
    var keypad = el('div', 'm-keypad');
    wrap.appendChild(exprEl);
    wrap.appendChild(displayEl);
    wrap.appendChild(keypad);

    function render() {
      progress.set('Round ' + (current + 1) + ' / ' + rounds);
      exprEl.textContent = problem.expr + ' = ?';
      displayEl.textContent = inputStr || ' ';
    }

    function renderKeys() {
      clearContainer(keypad);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'];
      keys.forEach(function (k) {
        var btn = el('button', 'm-key', k);
        btn.type = 'button';
        btn.addEventListener('click', function () { onKey(k); });
        keypad.appendChild(btn);
      });
    }

    function onKey(k) {
      if (k === 'C') {
        inputStr = inputStr.slice(0, -1);
      } else if (k === 'OK') {
        checkAnswer();
        return;
      } else {
        if (inputStr.length < 8) inputStr += k;
      }
      displayEl.textContent = inputStr || ' ';
    }

    function checkAnswer() {
      var val = parseInt(inputStr, 10);
      if (!isNaN(val) && val === problem.answer) {
        flashRight(wrap);
        current++;
        inputStr = '';
        if (current >= rounds) {
          safeCall(opts.onComplete);
        } else {
          safeCall(opts.onProgress, current, rounds);
          problem = genMathProblem(cfg.difficulty || 1);
          render();
        }
      } else {
        flashWrong(wrap);
        inputStr = '';
        render();
      }
    }

    renderKeys();
    render();

    handle.addCleanup(function () {
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // MEMORY MISSION
  // =======================================================================

  function startMemory(container, cfg, opts, handle) {
    var difficulty = cfg.difficulty || 1;
    var rounds = Math.max(1, cfg.rounds || 1);
    var gridSize = difficulty <= 1 ? 3 : 4;
    var patternLen = difficulty <= 1 ? 3 : (difficulty === 2 ? 4 : 6);
    var exactOrder = difficulty >= 3;
    var current = 0;

    var wrap = el('div', 'm-mission m-memory');
    container.appendChild(wrap);
    var progress = makeProgress(wrap);
    if (opts.preview) wrap.appendChild(el('div', 'm-note', 'Preview mode'));
    var status = makeStatus(wrap);
    var grid = el('div', 'm-grid');
    grid.style.gridTemplateColumns = 'repeat(' + gridSize + ', 1fr)';
    wrap.appendChild(grid);

    var tiles = [];
    var pattern = [];
    var userIdx = 0;
    var accepting = false;
    var timers = [];

    function buildGrid() {
      clearContainer(grid);
      tiles = [];
      for (var i = 0; i < gridSize * gridSize; i++) {
        var t = el('div', 'm-tile');
        t.setAttribute('data-idx', String(i));
        (function (idx, tileEl) {
          tileEl.addEventListener('click', function () { onTileClick(idx, tileEl); });
        })(i, t);
        grid.appendChild(t);
        tiles.push(t);
      }
    }

    function genPattern() {
      pattern = [];
      var pool = [];
      for (var i = 0; i < gridSize * gridSize; i++) pool.push(i);
      for (var n = 0; n < patternLen; n++) {
        var pick = pool.splice(randInt(0, pool.length - 1), 1)[0];
        pattern.push(pick);
      }
    }

    function playPattern() {
      accepting = false;
      userIdx = 0;
      status.set('Watch the pattern…');
      var delay = 150;
      pattern.forEach(function (idx, i) {
        var onT = setTimeout(function () {
          tiles[idx].classList.add('m-tile-lit');
          var offT = setTimeout(function () {
            tiles[idx].classList.remove('m-tile-lit');
          }, 400);
          timers.push(offT);
        }, delay + i * 700);
        timers.push(onT);
      });
      var doneT = setTimeout(function () {
        accepting = true;
        status.set('Your turn: tap the tiles');
      }, delay + pattern.length * 700 + 200);
      timers.push(doneT);
    }

    function onTileClick(idx, tileEl) {
      if (!accepting) return;
      if (exactOrder) {
        if (idx === pattern[userIdx]) {
          tileEl.classList.add('m-tile-correct');
          setTimeout(function () { tileEl.classList.remove('m-tile-correct'); }, 300);
          userIdx++;
          if (userIdx >= pattern.length) {
            roundComplete();
          }
        } else {
          mistake();
        }
      } else {
        // any order: must be a member of pattern set, no repeats
        if (pattern.indexOf(idx) !== -1 && !tileEl.classList.contains('m-tile-done')) {
          tileEl.classList.add('m-tile-done', 'm-tile-correct');
          setTimeout(function () { tileEl.classList.remove('m-tile-correct'); }, 300);
          userIdx++;
          if (userIdx >= pattern.length) {
            roundComplete();
          }
        } else {
          mistake();
        }
      }
    }

    function mistake() {
      accepting = false;
      status.set('Not quite — watch again', 'error');
      tiles.forEach(function (t) { t.classList.remove('m-tile-done'); });
      clearAllTimers();
      setTimeout(playPattern, 600);
    }

    function clearAllTimers() {
      timers.forEach(function (t) { clearTimeout(t); });
      timers = [];
    }

    function roundComplete() {
      accepting = false;
      clearAllTimers();
      status.set('Nice!', 'ok');
      current++;
      tiles.forEach(function (t) { t.classList.remove('m-tile-done'); });
      if (current >= rounds) {
        setTimeout(function () { safeCall(opts.onComplete); }, 300);
      } else {
        safeCall(opts.onProgress, current, rounds);
        setTimeout(function () {
          progress.set('Round ' + (current + 1) + ' / ' + rounds);
          genPattern();
          playPattern();
        }, 500);
      }
    }

    buildGrid();
    progress.set('Round ' + (current + 1) + ' / ' + rounds);
    genPattern();
    playPattern();

    handle.addCleanup(function () {
      clearAllTimers();
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // TYPING MISSION
  // =======================================================================

  function pickPhrase(difficulty) {
    var list = difficulty >= 3 ? PHRASES_HARD : PHRASES;
    return list[randInt(0, list.length - 1)];
  }

  function startTyping(container, cfg, opts, handle) {
    var difficulty = cfg.difficulty || 1;
    var rounds = Math.max(1, cfg.rounds || 1);
    var current = 0;
    var caseSensitive = difficulty >= 2;
    var phrase = pickPhrase(difficulty);

    var wrap = el('div', 'm-mission m-typing');
    container.appendChild(wrap);
    var progress = makeProgress(wrap);
    if (opts.preview) wrap.appendChild(el('div', 'm-note', 'Preview mode'));

    var promptEl = el('div', 'm-prompt');
    var input = document.createElement('textarea');
    input.className = 'm-input m-typing-input';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');
    input.rows = 2;
    wrap.appendChild(promptEl);
    wrap.appendChild(input);
    var status = makeStatus(wrap);

    function render() {
      progress.set('Phrase ' + (current + 1) + ' / ' + rounds);
      promptEl.textContent = phrase;
      input.value = '';
      status.set('');
    }

    function normalize(s) {
      return caseSensitive ? s : s.toLowerCase();
    }

    function onInput() {
      var target = normalize(phrase);
      var val = normalize(input.value);
      if (val === target) {
        status.set('Correct!', 'ok');
        flashRight(wrap);
        current++;
        if (current >= rounds) {
          setTimeout(function () { safeCall(opts.onComplete); }, 150);
        } else {
          safeCall(opts.onProgress, current, rounds);
          phrase = pickPhrase(difficulty);
          setTimeout(render, 200);
        }
      } else if (target.indexOf(val) === 0 || val.length === 0) {
        status.set(val.length ? 'Keep going…' : '', '');
        input.classList.remove('m-input-wrong');
      } else {
        status.set('Not quite right', 'error');
        input.classList.add('m-input-wrong');
      }
    }

    input.addEventListener('input', onInput);
    render();

    handle.addCleanup(function () {
      input.removeEventListener('input', onInput);
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // Sensor helpers shared by shake / steps / squats
  // =======================================================================

  function needsMotionPermission() {
    return typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function';
  }

  function motionAvailable() {
    return typeof DeviceMotionEvent !== 'undefined';
  }

  // Renders a big live counter + progress, returns { setCount(n,total), destroy-hooks via handle }
  function makeCounterUI(wrap, opts) {
    var progress = makeProgress(wrap);
    if (opts.preview) wrap.appendChild(el('div', 'm-note', 'Preview mode — sensors may behave differently on desktop'));
    var big = el('div', 'm-big-count', '0');
    wrap.appendChild(big);
    return {
      progress: progress,
      big: big,
      setCount: function (n, total) {
        big.textContent = String(n);
        progress.set(n + ' / ' + total);
      }
    };
  }

  function buildFallbackButton(wrap, label, onTap) {
    var btn = el('button', 'm-big-btn', label);
    btn.type = 'button';
    wrap.appendChild(btn);
    function handler(e) {
      e.preventDefault();
      onTap();
    }
    btn.addEventListener('click', handler);
    return {
      el: btn,
      destroy: function () { btn.removeEventListener('click', handler); }
    };
  }

  function buildHoldButton(wrap, label, onCycle, minHoldMs) {
    var btn = el('button', 'm-big-btn', label);
    btn.type = 'button';
    wrap.appendChild(btn);
    var downAt = 0;
    function onDown(e) { e.preventDefault(); downAt = Date.now(); btn.classList.add('m-pressed'); }
    function onUp(e) {
      e.preventDefault();
      btn.classList.remove('m-pressed');
      if (downAt && (Date.now() - downAt) >= (minHoldMs || 0)) {
        onCycle();
      }
      downAt = 0;
    }
    btn.addEventListener('mousedown', onDown);
    btn.addEventListener('touchstart', onDown, { passive: false });
    btn.addEventListener('mouseup', onUp);
    btn.addEventListener('touchend', onUp, { passive: false });
    return {
      el: btn,
      destroy: function () {
        btn.removeEventListener('mousedown', onDown);
        btn.removeEventListener('touchstart', onDown);
        btn.removeEventListener('mouseup', onUp);
        btn.removeEventListener('touchend', onUp);
      }
    };
  }

  function requestMotionPermissionUI(wrap, onGranted, onDenied) {
    var btn = el('button', 'm-big-btn', 'Enable motion sensor');
    wrap.appendChild(btn);
    function onClick() {
      try {
        DeviceMotionEvent.requestPermission().then(function (state) {
          if (state === 'granted') {
            btn.parentNode && btn.parentNode.removeChild(btn);
            safeCall(onGranted);
          } else {
            btn.parentNode && btn.parentNode.removeChild(btn);
            safeCall(onDenied);
          }
        }).catch(function () {
          btn.parentNode && btn.parentNode.removeChild(btn);
          safeCall(onDenied);
        });
      } catch (e) {
        btn.parentNode && btn.parentNode.removeChild(btn);
        safeCall(onDenied);
      }
    }
    btn.addEventListener('click', onClick);
    return {
      destroy: function () { btn.removeEventListener('click', onClick); }
    };
  }

  // =======================================================================
  // SHAKE MISSION
  // =======================================================================

  function startShake(container, cfg, opts, handle) {
    var difficulty = cfg.difficulty || 1;
    var target = difficulty <= 1 ? 20 : (difficulty === 2 ? 35 : 50);
    var count = 0;

    var wrap = el('div', 'm-mission m-shake');
    container.appendChild(wrap);
    var ui = makeCounterUI(wrap, opts);
    ui.setCount(count, target);

    function bump() {
      count++;
      ui.setCount(count, target);
      if (count >= target) {
        safeCall(opts.onComplete);
      }
    }

    var listening = false;
    var lastShake = 0;
    var motionHandler = null;

    function attachMotion() {
      motionHandler = function (e) {
        var acc = e.accelerationIncludingGravity || e.acceleration;
        if (!acc) return;
        var mag = Math.sqrt(
          (acc.x || 0) * (acc.x || 0) +
          (acc.y || 0) * (acc.y || 0) +
          (acc.z || 0) * (acc.z || 0)
        );
        var now = Date.now();
        if (mag > 15 && (now - lastShake) > 250) {
          lastShake = now;
          bump();
        }
      };
      window.addEventListener('devicemotion', motionHandler);
      listening = true;
    }

    function fallbackTap() {
      var fb = buildFallbackButton(wrap, 'TAP FAST', bump);
      handle.addCleanup(fb.destroy);
    }

    try {
      if (!motionAvailable()) {
        fallbackTap();
      } else if (needsMotionPermission()) {
        var permUI = requestMotionPermissionUI(wrap, function () {
          try { attachMotion(); } catch (e) { fallbackTap(); }
        }, function () {
          fallbackTap();
        });
        handle.addCleanup(permUI.destroy);
      } else {
        attachMotion();
      }
    } catch (e) {
      fallbackTap();
    }

    handle.addCleanup(function () {
      if (listening && motionHandler) {
        window.removeEventListener('devicemotion', motionHandler);
      }
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // STEPS MISSION
  // =======================================================================

  function startSteps(container, cfg, opts, handle) {
    var difficulty = cfg.difficulty || 1;
    var target = difficulty <= 1 ? 10 : (difficulty === 2 ? 20 : 30);
    var count = 0;

    var wrap = el('div', 'm-mission m-steps');
    container.appendChild(wrap);
    var ui = makeCounterUI(wrap, opts);
    ui.setCount(count, target);

    function bump() {
      count++;
      ui.setCount(count, target);
      if (count >= target) {
        safeCall(opts.onComplete);
      }
    }

    var motionHandler = null;
    var listening = false;
    var lastStep = 0;
    var filtered = 0;
    var lowPassAlpha = 0.15;
    var risingEdge = false;
    var STEP_THRESHOLD = 11.5; // m/s^2 above which we consider a peak
    var MIN_INTERVAL = 350; // ms

    function attachMotion() {
      motionHandler = function (e) {
        var acc = e.accelerationIncludingGravity || e.acceleration;
        if (!acc) return;
        var mag = Math.sqrt(
          (acc.x || 0) * (acc.x || 0) +
          (acc.y || 0) * (acc.y || 0) +
          (acc.z || 0) * (acc.z || 0)
        );
        // low-pass filter
        filtered = filtered + lowPassAlpha * (mag - filtered);
        var now = Date.now();
        if (filtered > STEP_THRESHOLD && !risingEdge && (now - lastStep) > MIN_INTERVAL) {
          risingEdge = true;
          lastStep = now;
          bump();
        } else if (filtered < STEP_THRESHOLD * 0.85) {
          risingEdge = false;
        }
      };
      window.addEventListener('devicemotion', motionHandler);
      listening = true;
    }

    function fallbackHold() {
      var fb = buildHoldButton(wrap, 'PRESS & RELEASE\nto step', bump, 0);
      handle.addCleanup(fb.destroy);
    }

    try {
      if (!motionAvailable()) {
        fallbackHold();
      } else if (needsMotionPermission()) {
        var permUI = requestMotionPermissionUI(wrap, function () {
          try { attachMotion(); } catch (e) { fallbackHold(); }
        }, function () {
          fallbackHold();
        });
        handle.addCleanup(permUI.destroy);
      } else {
        attachMotion();
      }
    } catch (e) {
      fallbackHold();
    }

    handle.addCleanup(function () {
      if (listening && motionHandler) {
        window.removeEventListener('devicemotion', motionHandler);
      }
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // SQUATS MISSION
  // =======================================================================

  function startSquats(container, cfg, opts, handle) {
    var difficulty = cfg.difficulty || 1;
    var target = difficulty <= 1 ? 5 : (difficulty === 2 ? 10 : 15);
    var count = 0;

    var wrap = el('div', 'm-mission m-squats');
    container.appendChild(wrap);
    var ui = makeCounterUI(wrap, opts);
    ui.setCount(count, target);

    function bump() {
      count++;
      ui.setCount(count, target);
      if (count >= target) {
        safeCall(opts.onComplete);
      }
    }

    var motionHandler = null;
    var listening = false;
    var lastRep = 0;
    var MIN_INTERVAL = 1000;
    var phase = 'idle'; // idle -> down -> up -> (rep counted)
    var DOWN_THRESHOLD = 13; // strong accel = moving down fast / bottom of squat
    var UP_THRESHOLD = 13;

    function attachMotion() {
      motionHandler = function (e) {
        var acc = e.accelerationIncludingGravity || e.acceleration;
        if (!acc) return;
        var mag = Math.sqrt(
          (acc.x || 0) * (acc.x || 0) +
          (acc.y || 0) * (acc.y || 0) +
          (acc.z || 0) * (acc.z || 0)
        );
        var now = Date.now();
        if (phase === 'idle' && mag > DOWN_THRESHOLD) {
          phase = 'down';
        } else if (phase === 'down' && mag > UP_THRESHOLD) {
          // second strong pulse = coming back up
          if (now - lastRep > MIN_INTERVAL) {
            phase = 'idle';
            lastRep = now;
            bump();
          } else {
            phase = 'idle';
          }
        } else if (phase === 'down' && (now - lastRep) > 3000) {
          // timeout, reset
          phase = 'idle';
        }
      };
      window.addEventListener('devicemotion', motionHandler);
      listening = true;
    }

    function fallbackHold() {
      var fb = buildHoldButton(wrap, 'HOLD 2s = 1 SQUAT', bump, 2000);
      handle.addCleanup(fb.destroy);
    }

    try {
      if (!motionAvailable()) {
        fallbackHold();
      } else if (needsMotionPermission()) {
        var permUI = requestMotionPermissionUI(wrap, function () {
          try { attachMotion(); } catch (e) { fallbackHold(); }
        }, function () {
          fallbackHold();
        });
        handle.addCleanup(permUI.destroy);
      } else {
        attachMotion();
      }
    } catch (e) {
      fallbackHold();
    }

    handle.addCleanup(function () {
      if (listening && motionHandler) {
        window.removeEventListener('devicemotion', motionHandler);
      }
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // Camera helpers shared by qr / photo
  // =======================================================================

  function stopStream(stream) {
    if (!stream) return;
    try {
      stream.getTracks().forEach(function (t) { t.stop(); });
    } catch (e) { /* ignore */ }
  }

  function startCamera(videoEl, facingMode) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error('no getUserMedia'));
    }
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: facingMode || 'environment' },
      audio: false
    }).then(function (stream) {
      videoEl.srcObject = stream;
      videoEl.setAttribute('playsinline', 'true');
      videoEl.muted = true;
      return videoEl.play().then(function () { return stream; }).catch(function () { return stream; });
    });
  }

  function randomCode(len) {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var s = '';
    for (var i = 0; i < len; i++) s += chars.charAt(randInt(0, chars.length - 1));
    return s;
  }

  function buildCodeFallback(wrap, onSuccess) {
    var code = randomCode(6);
    var box = el('div', 'm-mission-fallback');
    var label = el('div', 'm-prompt', 'Camera unavailable. Type this code:');
    var codeEl = el('div', 'm-code', code);
    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'm-input';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'characters');
    input.maxLength = 6;
    var btn = el('button', 'm-key', 'Submit');
    btn.type = 'button';
    box.appendChild(label);
    box.appendChild(codeEl);
    box.appendChild(input);
    box.appendChild(btn);
    wrap.appendChild(box);

    var status = makeStatus(wrap);

    function submit() {
      if (input.value.trim().toUpperCase() === code) {
        status.set('Correct!', 'ok');
        safeCall(onSuccess);
      } else {
        status.set('Not matching, try again', 'error');
        flashWrong(box);
      }
    }
    btn.addEventListener('click', submit);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submit();
    });

    return {
      destroy: function () {
        btn.removeEventListener('click', submit);
      }
    };
  }

  // =======================================================================
  // QR MISSION
  // =======================================================================

  function startQr(container, cfg, opts, handle) {
    var wrap = el('div', 'm-mission m-qr');
    container.appendChild(wrap);
    var progress = makeProgress(wrap);
    progress.set('Scan a code to finish');
    if (opts.preview) wrap.appendChild(el('div', 'm-note', 'Preview mode'));

    var done = false;
    var stream = null;
    var pollTimer = null;

    function finish() {
      if (done) return;
      done = true;
      safeCall(opts.onProgress, 1, 1);
      safeCall(opts.onComplete);
    }

    function useFallback() {
      var fb = buildCodeFallback(wrap, finish);
      handle.addCleanup(fb.destroy);
    }

    try {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        useFallback();
      } else {
        var video = document.createElement('video');
        video.className = 'm-video';
        wrap.appendChild(video);
        var status = makeStatus(wrap);

        startCamera(video, 'environment').then(function (s) {
          stream = s;
          var detector;
          try {
            detector = new window.BarcodeDetector();
          } catch (e) {
            stopStream(stream);
            clearContainer(wrap);
            useFallback();
            return;
          }
          status.set('Point camera at a code…');
          pollTimer = setInterval(function () {
            if (done) return;
            detector.detect(video).then(function (codes) {
              if (!done && codes && codes.length) {
                status.set('Code detected!', 'ok');
                finish();
              }
            }).catch(function () { /* ignore per-frame errors */ });
          }, 300);
        }).catch(function () {
          clearContainer(wrap);
          useFallback();
        });
      }
    } catch (e) {
      useFallback();
    }

    handle.addCleanup(function () {
      if (pollTimer) clearInterval(pollTimer);
      stopStream(stream);
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // PHOTO MISSION (+ setup)
  // =======================================================================

  var PHOTO_HASH_SIZE = 64; // 64x64 grayscale

  function computeGrayscaleHash(video, canvas) {
    var ctx = canvas.getContext('2d');
    canvas.width = PHOTO_HASH_SIZE;
    canvas.height = PHOTO_HASH_SIZE;
    ctx.drawImage(video, 0, 0, PHOTO_HASH_SIZE, PHOTO_HASH_SIZE);
    var imgData = ctx.getImageData(0, 0, PHOTO_HASH_SIZE, PHOTO_HASH_SIZE);
    var data = imgData.data;
    var gray = new Array(PHOTO_HASH_SIZE * PHOTO_HASH_SIZE);
    for (var i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    }
    return gray;
  }

  function previewDataUrl(video, canvas, size) {
    size = size || 96;
    var ctx = canvas.getContext('2d');
    canvas.width = size;
    canvas.height = size;
    ctx.drawImage(video, 0, 0, size, size);
    try {
      return canvas.toDataURL('image/jpeg', 0.6);
    } catch (e) {
      return '';
    }
  }

  function compareGray(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    var n = a.length;
    var sumDiff = 0;
    for (var i = 0; i < n; i++) {
      sumDiff += Math.abs(a[i] - b[i]);
    }
    var meanDiff = sumDiff / n; // 0..255
    var similarity = 1 - (meanDiff / 255);
    return Math.max(0, Math.min(1, similarity));
  }

  function Missions_needsSetup(type) {
    if (type !== 'photo') return false;
    try {
      var ref = getStore().getRaw('photoRef');
      return !ref;
    } catch (e) {
      return true;
    }
  }

  function Missions_setup(containerEl, type, onDone) {
    clearContainer(containerEl);
    if (type !== 'photo') {
      safeCall(onDone);
      return { destroy: noop };
    }

    var handle = makeHandle();
    var wrap = el('div', 'm-mission m-photo-setup');
    containerEl.appendChild(wrap);
    wrap.appendChild(el('div', 'm-prompt', 'Point the camera at a spot you\'ll register (e.g. bathroom sink, kitchen counter), then capture.'));

    var video = document.createElement('video');
    video.className = 'm-video';
    wrap.appendChild(video);
    var canvas = document.createElement('canvas');
    canvas.style.display = 'none';
    wrap.appendChild(canvas);

    var status = makeStatus(wrap);
    var stream = null;
    var captureBtn = el('button', 'm-big-btn', 'Capture reference photo');
    captureBtn.type = 'button';
    wrap.appendChild(captureBtn);

    function onCapture() {
      try {
        var gray = computeGrayscaleHash(video, canvas);
        var preview = previewDataUrl(video, canvas, 96);
        getStore().setRaw('photoRef', { hash: gray, preview: preview, ts: Date.now() });
        status.set('Reference photo saved!', 'ok');
        stopStream(stream);
        setTimeout(function () { safeCall(onDone); }, 400);
      } catch (e) {
        status.set('Could not capture. Try again.', 'error');
      }
    }

    captureBtn.addEventListener('click', onCapture);
    handle.addCleanup(function () { captureBtn.removeEventListener('click', onCapture); });

    startCamera(video, 'environment').then(function (s) {
      stream = s;
      status.set('Camera ready — tap capture');
    }).catch(function () {
      status.set('Camera unavailable on this device. Registration requires a camera.', 'error');
      captureBtn.disabled = true;
    });

    handle.addCleanup(function () {
      stopStream(stream);
      clearContainer(wrap);
    });

    return handle;
  }

  function startPhoto(container, cfg, opts, handle) {
    var wrap = el('div', 'm-mission m-photo');
    container.appendChild(wrap);
    var progress = makeProgress(wrap);
    progress.set('Match your registered spot');
    if (opts.preview) wrap.appendChild(el('div', 'm-note', 'Preview mode'));

    var ref = null;
    try { ref = getStore().getRaw('photoRef'); } catch (e) { ref = null; }

    if (!ref || !ref.hash) {
      wrap.appendChild(el('div', 'm-status m-status-error', 'No reference photo registered. Please set up this mission first.'));
      handle.addCleanup(function () { clearContainer(wrap); });
      return;
    }

    var done = false;
    var stream = null;

    function finish() {
      if (done) return;
      done = true;
      safeCall(opts.onProgress, 1, 1);
      safeCall(opts.onComplete);
    }

    function useFallback() {
      var fb = buildCodeFallback(wrap, finish);
      handle.addCleanup(fb.destroy);
    }

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        useFallback();
      } else {
        var video = document.createElement('video');
        video.className = 'm-video';
        wrap.appendChild(video);
        var canvas = document.createElement('canvas');
        canvas.style.display = 'none';
        wrap.appendChild(canvas);

        var status = makeStatus(wrap);
        var captureBtn = el('button', 'm-big-btn', 'Capture & compare');
        captureBtn.type = 'button';
        wrap.appendChild(captureBtn);

        function onCapture() {
          try {
            var gray = computeGrayscaleHash(video, canvas);
            var sim = compareGray(gray, ref.hash);
            var pct = Math.round(sim * 100);
            if (sim >= 0.60) {
              status.set('Match! ' + pct + '% similar', 'ok');
              stopStream(stream);
              finish();
            } else {
              status.set('Only ' + pct + '% similar — try to match the angle/spot again', 'error');
              flashWrong(wrap);
            }
          } catch (e) {
            status.set('Could not analyze photo, try again', 'error');
          }
        }

        captureBtn.addEventListener('click', onCapture);
        handle.addCleanup(function () { captureBtn.removeEventListener('click', onCapture); });

        startCamera(video, 'environment').then(function (s) {
          stream = s;
          status.set('Camera ready — line up the shot');
        }).catch(function () {
          clearContainer(wrap);
          progress.set('Match your registered spot');
          if (opts.preview) wrap.appendChild(el('div', 'm-note', 'Preview mode'));
          useFallback();
        });
      }
    } catch (e) {
      useFallback();
    }

    handle.addCleanup(function () {
      stopStream(stream);
      clearContainer(wrap);
    });
  }

  // =======================================================================
  // NONE MISSION
  // =======================================================================

  function startNone(container, cfg, opts, handle) {
    var wrap = el('div', 'm-mission m-none');
    container.appendChild(wrap);
    wrap.appendChild(el('div', 'm-prompt', 'No mission — just press dismiss.'));
    handle.addCleanup(function () { clearContainer(wrap); });
    // "Complete" immediately so any caller relying on onComplete still works,
    // but we do not auto-call it since the app's dismiss button handles this
    // mission type directly. We still expose progress for consistency.
    safeCall(opts.onProgress, 1, 1);
  }

  // =======================================================================
  // Public API
  // =======================================================================

  var STARTERS = {
    none: startNone,
    math: startMath,
    memory: startMemory,
    typing: startTyping,
    shake: startShake,
    steps: startSteps,
    squats: startSquats,
    qr: startQr,
    photo: startPhoto
  };

  var Missions = {
    list: function () {
      // return a deep-ish copy so callers can't mutate the catalog
      return CATALOG.map(function (m) {
        return { type: m.type, name: m.name, icon: m.icon, desc: m.desc };
      });
    },

    needsSetup: function (type) {
      return Missions_needsSetup(type);
    },

    setup: function (containerEl, type, onDone) {
      return Missions_setup(containerEl, type, onDone);
    },

    start: function (containerEl, missionCfg, opts) {
      opts = opts || {};
      missionCfg = missionCfg || {};
      var cfg = {
        type: missionCfg.type || 'none',
        difficulty: missionCfg.difficulty || 1,
        rounds: missionCfg.rounds || 1
      };

      clearContainer(containerEl);
      var handle = makeHandle();
      var started = false;

      try {
        var starter = STARTERS[cfg.type] || startNone;
        starter(containerEl, cfg, opts, handle);
        started = true;
      } catch (e) {
        // Never throw — degrade to a no-op "none" mission so the alarm
        // can still be dismissed.
        try {
          clearContainer(containerEl);
          startNone(containerEl, cfg, opts, handle);
        } catch (e2) { /* give up gracefully */ }
      }

      return {
        destroy: function () {
          handle.destroy();
        }
      };
    }
  };

  window.Missions = Missions;
})();
