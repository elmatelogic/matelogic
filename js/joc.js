const API_URL = "https://matelogicbd.elmatelogic.workers.dev/";
const DAILY_CACHE_KEY = "matelogic_daily_cache_v1";

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let DAILY_GAME = null;
let tokens = [];
let lastSubmittedTokens = [];
let cursorIndex = 0;
let usedNumbers = new Set();
let outerPositions = [];
let gameState = { solutions: [], score: 0 };
let CURRENT_CHALLENGE_ID = "";
let countdownInterval = null;
let eventsInitialized = false;
let isFetchingDaily = false;
let assistMode = localStorage.getItem('matelogic_assist') === 'true';
let CACHED_LOGO_LIGHT = null;
let CACHED_LOGO_DARK = null;

const LOCAL_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

function preloadShareAssets() {
  if (!CACHED_LOGO_LIGHT) {
    const imgLight = new Image();
    imgLight.crossOrigin = 'anonymous';
    imgLight.onload = () => { CACHED_LOGO_LIGHT = imgLight; };
    imgLight.src = './img/logo.png';
  }
  if (!CACHED_LOGO_DARK) {
    const imgDark = new Image();
    imgDark.crossOrigin = 'anonymous';
    imgDark.onload = () => { CACHED_LOGO_DARK = imgDark; };
    imgDark.src = './img/logo-fosc.png';
  }
  if (document.fonts && document.fonts.load) {
    try {
      document.fonts.load('900 54px "Plus Jakarta Sans"');
      document.fonts.load('700 32px "Plus Jakarta Sans"');
      document.fonts.load('800 68px "JetBrains Mono"');
    } catch (e) {}
  }
}

function getCurrentMadridDateShort() {
  const [y, m, d] = LOCAL_DATE_FORMATTER.format(new Date()).split('-');
  return `${d}/${m}/${y.slice(-2)}`;
}

function saveDailyGameCache(data) {
  try {
    if (data && data.num && data.target && Array.isArray(data.outer)) {
      localStorage.setItem(DAILY_CACHE_KEY, JSON.stringify(data));
    }
  } catch (e) {}
}

function loadDailyGameCache() {
  try {
    const raw = localStorage.getItem(DAILY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.num && parsed.target && Array.isArray(parsed.outer)) {
      return parsed;
    }
  } catch (e) {}
  return null;
}

function saveTokensSession() {
  try {
    sessionStorage.setItem('matelogic_active_tokens', JSON.stringify({ tokens, cursorIndex, lastSubmittedTokens }));
  } catch (e) {}
}

function loadTokensSession() {
  try {
    const raw = sessionStorage.getItem('matelogic_active_tokens');
    if (raw) {
      const parsed = JSON.parse(raw);
      tokens = parsed.tokens || [];
      cursorIndex = parsed.cursorIndex || 0;
      lastSubmittedTokens = parsed.lastSubmittedTokens || [];
    }
  } catch (e) {}
}

function clearTokensSession() {
  try {
    sessionStorage.setItem('matelogic_active_tokens', JSON.stringify({ tokens: [], cursorIndex: 0, lastSubmittedTokens }));
  } catch (e) {}
}

function cleanOldProgress(currentNumStr) {
  try {
    const currentDayNum = parseInt(currentNumStr, 10);
    if (isNaN(currentDayNum)) return;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      const match = key.match(/^matelogic_d(\d+)_t\d+$/);
      if (match) {
        const savedDayNum = parseInt(match[1], 10);
        if (!isNaN(savedDayNum)) {
          const diff = (currentDayNum - savedDayNum + 366) % 366;
          if (diff > 7 && diff < 359) {
            keysToRemove.push(key);
          }
        }
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch (e) {}
}

function updateThemeUI(selectedTheme) {
  const btns = {
    system: document.getElementById('theme-btn-system'),
    light: document.getElementById('theme-btn-light'),
    dark: document.getElementById('theme-btn-dark')
  };
  const activeClass = "px-2.5 py-1 rounded-lg text-[11px] bg-brand-red text-white font-bold shadow-xs";
  const inactiveClass = "px-2.5 py-1 rounded-lg text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white";
  Object.keys(btns).forEach(key => {
    if (!btns[key]) return;
    if (key === selectedTheme) btns[key].className = activeClass;
    else btns[key].className = inactiveClass;
  });
}

function setAppTheme(theme) {
  localStorage.setItem('matelogic_theme', theme);
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  if (theme === 'dark' || (theme === 'system' && systemDark)) {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  updateThemeUI(theme);
}

function setAssistMode(state) {
  assistMode = state;
  localStorage.setItem('matelogic_assist', state);
  const btnOn = document.getElementById('assist-btn-on');
  const btnOff = document.getElementById('assist-btn-off');
  const activeClass = "px-2.5 py-1 rounded-lg text-[11px] bg-brand-red text-white font-bold shadow-xs";
  const inactiveClass = "px-2.5 py-1 rounded-lg text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white";
  if (btnOn && btnOff) {
    btnOn.className = state ? activeClass : inactiveClass;
    btnOff.className = state ? inactiveClass : activeClass;
  }
  updateDisplay();
}

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
  const currentTheme = localStorage.getItem('matelogic_theme') || 'system';
  if (currentTheme === 'system') {
    if (e.matches) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    updateThemeUI('system');
  }
});

function updatePrintableSheet() {
  if (!DAILY_GAME) return;
  const numEl = document.getElementById('sheet-challenge-num');
  const dateEl = document.getElementById('sheet-date');
  const targetEl = document.getElementById('sheet-target');
  const centerEl = document.getElementById('sheet-val-center');
  if (numEl) numEl.innerText = `Repte ${DAILY_GAME.num}`;
  if (dateEl) dateEl.innerText = DAILY_GAME.data;
  if (targetEl) targetEl.innerText = DAILY_GAME.target;
  if (centerEl) centerEl.textContent = DAILY_GAME.center;
  if (Array.isArray(DAILY_GAME.outer)) {
    DAILY_GAME.outer.forEach((val, idx) => {
      const el = document.getElementById(`sheet-val-${idx}`);
      if (el) el.textContent = val;
    });
  }
}

function printWorksheet() {
  if (typeof stopDuelTimer === 'function') stopDuelTimer();
  updatePrintableSheet();
  try { navigator.sendBeacon(`${API_URL}api/fitxa`); } catch (e) {}
  window.print();
}

function applyDailyGameData(gameData, preserveActiveTokens = false) {
  DAILY_GAME = gameData;
  const newChallengeId = `matelogic_d${DAILY_GAME.num}_t${DAILY_GAME.target}`;
  const isNewDay = CURRENT_CHALLENGE_ID && CURRENT_CHALLENGE_ID !== newChallengeId;

  if (isNewDay) {
    lastSubmittedTokens = [];
    clearTokensSession();
    preserveActiveTokens = false;
  }

  CURRENT_CHALLENGE_ID = newChallengeId;
  cleanOldProgress(DAILY_GAME.num);

  if (!preserveActiveTokens || outerPositions.length !== 6) {
    outerPositions = [...DAILY_GAME.outer];
  }

  if (!preserveActiveTokens) {
    tokens = [];
    cursorIndex = 0;
    loadTokensSession();
  }
  syncUsedNumbers();

  document.getElementById('challenge-day-label').innerText = `Repte ${DAILY_GAME.num}`;
  document.getElementById('challenge-date-label').innerText = DAILY_GAME.data;
  document.getElementById('target-value').innerText = DAILY_GAME.target;
  document.getElementById('center-val').innerText = DAILY_GAME.center;

  const infoTarget = document.getElementById('info-target-val');
  if (infoTarget) infoTarget.innerText = DAILY_GAME.target;
  const infoCenter = document.getElementById('info-center-val');
  if (infoCenter) infoCenter.innerText = DAILY_GAME.center;

  const hContainer = document.getElementById('honeycomb-container');
  if (hContainer) hContainer.classList.remove('opacity-60');

  renderOuterHexagons();
  loadSavedProgress();
  updateScoreboard();
  updateDisplay();
  updatePrintableSheet();
}

async function initUI() {
  const initialTheme = localStorage.getItem('matelogic_theme') || 'system';
  updateThemeUI(initialTheme);
  setAssistMode(assistMode);

  if (!eventsInitialized) {
    setupDeleteEvents();
    setupDisplaySwipeEvents();
    setupBackdropCloseEvents();
    document.addEventListener('touchend', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('button') : null;
      if (btn) btn.blur();
    }, { passive: true });
    eventsInitialized = true;
  }

  const cachedGame = loadDailyGameCache();
  if (cachedGame) {
    applyDailyGameData(cachedGame, false);
  }

  if (isFetchingDaily) return;
  isFetchingDaily = true;

  try {
    const res = await fetchWithTimeout(`${API_URL}api/repte?t=${Date.now()}`, { cache: 'no-store' }, 8000);
    if (!res.ok) throw new Error('Network error');
    const freshData = await res.json();
    saveDailyGameCache(freshData);

    const freshId = `matelogic_d${freshData.num}_t${freshData.target}`;
    const hasChanged = !DAILY_GAME || CURRENT_CHALLENGE_ID !== freshId || DAILY_GAME.total !== freshData.total;
    if (hasChanged) {
      applyDailyGameData(freshData, CURRENT_CHALLENGE_ID === freshId);
    }
  } catch (err) {
    if (!DAILY_GAME) {
      showToast("Error de connexió carregant el repte", "error");
    }
  } finally {
    isFetchingDaily = false;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && DAILY_GAME && (!window.duelState || !window.duelState.active) && (!window.extraModeState || !window.extraModeState.active)) {
    if (DAILY_GAME.data !== getCurrentMadridDateShort()) initUI();
  }
});

function triggerShakeDisplay() {
  const displayEl = document.getElementById('display-container');
  if (displayEl) {
    displayEl.classList.remove('animate-shake', 'text-red-500', 'border-red-400');
    void displayEl.offsetWidth;
    displayEl.classList.add('animate-shake', 'text-red-500', 'border-red-400');
    setTimeout(() => displayEl.classList.remove('animate-shake', 'text-red-500', 'border-red-400'), 400);
  }
}

function flashUsedHexagons(usedValuesSet) {
  if (!usedValuesSet || usedValuesSet.size === 0) return;

  outerPositions.forEach((val, idx) => {
    if (usedValuesSet.has(val)) {
      const btn = document.getElementById(`hex-${idx}`);
      if (btn) {
        btn.classList.remove('hex-reward');
        void btn.offsetWidth;
        btn.classList.add('hex-reward');
        setTimeout(() => btn.classList.remove('hex-reward'), 430);
      }
    }
  });

  if (DAILY_GAME && usedValuesSet.has(DAILY_GAME.center)) {
    const centerBtn = document.getElementById('hex-center');
    if (centerBtn) {
      centerBtn.classList.remove('hex-reward');
      void centerBtn.offsetWidth;
      centerBtn.classList.add('hex-reward');
      setTimeout(() => centerBtn.classList.remove('hex-reward'), 430);
    }
  }
}

function syncUsedNumbers() {
  usedNumbers.clear();
  tokens.forEach(t => {
    if (t.type === 'num') {
      usedNumbers.add(parseInt(t.val, 10));
    }
  });
}

function loadSavedProgress() {
  try {
    const raw = localStorage.getItem(CURRENT_CHALLENGE_ID);
    if (raw) {
      const parsed = JSON.parse(raw);
      gameState.solutions = parsed.solutions || [];
      gameState.score = parsed.score || 0;
    } else {
      gameState = { solutions: [], score: 0 };
    }
  } catch (e) {}
}

function persistProgress() {
  try { localStorage.setItem(CURRENT_CHALLENGE_ID, JSON.stringify(gameState)); } catch (e) {}
}

function renderOuterHexagons() {
  syncUsedNumbers();
  outerPositions.forEach((val, idx) => {
    const btn = document.getElementById(`hex-${idx}`);
    if (btn) {
      btn.innerText = val;
      btn.setAttribute('aria-label', `Xifra ${val}`);
      if (usedNumbers.has(val)) {
        btn.classList.add('used');
        btn.setAttribute('aria-disabled', 'true');
      } else {
        btn.classList.remove('used');
        btn.setAttribute('aria-disabled', 'false');
      }
    }
  });
  const centerBtn = document.getElementById('hex-center');
  if (centerBtn && DAILY_GAME) {
    centerBtn.setAttribute('aria-label', `Dígit central ${DAILY_GAME.center} (obligatori)`);
    if (usedNumbers.has(DAILY_GAME.center)) {
      centerBtn.classList.add('used');
      centerBtn.setAttribute('aria-disabled', 'true');
    } else {
      centerBtn.classList.remove('used');
      centerBtn.setAttribute('aria-disabled', 'false');
    }
  }
}

function shuffleOuterHexagons() {
  for (let i = outerPositions.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [outerPositions[i], outerPositions[j]] = [outerPositions[j], outerPositions[i]];
  }
  renderOuterHexagons();
}

function safeEvalPreview(expr) {
  const clean = expr.replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/()]+$/.test(clean)) return NaN;
  const out = [];
  const ops = [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
  let i = 0;
  while (i < clean.length) {
    const ch = clean[i];
    if (ch >= '0' && ch <= '9') {
      let num = '';
      while (i < clean.length && clean[i] >= '0' && clean[i] <= '9') {
        num += clean[i++];
      }
      out.push(Number(num));
      continue;
    }
    if (ch === '(') {
      ops.push(ch);
    } else if (ch === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop());
      if (!ops.length) return NaN;
      ops.pop();
    } else if (prec[ch]) {
      while (ops.length && ops[ops.length - 1] !== '(' && prec[ops[ops.length - 1]] >= prec[ch]) {
        out.push(ops.pop());
      }
      ops.push(ch);
    } else {
      return NaN;
    }
    i++;
  }
  while (ops.length) {
    const op = ops.pop();
    if (op === '(' || op === ')') return NaN;
    out.push(op);
  }
  const st = [];
  for (const item of out) {
    if (typeof item === 'number') {
      st.push(item);
    } else {
      if (st.length < 2) return NaN;
      const b = st.pop();
      const a = st.pop();
      if (item === '+') st.push(a + b);
      else if (item === '-') st.push(a - b);
      else if (item === '*') st.push(a * b);
      else if (item === '/') {
        if (b === 0) return NaN;
        st.push(a / b);
      }
    }
  }
  return st.length === 1 ? st[0] : NaN;
}

function evaluateExpression() {
  if (tokens.length === 0) return '';
  let expr = tokens.map(t => {
    if (t.val === '×') return '*';
    if (t.val === '÷') return '/';
    if (t.val === '−') return '-';
    return t.val;
  }).join('');
  let oberts = (expr.match(/\(/g) || []).length;
  let tancats = (expr.match(/\)/g) || []).length;
  expr += ')'.repeat(Math.max(0, oberts - tancats));
  if (/[+\-*/]$/.test(expr)) return '...';
  const result = safeEvalPreview(expr);
  if (Number.isFinite(result)) {
    if (result % 1 !== 0) return '≈ ' + parseFloat(result.toFixed(2));
    return '= ' + result;
  }
  return '...';
}

function updateRecallButton() {
  const recallBtn = document.getElementById('recall-last-btn');
  if (recallBtn) {
    if (tokens.length === 0 && Array.isArray(lastSubmittedTokens) && lastSubmittedTokens.length > 0) {
      recallBtn.classList.remove('hidden');
    } else {
      recallBtn.classList.add('hidden');
    }
  }
  const clearAllBtn = document.getElementById('clear-all-btn');
  if (clearAllBtn) {
    if (tokens.length > 0) {
      clearAllBtn.classList.remove('hidden');
    } else {
      clearAllBtn.classList.add('hidden');
    }
  }
}

function recallLastExpression() {
  if (!Array.isArray(lastSubmittedTokens) || lastSubmittedTokens.length === 0) return;
  tokens = lastSubmittedTokens.map(t => ({ ...t }));
  cursorIndex = tokens.length;
  renderOuterHexagons();
  updateDisplay();
}

function handleDisplayDoubleClick() {
  if (tokens.length === 0 && Array.isArray(lastSubmittedTokens) && lastSubmittedTokens.length > 0) {
    recallLastExpression();
  }
}

function updateDisplay() {
  const container = document.getElementById('display-tokens');
  container.innerHTML = '';
  const oberts = tokens.filter(t => t.val === '(').length;
  const tancats = tokens.filter(t => t.val === ')').length;
  const pendents = Math.max(0, oberts - tancats);
  const totalChars = tokens.reduce((acc, t) => acc + t.display.length, 0) + tokens.length + pendents;
  
  if (totalChars > 16) {
    container.className = "flex items-center min-w-full justify-center text-base sm:text-lg";
  } else if (totalChars > 11) {
    container.className = "flex items-center min-w-full justify-center text-lg sm:text-xl";
  } else {
    container.className = "flex items-center min-w-full justify-center text-2xl sm:text-3xl";
  }
  
  const cursorSpan = document.createElement('span');
  cursorSpan.id = "display-cursor-el";
  cursorSpan.className = "w-2 h-6 bg-brand-red rounded-xs cursor-blink mx-0.5 inline-block shrink-0";

  for (let i = 0; i <= tokens.length; i++) {
    if (i === cursorIndex) container.appendChild(cursorSpan);
    if (i < tokens.length) {
      const t = tokens[i];
      const span = document.createElement('span');
      span.innerText = t.display;
      let baseClass = "px-1 py-0.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/60 ";
      if (['+', '−', '×', '÷'].includes(t.display)) {
        baseClass += "text-slate-400 font-medium mx-0.5";
      } else if (t.display === '(' || t.display === ')') {
        baseClass += "text-brand-blue font-black mx-0.5";
      } else if (DAILY_GAME && t.val === DAILY_GAME.center.toString()) {
        baseClass += "text-brand-red font-black";
      } else {
        baseClass += "text-slate-900 dark:text-white font-bold";
      }
      span.className = baseClass;
      span.onclick = (e) => { e.stopPropagation(); setCursorPosition(i + 1); };
      container.appendChild(span);
    }
  }

  if (pendents > 0 && tokens.length > 0) {
    const ghostSpan = document.createElement('span');
    ghostSpan.innerText = ')'.repeat(pendents);
    ghostSpan.title = "Toca per tancar el parèntesi";
    ghostSpan.className = "px-1 py-0.5 text-brand-blue/50 dark:text-brand-blue/40 font-black cursor-pointer hover:text-brand-blue select-none";
    ghostSpan.onclick = (e) => { e.stopPropagation(); setCursorPosition(tokens.length); appendChar(')'); };
    container.appendChild(ghostSpan);
  }

  const displayContainerEl = document.getElementById('display-container');
  if (displayContainerEl) {
    const spokenExpr = tokens.length > 0
      ? tokens.map(t => t.display).join(' ')
      : 'buida';
    displayContainerEl.setAttribute('aria-label', `Operació actual: ${spokenExpr}`);
  }

  const assistEl = document.getElementById('assist-result');
  if (assistEl) {
    if (assistMode && tokens.length > 0) {
      assistEl.innerText = evaluateExpression();
      assistEl.classList.remove('hidden');
    } else {
      assistEl.classList.add('hidden');
    }
  }

  updateRecallButton();
  saveTokensSession();
  requestAnimationFrame(() => {
    const cEl = document.getElementById('display-cursor-el');
    if (cEl) cEl.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
  });
}

function setCursorPosition(newPos) {
  cursorIndex = Math.max(0, Math.min(newPos, tokens.length));
  updateDisplay();
}

function moveCursor(delta) {
  setCursorPosition(cursorIndex + delta);
}

function handleDisplayClick(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  if (e.clientX - rect.left < rect.width / 3) {
    setCursorPosition(0);
  } else {
    setCursorPosition(tokens.length);
  }
}

function appendChar(char) {
  const prevToken = cursorIndex > 0 ? tokens[cursorIndex - 1] : null;
  const nextToken = cursorIndex < tokens.length ? tokens[cursorIndex] : null;

  if (char === '(') {
    if (prevToken && (prevToken.type === 'num' || prevToken.val === ')')) {
      triggerShakeDisplay();
      return showToast("Cal un operador abans del parèntesi!", "warning");
    }
  }

  if (char === ')') {
    if (!prevToken || (prevToken.type === 'op' && prevToken.val !== ')')) {
      triggerShakeDisplay();
      return showToast("Operació incompleta abans de tancar parèntesi", "warning");
    }
    const oberts = tokens.filter(t => t.val === '(').length;
    const tancats = tokens.filter(t => t.val === ')').length;
    if (oberts <= tancats) {
      triggerShakeDisplay();
      return showToast("No hi ha cap parèntesi per tancar!", "warning");
    }
  }

  if (['+', '−', '×', '÷'].includes(char)) {
    let rawChar = char;
    if (char === '×') rawChar = '*';
    if (char === '÷') rawChar = '/';
    if (char === '−') rawChar = '-';

    if (prevToken && prevToken.type === 'op' && prevToken.val !== '(' && prevToken.val !== ')') {
      tokens[cursorIndex - 1] = { type: 'op', val: rawChar, display: char, id: null };
      updateDisplay();
      return;
    }

    if (nextToken && nextToken.type === 'op' && nextToken.val !== '(' && nextToken.val !== ')') {
      tokens[cursorIndex] = { type: 'op', val: rawChar, display: char, id: null };
      cursorIndex++;
      updateDisplay();
      return;
    }

    if (!prevToken || prevToken.val === '(') {
      triggerShakeDisplay();
      return showToast("Posa primer un número!", "warning");
    }
  }

  let raw = char;
  if (char === '×') raw = '*';
  if (char === '÷') raw = '/';
  if (char === '−') raw = '-';

  tokens.splice(cursorIndex, 0, { type: 'op', val: raw, display: char, id: null });
  cursorIndex++;
  updateDisplay();
}

function handleHexClick(index) {
  const val = outerPositions[index];
  if (usedNumbers.has(val)) return;
  const prevToken = cursorIndex > 0 ? tokens[cursorIndex - 1] : null;
  const nextToken = cursorIndex < tokens.length ? tokens[cursorIndex] : null;

  if (nextToken && nextToken.type === 'num') {
    tokens[cursorIndex] = { type: 'num', val: val.toString(), display: val.toString(), id: `hex-${index}` };
    cursorIndex++;
    renderOuterHexagons();
    updateDisplay();
    return;
  }
  if (prevToken && (prevToken.type === 'num' || prevToken.val === ')')) {
    triggerShakeDisplay();
    return showToast("Cal un operador!", "warning");
  }
  if (nextToken && (nextToken.type === 'num' || nextToken.val === '(')) {
    triggerShakeDisplay();
    return showToast("Cal un operador abans del número següent!", "warning");
  }
  tokens.splice(cursorIndex, 0, { type: 'num', val: val.toString(), display: val.toString(), id: `hex-${index}` });
  cursorIndex++;
  renderOuterHexagons();
  updateDisplay();
}

function handleHexCenterClick() {
  if (!DAILY_GAME) return;
  const val = DAILY_GAME.center;
  if (usedNumbers.has(val)) return;
  const prevToken = cursorIndex > 0 ? tokens[cursorIndex - 1] : null;
  const nextToken = cursorIndex < tokens.length ? tokens[cursorIndex] : null;

  if (nextToken && nextToken.type === 'num') {
    tokens[cursorIndex] = { type: 'num', val: val.toString(), display: val.toString(), id: 'hex-center' };
    cursorIndex++;
    renderOuterHexagons();
    updateDisplay();
    return;
  }
  if (prevToken && (prevToken.type === 'num' || prevToken.val === ')')) {
    triggerShakeDisplay();
    return showToast("Cal un operador!", "warning");
  }
  if (nextToken && (nextToken.type === 'num' || nextToken.val === '(')) {
    triggerShakeDisplay();
    return showToast("Cal un operador abans del número següent!", "warning");
  }
  tokens.splice(cursorIndex, 0, { type: 'num', val: val.toString(), display: val.toString(), id: 'hex-center' });
  cursorIndex++;
  renderOuterHexagons();
  updateDisplay();
}

function handleDelete() {
  if (cursorIndex === 0) return;
  const prevToken = tokens[cursorIndex - 1];
  const tokenAbans = cursorIndex > 1 ? tokens[cursorIndex - 2] : null;
  const tokenDespres = cursorIndex < tokens.length ? tokens[cursorIndex] : null;

  if (prevToken && prevToken.type === 'op' && !['(', ')'].includes(prevToken.val)) {
    if (tokenAbans && tokenAbans.type === 'num' && tokenDespres && tokenDespres.type === 'num') {
      tokens.splice(cursorIndex - 1, 1);
      cursorIndex--;
      tokens.splice(cursorIndex - 1, 1);
      cursorIndex--;
      renderOuterHexagons();
      updateDisplay();
      return;
    }
  }
  tokens.splice(cursorIndex - 1, 1);
  cursorIndex--;
  renderOuterHexagons();
  updateDisplay();
}

function clearAllTokens() {
  if (tokens.length === 0) return;
  tokens = [];
  cursorIndex = 0;
  clearTokensSession();
  renderOuterHexagons();
  updateDisplay();
  showToast("Operació buidada", "warning");
}

function setupDeleteEvents() {
  const btn = document.getElementById('delete-btn');
  if (!btn) return;
  let pressTimer = null;
  let isLongPress = false;

  const startPress = () => {
    isLongPress = false;
    pressTimer = setTimeout(() => { isLongPress = true; clearAllTokens(); }, 500);
  };
  const endPress = (e) => {
    clearTimeout(pressTimer);
    if (!isLongPress && e.type !== 'mouseleave') handleDelete();
  };

  btn.addEventListener('mousedown', startPress);
  btn.addEventListener('mouseup', endPress);
  btn.addEventListener('mouseleave', () => clearTimeout(pressTimer));
  btn.addEventListener('touchstart', (e) => { e.preventDefault(); startPress(); }, { passive: false });
  btn.addEventListener('touchend', (e) => { e.preventDefault(); endPress(e); }, { passive: false });
}

function setupDisplaySwipeEvents() {
  const displayEl = document.getElementById('display-container');
  if (!displayEl) return;
  let touchStartX = 0;
  let touchStartY = 0;
  let startScrollLeft = 0;

  displayEl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    startScrollLeft = displayEl.scrollLeft;
  }, { passive: true });

  displayEl.addEventListener('touchend', (e) => {
    if (e.changedTouches.length !== 1 || tokens.length === 0) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    const scrollMoved = Math.abs(displayEl.scrollLeft - startScrollLeft) > 8;

    if (!scrollMoved && dx < -48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (cursorIndex === 0 && tokens.length > 0) {
        cursorIndex = tokens.length;
      }
      handleDelete();
    }
  }, { passive: true });
}

function setupBackdropCloseEvents() {
  document.querySelectorAll('[id$="-modal"]').forEach(modal => {
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(modal.id); });

    const sheet = modal.querySelector('#modes-hub-sheet') || modal.firstElementChild;
    if (!sheet) return;
    let startY = 0;
    let currentY = 0;
    let dragging = false;

    sheet.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (sheet.scrollTop > 2) return;
      startY = e.touches[0].clientY;
      currentY = startY;
      dragging = true;
      sheet.style.transition = 'none';
    }, { passive: true });

    sheet.addEventListener('touchmove', (e) => {
      if (!dragging || e.touches.length !== 1) return;
      currentY = e.touches[0].clientY;
      const dy = currentY - startY;
      if (dy > 0) {
        sheet.style.transform = `translateY(${dy}px)`;
      }
    }, { passive: true });

    sheet.addEventListener('touchend', () => {
      if (!dragging) return;
      dragging = false;
      const dy = currentY - startY;
      sheet.style.transition = '';
      if (dy > 90) {
        sheet.style.transform = '';
        closeModal(modal.id);
      } else {
        sheet.style.transform = '';
      }
    }, { passive: true });
  });
}

window.addEventListener('keydown', (e) => {
  if (['input', 'textarea'].includes(document.activeElement.tagName.toLowerCase())) return;
  if (window.duelState && window.duelState.active) return;
  if (window.extraModeState && window.extraModeState.active) return;

  const modalObert = document.querySelector('[id$="-modal"]:not(.hidden)');
  if (modalObert) {
    if (e.key === 'Escape') closeModal(modalObert.id);
    return;
  }

  if (e.key === 'Backspace' || e.key === 'Delete') {
    e.preventDefault();
    if (e.repeat) clearAllTokens();
    else handleDelete();
  } else if (e.key === 'Escape') {
    clearAllTokens();
  } else if (e.key === ' ') {
    e.preventDefault();
    shuffleOuterHexagons();
  } else if (e.key === 'ArrowLeft') {
    moveCursor(-1);
  } else if (e.key === 'ArrowRight') {
    moveCursor(1);
  } else if (e.key === 'Enter') {
    handleSubmit();
  } else if (['+', '-', '*', '/'].includes(e.key)) {
    const mapOp = { '+': '+', '-': '−', '*': '×', '/': '÷' };
    appendChar(mapOp[e.key]);
  } else if (e.key === '(' || e.key === ')') {
    appendChar(e.key);
  } else if (!isNaN(e.key) && e.key !== ' ') {
    const val = parseInt(e.key, 10);
    if (DAILY_GAME && val === DAILY_GAME.center && !usedNumbers.has(val)) {
      handleHexCenterClick();
    } else {
      const idx = outerPositions.findIndex((v) => v === val && !usedNumbers.has(v));
      if (idx !== -1) handleHexClick(idx);
    }
  }
});

async function handleSubmit() {
  if (!tokens || tokens.length === 0) {
    triggerShakeDisplay();
    showToast("Escriu una operació primer", "warning");
    return;
  }
  if (DAILY_GAME && DAILY_GAME.data !== getCurrentMadridDateShort()) {
    await initUI();
    showToast("S'ha carregat el nou repte d'avui!", "warning");
    return;
  }
  const ultimToken = tokens[tokens.length - 1];
  if (ultimToken && ultimToken.type === 'op' && ultimToken.val !== ')') {
    triggerShakeDisplay();
    showToast("L'operació està incompleta!", "warning");
    return;
  }
  const oberts = tokens.filter(t => t.val === '(').length;
  const tancats = tokens.filter(t => t.val === ')').length;
  if (oberts > tancats && ultimToken && (ultimToken.type === 'num' || ultimToken.val === ')')) {
    for (let i = 0; i < oberts - tancats; i++) tokens.push({ type: 'op', val: ')', display: ')', id: null });
    cursorIndex = tokens.length;
    updateDisplay();
  }
  const digitsUsats = tokens.filter(t => t.type === 'num').length;
  if (digitsUsats < 2) {
    triggerShakeDisplay();
    showToast("Cal combinar almenys dues xifres!", "warning");
    return;
  }
  const usaCentreLocal = tokens.some(t => t.id === 'hex-center' || (t.type === 'num' && t.val === String(DAILY_GAME.center)));
  if (!usaCentreLocal) {
    triggerShakeDisplay();
    showToast(`Cal fer servir el dígit central (${DAILY_GAME.center})!`, "warning");
    return;
  }

  lastSubmittedTokens = tokens.map(t => ({ ...t }));
  const rawExpr = tokens.map(t => t.val).join('');
  const usedValuesSnapshot = new Set(
    tokens.filter(t => t.type === 'num').map(t => parseInt(t.val, 10))
  );
  const submitBtn = document.getElementById('submit-btn');
  submitBtn.disabled = true;

  try {
    const res = await fetchWithTimeout(`${API_URL}api/validar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expressio: rawExpr })
    });
    if (!res.ok) throw new Error(`Error del servidor: ${res.status}`);
    const data = await res.json();
    const displayContainer = document.getElementById('display-container');

    if (!data.ok) {
      triggerShakeDisplay();
      showToast(data.msg || "Operació no vàlida", "error");
      return;
    }

    const expressioDisplay = tokens.map(t => t.display).join(' ');
    const expressioNeta = rawExpr.replace(/\s+/g, '');
    const jaExisteix = gameState.solutions.some(s => {
      const sExpr = (s.raw || s.expression || '').replace(/\s+/g, '');
      if (sExpr === expressioNeta || s.expression === expressioDisplay) return true;
      if (data.canonic && typeof data.canonic === 'string' && data.canonic !== 'tuti' && s.canonic === data.canonic) return true;
      return false;
    });

    if (jaExisteix) {
      triggerShakeDisplay();
      showToast("Ja havies trobat aquesta operació!", "warning");
      return;
    }

    if (displayContainer) {
      displayContainer.classList.add('animate-pop', 'text-emerald-500', 'border-emerald-400', 'bg-emerald-50', 'dark:bg-emerald-950/30');
      setTimeout(() => displayContainer.classList.remove('animate-pop', 'text-emerald-500', 'border-emerald-400', 'bg-emerald-50', 'dark:bg-emerald-950/30'), 500);
    }

    const puntsGuanyats = Number(data.punts) || 1;
    const esTutiReal = !!(data.esTuti || data.tuti || digitsUsats === 7);
    const rangAnterior = document.getElementById('rank-label').innerText;

    gameState.solutions.push({
      expression: expressioDisplay, raw: expressioNeta,
      canonic: data.canonic || rawExpr, points: puntsGuanyats, esTuti: esTutiReal
    });
    gameState.score += puntsGuanyats;

    try { persistProgress(); } catch (e) {}
    try { updateScoreboard(); } catch (e) {}

    const nouRang = document.getElementById('rank-label').innerText;
    if (esTutiReal) {
      if (typeof confetti === 'function') {
        setTimeout(() => {
          try { confetti({ particleCount: 75, spread: 70, origin: { y: 0.6 } }); } catch (e) {}
        }, 450);
      }
      showToast(`🌟 TUTI! Tots els nombres usats! +${puntsGuanyats} pts`, "success");
    } else if (rangAnterior !== nouRang && (nouRang.includes("Geni") || nouRang.includes("Euler"))) {
      if (typeof confetti === 'function') {
        setTimeout(() => {
          try { confetti({ particleCount: 60, spread: 60, origin: { y: 0.65 } }); } catch (e) {}
        }, 450);
      }
      showToast(`🎉 Nou nivell desbloquejat: ${nouRang}! (+${puntsGuanyats} pts)`, "success");
    } else {
      showToast(`Correcte! +${puntsGuanyats} pts`, "success");
    }

    tokens = [];
    cursorIndex = 0;
    clearTokensSession();
    renderOuterHexagons();
    flashUsedHexagons(usedValuesSnapshot);
    updateDisplay();
  } catch (err) {
    triggerShakeDisplay();
    showToast("Sense connexió. Comprova la xarxa per validar", "error");
  } finally {
    submitBtn.disabled = false;
  }
}

function updateScoreboard() {
  const trobades = gameState.solutions.length;
  const objectiu = (DAILY_GAME && DAILY_GAME.total) ? DAILY_GAME.total : 22;
  const solCountEl = document.getElementById('solutions-count');
  const solBoxEl = document.getElementById('solutions-box');
  const solTargetDisplay = document.getElementById('solutions-target-display');

  if (solCountEl) solCountEl.innerText = trobades;
  const totalSolEl = document.getElementById('total-solutions-count');
  if (totalSolEl) totalSolEl.innerText = objectiu;
  const scoreCounter = document.getElementById('score-counter');
  if (scoreCounter) scoreCounter.innerText = gameState.score;

  const pctReal = objectiu ? Math.round((trobades / objectiu) * 100) : 0;
  const pctBarra = Math.min(pctReal, 100);

  const rankBar = document.getElementById('rank-bar');
  const rankKnob = document.getElementById('rank-knob');
  if (rankBar) rankBar.style.width = `${pctBarra}%`;
  if (rankKnob) rankKnob.style.left = `${pctBarra}%`;

  const m50 = document.getElementById('milestone-50');
  const m100 = document.getElementById('milestone-100');
  const mLabel50 = document.getElementById('milestone-label-50');
  const mLabel100 = document.getElementById('milestone-label-100');
  const isEuler = trobades > objectiu;

  if (m50) {
    if (pctReal >= 50) m50.className = `absolute left-1/2 -translate-x-1/2 w-1.5 h-3.5 rounded-full shadow-sm transition-colors ${isEuler ? 'bg-amber-400' : 'bg-brand-red dark:bg-rose-400'}`;
    else m50.className = "absolute left-1/2 -translate-x-1/2 w-1 h-3 rounded-full bg-white dark:bg-slate-800 shadow-sm border border-slate-300 dark:border-slate-600 transition-colors";
  }

  if (mLabel50) {
    if (pctReal >= 50) mLabel50.className = `text-center truncate transition-colors ${isEuler ? 'text-amber-500' : 'text-brand-red dark:text-rose-400'}`;
    else mLabel50.className = "text-center truncate transition-colors text-slate-400 dark:text-slate-500";
  }
  
  if (m100) {
    if (pctReal >= 100) m100.className = `absolute right-0.5 w-1.5 h-3.5 rounded-full shadow-sm transition-colors ${isEuler ? 'bg-amber-400' : 'bg-brand-red dark:bg-rose-400'}`;
    else m100.className = "absolute right-0.5 w-1 h-3 rounded-full bg-white dark:bg-slate-800 shadow-sm border border-slate-300 dark:border-slate-600 transition-colors";
  }

  if (mLabel100) {
    if (isEuler) mLabel100.className = "text-right truncate transition-colors text-amber-500 font-extrabold";
    else if (pctReal >= 100) mLabel100.className = "text-right truncate transition-colors text-emerald-600 dark:text-emerald-400 font-extrabold";
    else mLabel100.className = "text-right truncate transition-colors text-slate-400 dark:text-slate-500";
  }

  if (isEuler) {
    if (rankBar) {
      rankBar.classList.remove('from-brand-red', 'to-rose-400');
      rankBar.classList.add('from-amber-400', 'to-yellow-400');
    }
    if (rankKnob) {
      rankKnob.classList.remove('bg-slate-800', 'dark:bg-white', 'border-white', 'dark:border-slate-800');
      rankKnob.classList.add('bg-amber-400', 'border-amber-200');
    }
  } else {
    if (rankBar) {
      rankBar.classList.add('from-brand-red', 'to-rose-400');
      rankBar.classList.remove('from-amber-400', 'to-yellow-400');
    }
    if (rankKnob) {
      rankKnob.classList.add('bg-slate-800', 'dark:bg-white', 'border-white', 'dark:border-slate-800');
      rankKnob.classList.remove('bg-amber-400', 'border-amber-200');
    }
  }

  const baseBoxClasses = "group flex flex-col items-center justify-center px-1 rounded-xl transition-transform cursor-pointer select-none active:scale-95";
  let rangText = "Principiant";
  let hintText = "";

  if (isEuler) {
    rangText = "Euler ✨";
    const extra = trobades - objectiu;
    hintText = `✨ Has superat el repte amb <strong>+${extra} solucions extres</strong>! Ets al màxim nivell <strong>Euler</strong>!`;
    if (solBoxEl) solBoxEl.className = `${baseBoxClasses} bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 hover:bg-amber-100/60 dark:hover:bg-amber-900/50`;
    if (solCountEl) solCountEl.className = "text-2xl sm:text-3xl font-black text-amber-500 font-mono";
    if (solTargetDisplay) solTargetDisplay.innerHTML = `<span class="text-[11px] text-amber-600 dark:text-amber-400 font-extrabold ml-1">(+${extra})</span>`;
  } else if (pctReal >= 100) {
    rangText = "Geni 🎓";
    hintText = `🎉 Has completat l'objectiu diari! Troba <strong>1 solució més</strong> per desbloquejar el rang secret <strong>Euler ✨</strong>.`;
    if (solBoxEl) solBoxEl.className = `${baseBoxClasses} bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/50`;
    if (solCountEl) solCountEl.className = "text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 font-mono";
    if (solTargetDisplay) solTargetDisplay.innerHTML = `/ ${objectiu}+`;
  } else if (pctReal >= 50) {
    rangText = "Mestre/a 🎖";
    const faltenGeni = objectiu - trobades;
    hintText = `🎖️ Molt bé! Et falten només <strong>${faltenGeni} solucions</strong> per assolir el nivell <strong>Geni 🎓</strong>.`;
    if (solBoxEl) solBoxEl.className = `${baseBoxClasses} hover:bg-slate-50 dark:hover:bg-slate-700/40`;
    if (solCountEl) solCountEl.className = "text-2xl sm:text-3xl font-black text-brand-red font-mono";
    if (solTargetDisplay) solTargetDisplay.innerHTML = `/ ${objectiu}+`;
  } else {
    const faltenMestre = Math.max(1, Math.ceil(objectiu * 0.5) - trobades);
    hintText = `🎯 Et falten <strong>${faltenMestre} solucions</strong> per arribar al rang <strong>Mestre/a 🎖</strong>.`;
    if (solBoxEl) solBoxEl.className = `${baseBoxClasses} hover:bg-slate-50 dark:hover:bg-slate-700/40`;
    if (solCountEl) solCountEl.className = "text-2xl sm:text-3xl font-black text-brand-red font-mono";
    if (solTargetDisplay) solTargetDisplay.innerHTML = `/ ${objectiu}+`;
  }

  const rankLabel = document.getElementById('rank-label');
  if (rankLabel) {
    rankLabel.innerText = rangText;
    if (isEuler) {
      rankLabel.classList.remove('text-brand-red');
      rankLabel.classList.add('text-amber-500');
    } else {
      rankLabel.classList.add('text-brand-red');
      rankLabel.classList.remove('text-amber-500');
    }
  }
  
  const hintEl = document.getElementById('solutions-target-hint');
  if (hintEl) hintEl.innerHTML = hintText;
  const pillShareText = document.getElementById('pill-share-text');
  if (pillShareText) pillShareText.textContent = `Comparteix [${trobades}/${objectiu}+]`;

  const tutisCount = gameState.solutions.filter(s => s.esTuti === true).length;
  const tutiBadge = document.getElementById('tuti-badge');
  const tutiCountEl = document.getElementById('tuti-count');
  
  if (tutiBadge && tutiCountEl) {
    if (tutisCount > 0) {
      tutiBadge.classList.add('actiu');
      tutiBadge.classList.remove('tuti-animacio');
      void tutiBadge.offsetWidth;
      tutiBadge.classList.add('tuti-animacio');
      tutiCountEl.innerText = `x${tutisCount}`;
      setTimeout(() => tutiBadge.classList.remove('tuti-animacio'), 650);
    } else {
      tutiBadge.classList.remove('actiu');
      tutiCountEl.innerText = '';
    }
  }

  const listContainer = document.getElementById('solutions-list-container');
  if (listContainer) {
    listContainer.innerHTML = '';
    if (gameState.solutions.length === 0) {
      listContainer.innerHTML = '<p class="text-center text-slate-500 dark:text-slate-400 py-3 text-xs">Encara no has trobat cap solució avui.</p>';
    } else {
      const frag = document.createDocumentFragment();
      gameState.solutions.slice().reverse().forEach((sol) => {
        const item = document.createElement('div');
        item.className = "p-2 bg-slate-50 dark:bg-slate-700/50 rounded-lg text-xs font-mono flex justify-between items-center";
        const exprSpan = document.createElement('span');
        exprSpan.textContent = `${sol.expression} = ${DAILY_GAME ? DAILY_GAME.target : ''}${sol.esTuti ? ' 🌟' : ''}`;
        const ptsSpan = document.createElement('span');
        ptsSpan.className = "text-brand-red font-bold";
        ptsSpan.textContent = `+${sol.points}`;
        item.appendChild(exprSpan);
        item.appendChild(ptsSpan);
        frag.appendChild(item);
      });
      listContainer.appendChild(frag);
    }
  }
}

function clickTutiBadge() {
  const tutisCount = gameState.solutions.filter(s => s.esTuti === true).length;
  if (tutisCount === 0) showToast("🌟 Troba una fórmula que empri els 7 dígits alhora!", "warning");
  else if (tutisCount === 1) showToast("🌟 Portes 1 Tuti descobert! Impressionant!", "success");
  else showToast(`🌟 Portes ${tutisCount} Tutis descoberts! Impressionant!`, "success");
}

function renderYesterday(data) {
  document.getElementById('yesterday-target').innerText = data.target || '--';
  document.getElementById('yesterday-center').innerText = data.center || '--';
  const list = document.getElementById('yesterday-list-container');
  list.innerHTML = '';
  
  const solucions = data.solucions || [];
  const tutisSet = new Set(data.tutis || []);

  if (solucions.length === 0) {
    list.innerHTML = '<p class="text-center text-slate-500 dark:text-slate-400 py-4">No hi ha solucions registrades per ahir.</p>';
  } else {
    const frag = document.createDocumentFragment();
    solucions.forEach((expr, idx) => {
      const esTuti = tutisSet.has(expr);
      const item = document.createElement('div');
      item.className = esTuti ? "p-2 bg-amber-50/90 dark:bg-amber-950/35 rounded-lg border border-amber-300 dark:border-amber-800/70 flex justify-between items-center" : "p-2 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 flex justify-between items-center";
      const leftSpan = document.createElement('span');
      const idxSpan = document.createElement('span');
      idxSpan.className = "text-slate-400 text-[10px] mr-1";
      idxSpan.textContent = `#${idx + 1}`;
      leftSpan.appendChild(idxSpan);
      leftSpan.appendChild(document.createTextNode(` ${expr}${esTuti ? ' 🌟' : ''}`));
      const rightStrong = document.createElement('strong');
      rightStrong.textContent = `= ${data.target}`;
      item.appendChild(leftSpan);
      item.appendChild(rightStrong);
      frag.appendChild(item);
    });
    list.appendChild(frag);
  }
  openModal('yesterday-modal');
}

async function openYesterdayModal() {
  try {
    const res = await fetchWithTimeout(`${API_URL}api/ahir?t=${Date.now()}`, { cache: 'no-store' }, 8000);
    renderYesterday(await res.json());
  } catch (err) {
    showToast("Error carregant les solucions d'ahir", "error");
  }
}

function updateCountdown() {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  const diff = tomorrow - now;
  
  if (diff <= 0) {
    const el = document.getElementById('countdown-timer');
    if (el) el.innerText = "00:00:00";
    closeModal('share-modal');
    initUI();
    showToast("Nou repte del Matelògic disponible!", "success");
    return;
  }
  
  const h = String(Math.floor(diff / 3600000)).padStart(2, '0');
  const m = String(Math.floor((diff % 3600000) / 60000)).padStart(2, '0');
  const s = String(Math.floor((diff % 60000) / 1000)).padStart(2, '0');
  const el = document.getElementById('countdown-timer');
  if (el) el.innerText = `${h}:${m}:${s}`;
}

function openModal(id) {
  document.body.classList.add('overflow-hidden');
  if (id === 'share-modal') {
    preloadShareAssets();
    const trobades = gameState.solutions.length;
    const total = DAILY_GAME ? DAILY_GAME.total : 22;
    const pctReal = total ? Math.round((trobades / total) * 100) : 0;
    const pctBarra = Math.min(pctReal, 100);
    const isEuler = trobades > total;
    const tutisCount = gameState.solutions.filter(s => s.esTuti === true).length;

    document.getElementById('share-modal-num').innerText = `#${DAILY_GAME ? DAILY_GAME.num : '001'}`;
    document.getElementById('share-modal-target').innerText = DAILY_GAME ? DAILY_GAME.target : 0;
    document.getElementById('share-modal-count').innerText = trobades;
    document.getElementById('share-modal-total').innerText = total;
    document.getElementById('share-modal-score').innerText = gameState.score;
    document.getElementById('share-modal-date').innerText = DAILY_GAME ? DAILY_GAME.data : '--/--/----';

    const shareRankEl = document.getElementById('share-modal-rank');
    shareRankEl.innerText = document.getElementById('rank-label').innerText;
    shareRankEl.className = isEuler
      ? "font-extrabold text-base text-amber-500 dark:text-amber-400"
      : "font-extrabold text-base text-brand-red dark:text-rose-400";

    const tutisText = document.getElementById('share-modal-tutis');
    if (tutisText) {
      if (tutisCount > 0) {
        tutisText.innerText = `🌟 x${tutisCount}`;
        tutisText.className = "font-mono font-black text-sm text-amber-600 dark:text-amber-300";
      } else {
        tutisText.innerText = "☆ 0";
        tutisText.className = "font-mono font-bold text-sm text-slate-400";
      }
    }

    const shareCardBar = document.getElementById('share-card-bar');
    if (shareCardBar) {
      shareCardBar.style.width = `${pctBarra}%`;
      shareCardBar.className = isEuler
        ? "h-full bg-gradient-to-r from-amber-400 to-yellow-300 rounded-full transition-all duration-300"
        : "h-full bg-gradient-to-r from-brand-red to-rose-400 rounded-full transition-all duration-300";
    }
    
    updateCountdown();
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = setInterval(updateCountdown, 1000);
  }
  
  if (id === 'info-modal' && DAILY_GAME) {
    const infoTarget = document.getElementById('info-target-val');
    if (infoTarget) infoTarget.innerText = DAILY_GAME.target;
    const infoCenter = document.getElementById('info-center-val');
    if (infoCenter) infoCenter.innerText = DAILY_GAME.center;
  }
  
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  if ((!window.duelState || !window.duelState.active) && (!window.extraModeState || !window.extraModeState.active)) {
    document.body.classList.remove('overflow-hidden');
  }
  if (id === 'share-modal' && countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  document.getElementById(id).classList.add('hidden');
}

function drawRoundedRectCanvas(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawHexagonCanvas(ctx, cx, cy, r, fillStyle, shadowColor, scaleFactor = 1) {
  ctx.save();
  if (shadowColor) {
    ctx.shadowColor = shadowColor;
    ctx.shadowBlur = 22 * scaleFactor;
    ctx.shadowOffsetY = 9 * scaleFactor;
  }
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const ang = (Math.PI / 3) * i - Math.PI / 2;
    const px = cx + r * Math.cos(ang);
    const py = cy + r * Math.sin(ang);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.restore();
}

function shouldUseCompactStoryResolution() {
  const lowMem = typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;
  const conn = typeof navigator !== 'undefined' && navigator.connection;
  const saveData = !!(conn && conn.saveData);
  const slowNet = !!(conn && conn.effectiveType && ['slow-2g', '2g', '3g'].includes(conn.effectiveType));
  return lowMem || saveData || slowNet;
}

function buildVerticalStoryCanvasSync() {
  const compact = shouldUseCompactStoryResolution();
  const w = compact ? 720 : 1080;
  const h = compact ? 1280 : 1920;
  const s = w / 1080;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const isDark = document.documentElement.classList.contains('dark');
  const logoImg = isDark ? (CACHED_LOGO_DARK || CACHED_LOGO_LIGHT) : CACHED_LOGO_LIGHT;

  const trobades = gameState.solutions.length;
  const objectiu = (DAILY_GAME && DAILY_GAME.total) ? DAILY_GAME.total : 22;
  const pctReal = objectiu ? Math.round((trobades / objectiu) * 100) : 0;
  const pctBarra = Math.min(pctReal, 100);
  const isEuler = trobades > objectiu;
  const tutisCount = gameState.solutions.filter(st => st.esTuti === true).length;
  const rankName = document.getElementById('rank-label').innerText;
  const repteNum = DAILY_GAME ? DAILY_GAME.num : '000';
  const repteDate = DAILY_GAME ? DAILY_GAME.data : '';
  const repteTarget = DAILY_GAME ? String(DAILY_GAME.target) : '--';
  const centerDigit = DAILY_GAME ? String(DAILY_GAME.center) : '-';
  const outerDigits = (DAILY_GAME && Array.isArray(DAILY_GAME.outer) && DAILY_GAME.outer.length === 6)
    ? DAILY_GAME.outer.map(String)
    : ['-', '-', '-', '-', '-', '-'];

  const palette = isDark ? {
    outerBg: '#0b1120',
    cardBg: '#1e293b',
    cardBorder: isEuler ? '#fbbf24' : '#334155',
    cardShadow: 'rgba(0, 0, 0, 0.55)',
    pillBg: '#0f172a',
    pillBorder: '#334155',
    pillText: '#f1f5f9',
    titleText: '#ffffff',
    subText: '#94a3b8',
    boardBg: '#0f172a',
    boardBorder: '#1e293b',
    metricBg: '#0f172a',
    metricBorder: '#334155',
    metricValPrimary: '#ffffff',
    metricValAccent: '#fb7185',
    rankBg: isEuler ? 'rgba(245, 158, 11, 0.14)' : 'rgba(230, 57, 70, 0.14)',
    rankBorder: isEuler ? 'rgba(251, 191, 36, 0.45)' : 'rgba(251, 113, 133, 0.35)',
    rankText: isEuler ? '#fbbf24' : '#fb7185',
    tutiBg: tutisCount > 0 ? 'rgba(245, 158, 11, 0.18)' : '#0f172a',
    tutiBorder: tutisCount > 0 ? '#f59e0b' : '#334155',
    tutiLabel: tutisCount > 0 ? '#fde68a' : '#94a3b8',
    tutiVal: tutisCount > 0 ? '#fbbf24' : '#64748b',
    barTrack: '#334155',
    hexOuterShadow: 'rgba(0, 0, 0, 0.38)',
    ctaUrlBg: 'rgba(15, 23, 42, 0.32)'
  } : {
    outerBg: '#f1f5f9',
    cardBg: '#ffffff',
    cardBorder: isEuler ? '#fbbf24' : '#e2e8f0',
    cardShadow: 'rgba(15, 23, 42, 0.08)',
    pillBg: '#f8fafc',
    pillBorder: '#cbd5e1',
    pillText: '#0f172a',
    titleText: '#0f172a',
    subText: '#64748b',
    boardBg: '#f8fafc',
    boardBorder: '#eef2f6',
    metricBg: '#f8fafc',
    metricBorder: '#e2e8f0',
    metricValPrimary: '#0f172a',
    metricValAccent: '#e63946',
    rankBg: isEuler ? '#fffbeb' : '#fff1f2',
    rankBorder: isEuler ? '#fde68a' : '#fecdd3',
    rankText: isEuler ? '#d97706' : '#e63946',
    tutiBg: tutisCount > 0 ? '#fef3c7' : '#f8fafc',
    tutiBorder: tutisCount > 0 ? '#f59e0b' : '#e2e8f0',
    tutiLabel: tutisCount > 0 ? '#b45309' : '#64748b',
    tutiVal: tutisCount > 0 ? '#b45309' : '#94a3b8',
    barTrack: '#e2e8f0',
    hexOuterShadow: 'rgba(15, 23, 42, 0.14)',
    ctaUrlBg: 'rgba(255, 255, 255, 0.18)'
  };

  ctx.fillStyle = palette.outerBg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  drawRoundedRectCanvas(ctx, 56 * s, 68 * s, 968 * s, 1784 * s, 64 * s);
  ctx.shadowColor = palette.cardShadow;
  ctx.shadowBlur = 44 * s;
  ctx.shadowOffsetY = 18 * s;
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.restore();

  drawRoundedRectCanvas(ctx, 56 * s, 68 * s, 968 * s, 1784 * s, 64 * s);
  ctx.lineWidth = 4 * s;
  ctx.strokeStyle = palette.cardBorder;
  ctx.stroke();

  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const targetH = 98 * s;
    const targetW = Math.round((logoImg.naturalWidth / logoImg.naturalHeight) * targetH);
    ctx.drawImage(logoImg, 118 * s, 126 * s, targetW, targetH);
  } else {
    drawHexagonCanvas(ctx, 162 * s, 175 * s, 40 * s, '#e63946', 'rgba(230, 57, 70, 0.25)', s);
    ctx.fillStyle = palette.titleText;
    ctx.font = `900 ${48 * s}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText('MATELÒGIC', 224 * s, 192 * s);
  }

  drawRoundedRectCanvas(ctx, 738 * s, 134 * s, 226 * s, 82 * s, 24 * s);
  ctx.fillStyle = palette.pillBg;
  ctx.fill();
  ctx.lineWidth = 3 * s;
  ctx.strokeStyle = palette.pillBorder;
  ctx.stroke();

  ctx.fillStyle = palette.pillText;
  ctx.font = `800 ${34 * s}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(`#${repteNum}`, 851 * s, 187 * s);

  ctx.fillStyle = palette.subText;
  ctx.font = `700 ${26 * s}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`REPTE DIARI  ·  ${repteDate}`, 122 * s, 274 * s);

  drawRoundedRectCanvas(ctx, 116 * s, 322 * s, 848 * s, 434 * s, 44 * s);
  ctx.fillStyle = palette.boardBg;
  ctx.fill();
  ctx.lineWidth = 3 * s;
  ctx.strokeStyle = palette.boardBorder;
  ctx.stroke();

  const hexR = 78 * s;
  const dx = 152 * s;
  const dy = 132 * s;
  const cxBase = 540 * s;
  const cyBase = 539 * s;

  const boardHexes = [
    { x: cxBase - dx / 2, y: cyBase - dy, val: outerDigits[0], isCenter: false },
    { x: cxBase + dx / 2, y: cyBase - dy, val: outerDigits[1], isCenter: false },
    { x: cxBase - dx, y: cyBase, val: outerDigits[2], isCenter: false },
    { x: cxBase, y: cyBase, val: centerDigit, isCenter: true },
    { x: cxBase + dx, y: cyBase, val: outerDigits[3], isCenter: false },
    { x: cxBase - dx / 2, y: cyBase + dy, val: outerDigits[4], isCenter: false },
    { x: cxBase + dx / 2, y: cyBase + dy, val: outerDigits[5], isCenter: false }
  ];

  boardHexes.forEach((hexItem) => {
    const fill = hexItem.isCenter ? '#e63946' : '#38b2d6';
    const shadow = hexItem.isCenter ? 'rgba(230, 57, 70, 0.36)' : palette.hexOuterShadow;
    drawHexagonCanvas(ctx, hexItem.x, hexItem.y, hexR, fill, shadow, s);

    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${62 * s}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(hexItem.val, hexItem.x, hexItem.y + 21 * s);
  });

  drawRoundedRectCanvas(ctx, 116 * s, 792 * s, 848 * s, 224 * s, 38 * s);
  ctx.fillStyle = palette.metricBg;
  ctx.fill();
  ctx.lineWidth = 3 * s;
  ctx.strokeStyle = palette.metricBorder;
  ctx.stroke();

  const cols = [
    { label: 'OBJECTIU', val: repteTarget, color: palette.metricValPrimary, cx: 258 * s },
    { label: 'SOLUCIONS', val: `${trobades}/${objectiu}+`, color: palette.metricValAccent, cx: 540 * s },
    { label: 'PUNTS', val: String(gameState.score), color: palette.metricValPrimary, cx: 822 * s }
  ];

  cols.forEach((c, idx) => {
    ctx.fillStyle = palette.subText;
    ctx.font = `800 ${23 * s}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(c.label, c.cx, 858 * s);

    ctx.fillStyle = c.color;
    ctx.font = `800 ${64 * s}px "JetBrains Mono", monospace`;
    ctx.fillText(c.val, c.cx, 954 * s);

    if (idx < 2) {
      const divX = idx === 0 ? 399 * s : 681 * s;
      ctx.strokeStyle = palette.metricBorder;
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(divX, 826 * s);
      ctx.lineTo(divX, 982 * s);
      ctx.stroke();
    }
  });

  drawRoundedRectCanvas(ctx, 116 * s, 1048 * s, 848 * s, 178 * s, 36 * s);
  ctx.fillStyle = palette.rankBg;
  ctx.fill();
  ctx.lineWidth = 3 * s;
  ctx.strokeStyle = palette.rankBorder;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = palette.subText;
  ctx.font = `800 ${23 * s}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('RANG ASSOLIT', 156 * s, 1104 * s);

  ctx.fillStyle = palette.rankText;
  ctx.font = `900 ${58 * s}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(rankName, 156 * s, 1178 * s);

  drawRoundedRectCanvas(ctx, 116 * s, 1258 * s, 848 * s, 134 * s, 34 * s);
  ctx.fillStyle = palette.tutiBg;
  ctx.fill();
  ctx.lineWidth = 3 * s;
  ctx.strokeStyle = palette.tutiBorder;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = palette.tutiLabel;
  ctx.font = `800 ${29 * s}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(tutisCount > 0 ? '🌟 TUTIS DESCOBERTS' : '☆ REPTE TUTI (7 XIFRES)', 156 * s, 1335 * s);

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.tutiVal;
  ctx.font = `800 ${36 * s}px "JetBrains Mono", monospace`;
  ctx.fillText(tutisCount > 0 ? `x${tutisCount}` : '0', 924 * s, 1337 * s);

  drawRoundedRectCanvas(ctx, 116 * s, 1432 * s, 848 * s, 32 * s, 16 * s);
  ctx.fillStyle = palette.barTrack;
  ctx.fill();

  if (pctBarra > 0) {
    const fillW = Math.max(32 * s, Math.round((848 * s * pctBarra) / 100));
    drawRoundedRectCanvas(ctx, 116 * s, 1432 * s, fillW, 32 * s, 16 * s);
    const barGrad = ctx.createLinearGradient(116 * s, 1432 * s, 116 * s + fillW, 1432 * s);
    if (isEuler) {
      barGrad.addColorStop(0, '#f59e0b');
      barGrad.addColorStop(1, '#fbbf24');
    } else {
      barGrad.addColorStop(0, '#e63946');
      barGrad.addColorStop(1, '#fb7185');
    }
    ctx.fillStyle = barGrad;
    ctx.fill();
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.subText;
  ctx.font = `700 ${25 * s}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(`${pctReal}% de la meta diària`, 960 * s, 1504 * s);

  drawRoundedRectCanvas(ctx, 116 * s, 1546 * s, 848 * s, 244 * s, 44 * s);
  const ctaGrad = ctx.createLinearGradient(116 * s, 1546 * s, 964 * s, 1790 * s);
  ctaGrad.addColorStop(0, '#e63946');
  ctaGrad.addColorStop(1, '#d62839');
  ctx.fillStyle = ctaGrad;
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${42 * s}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText("T'atreveixes a superar-me?", 540 * s, 1630 * s);

  drawRoundedRectCanvas(ctx, 230 * s, 1666 * s, 620 * s, 74 * s, 37 * s);
  ctx.fillStyle = palette.ctaUrlBg;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${30 * s}px "Plus Jakarta Sans", sans-serif`;
  ctx.fillText('Juga gratis a www.matelogic.cat', 540 * s, 1714 * s);

  return canvas;
}

function shareVisualCard() {
  const btn = document.getElementById('share-img-btn');
  const originalHtml = btn ? btn.innerHTML : '';

  try {
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span>⏳</span> Generant...';
    }

    const canvas = buildVerticalStoryCanvasSync();
    const repteNum = DAILY_GAME ? DAILY_GAME.num : '000';
    const fileName = `matelogic-${repteNum}.png`;

    canvas.toBlob((blob) => {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalHtml;
      }

      if (!blob) {
        showToast("No s'ha pogut generar la imatge", "error");
        return;
      }

      const file = new File([blob], fileName, { type: 'image/png' });

      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({
          files: [file],
          title: `Matelògic #${repteNum}`,
          text: `Matelògic #${repteNum} 👉 https://www.matelogic.cat`
        }).catch((err) => {
          if (err && err.name !== 'AbortError') {
            triggerDirectDownload(blob, fileName);
          }
        });
      } else {
        triggerDirectDownload(blob, fileName);
      }
    }, 'image/png');
  } catch (e) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
    showToast("No s'ha pogut generar la imatge", "error");
  }
}

function triggerDirectDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
  showToast("Imatge vertical desada!", "success");
}

async function copyShareText() {
  const trobades = gameState.solutions.length;
  const objectiu = (DAILY_GAME && DAILY_GAME.total) ? DAILY_GAME.total : 22;
  const pctReal = objectiu ? Math.round((trobades / objectiu) * 100) : 0;
  const plens = Math.min(5, Math.floor(pctReal / 20));
  const buits = Math.max(0, 5 - plens);
  const tutisCount = gameState.solutions.filter(s => s.esTuti === true).length;
  
  let liniaTuti = '';
  if (tutisCount > 1) liniaTuti = `\n🌟 ${tutisCount} TUTIS DESCOBERTS!`;
  else if (tutisCount === 1) liniaTuti = '\n🌟 TUTI DESCOBERT!';

  const shareText = `Matelògic #${DAILY_GAME ? DAILY_GAME.num : '001'} ⬡\n` +
                    `🎯 Objectiu: ${DAILY_GAME ? DAILY_GAME.target : '--'}\n` +
                    `🎖 Rang: ${document.getElementById('rank-label').innerText}\n` +
                    `📊 Progrés: ${'🟥'.repeat(plens) + '⬜'.repeat(buits)} ${pctReal}%\n` +
                    `✨ Solucions: ${trobades} (${objectiu}+)${liniaTuti}\n\n` +
                    `T'atreveixes a superar-me? 🤔\n👉 https://www.matelogic.cat`;

  if (navigator.share) {
    try {
      await navigator.share({ title: `Matelògic #${DAILY_GAME ? DAILY_GAME.num : '001'}`, text: shareText });
      return;
    } catch (e) {}
  }
  try {
    await navigator.clipboard.writeText(shareText);
    showToast("Resultat copiat al porta-retalls!", "success");
  } catch (e) {
    showToast("No s'ha pogut copiar", "error");
  }
}

function showToast(msg, tipus) {
  const cont = document.getElementById('toast-container');
  const t = document.createElement('div');
  t.className = `px-4 py-2 rounded-full text-xs font-bold text-white shadow-lg ${tipus === 'error' ? 'bg-red-600' : tipus === 'warning' ? 'bg-amber-500' : 'bg-emerald-600'}`;
  t.innerText = msg;
  cont.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}
