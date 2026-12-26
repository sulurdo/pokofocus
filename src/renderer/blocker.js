// Logica de la pantalla de intervencion del Modo Estricto

(function initBlocker() {
  const api = window.pokoAPI;
  const canvas = document.getElementById('blocker-canvas');
  const titleEl = document.getElementById('blocker-title');
  const descEl = document.getElementById('blocker-desc');
  const goalEl = document.getElementById('blocker-goal');
  const btnRefocus = document.getElementById('btn-refocus');
  const btnHoldSnooze = document.getElementById('btn-hold-snooze');
  const holdFill = document.getElementById('hold-fill');
  const holdLabel = document.getElementById('hold-label');
  const btnAllowToday = document.getElementById('btn-allow-today');

  let currentPayload = {
    petName: 'Mochi',
    petType: 'cat',
    keyword: 'youtube',
    goal: 'Tu objetivo actual',
    minimized: true,
    wastedSeconds: 0
  };
  let tick = 0;

  function renderSprite() {
    window.PokoSprites.renderPet(canvas, {
      petType: currentPayload.petType || 'cat',
      mood: 'alert',
      tick
    });
  }

  setInterval(() => {
    tick = (tick + 1) % 1000;
    renderSprite();
  }, 320);

  api.onBlockerData((payload) => {
    currentPayload = { ...currentPayload, ...(payload || {}) };
    titleEl.textContent = `¡${(currentPayload.petName || 'Mochi').toUpperCase()} TE PILLÓ! 🛑`;
    const actionWord = currentPayload.minimized ? 'Minimicé' : 'Detecté';
    descEl.textContent = '';
    const kwEl = document.createElement('strong');
    kwEl.textContent = String(currentPayload.keyword || '');
    descEl.append(
      document.createTextNode(`${actionWord} `),
      kwEl,
      document.createTextNode(' para proteger tu concentración.')
    );
    goalEl.textContent = currentPayload.goal || 'Mantener el foco';
    resetHold();
    renderSprite();
  });

  btnRefocus.addEventListener('click', () => {
    api.sendBlockerDecision({ action: 'refocus', keyword: currentPayload.keyword });
  });

  btnAllowToday.addEventListener('click', () => {
    api.sendBlockerDecision({ action: 'allow-today', keyword: currentPayload.keyword });
  });

  // Friccion consciente: mantener pulsado 2 segundos para pausar vigilancia 2 minutos
  const HOLD_MS = 2000;
  let holdStart = 0;
  let holdFrame = null;

  function resetHold() {
    holdStart = 0;
    if (holdFrame) cancelAnimationFrame(holdFrame);
    holdFrame = null;
    holdFill.style.width = '0%';
    holdLabel.textContent = 'Mantén 2s: pausar 2m';
  }

  function stepHold() {
    if (!holdStart) return;
    const elapsed = Date.now() - holdStart;
    const pct = Math.min(100, (elapsed / HOLD_MS) * 100);
    holdFill.style.width = `${pct}%`;
    const rem = Math.max(0, ((HOLD_MS - elapsed) / 1000)).toFixed(1);
    holdLabel.textContent = `Soltando en ${rem}s...`;

    if (elapsed >= HOLD_MS) {
      resetHold();
      api.sendBlockerDecision({ action: 'snooze-2m', keyword: currentPayload.keyword });
      return;
    }
    holdFrame = requestAnimationFrame(stepHold);
  }

  btnHoldSnooze.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    holdStart = Date.now();
    holdFrame = requestAnimationFrame(stepHold);
  });

  btnHoldSnooze.addEventListener('pointerup', resetHold);
  btnHoldSnooze.addEventListener('pointerleave', resetHold);
  btnHoldSnooze.addEventListener('pointercancel', resetHold);

  renderSprite();
})();
