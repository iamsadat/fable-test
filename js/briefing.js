window.Briefing = (function() {
  // Original motivational quotes (not famous or copyrighted)
  const quotes = [
    "Every morning you wake up is a chance to write a better day than yesterday.",
    "Your alarm is just a gentle nudge from your future self.",
    "Getting up now means more time to be the person you want to be.",
    "Mornings are when champions are made—one small decision at a time.",
    "The hardest part is opening your eyes. Everything after that is momentum.",
    "You've survived 100% of your worst mornings. You've got this.",
    "Your bed will still be there tonight. Your dreams are waiting now.",
    "Waking up early is an investment in yourself that always pays dividends.",
    "The world is quietest in the morning. Use it to listen to yourself.",
    "Your best ideas come after you get moving. Go find them.",
    "Success is just a series of mornings where you choose yourself.",
    "The sunrise doesn't wait. Neither does your potential.",
    "You are more capable at 6am than you think you are at midnight.",
    "Rise up. Be grateful. Crush it. Repeat.",
    "Your future self is cheering you on right now. Don't let them down.",
    "Mornings are proof that you can do hard things.",
    "Rest is over. Time to be unstoppable.",
    "You're not tired. You're just about to be amazing.",
    "The best mornings start with a choice to be better.",
    "Wake up with purpose. Go to bed with pride."
  ];

  // Zodiac signs
  const zodiacSigns = [
    'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
    'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
  ];

  const zodiacEmojis = {
    'Aries': '♈', 'Taurus': '♉', 'Gemini': '♊', 'Cancer': '♋',
    'Leo': '♌', 'Virgo': '♍', 'Libra': '♎', 'Scorpio': '♏',
    'Sagittarius': '♐', 'Capricorn': '♑', 'Aquarius': '♒', 'Pisces': '♓'
  };

  // Seeded PRNG for deterministic results
  function seededRandom(seed) {
    const x = Math.sin(seed) * 10000;
    return x - Math.floor(x);
  }

  // Weather code to emoji + description
  function mapWeatherCode(code) {
    const codeNum = parseInt(code);
    if (codeNum === 0) return { emoji: '☀️', text: 'Clear' };
    if (codeNum >= 1 && codeNum <= 3) return { emoji: '⛅', text: 'Partly cloudy' };
    if (codeNum === 45 || codeNum === 48) return { emoji: '🌫️', text: 'Foggy' };
    if (codeNum >= 51 && codeNum <= 67) return { emoji: '🌧️', text: 'Rainy' };
    if (codeNum >= 71 && codeNum <= 77) return { emoji: '❄️', text: 'Snowy' };
    if (codeNum >= 80 && codeNum <= 82) return { emoji: '🌦️', text: 'Showers' };
    if (codeNum >= 95) return { emoji: '⛈️', text: 'Thunderstorms' };
    return { emoji: '🌡️', text: 'Weather' };
  }

  // Generate deterministic horoscope
  function generateHoroscope(sign, dateStr) {
    const seed = dateStr.charCodeAt(0) + dateStr.charCodeAt(dateStr.length - 1) + zodiacSigns.indexOf(sign);

    const moods = [
      'optimistic', 'energetic', 'reflective', 'social', 'creative',
      'focused', 'peaceful', 'adventurous', 'ambitious', 'curious'
    ];

    const focuses = [
      'relationships', 'career goals', 'personal growth', 'finances',
      'health', 'creativity', 'communication', 'family', 'self-care', 'new opportunities'
    ];

    const advices = [
      "Trust your instincts today.",
      "Open yourself to new possibilities.",
      "This is your moment to shine.",
      "Take bold action on what matters.",
      "Listen more than you speak.",
      "Be kind to yourself first.",
      "Your patience will be rewarded.",
      "Don't shy away from challenges.",
      "Embrace the unexpected today.",
      "Your efforts are noticed."
    ];

    const moodIdx = Math.floor(seededRandom(seed + 1) * moods.length);
    const focusIdx = Math.floor(seededRandom(seed + 2) * focuses.length);
    const adviceIdx = Math.floor(seededRandom(seed + 3) * advices.length);
    const luckyNum = Math.floor(seededRandom(seed + 4) * 99) + 1;
    const colors = ['red', 'blue', 'green', 'gold', 'silver', 'purple', 'pink', 'white', 'orange', 'emerald'];
    const colorIdx = Math.floor(seededRandom(seed + 5) * colors.length);

    const mood = moods[moodIdx];
    const focus = focuses[focusIdx];
    const advice = advices[adviceIdx];
    const luckyColor = colors[colorIdx];

    return `You're feeling ${mood} today, with focus on ${focus}. ${advice} Your lucky number is ${luckyNum}, and wear ${luckyColor}.`;
  }

  // Get quote for today
  function getQuoteForToday() {
    const now = new Date();
    const dayOfYear = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 86400000);
    return quotes[dayOfYear % quotes.length];
  }

  // Get greeting based on hour
  function getGreeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  // Format current date and time
  function formatDateTime() {
    const now = new Date();
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
                    'July', 'August', 'September', 'October', 'November', 'December'];

    const dayName = days[now.getDay()];
    const monthName = months[now.getMonth()];
    const date = now.getDate();

    const hours = String(now.getHours()).padStart(2, '0');
    const mins = String(now.getMinutes()).padStart(2, '0');

    return {
      full: `${dayName}, ${monthName} ${date}`,
      time: `${hours}:${mins}`
    };
  }

  // Create greeting card
  function createGreetingCard() {
    const card = document.createElement('div');
    card.className = 'b-card b-greeting';

    const dt = formatDateTime();
    const greeting = getGreeting();

    card.innerHTML = `
      <div class="b-greeting-main">
        <h2>${greeting}</h2>
        <p>${dt.full}</p>
      </div>
      <div class="b-greeting-time">${dt.time}</div>
    `;

    // Update time every minute
    const updateTime = () => {
      const dt = formatDateTime();
      const timeEl = card.querySelector('.b-greeting-time');
      if (timeEl) timeEl.textContent = dt.time;
    };
    setInterval(updateTime, 60000);

    return card;
  }

  // Create wake-up stats card
  function createStatsCard() {
    const card = document.createElement('div');
    card.className = 'b-card b-stats';

    const history = window.Store ? window.Store.getHistory() : [];

    // Count dismissals in last 7 days
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentDismissals = history.filter(event =>
      event.type === 'dismiss' && event.timestamp > sevenDaysAgo
    ).length;

    // Calculate current wake streak
    let streak = 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let checkDate = new Date(today);

    while (true) {
      const dayStart = checkDate.getTime();
      const dayEnd = dayStart + 24 * 60 * 60 * 1000;
      const dayDismissals = history.filter(e =>
        e.type === 'dismiss' && e.timestamp >= dayStart && e.timestamp < dayEnd
      ).length;
      if (dayDismissals === 0) break;
      streak++;
      checkDate.setDate(checkDate.getDate() - 1);
    }

    // Average seconds to dismiss
    const dismissEvents = history.filter(e => e.type === 'dismiss');
    let avgSeconds = 0;
    if (dismissEvents.length > 0) {
      const totalSeconds = dismissEvents.reduce((sum, e) => sum + (e.durationSec || 0), 0);
      avgSeconds = Math.round(totalSeconds / dismissEvents.length);
    }

    const avgDisplay = avgSeconds > 0 ? `${avgSeconds}s` : 'N/A';

    card.innerHTML = `
      <div class="b-stats-row">
        <div class="b-stat-item">
          <div class="b-stat-label">This week</div>
          <div class="b-stat-value">${recentDismissals}</div>
        </div>
        <div class="b-stat-item">
          <div class="b-stat-label">Wake streak</div>
          <div class="b-stat-value">${streak}</div>
        </div>
        <div class="b-stat-item">
          <div class="b-stat-label">Avg to dismiss</div>
          <div class="b-stat-value">${avgDisplay}</div>
        </div>
      </div>
    `;

    return card;
  }

  // Create weather card
  function createWeatherCard() {
    const card = document.createElement('div');
    card.className = 'b-card b-weather';

    const settings = window.Store ? window.Store.getSettings() : {};

    if (!settings.weatherOptIn) {
      card.innerHTML = `
        <p class="b-weather-prompt">Enable weather to see your local forecast</p>
        <button class="b-weather-btn">Enable weather</button>
      `;

      const btn = card.querySelector('.b-weather-btn');
      btn.addEventListener('click', () => {
        if (window.Store) {
          window.Store.saveSettings({ weatherOptIn: true });
          // Re-render
          if (window.Briefing && window.Briefing.render) {
            const container = document.querySelector('#briefing-container');
            if (container) window.Briefing.render(container);
          }
        }
      });

      return card;
    }

    // Weather is opted in, fetch it
    card.innerHTML = '<p class="b-weather-loading">Loading weather...</p>';

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto`;

        fetch(url)
          .then(res => res.json())
          .then(data => {
            const current = data.current;
            const daily = data.daily;
            const todayMax = daily.temperature_2m_max[0];
            const todayMin = daily.temperature_2m_min[0];
            const temp = Math.round(current.temperature_2m);
            const code = current.weather_code;
            const wind = Math.round(current.wind_speed_10m);

            const weather = mapWeatherCode(code);

            card.innerHTML = `
              <div class="b-weather-header">
                <span class="b-weather-emoji">${weather.emoji}</span>
                <div class="b-weather-main">
                  <div class="b-weather-temp">${temp}°</div>
                  <div class="b-weather-condition">${weather.text}</div>
                </div>
              </div>
              <div class="b-weather-details">
                <span>High ${todayMax}° / Low ${todayMin}°</span>
                <span>Wind ${wind} km/h</span>
              </div>
            `;
          })
          .catch(() => {
            card.innerHTML = '<p class="b-weather-error">Unable to load weather</p>';
          });
      },
      () => {
        card.innerHTML = '<p class="b-weather-error">Location access denied</p>';
      }
    );

    return card;
  }

  // Create horoscope card
  function createHoroscopeCard() {
    const card = document.createElement('div');
    card.className = 'b-card b-horoscope';

    const settings = window.Store ? window.Store.getSettings() : {};
    const selectedSign = settings.zodiac || 'Aries';

    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const horoscope = generateHoroscope(selectedSign, dateStr);
    const emoji = zodiacEmojis[selectedSign] || '♈';

    const selectEl = document.createElement('select');
    selectEl.className = 'b-horoscope-select';

    zodiacSigns.forEach(sign => {
      const opt = document.createElement('option');
      opt.value = sign;
      opt.textContent = `${zodiacEmojis[sign]} ${sign}`;
      opt.selected = sign === selectedSign;
      selectEl.appendChild(opt);
    });

    selectEl.addEventListener('change', (e) => {
      if (window.Store) {
        window.Store.saveSettings({ zodiac: e.target.value });
        // Re-render to update horoscope
        const container = document.querySelector('#briefing-container');
        if (container && window.Briefing) {
          window.Briefing.render(container);
        }
      }
    });

    const contentDiv = document.createElement('div');
    contentDiv.className = 'b-horoscope-content';
    contentDiv.innerHTML = `
      <h3>${emoji} ${selectedSign}</h3>
      <p>${horoscope}</p>
    `;

    card.appendChild(selectEl);
    card.appendChild(contentDiv);

    return card;
  }

  // Create quote card
  function createQuoteCard() {
    const card = document.createElement('div');
    card.className = 'b-card b-quote';

    const quote = getQuoteForToday();

    card.innerHTML = `<p>"${quote}"</p>`;

    return card;
  }

  // Main render function
  function render(containerEl) {
    if (!containerEl) return;

    containerEl.innerHTML = '';

    const greeting = createGreetingCard();
    const stats = createStatsCard();
    const weather = createWeatherCard();
    const horoscope = createHoroscopeCard();
    const quote = createQuoteCard();

    containerEl.appendChild(greeting);
    containerEl.appendChild(stats);
    containerEl.appendChild(weather);
    containerEl.appendChild(horoscope);
    containerEl.appendChild(quote);
  }

  return {
    render: render
  };
})();
