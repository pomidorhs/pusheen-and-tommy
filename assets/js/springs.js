/**
 * Пружинный контроллер Material 3 Expressive для Pusheen & Tommy.
 * Воспроизводит реальные параметры игры из ui/theme/Expressive.kt:
 *   spatial(): dampingRatio = 0.78, stiffness = 610 (мягкий overshoot)
 *   effect():  dampingRatio = 1.00, stiffness = 780 (без отскока)
 *
 * Connected Button Group: при нажатии на кнопку i она мягко забирает
 * ширину у соседей (суммарная ширина группы строго неизменна — 0 скачков
 * раскладки), а внутренний радиус скругления плавно раскрывается.
 */
(function (global) {
  'use strict';

  const SPATIAL = { stiffness: 610, dampingRatio: 0.78 };
  const PRESS_HOLD_MS = 64; // задержка визуального отпускания для быстрых тапов

  const reducedMotionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function prefersReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  /** Вычисляет коэффициент вязкого трения c для уравнения x'' = -k(x - target) - c*v */
  function dampingCoeff(stiffness, dampingRatio) {
    return 2 * dampingRatio * Math.sqrt(stiffness);
  }

  /** Простой физически достоверный интегратор с подшагами (устойчив на любых FPS). */
  function stepSpring(state, dtSec, spec) {
    const k = spec.stiffness;
    const c = dampingCoeff(k, spec.dampingRatio);
    const maxSubDt = 1 / 120;
    let remaining = Math.min(dtSec, 0.05);
    while (remaining > 0) {
      const h = Math.min(remaining, maxSubDt);
      const accel = -k * (state.value - state.target) - c * state.velocity;
      state.velocity += accel * h;
      state.value += state.velocity * h;
      remaining -= h;
    }
    const settled =
      Math.abs(state.value - state.target) < 0.001 &&
      Math.abs(state.velocity) < 0.005;
    if (settled) {
      state.value = state.target;
      state.velocity = 0;
    }
    return settled;
  }

  /** Единый цикл rAF: работает только пока есть хотя бы одна движущаяся пружина. */
  const activeTickers = new Set();
  let rafId = 0;
  let lastTs = 0;

  function scheduleLoop() {
    if (rafId || activeTickers.size === 0) return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(tickAll);
  }

  function tickAll(now) {
    rafId = 0;
    const dt = Math.max(0.001, (now - lastTs) / 1000);
    lastTs = now;
    for (const ticker of Array.from(activeTickers)) {
      const done = ticker(dt);
      if (done) activeTickers.delete(ticker);
    }
    if (activeTickers.size > 0) scheduleLoop();
  }

  function registerTicker(fn) {
    activeTickers.add(fn);
    scheduleLoop();
  }

  /**
   * 1) Connected Button Group — аналог PlayerControls / LinkedTab из Expressive.kt.
   * Каждая кнопка внутри группы реагирует на pointerdown / pointerup / pointercancel / keydown.
   * Визуальные деформации применяются к .spring-face (текст не растягивается!).
   */
  function initConnectedGroup(groupEl, options) {
    const opts = Object.assign({
      lendPx: 8,         // сколько px заимствует нажатая кнопка суммарно
      outerRadius: 24,   // внешний радиус группы (pill)
      innerRest: 6,      // внутренний радиус в покое
      innerPressed: 14,  // внутренний радиус при нажатии
      innerSelected: 22, // внутренний радиус у выбранной вкладки
      isTabs: false
    }, options || {});

    const buttons = Array.from(groupEl.querySelectorAll('.cg-btn'));
    if (buttons.length === 0) return null;

    // Убеждаемся, что у каждой кнопки есть невидимый .cg-sizer (держит ширину в flex)
    // и абсолютный .cg-face (плавно забирает ширину у соседей, точно как PlayerControls в Expressive.kt)
    const faces = buttons.map((btn) => {
      let face = btn.querySelector('.cg-face');
      if (!face) {
        face = document.createElement('span');
        face.className = 'cg-face';
        while (btn.firstChild) face.appendChild(btn.firstChild);
        btn.appendChild(face);
      }
      if (!btn.querySelector('.cg-sizer')) {
        const sizer = document.createElement('span');
        sizer.className = 'cg-sizer';
        sizer.setAttribute('aria-hidden', 'true');
        sizer.innerHTML = face.innerHTML;
        btn.insertBefore(sizer, face);
      }
      return face;
    });

    const n = buttons.length;
    const states = buttons.map(() => ({ value: 0, velocity: 0, target: 0 }));
    const timers = buttons.map(() => 0);

    function applyGeometry() {
      const amounts = states.map((s) => Math.max(0, Math.min(1.08, s.value)));
      const total = amounts.reduce((a, b) => a + b, 0);
      // Сохраняем суммарную ширину строго неизменной:
      // кнопка i получает +lendPx * a[i], каждая из n кнопок отдаёт lendPx/n * total
      const perShare = opts.lendPx / n;

      // Предварительно считаем смещение центра, чтобы края группы не выходили наружу
      const extras = amounts.map((a) => opts.lendPx * a - perShare * total);
      let cumulative = 0;
      const offsets = extras.map((ex) => {
        const shift = cumulative + ex / 2;
        cumulative += ex;
        return shift;
      });
      for (let i = 0; i < n; i++) {
        const btn = buttons[i];
        const face = faces[i];
        const selected = btn.getAttribute('aria-pressed') === 'true' ||
                         btn.getAttribute('aria-selected') === 'true';
        const isFirst = i === 0;
        const isLast = i === n - 1;
        const a = amounts[i];

        const baseInner = (opts.isTabs && selected) ? opts.innerSelected : opts.innerRest;
        const inner = Math.max(4, Math.min(24, baseInner + (opts.innerPressed - baseInner) * a));
        const rStart = isFirst ? opts.outerRadius : inner;
        const rEnd = isLast ? opts.outerRadius : inner;

        const ex = extras[i];
        const scaleY = 1 - 0.025 * a;

        // Абсолютное позиционирование внутри слота: кнопка-родитель не сдвигается,
        // а видимая грань .cg-face реально расширяется и сжимает соседей!
        const leftShift = offsets[i] - ex / 2;
        face.style.borderRadius = `${rStart.toFixed(2)}px ${rEnd.toFixed(2)}px ${rEnd.toFixed(2)}px ${rStart.toFixed(2)}px`;
        face.style.left = `${leftShift.toFixed(2)}px`;
        face.style.width = `calc(100% + ${ex.toFixed(2)}px)`;
        face.style.transform = `scaleY(${scaleY.toFixed(4)})`;
        face.style.zIndex = a > 0.02 ? '4' : (selected ? '2' : '1');
      }
    }

    function setTarget(index, targetVal) {
      if (prefersReducedMotion()) {
        states[index].value = targetVal;
        states[index].velocity = 0;
        states[index].target = targetVal;
        applyGeometry();
        return;
      }
      states[index].target = targetVal;
      registerTicker((dt) => {
        let allDone = true;
        for (let i = 0; i < n; i++) {
          if (!stepSpring(states[i], dt, SPATIAL)) allDone = false;
        }
        applyGeometry();
        return allDone;
      });
    }

    function press(index) {
      clearTimeout(timers[index]);
      timers[index] = 0;
      buttons[index].classList.add('is-pressed');
      setTarget(index, 1);
    }

    function release(index, immediate) {
      buttons[index].classList.remove('is-pressed');
      clearTimeout(timers[index]);
      if (immediate || prefersReducedMotion()) {
        timers[index] = 0;
        setTarget(index, 0);
      } else {
        timers[index] = setTimeout(() => {
          timers[index] = 0;
          setTarget(index, 0);
        }, PRESS_HOLD_MS);
      }
    }

    function releaseAll() {
      for (let i = 0; i < n; i++) release(i, true);
    }

    buttons.forEach((btn, i) => {
      btn.addEventListener('pointerdown', (e) => {
        if (btn.disabled) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        press(i);
      });
      btn.addEventListener('pointerup', () => release(i, false));
      btn.addEventListener('pointercancel', () => release(i, true));
      btn.addEventListener('pointerleave', () => {
        if (btn.classList.contains('is-pressed')) release(i, true);
      });
      btn.addEventListener('keydown', (e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !btn.disabled) {
          press(i);
        }
      });
      btn.addEventListener('keyup', (e) => {
        if (e.key === ' ' || e.key === 'Enter') release(i, false);
      });
      btn.addEventListener('blur', () => release(i, true));
    });

    // Страховка: при потере фокуса окна или скрытии вкладки сбрасываем зажатые состояния
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseAll();
    });

    applyGeometry();

    return {
      refresh: applyGeometry,
      releaseAll,
      pulse: (index) => {
        press(index);
        release(index, false);
      }
    };
  }

  /**
   * 2) Одиночная пружинящая кнопка (morphing pill → rounded rect + scale overshoot).
   * Текст внутри .sp-content остаётся чётким и без искажений.
   */
  function initSpringButton(el, options) {
    const opts = Object.assign({
      restRadius: 50,
      pressedRadius: 18,
      pressScale: 0.968,
      useScale: true
    }, options || {});

    const state = { value: 0, velocity: 0, target: 0 };
    let holdTimer = 0;

    function apply() {
      const a = Math.max(-0.18, Math.min(1.12, state.value));
      const r = Math.max(10, opts.restRadius + (opts.pressedRadius - opts.restRadius) * Math.max(0, a));
      el.style.borderRadius = `${r.toFixed(1)}px`;
      if (opts.useScale) {
        const s = 1 + (opts.pressScale - 1) * a;
        el.style.transform = `scale(${s.toFixed(4)})`;
      }
    }

    function setTarget(val) {
      if (prefersReducedMotion()) {
        state.value = val;
        state.velocity = 0;
        state.target = val;
        apply();
        return;
      }
      state.target = val;
      registerTicker((dt) => {
        const done = stepSpring(state, dt, SPATIAL);
        apply();
        return done;
      });
    }

    function press() {
      if (el.getAttribute('aria-disabled') === 'true' || el.disabled) return;
      clearTimeout(holdTimer);
      holdTimer = 0;
      el.classList.add('is-pressed');
      setTarget(1);
    }

    function release(immediate) {
      el.classList.remove('is-pressed');
      clearTimeout(holdTimer);
      if (immediate || prefersReducedMotion()) {
        holdTimer = 0;
        setTarget(0);
      } else {
        holdTimer = setTimeout(() => {
          holdTimer = 0;
          setTarget(0);
        }, PRESS_HOLD_MS);
      }
    }

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      press();
    });
    el.addEventListener('pointerup', () => release(false));
    el.addEventListener('pointercancel', () => release(true));
    el.addEventListener('pointerleave', () => {
      if (el.classList.contains('is-pressed')) release(true);
    });
    el.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) press();
    });
    el.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') release(false);
    });
    el.addEventListener('blur', () => release(true));
    window.addEventListener('blur', () => release(true));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) release(true);
    });

    apply();
    return { release: () => release(true) };
  }

  global.PTSprings = {
    initConnectedGroup,
    initSpringButton,
    prefersReducedMotion,
    SPATIAL
  };
})(window);
