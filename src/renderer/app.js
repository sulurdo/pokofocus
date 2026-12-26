// Lógica principal de PokoFocus (Mascota, Objetivos, Pomodoro y Detector Estricto de Distracciones)

(function initPokoFocus() {
  const api = window.pokoAPI;

  // ==================== ESTADO EN MEMORIA ====================
  let state = null;
  let isMenuOpen = false;
  let ignoreMouseState = true;
  let animTick = 0;

  // Pomodoro en tiempo real
  const pomo = {
    phase: 'focus', // 'focus' | 'shortBreak' | 'longBreak'
    running: false,
    remainingSec: 25 * 60,
    completedInCycle: 0,
    lastTickMs: null,
    lastEncourageMs: 0
  };

  // Motor de vigilancia en tiempo real (alimentado cada 500ms por Win32)
  const radar = {
    lastWindow: null,
    currentMatch: null,
    matchHwnd: 0,
    matchStartedAt: 0,
    alertActive: false,
    blockerOpen: false,
    lastCountdownBeepSec: -1,
    lastNudgeAt: 0,
    nudgeCount: 0,
    snoozeUntil: 0,
    testAlertUntil: 0,
    wastedAccumulatorMs: 0,
    lastTickTimestamp: 0,
    sessionWhitelist: new Set()
  };

  let celebrateUntil = 0;
  let speechTimer = null;
  let saveDebounce = null;

  // ==================== ELEMENTOS DOM ====================
  const $ = (id) => document.getElementById(id);

  const menuPanel = $('menu-panel');
  const headerStatusDot = $('header-status-dot');
  const headerPetName = $('header-pet-name');
  const headerMoodTag = $('header-mood-tag');
  const btnSound = $('btn-sound');
  const btnHide = $('btn-hide');
  const btnClosePanel = $('btn-close-panel');

  const petStage = $('pet-stage');
  const petCanvas = $('pet-canvas');
  const speechBubble = $('speech-bubble');
  const speechText = $('speech-text');
  const speechActions = $('speech-actions');
  const btnBackToWork = $('btn-back-to-work');
  const btnAllowSession = $('btn-allow-session');

  const miniPill = $('mini-pill');
  const miniDot = $('mini-dot');
  const miniTimer = $('mini-timer');
  const miniGoal = $('mini-goal');

  // Goals DOM
  const activeGoalDisplay = $('active-goal-display');
  const goalForm = $('goal-form');
  const goalInput = $('goal-input');
  const goalsList = $('goals-list');
  const goalsSummary = $('goals-summary');
  const btnClearDone = $('btn-clear-done');

  // Pomodoro DOM
  const pomoPhaseLabel = $('pomo-phase-label');
  const pomoClock = $('pomo-clock');
  const pomoCycleDots = $('pomo-cycle-dots');
  const btnPomoToggle = $('btn-pomo-toggle');
  const btnPomoReset = $('btn-pomo-reset');
  const btnPomoSkip = $('btn-pomo-skip');
  const cfgFocusMin = $('cfg-focus-min');
  const cfgShortMin = $('cfg-short-min');
  const cfgLongMin = $('cfg-long-min');
  const statPomos = $('stat-pomos');
  const statMinutes = $('stat-minutes');
  const statResisted = $('stat-resisted');

  // Radar DOM
  const radarStatusBanner = $('radar-status-banner');
  const radarStatusText = $('radar-status-text');
  const btnUnsnooze = $('btn-unsnooze');
  const monitorModeGroup = $('monitor-mode-group');
  const strictnessGroup = $('strictness-group');
  const strictnessHint = $('strictness-hint');
  const liveWindowText = $('live-window-text');
  const liveUrlText = $('live-url-text');
  const btnBlockCurrent = $('btn-block-current');
  const distractionForm = $('distraction-form');
  const distractionInput = $('distraction-input');
  const distractionsTags = $('distractions-tags');
  const cfgGraceSec = $('cfg-grace-sec');
  const statWastedInline = $('stat-wasted-inline');
  const btnClearWhitelist = $('btn-clear-whitelist');

  // Settings DOM
  const cfgPetName = $('cfg-pet-name');
  const petPicker = $('pet-picker');
  const btnTestNudge = $('btn-test-nudge');
  const btnQuitApp = $('btn-quit-app');

  // ==================== FRASES Y TEXTOS ====================
  const STRICTNESS_HINTS = {
    soft: 'Suave: solo aviso amable en el bocadillo y toque 8-bit ocasional.',
    firm: 'Firme: alerta insistente cada 10s con contador de tiempo distraído.',
    strict: 'Estricto: cuenta atrás de 4s, minimiza la app distractora y lanza aviso central.'
  };

  const FOCUS_PHRASES = [
    (goal) => `¡Vas genial! Sigue dándole a "${goal}" ✨`,
    (goal) => `Paso a paso con "${goal}". ¡Tú puedes! 💪`,
    () => 'Modo foco activado. ¡Cero distracciones, máxima calma! 🎯',
    () => 'Cada minuto concentrado cuenta. ¡Orgulloso de ti! ⭐'
  ];

  const ALERT_PHRASES = [
    (kw, goal) => `¡Ey! Te pillé en "${kw}" 👀 ¿Volvemos a "${goal}"?`,
    (kw, goal) => `Psst... "${kw}" puede esperar. ¡Tu meta "${goal}" te necesita!`,
    (kw) => `¡Cuidado con la trampa de "${kw}"! Respira y vuelve al foco 🎯`,
    (kw, goal) => `¡Sigues en "${kw}"! 😤 Vamos, vuelve con "${goal}"`
  ];

  // ==================== UTILIDADES ====================
  function scheduleSave() {
    if (!state) return;
    clearTimeout(saveDebounce);
    saveDebounce = setTimeout(() => {
      api.saveState(state);
    }, 250);
  }

  function formatMMSS(totalSec) {
    const safe = Math.max(0, Math.floor(totalSec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function formatShortDuration(totalSec) {
    const s = Math.max(0, Math.floor(totalSec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
  }

  function getActiveGoal() {
    if (!state || !state.goals.length) return null;
    const found = state.goals.find((g) => g.id === state.activeGoalId && !g.done);
    if (found) return found;
    return state.goals.find((g) => !g.done) || null;
  }

  function getActiveGoalTitle() {
    const g = getActiveGoal();
    return g ? g.text : 'tu objetivo actual';
  }

  function getCurrentMood() {
    const now = Date.now();
    if (radar.alertActive || radar.blockerOpen) return 'alert';
    if (now < celebrateUntil) return 'celebrate';
    if (pomo.running && (pomo.phase === 'shortBreak' || pomo.phase === 'longBreak')) return 'break';
    if (pomo.running && pomo.phase === 'focus') return 'focus';
    return 'idle';
  }

  function getMoodLabel(mood) {
    switch (mood) {
      case 'alert': return '¡ATENCIÓN!';
      case 'celebrate': return '¡GENIAL!';
      case 'focus': return 'ENFOCADO';
      case 'break': return 'DESCANSO';
      default: return 'LISTO';
    }
  }

  function showSpeech(text, { durationMs = 5000, isAlert = false, showAlertActions = false } = {}) {
    clearTimeout(speechTimer);
    speechText.textContent = text;
    speechBubble.classList.remove('hidden');
    speechBubble.classList.toggle('alert-bubble', isAlert);
    speechActions.classList.toggle('hidden', !showAlertActions);

    if (durationMs > 0) {
      speechTimer = setTimeout(() => {
        if (!radar.alertActive) {
          hideSpeech();
        }
      }, durationMs);
    }
  }

  function hideSpeech() {
    clearTimeout(speechTimer);
    speechBubble.classList.add('hidden');
    speechBubble.classList.remove('alert-bubble');
    speechActions.classList.add('hidden');
  }

  function triggerCelebration(message) {
    celebrateUntil = Date.now() + 4500;
    window.PokoSound.completeGoal(state.soundEnabled);
    showSpeech(message, { durationMs: 5000 });
    renderPetNow();
    updateStatusIndicators();
  }

  // ==================== CLICK-THROUGH INTELIGENTE ====================
  let isDraggingPet = false;

  function setIgnoreMouse(ignore) {
    if (ignoreMouseState === ignore) return;
    ignoreMouseState = ignore;
    api.setIgnoreMouseEvents(ignore);
  }

  window.addEventListener('mousemove', (e) => {
    if (isDraggingPet) {
      setIgnoreMouse(false);
      return;
    }
    const overInteractive = Boolean(e.target && e.target.closest && e.target.closest('.interactive'));
    setIgnoreMouse(!overInteractive);
  });

  document.documentElement.addEventListener('mouseleave', () => {
    if (!isDraggingPet) {
      setIgnoreMouse(true);
    }
  });

  // ==================== ARRASTRE Y CLIC EN LA MASCOTA ====================
  let pointerDown = false;
  let didDrag = false;
  let downX = 0;
  let downY = 0;

  petStage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    pointerDown = true;
    didDrag = false;
    downX = e.screenX;
    downY = e.screenY;
    isDraggingPet = true;
    setIgnoreMouse(false);
    petStage.setPointerCapture(e.pointerId);
    api.dragStart();
  });

  petStage.addEventListener('pointermove', (e) => {
    if (!pointerDown) return;
    const dist = Math.hypot(e.screenX - downX, e.screenY - downY);
    if (dist > 5) didDrag = true;
    if (didDrag) api.dragMove();
  });

  function finishPetPointer(e) {
    if (!pointerDown) return;
    pointerDown = false;
    isDraggingPet = false;
    try {
      petStage.releasePointerCapture(e.pointerId);
    } catch {
      // Ignorar
    }
    api.dragEnd();

    if (!didDrag) toggleMenu();
  }

  petStage.addEventListener('pointerup', finishPetPointer);
  petStage.addEventListener('pointercancel', finishPetPointer);

  async function toggleMenu(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !isMenuOpen;
    if (next === isMenuOpen) return;

    window.PokoSound.click(state?.soundEnabled);
    isMenuOpen = next;
    await api.setPanelOpen(isMenuOpen);
    menuPanel.classList.toggle('hidden', !isMenuOpen);

    if (isMenuOpen) {
      renderPetPreviews();
      updateRadarBanner();
      setIgnoreMouse(false);
    }
  }

  // ==================== RENDERIZADO MASCOTA ====================
  function renderPetNow() {
    if (!state) return;
    window.PokoSprites.renderPet(petCanvas, {
      petType: state.petType,
      mood: getCurrentMood(),
      tick: animTick
    });
  }

  function renderPetPreviews() {
    const previews = petPicker.querySelectorAll('canvas[data-preview]');
    previews.forEach((cvs) => {
      const type = cvs.getAttribute('data-preview');
      window.PokoSprites.renderPet(cvs, {
        petType: type,
        mood: 'idle',
        tick: 0
      });
    });
  }

  function updateStatusIndicators() {
    if (!state) return;
    const mood = getCurrentMood();
    const dotClass = mood === 'alert' ? 'alert' : mood === 'focus' ? 'focus' : mood === 'break' ? 'break' : '';

    headerStatusDot.className = `pixel-dot ${dotClass}`;
    miniDot.className = `pixel-dot ${dotClass}`;
    headerMoodTag.textContent = getMoodLabel(mood);
    headerPetName.textContent = (state.petName || 'MOCHI').toUpperCase();
    btnSound.textContent = state.soundEnabled ? '🔊' : '🔇';
  }

  // ==================== OBJETIVOS ====================
  function renderGoals() {
    const active = getActiveGoal();
    if (active && state.activeGoalId !== active.id) {
      state.activeGoalId = active.id;
    }

    activeGoalDisplay.textContent = active ? active.text : 'Añade tu primer objetivo abajo ↓';
    miniGoal.textContent = active ? active.text : 'Sin objetivo';

    goalsList.innerHTML = '';
    if (!state.goals.length) {
      const empty = document.createElement('li');
      empty.className = 'muted-text';
      empty.style.padding = '8px 4px';
      empty.textContent = 'No tienes objetivos todavía. ¡Crea uno para empezar!';
      goalsList.appendChild(empty);
    } else {
      for (const goal of state.goals) {
        const li = document.createElement('li');
        li.className = 'goal-item';
        if (goal.done) li.classList.add('is-done');
        if (active && active.id === goal.id && !goal.done) li.classList.add('is-active');

        const checkBtn = document.createElement('button');
        checkBtn.className = 'goal-check';
        checkBtn.textContent = goal.done ? '✓' : '';
        checkBtn.title = goal.done ? 'Marcar pendiente' : 'Completar objetivo';
        checkBtn.addEventListener('click', () => toggleGoalDone(goal.id));

        const titleSpan = document.createElement('span');
        titleSpan.className = 'goal-title';
        titleSpan.textContent = goal.text;
        titleSpan.title = 'Clic para fijar como objetivo actual';
        titleSpan.addEventListener('click', () => {
          if (!goal.done) selectActiveGoal(goal.id);
        });

        const focusBtn = document.createElement('button');
        focusBtn.className = 'goal-focus-btn';
        focusBtn.textContent = (active && active.id === goal.id && !goal.done) ? '★' : '☆';
        focusBtn.title = 'Fijar como objetivo actual';
        focusBtn.addEventListener('click', () => {
          if (!goal.done) selectActiveGoal(goal.id);
        });

        const delBtn = document.createElement('button');
        delBtn.className = 'goal-del-btn';
        delBtn.textContent = '✕';
        delBtn.title = 'Eliminar objetivo';
        delBtn.addEventListener('click', () => deleteGoal(goal.id));

        li.append(checkBtn, titleSpan, focusBtn, delBtn);
        goalsList.appendChild(li);
      }
    }

    const doneCount = state.goals.filter((g) => g.done).length;
    goalsSummary.textContent = `${doneCount}/${state.goals.length} completados`;
  }

  function addGoal(text) {
    const clean = text.trim();
    if (!clean) return;
    const newGoal = {
      id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: clean,
      done: false,
      createdAt: Date.now()
    };
    state.goals.unshift(newGoal);
    state.activeGoalId = newGoal.id;
    window.PokoSound.click(state.soundEnabled);
    renderGoals();
    scheduleSave();
    showSpeech(`¡Nuevo objetivo fijado! Vamos a por "${clean}" 🎯`, { durationMs: 4000 });
  }

  function selectActiveGoal(id) {
    state.activeGoalId = id;
    window.PokoSound.click(state.soundEnabled);
    renderGoals();
    scheduleSave();
    showSpeech(`Objetivo activo: "${getActiveGoalTitle()}" ✨`, { durationMs: 3200 });
  }

  function toggleGoalDone(id) {
    const goal = state.goals.find((g) => g.id === id);
    if (!goal) return;
    goal.done = !goal.done;

    if (goal.done) {
      state.stats.goalsDoneToday = (state.stats.goalsDoneToday || 0) + 1;
      const nextUndone = state.goals.find((g) => !g.done);
      state.activeGoalId = nextUndone ? nextUndone.id : null;
      triggerCelebration(`¡Boom! Completaste "${goal.text}" 🎉`);
    } else {
      window.PokoSound.click(state.soundEnabled);
    }

    renderGoals();
    scheduleSave();
  }

  function deleteGoal(id) {
    state.goals = state.goals.filter((g) => g.id !== id);
    if (state.activeGoalId === id) {
      const next = state.goals.find((g) => !g.done);
      state.activeGoalId = next ? next.id : null;
    }
    window.PokoSound.click(state.soundEnabled);
    renderGoals();
    scheduleSave();
  }

  // ==================== POMODORO ====================
  function getPhaseDurationSec(phase) {
    if (phase === 'shortBreak') return (state.pomodoro.shortBreakMinutes || 5) * 60;
    if (phase === 'longBreak') return (state.pomodoro.longBreakMinutes || 15) * 60;
    return (state.pomodoro.focusMinutes || 25) * 60;
  }

  function renderPomodoro() {
    const formatted = formatMMSS(pomo.remainingSec);
    pomoClock.textContent = formatted;
    miniTimer.textContent = formatted;

    if (pomo.phase === 'focus') {
      pomoPhaseLabel.textContent = pomo.running ? 'ENFOCADO AHORA' : 'BLOQUE DE ENFOQUE';
    } else if (pomo.phase === 'shortBreak') {
      pomoPhaseLabel.textContent = 'DESCANSO CORTO';
    } else {
      pomoPhaseLabel.textContent = 'DESCANSO LARGO';
    }

    const totalDots = state.pomodoro.sessionsBeforeLongBreak || 4;
    let dotsStr = '';
    for (let i = 0; i < totalDots; i++) {
      dotsStr += i < pomo.completedInCycle ? '● ' : '○ ';
    }
    pomoCycleDots.textContent = dotsStr.trim();

    btnPomoToggle.textContent = pomo.running ? '⏸ PAUSAR' : '▶ INICIAR';

    statPomos.textContent = String(state.stats.pomodorosToday || 0);
    statMinutes.textContent = `${state.stats.focusMinutesToday || 0}m`;
    statResisted.textContent = String(state.stats.distractionsResisted || 0);
    updateStatusIndicators();
    updateRadarBanner();
  }

  function togglePomodoro() {
    pomo.running = !pomo.running;
    if (pomo.running) {
      pomo.lastTickMs = Date.now();
      pomo.lastEncourageMs = Date.now();
      window.PokoSound.startFocus(state.soundEnabled);
      if (pomo.phase === 'focus') {
        showSpeech(`¡Arrancamos! ${state.pomodoro.focusMinutes} min con "${getActiveGoalTitle()}" 🔥`, { durationMs: 4500 });
      } else {
        showSpeech('¡A recargar energía! Estira un poco las piernas ☕', { durationMs: 4000 });
      }
    } else {
      window.PokoSound.click(state.soundEnabled);
      showSpeech('Temporizador en pausa. Retomamos cuando quieras.', { durationMs: 3000 });
    }
    renderPomodoro();
    renderPetNow();
  }

  function resetPomodoro() {
    pomo.running = false;
    pomo.remainingSec = getPhaseDurationSec(pomo.phase);
    window.PokoSound.click(state.soundEnabled);
    renderPomodoro();
    renderPetNow();
  }

  function advancePomodoroPhase(completedNaturally) {
    if (pomo.phase === 'focus') {
      if (completedNaturally) {
        state.stats.pomodorosToday = (state.stats.pomodorosToday || 0) + 1;
        state.stats.focusMinutesToday = (state.stats.focusMinutesToday || 0) + (state.pomodoro.focusMinutes || 25);
        pomo.completedInCycle += 1;
        scheduleSave();
      }

      const targetCycle = state.pomodoro.sessionsBeforeLongBreak || 4;
      if (pomo.completedInCycle >= targetCycle) {
        pomo.completedInCycle = 0;
        pomo.phase = 'longBreak';
      } else {
        pomo.phase = 'shortBreak';
      }
      pomo.remainingSec = getPhaseDurationSec(pomo.phase);
      pomo.running = completedNaturally;
      pomo.lastTickMs = Date.now();

      if (completedNaturally) {
        clearDistractionAlert(false);
        celebrateUntil = Date.now() + 4500;
        window.PokoSound.pomodoroDone(state.soundEnabled);
        const mins = Math.round(pomo.remainingSec / 60);
        showSpeech(`¡Bloque completado! 🏆 Tómate ${mins} min de descanso merecido.`, { durationMs: 6500 });
      }
    } else {
      pomo.phase = 'focus';
      pomo.remainingSec = getPhaseDurationSec('focus');
      pomo.running = false;

      if (completedNaturally) {
        window.PokoSound.pomodoroDone(state.soundEnabled);
        showSpeech(`¡Descanso terminado! ¿Vamos a por "${getActiveGoalTitle()}"? 💪`, { durationMs: 6500 });
      }
    }

    renderPomodoro();
    renderPetNow();
  }

  function tickPomodoro() {
    if (!pomo.running) return;
    const now = Date.now();
    const elapsedSec = Math.floor((now - (pomo.lastTickMs || now)) / 1000);
    if (elapsedSec < 1) return;

    pomo.lastTickMs = now;
    pomo.remainingSec = Math.max(0, pomo.remainingSec - elapsedSec);

    if (pomo.remainingSec <= 0) {
      advancePomodoroPhase(true);
      return;
    }

    if (pomo.phase === 'focus' && !radar.alertActive && !radar.blockerOpen && now - pomo.lastEncourageMs >= 8 * 60 * 1000) {
      pomo.lastEncourageMs = now;
      const fn = FOCUS_PHRASES[Math.floor(Math.random() * FOCUS_PHRASES.length)];
      showSpeech(fn(getActiveGoalTitle()), { durationMs: 5000 });
    }

    renderPomodoro();
  }

  // ==================== MOTOR ESTRICTO DE VIGILANCIA ====================
  function getMonitorStateReason() {
    if (!state) return { active: false, reason: 'off' };
    if (state.monitor.mode === 'off') return { active: false, reason: 'off' };
    if (pomo.running && (pomo.phase === 'shortBreak' || pomo.phase === 'longBreak')) {
      return { active: false, reason: 'break' };
    }
    if (state.monitor.mode === 'pomodoro' && !(pomo.running && pomo.phase === 'focus')) {
      return { active: false, reason: 'waiting-pomo' };
    }
    if (Date.now() < radar.snoozeUntil) {
      return { active: false, reason: 'snoozed' };
    }
    return { active: true, reason: 'active' };
  }

  function updateRadarBanner() {
    if (!state || !radarStatusBanner) return;
    const status = getMonitorStateReason();
    const now = Date.now();

    btnUnsnooze.classList.add('hidden');
    statWastedInline.textContent = `Distraído: ${formatShortDuration(state.stats.distractedSecondsToday || 0)}`;

    if (status.reason === 'off') {
      radarStatusBanner.className = 'radar-banner paused';
      radarStatusText.textContent = '⚪ VIGILANCIA DESACTIVADA';
      return;
    }
    if (status.reason === 'break') {
      radarStatusBanner.className = 'radar-banner paused';
      radarStatusText.textContent = '☕ DESCANSO POMODORO (libre)';
      return;
    }
    if (status.reason === 'waiting-pomo') {
      radarStatusBanner.className = 'radar-banner warn';
      radarStatusText.textContent = '⏸ MODO SOLO POMO (inicia ▶ para vigilar)';
      return;
    }
    if (status.reason === 'snoozed') {
      const remSec = Math.max(1, Math.ceil((radar.snoozeUntil - now) / 1000));
      radarStatusBanner.className = 'radar-banner warn';
      radarStatusText.textContent = `⏳ PAUSA TEMPORAL (${formatMMSS(remSec)})`;
      btnUnsnooze.classList.remove('hidden');
      return;
    }

    // Vigilancia activa
    if (radar.currentMatch) {
      const elapsedSec = Math.floor((now - radar.matchStartedAt) / 1000);
      const graceSec = Number(state.monitor.graceSeconds || 3);
      if (elapsedSec < graceSec) {
        const rem = Math.max(1, graceSec - elapsedSec);
        radarStatusBanner.className = 'radar-banner warn';
        radarStatusText.textContent = `🟡 DETECTADO "${radar.currentMatch}" (aviso en ${rem}s)`;
      } else {
        const strict = state.monitor.strictness === 'strict';
        radarStatusBanner.className = 'radar-banner danger';
        radarStatusText.textContent = strict
          ? `🔒 BLOQUEANDO "${radar.currentMatch}" (${elapsedSec}s)`
          : `🔴 DISTRAÍDO EN "${radar.currentMatch}" (${elapsedSec}s)`;
      }
      return;
    }

    const strictLabel = state.monitor.strictness === 'strict'
      ? 'ESTRICTO 🔒'
      : state.monitor.strictness === 'firm'
        ? 'FIRME'
        : 'SUAVE';
    radarStatusBanner.className = 'radar-banner ok';
    radarStatusText.textContent = `🟢 VIGILANDO (${strictLabel}) — ENFOCADO`;
  }

  const SITE_ALIASES = {
    'x': { domains: ['x.com', 'twitter.com'], titlePatterns: [/\s\/\s*x(\s|$|-|–|—)/i, /\ben x:/i, /\bon x:/i] },
    'x.com': { domains: ['x.com', 'twitter.com'], titlePatterns: [/\s\/\s*x(\s|$|-|–|—)/i, /\ben x:/i, /\bon x:/i] },
    'twitter': { domains: ['twitter.com', 'x.com'], titlePatterns: [/\s\/\s*x(\s|$|-|–|—)/i, /\btwitter\b/i] },
    'twitter.com': { domains: ['twitter.com', 'x.com'], titlePatterns: [/\s\/\s*x(\s|$|-|–|—)/i, /\btwitter\b/i] },
    'youtube': { domains: ['youtube.com', 'youtu.be'] },
    'twitch': { domains: ['twitch.tv'] },
    'netflix': { domains: ['netflix.com'] },
    'tiktok': { domains: ['tiktok.com'] },
    'instagram': { domains: ['instagram.com'] },
    'reddit': { domains: ['reddit.com', 'old.reddit.com'] },
    'facebook': { domains: ['facebook.com', 'fb.com'] },
    'discord': { domains: ['discord.com', 'discordapp.com'] },
    'whatsapp': { domains: ['whatsapp.com'] },
    'disney+': { domains: ['disneyplus.com'] },
    'prime video': { domains: ['primevideo.com'] },
    'kick': { domains: ['kick.com'] },
    'pinterest': { domains: ['pinterest.com', 'pinterest.es'] },
    'threads': { domains: ['threads.net', 'threads.com'] }
  };

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function extractHostname(rawUrl) {
    if (!rawUrl) return '';
    let s = String(rawUrl).trim().toLowerCase();
    if (!s) return '';
    s = s.replace(/^https?:\/\//, '');
    s = s.split(/[/?#]/)[0];
    s = s.split(':')[0];
    s = s.replace(/^(www|m|mobile|web)\./, '');
    return s;
  }

  function hostMatchesDomain(host, domain) {
    if (!host || !domain) return false;
    const d = domain.replace(/^(www|m|mobile|web)\./, '');
    return host === d || host.endsWith(`.${d}`);
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function doesKeywordMatchWindow(rawKw, winInfo) {
    const kw = normalizeText(rawKw).trim();
    if (!kw) return false;

    const proc = normalizeText(winInfo.process);
    const title = normalizeText(winInfo.title);
    const rawTitle = String(winInfo.title || '');
    const fullUrl = normalizeText(winInfo.url);
    const host = extractHostname(winInfo.url);

    // 1. Alias conocidos (x, x.com, twitter, disney+, prime video, twitch, reddit, etc.)
    const alias = SITE_ALIASES[kw];
    if (alias) {
      if (alias.domains && alias.domains.some((d) => hostMatchesDomain(host, d))) {
        return true;
      }
      if (alias.titlePatterns && alias.titlePatterns.some((rx) => rx.test(rawTitle))) {
        return true;
      }
    }

    // 2. Palabra clave con formato dominio (ej. marca.com, x.com, chess.com)
    if (kw.includes('.') && !kw.includes(' ')) {
      const cleanDomain = extractHostname(kw);
      if (cleanDomain && hostMatchesDomain(host, cleanDomain)) return true;
      if (cleanDomain && fullUrl.includes(cleanDomain)) return true;
      if (cleanDomain && title.includes(cleanDomain)) return true;
      return false;
    }

    // 3. Palabras muy cortas (1-2 letras, ej. "x", "ig", "fb"): evitar falsos positivos en "firefox", "excel"
    if (kw.length <= 2) {
      if (host && (host === `${kw}.com` || host.split('.')[0] === kw)) return true;
      if (proc === kw) return true;
      const wordRx = new RegExp(`(^|[\\s/\\-|•:])${escapeRegex(kw)}($|[\\s/\\-|•:])`, 'i');
      return wordRx.test(title);
    }

    // 4. Palabra clave normal (3+ caracteres): comprobar URL, proceso y titulo
    if (host && host.includes(kw)) return true;
    if (fullUrl && fullUrl.includes(kw)) return true;
    if (proc && proc.includes(kw)) return true;
    if (title && title.includes(kw)) return true;

    return false;
  }

  function findDistractionMatch(winInfo) {
    if (!winInfo || !state) return null;
    if (!winInfo.process && !winInfo.title && !winInfo.url) return null;

    for (const rawKw of state.monitor.distractions) {
      const kw = rawKw.trim().toLowerCase();
      if (!kw) continue;
      if (radar.sessionWhitelist.has(kw)) continue;
      if (doesKeywordMatchWindow(kw, winInfo)) {
        return kw;
      }
    }
    return null;
  }

  function resetDistractionTracking() {
    radar.currentMatch = null;
    radar.matchHwnd = 0;
    radar.matchStartedAt = 0;
    radar.lastCountdownBeepSec = -1;
    radar.nudgeCount = 0;
  }

  function clearDistractionAlert(countAsResisted) {
    const wasAlert = radar.alertActive;
    radar.alertActive = false;
    radar.testAlertUntil = 0;
    resetDistractionTracking();

    if (wasAlert) {
      if (countAsResisted) {
        state.stats.distractionsResisted = (state.stats.distractionsResisted || 0) + 1;
        scheduleSave();
        renderPomodoro();
        celebrateUntil = Date.now() + 2600;
        showSpeech('¡Así se hace! De vuelta al foco 💪', { durationMs: 3200 });
      } else {
        hideSpeech();
      }
      updateStatusIndicators();
      renderPetNow();
    }
    updateRadarBanner();
  }

  function triggerStrictIntervention({ keyword, hwnd, minimizeNow }) {
    radar.alertActive = true;
    radar.blockerOpen = true;
    window.PokoSound.strictBlock(state.soundEnabled);

    if (minimizeNow && hwnd) {
      api.minimizeWindow(hwnd);
    }

    api.bringPetToFront();
    api.showStrictBlocker({
      petName: state.petName || 'Mochi',
      petType: state.petType || 'cat',
      keyword,
      goal: getActiveGoalTitle(),
      minimized: Boolean(minimizeNow && hwnd),
      wastedSeconds: state.stats.distractedSecondsToday || 0
    });

    showSpeech(`¡Bloqueado! Minimicé "${keyword}" 🛑 ¡Vuelve a "${getActiveGoalTitle()}"!`, {
      durationMs: 4500,
      isAlert: true,
      showAlertActions: false
    });
    updateStatusIndicators();
    renderPetNow();
  }

  function handleActiveWindow(info) {
    const now = Date.now();
    const deltaMs = radar.lastTickTimestamp > 0 ? Math.min(2000, now - radar.lastTickTimestamp) : 500;
    radar.lastTickTimestamp = now;
    radar.lastWindow = info;

    const displayProc = info.process ? `[${info.process}] ` : '';
    const displayTitle = info.title || (info.process ? '(Sin título)' : 'Escritorio');
    liveWindowText.textContent = `${displayProc}${displayTitle}`;

    if (info.url) {
      liveUrlText.textContent = `🌐 ${info.url}`;
      liveUrlText.classList.remove('hidden');
    } else {
      liveUrlText.textContent = '';
      liveUrlText.classList.add('hidden');
    }

    // Si hay una prueba manual en curso o el modal estricto esta abierto, no pisar
    if (now < radar.testAlertUntil || radar.blockerOpen) {
      updateRadarBanner();
      return;
    }

    const status = getMonitorStateReason();
    if (!status.active) {
      if (radar.alertActive) clearDistractionAlert(false);
      else resetDistractionTracking();
      updateRadarBanner();
      return;
    }

    const matched = findDistractionMatch(info);
    if (!matched) {
      if (radar.alertActive) {
        clearDistractionAlert(true);
      } else {
        resetDistractionTracking();
      }
      updateRadarBanner();
      return;
    }

    // Coincidio una distraccion en esta lectura real de Windows
    if (radar.currentMatch !== matched) {
      radar.currentMatch = matched;
      radar.matchHwnd = info.hwnd || 0;
      radar.matchStartedAt = now;
      radar.lastCountdownBeepSec = -1;
      radar.nudgeCount = 0;
      radar.lastNudgeAt = 0;
    } else if (info.hwnd) {
      radar.matchHwnd = info.hwnd;
    }

    const elapsedMs = now - radar.matchStartedAt;
    const graceMs = Math.max(1, Number(state.monitor.graceSeconds || 3)) * 1000;

    if (elapsedMs < graceMs) {
      updateRadarBanner();
      return;
    }

    // Acumular tiempo real distraido una vez superada la gracia
    radar.wastedAccumulatorMs += deltaMs;
    if (radar.wastedAccumulatorMs >= 1000) {
      const wholeSec = Math.floor(radar.wastedAccumulatorMs / 1000);
      radar.wastedAccumulatorMs -= wholeSec * 1000;
      state.stats.distractedSecondsToday = (state.stats.distractedSecondsToday || 0) + wholeSec;
      scheduleSave();
    }

    const strictness = state.monitor.strictness || 'strict';
    const distractedSec = Math.floor(elapsedMs / 1000);

    // ===== NIVEL 3: ESTRICTO (Cuenta atrás -> Minimizar ventana + Modal central) =====
    if (strictness === 'strict') {
      const countdownSec = Number(state.monitor.strictCountdownSeconds || 4);
      const strictElapsedMs = elapsedMs - graceMs;
      const remainingSec = Math.ceil((countdownSec * 1000 - strictElapsedMs) / 1000);

      if (remainingSec > 0) {
        radar.alertActive = true;
        api.bringPetToFront();
        if (radar.lastCountdownBeepSec !== remainingSec) {
          radar.lastCountdownBeepSec = remainingSec;
          window.PokoSound.countdownTick(state.soundEnabled);
        }
        showSpeech(`¡ALTO! 🛑 Minimizando "${matched}" en ${remainingSec}s... Vuelve a "${getActiveGoalTitle()}"`, {
          durationMs: 0,
          isAlert: true,
          showAlertActions: true
        });
        updateStatusIndicators();
        renderPetNow();
      } else {
        // Se acabo la cuenta atras: minimizar automaticamente + lanzar modal estricto
        const targetHwnd = radar.matchHwnd;
        resetDistractionTracking();
        triggerStrictIntervention({
          keyword: matched,
          hwnd: targetHwnd,
          minimizeNow: true
        });
      }
      updateRadarBanner();
      return;
    }

    // ===== NIVEL 2: FIRME (Insistente cada 10s + contador de tiempo + mascota al frente) =====
    if (strictness === 'firm') {
      const repeatMs = 10000;
      if (!radar.alertActive || now - radar.lastNudgeAt >= repeatMs) {
        radar.alertActive = true;
        radar.lastNudgeAt = now;
        radar.nudgeCount += 1;
        api.bringPetToFront();
        window.PokoSound.nudge(state.soundEnabled);
      }
      showSpeech(`¡Ey! Llevas ${formatShortDuration(distractedSec)} en "${matched}" 😤 Vuelve a "${getActiveGoalTitle()}"`, {
        durationMs: 0,
        isAlert: true,
        showAlertActions: true
      });
      updateStatusIndicators();
      renderPetNow();
      updateRadarBanner();
      return;
    }

    // ===== NIVEL 1: SUAVE (Recordatorio amable cada 22s) =====
    const softRepeatMs = 22000;
    if (!radar.alertActive || now - radar.lastNudgeAt >= softRepeatMs) {
      radar.alertActive = true;
      radar.lastNudgeAt = now;
      const phraseFn = ALERT_PHRASES[radar.nudgeCount % ALERT_PHRASES.length];
      radar.nudgeCount += 1;
      window.PokoSound.nudge(state.soundEnabled);
      showSpeech(phraseFn(matched, getActiveGoalTitle()), {
        durationMs: 0,
        isAlert: true,
        showAlertActions: true
      });
      updateStatusIndicators();
      renderPetNow();
    }
    updateRadarBanner();
  }

  function renderRadar() {
    monitorModeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.monitor.mode);
    });

    strictnessGroup.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.strictness === state.monitor.strictness);
    });
    strictnessHint.textContent = STRICTNESS_HINTS[state.monitor.strictness] || STRICTNESS_HINTS.strict;

    cfgGraceSec.value = String(state.monitor.graceSeconds || 3);

    distractionsTags.innerHTML = '';
    for (const kw of state.monitor.distractions) {
      const chip = document.createElement('span');
      chip.className = 'tag-chip';

      const text = document.createElement('span');
      text.textContent = kw;

      const rm = document.createElement('button');
      rm.textContent = '×';
      rm.title = `Quitar "${kw}"`;
      rm.addEventListener('click', () => {
        state.monitor.distractions = state.monitor.distractions.filter((item) => item !== kw);
        if (radar.currentMatch === kw) clearDistractionAlert(false);
        window.PokoSound.click(state.soundEnabled);
        renderRadar();
        scheduleSave();
      });

      chip.append(text, rm);
      distractionsTags.appendChild(chip);
    }
    updateRadarBanner();
  }

  function addDistractionKeyword(raw) {
    const clean = raw.trim().toLowerCase();
    if (!clean) return;
    if (!state.monitor.distractions.includes(clean)) {
      state.monitor.distractions.push(clean);
      radar.sessionWhitelist.delete(clean);
      window.PokoSound.click(state.soundEnabled);
      renderRadar();
      scheduleSave();
      showSpeech(`Anotado: vigilaré "${clean}" por ti 🕵️`, { durationMs: 3200 });
    }
  }

  // ==================== AJUSTES ====================
  function renderSettings() {
    cfgPetName.value = state.petName || 'Mochi';
    cfgFocusMin.value = state.pomodoro.focusMinutes || 25;
    cfgShortMin.value = state.pomodoro.shortBreakMinutes || 5;
    cfgLongMin.value = state.pomodoro.longBreakMinutes || 15;

    petPicker.querySelectorAll('.pet-choice').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.pet === state.petType);
    });
    renderPetPreviews();
  }

  // ==================== EVENTOS UI ====================
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetTab = btn.dataset.tab;
      window.PokoSound.click(state.soundEnabled);
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-pane').forEach((pane) => {
        pane.classList.toggle('active', pane.id === `tab-${targetTab}`);
      });
      if (targetTab === 'settings') renderPetPreviews();
      if (targetTab === 'radar') updateRadarBanner();
    });
  });

  btnSound.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    if (state.soundEnabled) window.PokoSound.click(true);
    updateStatusIndicators();
    scheduleSave();
  });

  btnHide.addEventListener('click', () => {
    toggleMenu(false);
    api.minimizeToTray();
  });

  btnClosePanel.addEventListener('click', () => toggleMenu(false));
  miniPill.addEventListener('click', () => togglePomodoro());

  btnBackToWork.addEventListener('click', () => {
    // Si estamos en estricto y hay ventana distractora, tambien la minimiza al pulsar "¡Ya vuelvo!"
    if (state.monitor.strictness === 'strict' && radar.matchHwnd) {
      api.minimizeWindow(radar.matchHwnd);
    }
    radar.snoozeUntil = Date.now() + 15 * 1000;
    clearDistractionAlert(true);
  });

  btnAllowSession.addEventListener('click', () => {
    if (radar.currentMatch) {
      const kw = radar.currentMatch;
      radar.sessionWhitelist.add(kw);
      clearDistractionAlert(false);
      showSpeech(`Entendido, ignoraré "${kw}" por hoy 👍`, { durationMs: 3200 });
    } else {
      hideSpeech();
    }
  });

  btnUnsnooze.addEventListener('click', () => {
    radar.snoozeUntil = 0;
    window.PokoSound.click(state.soundEnabled);
    updateRadarBanner();
    showSpeech('¡Vigilancia reactivada al 100%! 🛡️', { durationMs: 2800 });
  });

  // Goals events
  goalForm.addEventListener('submit', (e) => {
    e.preventDefault();
    addGoal(goalInput.value);
    goalInput.value = '';
  });

  btnClearDone.addEventListener('click', () => {
    state.goals = state.goals.filter((g) => !g.done);
    window.PokoSound.click(state.soundEnabled);
    renderGoals();
    scheduleSave();
  });

  // Pomodoro events
  btnPomoToggle.addEventListener('click', () => togglePomodoro());
  btnPomoReset.addEventListener('click', () => resetPomodoro());
  btnPomoSkip.addEventListener('click', () => {
    window.PokoSound.click(state.soundEnabled);
    advancePomodoroPhase(false);
  });

  document.querySelectorAll('.chip-btn[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [f, s, l] = btn.dataset.preset.split(',').map(Number);
      state.pomodoro.focusMinutes = f;
      state.pomodoro.shortBreakMinutes = s;
      state.pomodoro.longBreakMinutes = l;
      cfgFocusMin.value = f;
      cfgShortMin.value = s;
      cfgLongMin.value = l;
      if (!pomo.running) pomo.remainingSec = getPhaseDurationSec(pomo.phase);
      window.PokoSound.click(state.soundEnabled);
      renderPomodoro();
      scheduleSave();
    });
  });

  function onPomoConfigChange() {
    state.pomodoro.focusMinutes = Math.max(1, Math.min(120, Number(cfgFocusMin.value) || 25));
    state.pomodoro.shortBreakMinutes = Math.max(1, Math.min(60, Number(cfgShortMin.value) || 5));
    state.pomodoro.longBreakMinutes = Math.max(1, Math.min(60, Number(cfgLongMin.value) || 15));
    if (!pomo.running) pomo.remainingSec = getPhaseDurationSec(pomo.phase);
    renderPomodoro();
    scheduleSave();
  }

  cfgFocusMin.addEventListener('change', onPomoConfigChange);
  cfgShortMin.addEventListener('change', onPomoConfigChange);
  cfgLongMin.addEventListener('change', onPomoConfigChange);

  // Radar events
  monitorModeGroup.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.monitor.mode = btn.dataset.mode;
      if (state.monitor.mode === 'off') clearDistractionAlert(false);
      window.PokoSound.click(state.soundEnabled);
      renderRadar();
      scheduleSave();
    });
  });

  strictnessGroup.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.monitor.strictness = btn.dataset.strictness;
      window.PokoSound.click(state.soundEnabled);
      renderRadar();
      scheduleSave();
    });
  });

  distractionForm.addEventListener('submit', (e) => {
    e.preventDefault();
    addDistractionKeyword(distractionInput.value);
    distractionInput.value = '';
  });

  btnBlockCurrent.addEventListener('click', () => {
    if (!radar.lastWindow) return;
    // Prioridad 1: si es navegador y tenemos URL real, bloqueamos su dominio exacto (ej. x.com, instagram.com)
    const host = extractHostname(radar.lastWindow.url);
    if (host) {
      addDistractionKeyword(host.slice(0, 36));
      return;
    }

    const browsers = ['chrome', 'msedge', 'firefox', 'brave', 'opera', 'opera_gx', 'arc', 'vivaldi'];
    const proc = (radar.lastWindow.process || '').toLowerCase();
    let candidate = proc;

    if (browsers.includes(proc) && radar.lastWindow.title) {
      const parts = radar.lastWindow.title.split(/[-–—|]/).map((s) => s.trim()).filter(Boolean);
      candidate = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
    } else if (proc === 'applicationframehost' && radar.lastWindow.title) {
      candidate = radar.lastWindow.title.trim();
    }

    if (candidate) {
      addDistractionKeyword(candidate.slice(0, 32));
    }
  });

  cfgGraceSec.addEventListener('change', () => {
    state.monitor.graceSeconds = Number(cfgGraceSec.value) || 3;
    scheduleSave();
  });

  btnClearWhitelist.addEventListener('click', () => {
    radar.sessionWhitelist.clear();
    radar.snoozeUntil = 0;
    window.PokoSound.click(state.soundEnabled);
    updateRadarBanner();
    showSpeech('Lista de ignorados reiniciada. ¡Radar al 100%!', { durationMs: 3000 });
  });

  // Settings events
  cfgPetName.addEventListener('input', () => {
    state.petName = cfgPetName.value.trim() || 'Mochi';
    updateStatusIndicators();
    scheduleSave();
  });

  petPicker.querySelectorAll('.pet-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.petType = btn.dataset.pet;
      window.PokoSound.click(state.soundEnabled);
      renderSettings();
      renderPetNow();
      scheduleSave();
    });
  });

  btnTestNudge.addEventListener('click', () => {
    if (state.monitor.strictness === 'strict') {
      radar.testAlertUntil = Date.now() + 10000;
      triggerStrictIntervention({ keyword: 'youtube', hwnd: 0, minimizeNow: false });
    } else {
      radar.currentMatch = 'youtube';
      radar.testAlertUntil = Date.now() + 8000;
      radar.alertActive = true;
      window.PokoSound.nudge(state.soundEnabled);
      showSpeech(`¡Ey! Te pillé en "youtube" 👀 ¿Volvemos a "${getActiveGoalTitle()}"?`, {
        durationMs: 0,
        isAlert: true,
        showAlertActions: true
      });
      updateStatusIndicators();
      renderPetNow();
    }
  });

  btnQuitApp.addEventListener('click', () => {
    api.quitApp();
  });

  // ==================== INICIALIZACIÓN ====================
  async function boot() {
    state = await api.loadState();
    pomo.remainingSec = getPhaseDurationSec('focus');

    renderGoals();
    renderPomodoro();
    renderRadar();
    renderSettings();
    updateStatusIndicators();
    renderPetNow();

    // Escuchar ventana activa desde Windows (cada 500ms)
    api.onActiveWindow((info) => {
      handleActiveWindow(info);
    });

    // Respuesta del modal del Modo Estricto
    api.onBlockerDecision((decision) => {
      radar.blockerOpen = false;
      radar.alertActive = false;
      radar.testAlertUntil = 0;
      resetDistractionTracking();

      if (decision && decision.action === 'refocus') {
        state.stats.distractionsResisted = (state.stats.distractionsResisted || 0) + 1;
        scheduleSave();
        renderPomodoro();
        celebrateUntil = Date.now() + 3000;
        window.PokoSound.completeGoal(state.soundEnabled);
        showSpeech('¡Eso es disciplina! De vuelta al objetivo 💪', { durationMs: 3600 });
      } else if (decision && decision.action === 'snooze-2m') {
        radar.snoozeUntil = Date.now() + 2 * 60 * 1000;
        showSpeech('Vigilancia pausada 2 minutos. ¡No te pierdas! ⏳', { durationMs: 3800 });
      } else if (decision && decision.action === 'allow-today' && decision.keyword) {
        radar.sessionWhitelist.add(decision.keyword);
        showSpeech(`Permitido "${decision.keyword}" por hoy como trabajo 👍`, { durationMs: 3500 });
      }

      updateStatusIndicators();
      updateRadarBanner();
      renderPetNow();
    });

    // Acciones desde la bandeja del sistema
    api.onTrayAction((action) => {
      if (action === 'toggle-menu') toggleMenu();
      if (action === 'toggle-pomodoro') togglePomodoro();
    });

    // Bucle de animacion pixel-art
    setInterval(() => {
      animTick = (animTick + 1) % 1000;
      renderPetNow();
    }, 420);

    // Bucle Pomodoro + refresco de cuenta atras de snooze
    setInterval(() => {
      tickPomodoro();
      if (radar.snoozeUntil > 0) {
        if (Date.now() >= radar.snoozeUntil) {
          radar.snoozeUntil = 0;
        }
        updateRadarBanner();
      }
    }, 500);

    setTimeout(() => {
      showSpeech(`¡Hola! Soy ${state.petName}. Vigilancia estricta lista 🛡️`, { durationMs: 5000 });
    }, 600);
  }

  boot();
})();
