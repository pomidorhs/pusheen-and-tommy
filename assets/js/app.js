/**
 * Основная интерактивная логика сайта Pusheen & Tommy (WEB 1.1).
 * Единый источник конфигурации: window.PT_SITE_CONFIG (сгенерирован из release-config.json).
 * Без сторонних библиотек, без Firebase, без трекеров, без innerHTML для данных конфига.
 */
(function () {
  'use strict';

  const cfg = window.PT_SITE_CONFIG || {};
  const THEME_KEY = 'pt_web_theme';
  const SEASON_KEY = 'pt_web_season';

  /* Safe localStorage wrappers */
  function readStore(key, fallback) {
    try {
      const val = window.localStorage.getItem(key);
      return val || fallback;
    } catch (_) {
      return fallback;
    }
  }
  function writeStore(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch (_) {
      /* ignore unavailable storage */
    }
  }

  /* Safe URL helper (prevents javascript: or broken external links) */
  function safeHttpsUrl(url) {
    if (!url || typeof url !== 'string') return '';
    try {
      const u = new URL(url);
      return u.protocol === 'https:' ? u.href : '';
    } catch (_) {
      return '';
    }
  }

  function compareSemver(a, b) {
    const pa = String(a || '').split('.').map(Number);
    const pb = String(b || '').split('.').map(Number);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const da = Number.isFinite(pa[i]) ? pa[i] : 0;
      const db = Number.isFinite(pb[i]) ? pb[i] : 0;
      if (da !== db) return da < db ? -1 : 1;
    }
    return 0;
  }

  /**
   * Возвращает статус отдельного игрового материала по его собственной версии появления (introducedIn).
   * Материал 1.4.0 НИКОГДА не превращается в предпросмотр 1.5.0 при обновлении publicVersion -> 1.4.0!
   */
  function itemPreviewVersion(introducedIn) {
    if (!introducedIn || !cfg.publicVersion) return '';
    if (compareSemver(introducedIn, cfg.publicVersion) <= 0) return '';
    if (!cfg.previewActive || !cfg.previewVersion) return '';
    if (compareSemver(introducedIn, cfg.previewVersion) > 0) return '';
    return introducedIn;
  }

  /* ============================================================
     1. THEME (auto | light | dark)
     ============================================================ */
  const sysDark = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  let themePref = readStore(THEME_KEY, 'auto');
  if (!['auto', 'light', 'dark'].includes(themePref)) themePref = 'auto';

  function resolvedTheme(pref) {
    if (pref === 'light' || pref === 'dark') return pref;
    return (sysDark && sysDark.matches) ? 'dark' : 'light';
  }

  function applyTheme(pref) {
    themePref = pref;
    const actual = resolvedTheme(pref);
    document.documentElement.setAttribute('data-theme', actual);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', actual === 'dark' ? '#211A18' : '#FFF8F2');

    document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-theme-btn') === pref ? 'true' : 'false');
    });
    const mobBtn = document.getElementById('mobile-theme-cycle');
    if (mobBtn) {
      const label = pref === 'auto' ? 'Тема: авто (нажмите для смены)' : (pref === 'light' ? 'Тема: светлая (нажмите для смены)' : 'Тема: тёмная (нажмите для смены)');
      mobBtn.setAttribute('aria-label', label);
      mobBtn.setAttribute('title', label);
    }
  }

  if (sysDark && typeof sysDark.addEventListener === 'function') {
    sysDark.addEventListener('change', () => {
      if (themePref === 'auto') applyTheme('auto');
    });
  }

  /* ============================================================
     2. SEASON NewYear2027 (absolute MSK timestamps, smart boundary timer)
     ============================================================ */
  const seasonDates = cfg.seasonDates || {
    startMs: Date.parse('2026-12-01T00:00:00+03:00'),
    claimEndMs: Date.parse('2027-01-04T00:00:00+03:00'),
    winterEndMs: Date.parse('2027-02-01T00:00:00+03:00')
  };
  let seasonPref = readStore(SEASON_KEY, cfg.seasonModeDefault || 'auto');
  if (!['auto', 'normal', 'winter'].includes(seasonPref)) seasonPref = 'auto';
  let seasonTimerId = 0;

  function currentNowMs() {
    return Date.now();
  }

  function getSeasonWindow(nowMs) {
    return {
      claimOpen: nowMs >= seasonDates.startMs && nowMs < seasonDates.claimEndMs,
      winter: nowMs >= seasonDates.startMs && nowMs < seasonDates.winterEndMs,
      ended: nowMs >= seasonDates.winterEndMs
    };
  }

  function isWinterVisualActive() {
    if (seasonPref === 'winter') return true;
    if (seasonPref === 'normal') return false;
    return getSeasonWindow(currentNowMs()).winter;
  }

  function scheduleNextSeasonBoundary() {
    if (seasonTimerId) {
      clearTimeout(seasonTimerId);
      seasonTimerId = 0;
    }
    const now = currentNowMs();
    const next = [seasonDates.startMs, seasonDates.claimEndMs, seasonDates.winterEndMs]
      .find((t) => t > now);
    if (!next) return;
    // Cap timeout at 24h so no overflow on long intervals
    const delayMs = Math.min(next - now + 50, 86_400_000);
    seasonTimerId = setTimeout(() => {
      renderHero();
      scheduleNextSeasonBoundary();
    }, delayMs);
  }

  /* ============================================================
     3. HONEST 12-STATE ROOM MATRIX
        3 (Пушин | Томми | Вместе) × 2 (День | Вечер) × 2 (Обычный | Зима)
        Каждая комбинация имеет СОБСТВЕННОЕ честное изображение!
     ============================================================ */
  const HERO_MATRIX = {
    pusheen: {
      normal: {
        day:   { src: 'assets/images/hero-pusheen-room.webp', contain: false, caption: 'Домик Пушин · солнечный день', alt: 'Пушин сидит на диване-облачке в своей светлой комнате' },
        night: { src: 'assets/images/hero-evening-room.webp', contain: false, caption: 'Домик Пушин · вечер у ночника', alt: 'Пушин отдыхает в вечерней комнате со звёздным небом за окном' }
      },
      winter: {
        day:   { src: 'assets/images/winter-pusheen-day.webp', mobSrc: 'assets/images/winter-pusheen-day-mob.webp', contain: false, caption: 'Зимний домик · Пушин Снегурочка', alt: 'Пушин в костюме Снегурочки в зимней комнате с ёлкой, камином и снегом за окном' },
        night: { src: 'assets/images/winter-pusheen-night.webp', mobSrc: 'assets/images/winter-pusheen-night-mob.webp', contain: false, caption: 'Зимний вечер · Пушин у камина', alt: 'Пушин Снегурочка в ночной зимней комнате с луной за окном, камином и ёлкой' }
      }
    },
    tommy: {
      normal: {
        day:   { src: 'assets/images/hero-tommy-room.webp', contain: false, caption: 'Домик Томми · спокойный полдень', alt: 'Томми с прикрытыми глазками сидит на диване-облачке' },
        night: { src: 'assets/images/tommy-evening-rest.webp', mobSrc: 'assets/images/tommy-evening-rest-mob.webp', contain: false, caption: 'Домик Томми · вечер у ночника', alt: 'Томми в вечерней комнате с луной за окном, столом с ноутбуком и горящим ночником' }
      },
      winter: {
        day:   { src: 'assets/images/winter-tommy-day.webp', mobSrc: 'assets/images/winter-tommy-day-mob.webp', contain: false, caption: 'Зимний домик · Томми Дед Мороз', alt: 'Томми в костюме Деда Мороза у камина и наряженной ёлки' },
        night: { src: 'assets/images/winter-tommy-night.webp', mobSrc: 'assets/images/winter-tommy-night-mob.webp', contain: false, caption: 'Зимний вечер · Томми у ёлки', alt: 'Томми Дед Мороз в ночной зимней комнате с горящим камином и звёздами за окном' }
      }
    },
    together: {
      normal: {
        day:   { src: 'assets/images/hero-together-day.webp', mobSrc: 'assets/images/hero-together-day-mob.webp', contain: false, caption: 'Общий домик · Пушин и Томми вместе', alt: 'Пушин и Томми вдвоём на розовом коврике в солнечном общем домике' },
        night: { src: 'assets/images/room-together-night.webp', mobSrc: 'assets/images/room-together-night-mob.webp', contain: false, caption: 'Общий домик · вечер у окна', alt: 'Пушин и Томми вечером в общем домике с луной за окном и горящим ночником' }
      },
      winter: {
        day:   { src: 'assets/images/hero-winter-day.webp', mobSrc: 'assets/images/hero-winter-day-mob.webp', contain: false, caption: 'Зимний домик · ёлка и камин', alt: 'Пушин и Томми в зимнем общем домике с ёлкой, камином и снегом за окном' },
        night: { src: 'assets/images/hero-winter-night.webp', mobSrc: 'assets/images/hero-winter-night-mob.webp', contain: false, caption: 'Зимний вечер · гирлянда и звёзды', alt: 'Зимний домик ночью со звёздным окном, камином и ёлкой' }
      }
    }
  };

  const WALK_FRAMES = [
    'assets/images/hero-walk-0.webp',
    'assets/images/hero-walk-1.webp',
    'assets/images/hero-walk-2.webp'
  ];

  let heroWho = 'together';
  let heroNight = false;
  let walkPlaying = false;
  let walkIndex = 0;
  let walkTimer = 0;
  let heroSwapSeq = 0;

  const heroImg = document.getElementById('hero-img');
  const heroFrame = document.getElementById('hero-frame');
  const heroCaption = document.getElementById('hero-caption');
  const heroTimeBtn = document.getElementById('hero-time-btn');
  const heroWalkBtn = document.getElementById('hero-walk-btn');
  const seasonStrip = document.getElementById('season-strip');

  const mobileMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 640px)') : null;

  function getSaveData() {
    try { return Boolean(navigator.connection && navigator.connection.saveData); } catch (_) { return false; }
  }

  function pickSceneSrc(sc) {
    if (sc.mobSrc && mobileMq && mobileMq.matches) return sc.mobSrc;
    return sc.src;
  }

  function currentHeroScene() {
    const seasonKey = isWinterVisualActive() ? 'winter' : 'normal';
    const timeKey = heroNight ? 'night' : 'day';
    return HERO_MATRIX[heroWho][seasonKey][timeKey];
  }

  /** Предварительно декодирует изображение с защитой от гонок и ошибок загрузки */
  function swapImageSmooth(imgEl, targetSrc, targetAlt, seqGetter, expectedSeq, onDone) {
    if (!imgEl) return;
    if (imgEl.getAttribute('src') === targetSrc) {
      imgEl.alt = targetAlt;
      if (onDone) onDone();
      return;
    }
    const loader = new Image();
    loader.src = targetSrc;
    const commit = () => {
      if (seqGetter() !== expectedSeq) return;
      imgEl.src = targetSrc;
      imgEl.alt = targetAlt;
      if (onDone) onDone();
    };
    const keepPrevious = () => {
      /* При сбое загрузки сохраняем предыдущий валидный кадр, не оставляя пустой блок */
    };
    if (typeof loader.decode === 'function') {
      loader.decode().then(commit).catch(keepPrevious);
    } else {
      loader.onload = commit;
      loader.onerror = keepPrevious;
    }
  }

  function renderSeasonStrip() {
    if (!seasonStrip) return;
    const win = getSeasonWindow(currentNowMs());
    const visualWinter = isWinterVisualActive();
    const evName = seasonDates.eventName || 'NewYear2027';
    const claimEnd = seasonDates.claimEndLabelRu || '4 января 2027 года 00:00 МСК';
    const winterEnd = seasonDates.winterEndLabelRu || '1 февраля 2027 года 00:00 МСК';

    seasonStrip.textContent = '';
    if (win.claimOpen) {
      seasonStrip.hidden = false;
      const b = document.createElement('strong');
      b.textContent = `Зимний сезон ${evName}. `;
      seasonStrip.appendChild(b);
      seasonStrip.appendChild(document.createTextNode(
        `Новогодние подарки (костюмы Снегурочки и Деда Мороза, ёлочка) доступны в игре до ${claimEnd}. Зимний вид окна действует до ${winterEnd}.`
      ));
    } else if (win.winter) {
      seasonStrip.hidden = false;
      const b = document.createElement('strong');
      b.textContent = 'Зимний вид окна. ';
      seasonStrip.appendChild(b);
      seasonStrip.appendChild(document.createTextNode(
        `Раздача новогодних подарков ${evName} завершилась ${claimEnd}. Уже полученные ёлка и костюмы остаются у игроков. Зимний пейзаж за окном действует до ${winterEnd}.`
      ));
    } else if (visualWinter) {
      seasonStrip.hidden = false;
      const b = document.createElement('strong');
      b.textContent = 'Архивный зимний вид. ';
      seasonStrip.appendChild(b);
      seasonStrip.appendChild(document.createTextNode(
        `Сезонное событие ${evName} завершилось, сейчас включён ручной предпросмотр зимнего оформления.`
      ));
    } else {
      seasonStrip.hidden = true;
    }
  }

  function renderHero() {
    const winter = isWinterVisualActive();
    document.documentElement.setAttribute('data-season', winter ? 'winter' : 'normal');
    const seq = ++heroSwapSeq;

    if (walkPlaying) {
      const wSrc = WALK_FRAMES[walkIndex];
      swapImageSmooth(heroImg, wSrc, 'Прогулка Пушин и Томми по общему домику с камином', () => heroSwapSeq, seq);
      if (heroFrame) {
        heroFrame.classList.remove('room-frame--contain');
        heroFrame.setAttribute('data-snow', 'off');
      }
      if (heroCaption) heroCaption.textContent = 'Покадровый обзор прогулки · кадр ' + (walkIndex + 1) + ' из 3';
    } else {
      const sc = currentHeroScene();
      const targetSrc = pickSceneSrc(sc);
      swapImageSmooth(heroImg, targetSrc, sc.alt, () => heroSwapSeq, seq);
      if (heroFrame) {
        heroFrame.classList.toggle('room-frame--contain', Boolean(sc.contain));
        const showSnow = winter && !sc.contain && !window.PTSprings.prefersReducedMotion();
        heroFrame.setAttribute('data-snow', showSnow ? 'on' : 'off');
      }
      if (heroCaption) heroCaption.textContent = sc.caption;
    }

    document.querySelectorAll('[data-hero-who]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-hero-who') === heroWho ? 'true' : 'false');
    });
    document.querySelectorAll('[data-season-btn]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-season-btn') === seasonPref ? 'true' : 'false');
    });
    if (heroTimeBtn) {
      heroTimeBtn.setAttribute('aria-pressed', heroNight ? 'true' : 'false');
      heroTimeBtn.textContent = heroNight ? 'Вечер' : 'День';
    }
    if (heroWalkBtn) {
      heroWalkBtn.setAttribute('aria-pressed', walkPlaying ? 'true' : 'false');
      heroWalkBtn.textContent = walkPlaying ? 'Пауза · ' + (walkIndex + 1) + '/3' : 'Прогулка · 3 кадра';
    }

    renderSeasonStrip();
  }

  if (mobileMq && typeof mobileMq.addEventListener === 'function') {
    mobileMq.addEventListener('change', () => renderHero());
  }

  function stopWalk() {
    walkPlaying = false;
    if (walkTimer) {
      clearInterval(walkTimer);
      walkTimer = 0;
    }
    renderHero();
  }

  function toggleWalk() {
    if (walkPlaying) {
      stopWalk();
      return;
    }
    walkPlaying = true;
    walkIndex = 0;
    renderHero();
    if (window.PTSprings.prefersReducedMotion() || getSaveData()) return;
    walkTimer = setInterval(() => {
      if (document.hidden) return;
      walkIndex = (walkIndex + 1) % WALK_FRAMES.length;
      renderHero();
    }, 950);
  }

  /* ============================================================
     4. PETS MOMENTS
     ============================================================ */
  const PET_MOMENTS = {
    cuddle: {
      src: 'assets/images/pets-cuddle.webp',
      cover: false,
      isPreview: false,
      title: 'Вдвоём и в обнимку',
      desc: 'В общем домике Пушин и Томми могут подходить друг к другу, сталкиваться от неожиданности и обниматься с сердечками.'
    },
    date: {
      src: 'assets/images/scene-date-bistro.webp',
      cover: true,
      isPreview: false,
      title: 'Ресторан «Мур-Бистро»',
      desc: 'Раз в день котиков можно сводить на ужин при свечах и выбрать блюдо для каждого — от мороженого до хачапури по-аджарски.'
    },
    cinema: {
      src: 'assets/images/scene-cinema.webp',
      cover: true,
      isPreview: false,
      title: 'Кинотеатр на двоих',
      desc: 'Совместный поход в кино с ведёрком попкорна и тремя залами на выбор.'
    },
    wishes: {
      src: 'assets/images/scene-wishes-140.webp',
      cover: true,
      introducedIn: '1.4.0',
      title: 'Игровые желания',
      desc: 'Над питомцами появляются облачка с любимыми мини-играми и дополнительным бонусом радости за исполнение.'
    }
  };

  let momentSeq = 0;
  function selectMoment(key) {
    const m = PET_MOMENTS[key];
    if (!m) return;
    const seq = ++momentSeq;
    const img = document.getElementById('moment-img');
    const frame = document.getElementById('moment-frame');
    const title = document.getElementById('moment-title');
    const desc = document.getElementById('moment-desc');
    const tag = document.getElementById('moment-preview-tag');

    swapImageSmooth(img, m.src, m.title, () => momentSeq, seq);
    if (frame) frame.classList.toggle('is-cover', m.cover);
    if (title) title.textContent = m.title;
    if (desc) desc.textContent = m.desc;
    if (tag) {
      const pv = itemPreviewVersion(m.introducedIn);
      tag.hidden = !pv;
      tag.textContent = pv ? `Предпросмотр ${pv}` : '';
    }
    document.querySelectorAll('[data-moment]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.getAttribute('data-moment') === key ? 'true' : 'false');
    });
  }

  /* ============================================================
     5. HOME / FURNITURE / WARDROBE / WINTER TABS
     ============================================================ */
  function buildHomeTabs() {
    const roomsPv = itemPreviewVersion('1.4.0');
    const pNote = roomsPv ? ` (в обновлении ${roomsPv})` : '';
    const evName = seasonDates.eventName || 'NewYear2027';
    const claimEnd = seasonDates.claimEndLabelRu || '4 января 2027 года (МСК)';
    const winterEnd = seasonDates.winterEndLabelRu || '1 февраля 2027 года (МСК)';
    const startLbl = seasonDates.startLabelRu || '1 декабря 2026 года (МСК)';
    return {
      rooms: {
        src: 'assets/images/room-sunset.webp',
        contain: false,
        title: 'Отдельные комнаты и общий домик',
        desc: 'Сначала у Пушин и Томми два своих домика, а потом их можно поселить вместе. За окном меняется время суток, горит камин и мягко светится ночник-звёздочка.',
        points: [
          'Смена утра, дня, заката и звёздной ночи прямо за арочным окном',
          'Книжный шкафчик, глобус, столик с ноутбуком, когтеточка и лежанка-пончик',
          `Совместные сцены и анимации питомцев${pNote}`
        ]
      },
      furniture: {
        src: 'assets/images/room-furniture-editor.webp',
        contain: false,
        title: 'Редактор расстановки мебели',
        desc: 'Расставляйте мебель, ковры, декор и светильники прямо по сетке пола — с отменой и повтором шагов.',
        points: [
          'Категории: «Мебель», «Декор», «Свет» и «Ковры»',
          'Кнопки отмены, повтора и уборки предмета в инвентарь',
          'Покупка новых вещей за монетки из мини-игр и заданий'
        ]
      },
      wardrobe: {
        src: 'assets/images/wardrobe-japan-set.webp',
        contain: true,
        title: 'Гардероб, образы и аксессуары',
        desc: 'Шляпки, наряды и аксессуары можно свободно комбинировать и примерять до покупки — на обоих котиках сразу.',
        points: [
          'Тематические комплекты, береты, свитеры, шарфы и очки',
          'Раздельные слоты: шапочка, одежда и аксессуар',
          'Костюмы корректно отображаются в движении, во сне и в объятиях'
        ]
      },
      winter: {
        src: 'assets/images/hero-winter-day.webp',
        contain: false,
        title: `Новогоднее событие ${evName}`,
        desc: 'Зимнее окно с заснеженными домиками, пушистая ёлочка с гирляндой и комплекты Снегурочки и Деда Мороза.',
        points: [
          `Раздача подарков в игре: с ${startLbl} до ${claimEnd}`,
          `Зимний пейзаж за окном: с ${startLbl} до ${winterEnd}`,
          'После окончания раздачи полученные предметы остаются в коллекции'
        ]
      }
    };
  }

  let homeSeq = 0;
  function selectHomeTab(key) {
    const HOME_TABS = buildHomeTabs();
    const t = HOME_TABS[key];
    if (!t) return;
    const seq = ++homeSeq;
    const img = document.getElementById('home-tab-img');
    const frame = document.getElementById('home-tab-frame');
    const title = document.getElementById('home-tab-title');
    const desc = document.getElementById('home-tab-desc');
    const list = document.getElementById('home-tab-points');
    const panel = document.getElementById('home-panel');

    swapImageSmooth(img, t.src, t.title, () => homeSeq, seq);
    if (frame) frame.classList.toggle('is-contain', t.contain);
    if (title) title.textContent = t.title;
    if (desc) desc.textContent = t.desc;
    if (panel) panel.setAttribute('aria-labelledby', `htab-${key}`);
    if (list) {
      list.textContent = '';
      t.points.forEach((p) => {
        const li = document.createElement('li');
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'petal-dot');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('d', 'M12 2.5c1.7 0 2.7 1.4 3.4 2.4 1.2-.2 2.8.1 3.7 1.1.9 1 .9 2.5.6 3.7 1 .8 1.9 2.1 1.6 3.5-.3 1.4-1.5 2.2-2.7 2.6.2 1.2-.2 2.8-1.3 3.6-1.1.8-2.6.6-3.7.1-.8 1-2.1 2-3.5 1.8-1.4-.2-2.3-1.4-2.8-2.5-1.2.2-2.8-.1-3.7-1.1-.9-1-.9-2.5-.6-3.7-1-.8-1.9-2.1-1.6-3.5.3-1.4 1.5-2.2 2.7-2.6-.2-1.2.2-2.8 1.3-3.6 1.1-.8 2.6-.6 3.7-.1.8-1 1.8-2.2 2.9-2.2Z');
        svg.appendChild(path);
        const span = document.createElement('span');
        span.textContent = p;
        li.appendChild(svg);
        li.appendChild(span);
        list.appendChild(li);
      });
    }
    document.querySelectorAll('[data-home-tab]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.getAttribute('data-home-tab') === key ? 'true' : 'false');
    });
  }

  /* ============================================================
     6. SIX MINI-GAMES (точные названия из игры)
     ============================================================ */
  function buildMiniGames() {
    const cakesPv = itemPreviewVersion('1.4.0');
    return [
      {
        id: 'cakes',
        title: 'Тортики',
        previewVersion: cakesPv,
        src: 'assets/images/game-cakes.webp',
        alt: 'Игровое поле мини-игры Тортики с многослойными коржами и подарочными подставками',
        desc: 'Сортируйте слои тортиков по подставкам и открывайте подарочные места. На поздних уровнях появляются многоэтапные раунды.',
        note: cakesPv
          ? `На скриншоте показан обновлённый вид «Тортиков» из готовящегося обновления ${cakesPv}.`
          : 'На скриншоте показаны многослойные тортики, отмена хода, символы вкусов и подарочные подставки.'
      },
      {
        id: 'match3',
        title: 'Три в ряд • Кофейня',
        isPreview: false,
        src: 'assets/images/game-match3.webp',
        alt: 'Игровое поле Три в ряд Кофейня со сладостями, розовым желе и сахарными блоками',
        desc: 'Собирайте заказы сладостей (макаруны, пончики, кексы, клубнички), очищайте розовое желе и разбивайте сахарные блоки.',
        note: 'Поле растёт по мере прохождения уровней — от компактного кафе до сетки 10×10.'
      },
      {
        id: 'paths',
        title: 'Цветные дорожки',
        isPreview: false,
        src: 'assets/images/game-paths.webp',
        alt: 'Игровое поле Цветные дорожки 8×8 с парами вкусняшек',
        desc: 'Соединяйте пары одинаковых угощений непрерывными линиями так, чтобы заполнить всё поле без пересечений.',
        note: 'Чтобы стереть неудачную дорожку, достаточно удерживать её.'
      },
      {
        id: 'catch',
        title: 'Ловля вкусняшек',
        isPreview: false,
        src: 'assets/images/game-catch.webp',
        alt: 'Игровое поле Ловля вкусняшек с Пушин внизу экрана',
        desc: 'Быстрая 25-секундная аркада: двигайте Пушин влево и вправо и ловите падающие бургеры, пиццу и тортики.',
        note: 'Подходит для короткого перерыва на одну руку.'
      },
      {
        id: 'memory',
        title: 'Найди пару',
        isPreview: false,
        src: 'assets/images/game-memory.webp',
        alt: 'Карточки мини-игры Найди пару на сложном уровне 12 пар',
        desc: 'Открывайте карточки с нарисованной едой и собирайте 6, 8 или 12 пар. Первое открытие карточки не считается ошибкой.',
        note: 'Три уровня сложности для разного настроения.'
      },
      {
        id: 'puzzle',
        title: 'Пятнашки',
        isPreview: false,
        src: 'assets/images/game-puzzle.webp',
        alt: 'Пятнашки 7×7 с портретом Пушин и Томми',
        desc: 'Соберите портрет Пушин и Томми, передвигая плитки рядом с пустым местом. Доступны поля от 3×3 до 7×7.',
        note: 'На сложных досках 6×6 и 7×7 нет паузы между раундами.'
      }
    ];
  }

  let activeGameIdx = 0;
  let gameSeq = 0;

  function selectGame(id) {
    const games = buildMiniGames();
    const idx = games.findIndex((g) => g.id === id);
    if (idx < 0) return;
    activeGameIdx = idx;
    const g = games[idx];
    const seq = ++gameSeq;

    const img = document.getElementById('game-img');
    const title = document.getElementById('game-title');
    const desc = document.getElementById('game-desc');
    const note = document.getElementById('game-note');
    const badge = document.getElementById('game-preview-tag');
    const panel = document.getElementById('game-panel');

    swapImageSmooth(img, g.src, g.alt, () => gameSeq, seq);
    if (title) title.textContent = g.title;
    if (desc) desc.textContent = g.desc;
    if (note) note.textContent = g.note;
    if (panel) panel.setAttribute('aria-labelledby', `gtab-${id}`);
    if (badge) {
      badge.hidden = !g.previewVersion;
      badge.textContent = g.previewVersion ? `Предпросмотр ${g.previewVersion}` : '';
    }
    document.querySelectorAll('[data-game-id]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.getAttribute('data-game-id') === id ? 'true' : 'false');
    });
  }

  /* ============================================================
     7. GALLERY + ACCESSIBLE LIGHTBOX
     ============================================================ */
  function buildGalleryItems() {
    const pv140 = itemPreviewVersion('1.4.0');
    const pSuffix = pv140 ? ` (${pv140})` : '';
    return [
      { src: 'assets/images/hero-together-day.webp', title: 'Общий домик Пушин и Томми', cat: 'home', contain: false },
      { src: 'assets/images/room-sunset.webp', title: `Закат над домиком${pSuffix}`, cat: 'home', contain: false },
      { src: 'assets/images/room-together-night.webp', title: 'Вечерняя комната с луной', cat: 'home', contain: false },
      { src: 'assets/images/room-furniture-editor.webp', title: 'Редактор расстановки мебели', cat: 'home', contain: false },
      { src: 'assets/images/hero-winter-day.webp', title: `Зимний домик ${seasonDates.eventName || 'NewYear2027'} · день`, cat: 'winter', contain: false },
      { src: 'assets/images/hero-winter-night.webp', title: `Зимний домик ${seasonDates.eventName || 'NewYear2027'} · ночь`, cat: 'winter', contain: false },
      { src: 'assets/images/winter-pusheen-day.webp', title: 'Зимний домик · Пушин Снегурочка', cat: 'winter', contain: false },
      { src: 'assets/images/winter-tommy-night.webp', title: 'Зимний вечер · Томми Дед Мороз', cat: 'winter', contain: false },
      { src: 'assets/images/pets-cuddle.webp', title: 'Объятия с сердечками', cat: 'pets', contain: true },
      { src: 'assets/images/scene-date-bistro.webp', title: 'Свидание в «Мур-Бистро»', cat: 'pets', contain: false },
      { src: 'assets/images/scene-cinema.webp', title: 'Кинотеатр на двоих', cat: 'pets', contain: false },
      { src: 'assets/images/scene-wishes-140.webp', title: `Игровые желания${pSuffix}`, cat: 'pets', contain: false },
      { src: 'assets/images/wardrobe-japan-set.webp', title: 'Наряды в комнате', cat: 'wardrobe', contain: true },
      { src: 'assets/images/shop-furniture.webp', title: 'Магазин мебели и декора', cat: 'wardrobe', contain: true },
      { src: 'assets/images/game-cakes.webp', title: `Мини-игра «Тортики»${pSuffix}`, cat: 'games', contain: true },
      { src: 'assets/images/game-match3.webp', title: 'Мини-игра «Три в ряд • Кофейня»', cat: 'games', contain: true }
    ];
  }

  let galleryItems = [];
  let currentLightboxList = [];
  let lightboxIndex = 0;
  let lastFocused = null;
  let pointerStartX = null;

  const lightbox = document.getElementById('lightbox');
  const lbImg = document.getElementById('lightbox-img');
  const lbTitle = document.getElementById('lightbox-title');
  const lbCount = document.getElementById('lightbox-count');

  function renderGalleryGrid() {
    galleryItems = buildGalleryItems();
    const grid = document.getElementById('gallery-grid');
    if (!grid) return;
    grid.textContent = '';
    galleryItems.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gallery-item';
      btn.setAttribute('data-cat', item.cat);
      btn.setAttribute('data-lb-idx', String(i));

      const thumb = document.createElement('div');
      thumb.className = item.contain ? 'gallery-thumb gallery-thumb--contain' : 'gallery-thumb';
      const img = document.createElement('img');
      img.src = item.src;
      img.alt = item.title;
      img.loading = 'lazy';
      img.decoding = 'async';
      thumb.appendChild(img);

      const cap = document.createElement('div');
      cap.className = 'gallery-cap';
      const span = document.createElement('span');
      span.textContent = item.title;
      cap.appendChild(span);

      btn.appendChild(thumb);
      btn.appendChild(cap);
      btn.addEventListener('click', () => openLightbox(galleryItems, i));
      grid.appendChild(btn);
    });
  }

  function filterGallery(cat) {
    document.querySelectorAll('#gallery-grid .gallery-item').forEach((el) => {
      el.hidden = (cat !== 'all' && el.getAttribute('data-cat') !== cat);
    });
    document.querySelectorAll('[data-gal-filter]').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-gal-filter') === cat ? 'true' : 'false');
    });
  }

  function updateLightboxFrame() {
    const item = currentLightboxList[lightboxIndex];
    if (!item) return;
    if (lbImg) { lbImg.src = item.src; lbImg.alt = item.title; }
    if (lbTitle) lbTitle.textContent = item.title;
    if (lbCount) lbCount.textContent = `${lightboxIndex + 1} / ${currentLightboxList.length}`;
  }

  function openLightbox(list, startIndex) {
    if (!lightbox || !list || list.length === 0) return;
    currentLightboxList = list;
    lightboxIndex = Math.max(0, Math.min(list.length - 1, startIndex || 0));
    lastFocused = document.activeElement;
    updateLightboxFrame();
    lightbox.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    const closeBtn = document.getElementById('lightbox-close');
    if (closeBtn) closeBtn.focus();
    try {
      if (window.location.hash !== '#gallery-view') {
        window.history.pushState({ ptLightbox: true }, '', '#gallery-view');
      }
    } catch (_) {}
  }

  function closeLightbox(fromHistory) {
    if (!lightbox || !lightbox.classList.contains('is-open')) return;
    lightbox.classList.remove('is-open');
    document.body.style.overflow = '';
    const restoreEl = lastFocused;
    lastFocused = null;
    if (!fromHistory && window.location.hash === '#gallery-view') {
      try { window.history.back(); } catch (_) {}
    }
    if (restoreEl && typeof restoreEl.focus === 'function') {
      restoreEl.focus();
      setTimeout(() => {
        if (document.body.contains(restoreEl) && document.activeElement !== restoreEl) {
          restoreEl.focus();
        }
      }, 20);
    }
  }

  function stepLightbox(delta) {
    const len = currentLightboxList.length;
    if (len <= 1) return;
    lightboxIndex = (lightboxIndex + delta + len) % len;
    updateLightboxFrame();
  }

  /* ============================================================
     8. RELEASE METADATA & COPY SHA-256 (honest, zero dev leaks)
     ============================================================ */
  function renderReleaseMeta() {
    const sizeWrap = document.getElementById('fact-size-wrap');
    const sizeEl = document.getElementById('fact-size');
    const dateWrap = document.getElementById('fact-date-wrap');
    const dateEl = document.getElementById('fact-date');
    const shaBox = document.getElementById('release-sha-box');
    const shaCode = document.getElementById('release-sha-code');

    if (sizeWrap && sizeEl) {
      if (cfg.apkSizeLabel) { sizeWrap.hidden = false; sizeEl.textContent = cfg.apkSizeLabel; }
      else sizeWrap.hidden = true;
    }
    if (dateWrap && dateEl) {
      if (cfg.releasePublishedDate) { dateWrap.hidden = false; dateEl.textContent = cfg.releasePublishedDate; }
      else dateWrap.hidden = true;
    }
    if (shaBox && shaCode) {
      if (cfg.releaseAvailable && cfg.verifiedChecksum && /^[0-9a-f]{64}$/i.test(cfg.apkSha256 || '')) {
        shaBox.hidden = false;
        shaCode.textContent = cfg.apkSha256;
      } else {
        shaBox.hidden = true;
      }
    }

    // Синхронизация подписей навигации со статусом доступности APK (WEB 1.2.1 P3)
    const headerCta = document.getElementById('header-download-btn');
    if (headerCta) headerCta.textContent = cfg.releaseAvailable ? 'Скачать' : 'Об установке';
    const drawerDl = document.getElementById('drawer-download-link');
    if (drawerDl) drawerDl.textContent = cfg.releaseAvailable ? 'Скачать и установить' : 'Об установке';

    // Telegram link (safe URL validation, DOM API — zero innerHTML)
    const tgUrl = safeHttpsUrl(cfg.telegramUrl);
    const tgFooter = document.getElementById('footer-telegram-link');
    const faqTg = document.getElementById('faq-telegram-text');
    const validTg = tgUrl && /^https:\/\/(t\.me|telegram\.me)\//i.test(tgUrl);
    if (tgFooter) {
      if (validTg) {
        tgFooter.hidden = false;
        tgFooter.setAttribute('href', tgUrl);
      } else {
        tgFooter.hidden = true;
      }
    }
    if (faqTg) {
      faqTg.textContent = '';
      if (validTg) {
        faqTg.appendChild(document.createTextNode('История обновлений и заметки к версиям публикуются в '));
        const a = document.createElement('a');
        a.href = tgUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'Telegram-канале проекта';
        faqTg.appendChild(a);
        faqTg.appendChild(document.createTextNode('.'));
      } else {
        faqTg.textContent = 'Подробная история обновлений публикуется в официальном Telegram-канале проекта.';
      }
    }
  }

  function wireCopySha() {
    const btn = document.getElementById('copy-sha-btn');
    const code = document.getElementById('release-sha-code');
    const status = document.getElementById('copy-sha-status');
    if (!btn || !code) return;
    let resetTimer = 0;
    btn.addEventListener('click', () => {
      const text = code.textContent.trim();
      if (!text) return;
      const done = (ok) => {
        btn.textContent = ok ? 'Скопировано' : 'Выделено — нажмите Ctrl+C';
        if (status) status.textContent = ok ? 'Контрольная сумма скопирована' : 'Текст выделен для копирования';
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => { btn.textContent = 'Скопировать SHA-256'; }, 2400);
      };
      const fallbackSelect = () => {
        try {
          const range = document.createRange();
          range.selectNodeContents(code);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          done(false);
        } catch (_) {
          done(false);
        }
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(() => done(true)).catch(fallbackSelect);
      } else {
        fallbackSelect();
      }
    });
  }

  /* ============================================================
     9. KEYBOARD TABLIST NAV + FOCUS TRAP IN MODAL
     ============================================================ */
  function wireTablistKeyboard(containerSelector) {
    document.querySelectorAll(containerSelector).forEach((list) => {
      const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
      if (tabs.length < 2) return;
      list.addEventListener('keydown', (e) => {
        const idx = tabs.indexOf(document.activeElement);
        if (idx < 0) return;
        let nextIdx = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabs.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          tabs[nextIdx].focus();
          tabs[nextIdx].click();
        }
      });
    });
  }

  function trapFocus(containerEl, e) {
    if (e.key !== 'Tab') return;
    const focusables = Array.from(containerEl.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter((el) => el.offsetParent !== null);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ============================================================
     10. GENTLE SECTION REVEAL
     ============================================================ */
  function initReveal() {
    const els = Array.from(document.querySelectorAll('.reveal'));
    if (els.length === 0) return;
    if (window.PTSprings.prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    els.forEach((el) => io.observe(el));
  }

  /* ============================================================
     11. MOBILE DRAWER
     ============================================================ */
  const drawer = document.getElementById('mobile-drawer');
  const menuToggle = document.getElementById('menu-toggle');
  const drawerClose = document.getElementById('drawer-close');
  const drawerScrim = document.getElementById('drawer-scrim');

  function openDrawer() {
    if (!drawer) return;
    drawer.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    if (menuToggle) menuToggle.setAttribute('aria-expanded', 'true');
    if (drawerClose) drawerClose.focus();
  }
  function closeDrawer() {
    if (!drawer || !drawer.classList.contains('is-open')) return;
    drawer.classList.remove('is-open');
    document.body.style.overflow = '';
    if (menuToggle) {
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.focus();
    }
  }

  /* ============================================================
     12. BOOTSTRAP
     ============================================================ */
  function init() {
    applyTheme(themePref);
    renderGalleryGrid();
    renderHero();
    scheduleNextSeasonBoundary();
    selectMoment('cuddle');
    selectHomeTab('rooms');
    selectGame('cakes');
    renderReleaseMeta();
    wireCopySha();
    initReveal();
    wireTablistKeyboard('[role="tablist"]');

    const connectedGroups = [];
    document.querySelectorAll('.cg').forEach((grp) => {
      const isTabs = grp.getAttribute('role') === 'tablist';
      const isSoft = grp.classList.contains('cg--soft');
      const isMini = grp.classList.contains('cg--mini');
      const ctrl = window.PTSprings.initConnectedGroup(grp, {
        lendPx: isSoft ? 8 : (isMini ? 10 : 14),
        outerRadius: isSoft ? 18 : 24,
        innerRest: isSoft ? 5 : 6,
        innerPressed: isSoft ? 12 : 14,
        innerSelected: isTabs ? 22 : 6,
        isTabs
      });
      if (ctrl) connectedGroups.push(ctrl);
    });

    document.querySelectorAll('.btn-primary, .btn-secondary, .btn-tonal, .cg-icon-btn').forEach((btn) => {
      window.PTSprings.initSpringButton(btn, {
        restRadius: btn.classList.contains('cg-icon-btn') ? 22 : 50,
        pressedRadius: btn.classList.contains('cg-icon-btn') ? 14 : 18,
        pressScale: 0.968
      });
    });

    // Theme controls
    document.querySelectorAll('[data-theme-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-theme-btn');
        writeStore(THEME_KEY, next);
        applyTheme(next);
        connectedGroups.forEach((c) => c.refresh());
      });
    });
    const mobThemeBtn = document.getElementById('mobile-theme-cycle');
    if (mobThemeBtn) {
      mobThemeBtn.addEventListener('click', () => {
        const order = ['auto', 'light', 'dark'];
        const next = order[(order.indexOf(themePref) + 1) % order.length];
        writeStore(THEME_KEY, next);
        applyTheme(next);
        connectedGroups.forEach((c) => c.refresh());
      });
    }

    // Hero controls
    document.querySelectorAll('[data-hero-who]').forEach((btn) => {
      btn.addEventListener('click', () => {
        heroWho = btn.getAttribute('data-hero-who');
        if (walkPlaying) stopWalk();
        else renderHero();
        connectedGroups.forEach((c) => c.refresh());
      });
    });
    document.querySelectorAll('[data-season-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-season-btn');
        if (!['auto', 'normal', 'winter'].includes(val)) return;
        seasonPref = val;
        writeStore(SEASON_KEY, seasonPref);
        if (walkPlaying) stopWalk();
        else renderHero();
        connectedGroups.forEach((c) => c.refresh());
      });
    });
    if (heroTimeBtn) heroTimeBtn.addEventListener('click', () => {
      heroNight = !heroNight;
      if (walkPlaying) stopWalk();
      else renderHero();
    });
    if (heroWalkBtn) heroWalkBtn.addEventListener('click', toggleWalk);

    const heroZoom = document.getElementById('hero-zoom-btn');
    if (heroZoom) heroZoom.addEventListener('click', () => {
      const sc = currentHeroScene();
      openLightbox([{ src: walkPlaying ? WALK_FRAMES[walkIndex] : pickSceneSrc(sc), title: heroCaption ? heroCaption.textContent : 'Комната' }], 0);
    });

    // Pets moments
    document.querySelectorAll('[data-moment]').forEach((btn) => {
      btn.addEventListener('click', () => selectMoment(btn.getAttribute('data-moment')));
    });

    // Home tabs
    document.querySelectorAll('[data-home-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectHomeTab(btn.getAttribute('data-home-tab'));
        connectedGroups.forEach((c) => c.refresh());
      });
    });

    // Mini-games tabs + zoom
    document.querySelectorAll('[data-game-id]').forEach((btn) => {
      btn.addEventListener('click', () => selectGame(btn.getAttribute('data-game-id')));
    });
    const gameZoom = document.getElementById('game-zoom-btn');
    if (gameZoom) gameZoom.addEventListener('click', () => {
      openLightbox(buildMiniGames().map((g) => ({ src: g.src, title: g.title })), activeGameIdx);
    });

    // Gallery filters
    document.querySelectorAll('[data-gal-filter]').forEach((btn) => {
      btn.addEventListener('click', () => filterGallery(btn.getAttribute('data-gal-filter')));
    });

    // Lightbox controls
    const lbClose = document.getElementById('lightbox-close');
    const lbPrev = document.getElementById('lightbox-prev');
    const lbNext = document.getElementById('lightbox-next');
    const lbStage = document.getElementById('lightbox-stage');
    if (lbClose) lbClose.addEventListener('click', () => closeLightbox(false));
    if (lbPrev) lbPrev.addEventListener('click', () => stepLightbox(-1));
    if (lbNext) lbNext.addEventListener('click', () => stepLightbox(1));
    if (lightbox) {
      lightbox.addEventListener('click', (e) => {
        if (e.target === lightbox) closeLightbox(false);
      });
    }
    if (lbStage) {
      lbStage.addEventListener('pointerdown', (e) => { pointerStartX = e.clientX; });
      lbStage.addEventListener('pointerup', (e) => {
        if (pointerStartX === null) return;
        const dx = e.clientX - pointerStartX;
        pointerStartX = null;
        if (Math.abs(dx) > 48) stepLightbox(dx < 0 ? 1 : -1);
      });
      lbStage.addEventListener('pointercancel', () => { pointerStartX = null; });
    }

    // Drawer controls
    if (menuToggle) menuToggle.addEventListener('click', openDrawer);
    if (drawerClose) drawerClose.addEventListener('click', closeDrawer);
    if (drawerScrim) drawerScrim.addEventListener('click', closeDrawer);
    document.querySelectorAll('.drawer-nav a').forEach((a) => a.addEventListener('click', closeDrawer));

    // Global keyboard handling & focus traps
    document.addEventListener('keydown', (e) => {
      if (lightbox && lightbox.classList.contains('is-open')) {
        if (e.key === 'Escape') closeLightbox(false);
        else if (e.key === 'ArrowLeft') stepLightbox(-1);
        else if (e.key === 'ArrowRight') stepLightbox(1);
        else trapFocus(lightbox, e);
      } else if (drawer && drawer.classList.contains('is-open')) {
        if (e.key === 'Escape') closeDrawer();
        else trapFocus(drawer, e);
      }
    });

    window.addEventListener('popstate', () => {
      if (lightbox && lightbox.classList.contains('is-open') && window.location.hash !== '#gallery-view') {
        closeLightbox(true);
      }
    });

    // Re-evaluate season on visibility / bfcache restore; pause walk timer when hidden
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (walkTimer) { clearInterval(walkTimer); walkTimer = 0; }
      } else {
        renderHero();
        scheduleNextSeasonBoundary();
        if (walkPlaying && !walkTimer && !window.PTSprings.prefersReducedMotion() && !getSaveData()) {
          walkTimer = setInterval(() => {
            walkIndex = (walkIndex + 1) % WALK_FRAMES.length;
            renderHero();
          }, 950);
        }
      }
    });
    window.addEventListener('pageshow', () => {
      renderHero();
      scheduleNextSeasonBoundary();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
