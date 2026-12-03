let extraModeState = {
  active: false,
  locked: false,
  mode: null,
  seed: 0,
  center: 0,
  outer: [],
  tokens: [],
  cursorIndex: 0,
  usedNumbers: new Set(),
  timerId: null,
  deadline: 0,
  timerSec: 60,
  score: 0,
  step: 0,
  totalSteps: 8,
  targets: [],
  forbiddenOp: null,
  puzzles: []
};

let lastExtraSignatures = {
  encadenat: '',
  prohibida: '',
  invers: ''
};

window.extraModeState = extraModeState;

function createSeededRandom(seed) {
  let s = (Number(seed) || 1) >>> 0;
  return function() {
    s += 0x6D2B79F5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateRandomSeed() {
  return Math.floor(1000 + Math.random() * 9000);
}

function openModesHub() {
  if (typeof stopDuelTimer === 'function') stopDuelTimer();
  openModal('modes-hub-modal');
}

function stopExtraModeTimer() {
  if (extraModeState.timerId !== null) {
    clearInterval(extraModeState.timerId);
    extraModeState.timerId = null;
  }
}

function generateSolvableBoard(options = {}) {
  const forbidden = options.forbiddenOp || null;
  const rng = options.rng || Math.random;
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [digits[i], digits[j]] = [digits[j], digits[i]];
  }
  const center = digits[0];
  const outer = digits.slice(1, 7);
  const resultsMap = new Map();

  function registerResult(val, expr, usedCount) {
    if (!Number.isInteger(val) || val < 6 || val > 165) return;
    if (!resultsMap.has(val)) {
      resultsMap.set(val, { val, expr, usedCount });
    }
  }

  for (let i = 0; i < outer.length; i++) {
    const a = outer[i];
    if (forbidden !== '+') registerResult(center + a, `${center} + ${a}`, 2);
    if (forbidden !== '−') {
      if (center > a) registerResult(center - a, `${center} − ${a}`, 2);
      if (a > center) registerResult(a - center, `${a} − ${center}`, 2);
    }
    if (forbidden !== '×') registerResult(center * a, `${center} × ${a}`, 2);
    if (forbidden !== '÷') {
      if (center % a === 0) registerResult(center / a, `${center} ÷ ${a}`, 2);
      if (a % center === 0) registerResult(a / center, `${a} ÷ ${center}`, 2);
    }
  }

  for (let i = 0; i < outer.length; i++) {
    for (let j = 0; j < outer.length; j++) {
      if (i === j) continue;
      const a = outer[i];
      const b = outer[j];
      if (forbidden !== '+' && forbidden !== '×') {
        registerResult(center * a + b, `${center} × ${a} + ${b}`, 3);
        registerResult(a * b + center, `${a} × ${b} + ${center}`, 3);
        registerResult((a + b) * center, `(${a} + ${b}) × ${center}`, 3);
        registerResult((a + center) * b, `(${a} + ${center}) × ${b}`, 3);
      }
      if (forbidden !== '−' && forbidden !== '×') {
        registerResult(center * a - b, `${center} × ${a} − ${b}`, 3);
        registerResult(a * b - center, `${a} × ${b} − ${center}`, 3);
        if (a > b) registerResult((a - b) * center, `(${a} − ${b}) × ${center}`, 3);
        if (center > b) registerResult((center - b) * a, `(${center} − ${b}) × ${a}`, 3);
        if (a > center) registerResult((a - center) * b, `(${a} − ${center}) × ${b}`, 3);
      }
      if (forbidden !== '×') {
        registerResult(a * b * center, `${a} × ${b} × ${center}`, 3);
      }
      if (forbidden !== '+') {
        registerResult(center + a + b, `${center} + ${a} + ${b}`, 3);
      }
      if (forbidden !== '+' && forbidden !== '−') {
        registerResult(center + a - b, `${center} + ${a} − ${b}`, 3);
        registerResult(a - b + center, `${a} − ${b} + ${center}`, 3);
      }
      if (forbidden !== '+' && forbidden !== '÷') {
        if ((a + b) % center === 0) registerResult((a + b) / center, `(${a} + ${b}) ÷ ${center}`, 3);
        if ((a + center) % b === 0) registerResult((a + center) / b, `(${a} + ${center}) ÷ ${b}`, 3);
      }
      if (forbidden !== '×' && forbidden !== '÷') {
        if ((a * b) % center === 0) registerResult((a * b) / center, `(${a} × ${b}) ÷ ${center}`, 3);
        if ((a * center) % b === 0) registerResult((a * center) / b, `(${a} × ${center}) ÷ ${b}`, 3);
      }
    }
  }

  for (let i = 0; i < outer.length; i++) {
    for (let j = 0; j < outer.length; j++) {
      if (i === j) continue;
      for (let k = 0; k < outer.length; k++) {
        if (k === i || k === j) continue;
        const a = outer[i];
        const b = outer[j];
        const c = outer[k];
        if (forbidden !== '+' && forbidden !== '×') {
          registerResult((a + b + c) * center, `(${a} + ${b} + ${c}) × ${center}`, 4);
          registerResult((a + b) * center + c, `(${a} + ${b}) × ${center} + ${c}`, 4);
          registerResult((a + center) * (b + c), `(${a} + ${center}) × (${b} + ${c})`, 4);
          registerResult(a * b + center * c, `${a} × ${b} + ${center} × ${c}`, 4);
        }
        if (forbidden !== '+' && forbidden !== '−' && forbidden !== '×') {
          registerResult((a + b - c) * center, `(${a} + ${b} − ${c}) × ${center}`, 4);
          registerResult((a + b) * center - c, `(${a} + ${b}) × ${center} − ${c}`, 4);
          registerResult((a - b) * center + c, `(${a} − ${b}) × ${center} + ${c}`, 4);
        }
        if (forbidden !== '−' && forbidden !== '×') {
          registerResult((a - b) * center - c, `(${a} − ${b}) × ${center} − ${c}`, 4);
          registerResult(a * b * center - c, `${a} × ${b} × ${center} − ${c}`, 4);
        }
      }
    }
  }

  return {
    center,
    outer,
    solutions: Array.from(resultsMap.values()).sort((x, y) => x.val - y.val)
  };
}

function buildLadderTargets(solutions, rng = Math.random) {
  const ranges = [
    [8, 18],
    [19, 28],
    [29, 38],
    [39, 49],
    [50, 62],
    [63, 76],
    [77, 94],
    [95, 145]
  ];
  const chosen = [];
  const usedVals = new Set();

  ranges.forEach(([minV, maxV]) => {
    const candidates = solutions.filter(s => s.val >= minV && s.val <= maxV && !usedVals.has(s.val));
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(rng() * candidates.length)];
      chosen.push(pick.val);
      usedVals.add(pick.val);
    }
  });

  if (chosen.length < 8) {
    const fallback = solutions.filter(s => !usedVals.has(s.val));
    while (chosen.length < 8 && fallback.length > 0) {
      const idx = Math.floor(rng() * fallback.length);
      chosen.push(fallback[idx].val);
      usedVals.add(fallback[idx].val);
      fallback.splice(idx, 1);
    }
  }

  return chosen.sort((a, b) => a - b);
}

function buildReversePuzzles(board, rng = Math.random) {
  const pool = board.solutions.filter(s => s.usedCount >= 3 && s.val >= 12 && s.val <= 110);
  const sourceList = pool.length >= 4 ? pool : board.solutions;
  const shuffled = [...sourceList];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const puzzles = [];
  const usedTargets = new Set();

  for (let i = 0; i < shuffled.length && puzzles.length < 4; i++) {
    const item = shuffled[i];
    if (usedTargets.has(item.val)) continue;
    const parts = item.expr.split(' ');
    const candidateIndices = [];

    parts.forEach((p, idx) => {
      const cleanNum = p.replace(/[()]/g, '');
      if (/^\d+$/.test(cleanNum)) {
        candidateIndices.push({ idx, type: 'num', answer: cleanNum });
      } else if (['+', '−', '×', '÷'].includes(p)) {
        candidateIndices.push({ idx, type: 'op', answer: p });
      }
    });

    if (candidateIndices.length === 0) continue;
    const chosenSlot = candidateIndices[Math.floor(rng() * candidateIndices.length)];
    const originalToken = parts[chosenSlot.idx];
    const maskedToken = originalToken.replace(chosenSlot.answer, '?');
    const maskedParts = [...parts];
    maskedParts[chosenSlot.idx] = maskedToken;

    usedTargets.add(item.val);
    puzzles.push({
      maskedExpr: maskedParts.join(' '),
      fullExpr: item.expr,
      target: item.val,
      expectedType: chosenSlot.type,
      expectedAnswer: chosenSlot.answer
    });
  }

  return puzzles;
}

function buildScenarioFromSeed(mode, seed) {
  const rng = createSeededRandom(seed);
  const forbiddenOpsPool = ['×', '÷', '+', '−'];
  const forbiddenOp = mode === 'prohibida'
    ? forbiddenOpsPool[Math.floor(rng() * forbiddenOpsPool.length)]
    : null;

  let board = generateSolvableBoard({ forbiddenOp, rng });
  let guard = 0;
  while (
    ((mode === 'encadenat' && board.solutions.length < 10) ||
     (mode === 'invers' && board.solutions.length < 6) ||
     (mode === 'prohibida' && board.solutions.length < 1)) &&
    guard < 30
  ) {
    board = generateSolvableBoard({ forbiddenOp, rng });
    guard++;
  }

  const targets = mode === 'encadenat'
    ? buildLadderTargets(board.solutions, rng)
    : [board.solutions[Math.floor(rng() * board.solutions.length)].val];

  const puzzles = mode === 'invers' ? buildReversePuzzles(board, rng) : [];
  const signature = `${board.center}-${[...board.outer].sort().join('')}-${forbiddenOp || ''}`;

  return { board, forbiddenOp, targets, puzzles, signature };
}

function evalExtraExpressionSafe(expr) {
  if (typeof calcularExpressioLocal === 'function') {
    return calcularExpressioLocal(expr);
  }
  const clean = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/\s+/g, '');
  if (!clean || !/^[0-9+\-*/()]+$/.test(clean)) throw new Error("Operació no vàlida");
  const out = [];
  const ops = [];
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2 };
  let i = 0;
  while (i < clean.length) {
    const c = clean[i];
    if (c >= '0' && c <= '9') {
      let num = '';
      while (i < clean.length && clean[i] >= '0' && clean[i] <= '9') num += clean[i++];
      out.push(parseInt(num, 10));
      continue;
    }
    if (c === '(') ops.push(c);
    else if (c === ')') {
      while (ops.length && ops[ops.length - 1] !== '(') out.push(ops.pop());
      if (!ops.length) throw new Error("Parèntesis desquadrats");
      ops.pop();
    } else if (prec[c]) {
      while (ops.length && ops[ops.length - 1] !== '(' && prec[ops[ops.length - 1]] >= prec[c]) out.push(ops.pop());
      ops.push(c);
    }
    i++;
  }
  while (ops.length) {
    const op = ops.pop();
    if (op === '(' || op === ')') throw new Error("Parèntesis desquadrats");
    out.push(op);
  }
  const st = [];
  for (const item of out) {
    if (typeof item === 'number') st.push(item);
    else {
      if (st.length < 2) throw new Error("Operació incompleta");
      const b = st.pop(), a = st.pop();
      if (item === '+') st.push(a + b);
      else if (item === '-') st.push(a - b);
      else if (item === '*') st.push(a * b);
      else if (item === '/') {
        if (b === 0) throw new Error("Divisió per zero");
        if (a % b !== 0) throw new Error("Les divisions han de ser exactes!");
        st.push(Math.round(a / b));
      }
    }
  }
  if (st.length !== 1) throw new Error("Operació no vàlida");
  return { valor: st[0] };
}

function startExtraMode(mode, customSeed = null) {
  stopExtraModeTimer();
  closeModal('modes-hub-modal');
  closeModal('extra-result-modal');

  const parsedCustom = customSeed !== null ? parseInt(customSeed, 10) : NaN;
  const isExplicitSeed = Number.isInteger(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 999999;
  let chosenSeed = isExplicitSeed ? parsedCustom : generateRandomSeed();
  let scenario = buildScenarioFromSeed(mode, chosenSeed);

  if (!isExplicitSeed) {
    let attempts = 0;
    while (scenario.signature === lastExtraSignatures[mode] && attempts < 10) {
      chosenSeed = generateRandomSeed();
      scenario = buildScenarioFromSeed(mode, chosenSeed);
      attempts++;
    }
  }

  lastExtraSignatures[mode] = scenario.signature;

  extraModeState = {
    active: true,
    locked: false,
    mode,
    seed: chosenSeed,
    center: scenario.board.center,
    outer: [...scenario.board.outer],
    tokens: [],
    cursorIndex: 0,
    usedNumbers: new Set(),
    timerId: null,
    deadline: 0,
    timerSec: mode === 'encadenat' ? 60 : 0,
    score: 0,
    step: 0,
    totalSteps: mode === 'encadenat' ? scenario.targets.length : (mode === 'invers' ? scenario.puzzles.length : 1),
    targets: scenario.targets,
    forbiddenOp: scenario.forbiddenOp,
    puzzles: scenario.puzzles
  };
  window.extraModeState = extraModeState;

  document.getElementById('extra-mode-screen').classList.remove('hidden');
  document.body.classList.add('overflow-hidden');

  configureExtraModeUI();
  renderExtraHexagons();
  updateExtraDisplay();

  if (mode === 'encadenat') {
    startExtraCountdown(60);
  }
}

function configureExtraModeUI() {
  const mode = extraModeState.mode;
  const titleEl = document.getElementById('extra-mode-title');
  const bannerEl = document.getElementById('extra-mode-banner');
  const box1Label = document.getElementById('extra-box1-label');
  const box1Val = document.getElementById('extra-box1-val');
  const box2Label = document.getElementById('extra-box2-label');
  const box2Val = document.getElementById('extra-box2-val');
  const box3Label = document.getElementById('extra-box3-label');
  const box3Val = document.getElementById('extra-box3-val');
  const reverseBox = document.getElementById('extra-reverse-box');
  const standardDisplayWrap = document.getElementById('extra-standard-display-wrap');
  const submitBtn = document.getElementById('extra-submit-btn');

  document.getElementById('extra-center-val').textContent = extraModeState.center;

  const opFullNames = { '+': 'Sumar', '−': 'Restar', '×': 'Multiplicar', '÷': 'Dividir' };
  ['+', '−', '×', '÷'].forEach(op => {
    const btn = document.getElementById(`extra-op-${op}`);
    if (!btn) return;
    if (mode === 'prohibida' && op === extraModeState.forbiddenOp) {
      btn.disabled = true;
      btn.setAttribute('aria-label', `${opFullNames[op]} (prohibit en aquest repte)`);
      btn.className = "key-3d relative h-11 bg-red-50 dark:bg-red-950/50 border-2 border-red-300 dark:border-red-800 text-red-500 dark:text-red-400 font-mono font-bold text-xl rounded-xl flex items-center justify-center opacity-70 cursor-not-allowed";
      btn.innerHTML = `<span class="line-through">${op}</span><span aria-hidden="true" class="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-brand-red text-white text-[9px] font-black flex items-center justify-center shadow-xs">✕</span>`;
    } else {
      btn.disabled = false;
      btn.setAttribute('aria-label', opFullNames[op]);
      btn.className = "key-3d h-11 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-white font-mono font-bold text-xl rounded-xl flex items-center justify-center";
      btn.textContent = op;
    }
  });

  if (mode === 'encadenat') {
    titleEl.textContent = `Objectiu encadenat #${extraModeState.seed}`;
    bannerEl.innerHTML = `<span class="w-8 h-8 shrink-0 rounded-xl bg-sky-100 dark:bg-sky-950/80 text-brand-blueDark dark:text-brand-blue flex items-center justify-center"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg></span><span class="leading-snug text-left">Cada encert puja el llistó i suma <strong>+12s</strong> al rellotge</span>`;
    box1Label.textContent = "Objectiu";
    box1Val.textContent = extraModeState.targets[extraModeState.step];
    box2Label.textContent = "Graó";
    box2Val.textContent = `${extraModeState.step + 1}/${extraModeState.totalSteps}`;
    box3Label.textContent = "Temps";
    box3Val.textContent = `${extraModeState.timerSec}s`;
    reverseBox.classList.add('hidden');
    standardDisplayWrap.classList.remove('hidden');
    submitBtn.classList.remove('hidden');
  } else if (mode === 'prohibida') {
    const nomsOp = { '×': 'la multiplicació (×)', '÷': 'la divisió (÷)', '+': 'la suma (+)', '−': 'la resta (−)' };
    titleEl.textContent = `Operació prohibida #${extraModeState.seed}`;
    bannerEl.innerHTML = `<span class="w-8 h-8 shrink-0 rounded-xl bg-red-100 dark:bg-red-950/80 text-brand-red flex items-center justify-center"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" /></svg></span><span class="leading-snug text-left">Arriba a l'objectiu <strong>sense fer servir ${nomsOp[extraModeState.forbiddenOp]}</strong></span>`;
    box1Label.textContent = "Objectiu";
    box1Val.textContent = extraModeState.targets[0];
    box2Label.textContent = "Prohibit";
    box2Val.textContent = extraModeState.forbiddenOp;
    box3Label.textContent = "Punts";
    box3Val.textContent = extraModeState.score;
    reverseBox.classList.add('hidden');
    standardDisplayWrap.classList.remove('hidden');
    submitBtn.classList.remove('hidden');
  } else if (mode === 'invers') {
    const currentPuzzle = extraModeState.puzzles[extraModeState.step];
    titleEl.textContent = `Troba l'objectiu #${extraModeState.seed}`;
    bannerEl.innerHTML = `<span class="w-8 h-8 shrink-0 rounded-xl bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 flex items-center justify-center"><svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg></span><span class="leading-snug text-left">Toca la xifra del rusc o l'operador que substitueix <strong>?</strong></span>`;
    box1Label.textContent = "Resultat";
    box1Val.textContent = currentPuzzle ? currentPuzzle.target : '--';
    box2Label.textContent = "Repte";
    box2Val.textContent = `${extraModeState.step + 1}/${extraModeState.puzzles.length}`;
    box3Label.textContent = "Punts";
    box3Val.textContent = extraModeState.score;
    reverseBox.classList.remove('hidden');
    standardDisplayWrap.classList.add('hidden');
    submitBtn.classList.add('hidden');
    renderReversePuzzleCard();
  }

  const isInvers = mode === 'invers';
  const delBtn = document.getElementById('extra-delete-btn');
  if (delBtn) {
    delBtn.classList.toggle('hidden', isInvers);
  }
  const parenBtns = document.querySelectorAll(`#extra-mode-screen button[onclick="appendExtraChar('(')"], #extra-mode-screen button[onclick="appendExtraChar(')')"]`);
  parenBtns.forEach(btn => {
    btn.disabled = isInvers;
    btn.classList.toggle('opacity-30', isInvers);
    btn.classList.toggle('pointer-events-none', isInvers);
  });
}

function renderReversePuzzleCard() {
  const puzzle = extraModeState.puzzles[extraModeState.step];
  const exprEl = document.getElementById('extra-reverse-expr');
  if (!puzzle || !exprEl) return;

  const htmlExpr = puzzle.maskedExpr.replace('?', '<span class="inline-flex items-center justify-center px-2.5 py-0.5 mx-0.5 rounded-lg bg-brand-red text-white font-black animate-pulse">?</span>');
  exprEl.innerHTML = `${htmlExpr} <span class="text-slate-400">=</span> <span class="text-brand-blueDark dark:text-brand-blue">${puzzle.target}</span>`;
}

function startExtraCountdown(initialSeconds) {
  stopExtraModeTimer();
  extraModeState.timerSec = initialSeconds;
  extraModeState.deadline = Date.now() + initialSeconds * 1000;
  const box3Val = document.getElementById('extra-box3-val');
  if (box3Val) {
    box3Val.textContent = `${extraModeState.timerSec}s`;
    box3Val.className = "text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono";
  }

  extraModeState.timerId = setInterval(() => {
    if (!extraModeState.active || extraModeState.mode !== 'encadenat') {
      stopExtraModeTimer();
      return;
    }
    const remMs = extraModeState.deadline - Date.now();
    const remSec = Math.max(0, Math.ceil(remMs / 1000));
    if (remSec !== extraModeState.timerSec) {
      extraModeState.timerSec = remSec;
      if (box3Val) {
        box3Val.textContent = `${remSec}s`;
        if (remSec <= 10) {
          box3Val.className = "text-2xl sm:text-3xl font-black text-brand-red font-mono";
        } else {
          box3Val.className = "text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono";
        }
      }
    }
    if (remMs <= 0) {
      stopExtraModeTimer();
      finishExtraMode(false);
    }
  }, 200);
}

function addExtraSeconds(sec) {
  extraModeState.deadline += sec * 1000;
  const remSec = Math.max(0, Math.ceil((extraModeState.deadline - Date.now()) / 1000));
  extraModeState.timerSec = remSec;
  const box3Val = document.getElementById('extra-box3-val');
  if (box3Val) {
    box3Val.textContent = `${remSec}s`;
    box3Val.className = "text-2xl sm:text-3xl font-black text-emerald-500 font-mono";
    setTimeout(() => {
      if (box3Val && extraModeState.timerSec > 10) {
        box3Val.className = "text-2xl sm:text-3xl font-black text-slate-900 dark:text-white font-mono";
      }
    }, 600);
  }
}

function syncExtraUsedNumbers() {
  extraModeState.usedNumbers.clear();
  extraModeState.tokens.forEach(t => {
    if (t.type === 'num') extraModeState.usedNumbers.add(parseInt(t.val, 10));
  });
}

function renderExtraHexagons() {
  syncExtraUsedNumbers();
  extraModeState.outer.forEach((val, idx) => {
    const btn = document.getElementById(`extra-hex-${idx}`);
    if (!btn) return;
    btn.textContent = val;
    if (extraModeState.mode !== 'invers' && extraModeState.usedNumbers.has(val)) {
      btn.classList.add('used');
    } else {
      btn.classList.remove('used');
    }
  });
  const cBtn = document.getElementById('extra-hex-center');
  if (cBtn) {
    if (extraModeState.mode !== 'invers' && extraModeState.usedNumbers.has(extraModeState.center)) {
      cBtn.classList.add('used');
    } else {
      cBtn.classList.remove('used');
    }
  }
}

function flashExtraUsedHexagons(usedValuesSet) {
  if (!usedValuesSet || usedValuesSet.size === 0) return;
  extraModeState.outer.forEach((val, idx) => {
    if (usedValuesSet.has(val)) {
      const btn = document.getElementById(`extra-hex-${idx}`);
      if (btn) {
        btn.classList.remove('hex-reward');
        void btn.offsetWidth;
        btn.classList.add('hex-reward');
        setTimeout(() => btn.classList.remove('hex-reward'), 430);
      }
    }
  });
  if (usedValuesSet.has(extraModeState.center)) {
    const cBtn = document.getElementById('extra-hex-center');
    if (cBtn) {
      cBtn.classList.remove('hex-reward');
      void cBtn.offsetWidth;
      cBtn.classList.add('hex-reward');
      setTimeout(() => cBtn.classList.remove('hex-reward'), 430);
    }
  }
}

function shuffleExtraHexagons() {
  for (let i = extraModeState.outer.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [extraModeState.outer[i], extraModeState.outer[j]] = [extraModeState.outer[j], extraModeState.outer[i]];
  }
  renderExtraHexagons();
}

function triggerShakeExtraDisplay() {
  const targetEl = extraModeState.mode === 'invers'
    ? document.getElementById('extra-reverse-box')
    : document.getElementById('extra-display-container');
  if (targetEl) {
    targetEl.classList.remove('animate-shake', 'text-red-500', 'border-red-400');
    void targetEl.offsetWidth;
    targetEl.classList.add('animate-shake', 'text-red-500', 'border-red-400');
    setTimeout(() => targetEl.classList.remove('animate-shake', 'text-red-500', 'border-red-400'), 380);
  }
}

function updateExtraDisplay() {
  const extraClearBtn = document.getElementById('extra-clear-all-btn');
  if (extraClearBtn) {
    if (extraModeState.mode !== 'invers' && extraModeState.tokens.length > 0) {
      extraClearBtn.classList.remove('hidden');
    } else {
      extraClearBtn.classList.add('hidden');
    }
  }
  if (extraModeState.mode === 'invers') return;
  const container = document.getElementById('extra-display-tokens');
  if (!container) return;
  container.innerHTML = '';

  const oberts = extraModeState.tokens.filter(t => t.val === '(').length;
  const tancats = extraModeState.tokens.filter(t => t.val === ')').length;
  const pendents = Math.max(0, oberts - tancats);
  const totalChars = extraModeState.tokens.reduce((acc, t) => acc + t.display.length, 0) + extraModeState.tokens.length + pendents;

  if (totalChars > 16) {
    container.className = "flex items-center min-w-full justify-center text-base sm:text-lg transition-all";
  } else if (totalChars > 11) {
    container.className = "flex items-center min-w-full justify-center text-lg sm:text-xl transition-all";
  } else {
    container.className = "flex items-center min-w-full justify-center text-2xl sm:text-3xl transition-all";
  }

  const cursorSpan = document.createElement('span');
  cursorSpan.id = "extra-display-cursor-el";
  cursorSpan.className = "w-2 h-6 bg-brand-red rounded-xs cursor-blink mx-0.5 inline-block shrink-0";

  for (let i = 0; i <= extraModeState.tokens.length; i++) {
    if (i === extraModeState.cursorIndex) container.appendChild(cursorSpan);
    if (i < extraModeState.tokens.length) {
      const t = extraModeState.tokens[i];
      const span = document.createElement('span');
      span.innerText = t.display;
      let baseClass = "px-1 py-0.5 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors ";
      if (['+', '−', '×', '÷'].includes(t.display)) {
        baseClass += "text-slate-400 font-medium mx-0.5";
      } else if (t.display === '(' || t.display === ')') {
        baseClass += "text-brand-blue font-black mx-0.5";
      } else if (t.val === String(extraModeState.center)) {
        baseClass += "text-brand-red font-black";
      } else {
        baseClass += "text-slate-900 dark:text-white font-bold";
      }
      span.className = baseClass;
      span.onclick = (e) => {
        e.stopPropagation();
        extraModeState.cursorIndex = i + 1;
        updateExtraDisplay();
      };
      container.appendChild(span);
    }
  }

  if (pendents > 0 && extraModeState.tokens.length > 0) {
    const ghostSpan = document.createElement('span');
    ghostSpan.innerText = ')'.repeat(pendents);
    ghostSpan.title = "Toca per tancar el parèntesi";
    ghostSpan.className = "px-1 py-0.5 text-brand-blue/50 dark:text-brand-blue/40 font-black cursor-pointer hover:text-brand-blue transition-colors select-none";
    ghostSpan.onclick = (e) => {
      e.stopPropagation();
      extraModeState.cursorIndex = extraModeState.tokens.length;
      appendExtraChar(')');
    };
    container.appendChild(ghostSpan);
  }

  requestAnimationFrame(() => {
    const cEl = document.getElementById('extra-display-cursor-el');
    if (cEl) cEl.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
  });
}

function handleExtraDisplayClick(e) {
  const rect = e.currentTarget.getBoundingClientRect();
  extraModeState.cursorIndex = (e.clientX - rect.left < rect.width / 3) ? 0 : extraModeState.tokens.length;
  updateExtraDisplay();
}

function moveExtraCursor(delta) {
  extraModeState.cursorIndex = Math.max(0, Math.min(extraModeState.cursorIndex + delta, extraModeState.tokens.length));
  updateExtraDisplay();
}

function checkReverseAnswer(candidateStr, candidateType, usedDigitVal = null) {
  if (extraModeState.locked) return;
  const puzzle = extraModeState.puzzles[extraModeState.step];
  if (!puzzle) return;

  const filledExpr = puzzle.maskedExpr.replace('?', candidateStr);
  let isMatch = (candidateType === puzzle.expectedType && candidateStr === puzzle.expectedAnswer);

  if (!isMatch) {
    try {
      const evalRes = evalExtraExpressionSafe(filledExpr);
      if (Math.abs(evalRes.valor - puzzle.target) < 0.0001) {
        isMatch = true;
      }
    } catch (e) {}
  }

  if (!isMatch) {
    triggerShakeExtraDisplay();
    showToast("No encaixa! Prova una altra peça", "error");
    return;
  }

  const pts = 25;
  extraModeState.score += pts;
  if (usedDigitVal !== null) {
    flashExtraUsedHexagons(new Set([usedDigitVal]));
  }

  const box = document.getElementById('extra-reverse-box');
  if (box) {
    box.classList.add('border-emerald-400', 'bg-emerald-50', 'dark:bg-emerald-950/30');
    setTimeout(() => box.classList.remove('border-emerald-400', 'bg-emerald-50', 'dark:bg-emerald-950/30'), 420);
  }

  extraModeState.locked = true;
  showToast(`Exacte! ${filledExpr} = ${puzzle.target} (+${pts} pts)`, "success");
  extraModeState.step++;

  if (extraModeState.step >= extraModeState.puzzles.length) {
    setTimeout(() => {
      extraModeState.locked = false;
      finishExtraMode(true);
    }, 450);
  } else {
    setTimeout(() => {
      extraModeState.locked = false;
      configureExtraModeUI();
    }, 380);
  }
}

function handleExtraHexClick(index) {
  if (!extraModeState.active || extraModeState.locked) return;
  const val = extraModeState.outer[index];

  if (extraModeState.mode === 'invers') {
    checkReverseAnswer(String(val), 'num', val);
    return;
  }

  if (extraModeState.usedNumbers.has(val)) return;
  const prevToken = extraModeState.cursorIndex > 0 ? extraModeState.tokens[extraModeState.cursorIndex - 1] : null;
  const nextToken = extraModeState.cursorIndex < extraModeState.tokens.length ? extraModeState.tokens[extraModeState.cursorIndex] : null;

  if (nextToken && nextToken.type === 'num') {
    extraModeState.tokens[extraModeState.cursorIndex] = { type: 'num', val: String(val), display: String(val) };
    extraModeState.cursorIndex++;
    renderExtraHexagons();
    updateExtraDisplay();
    return;
  }
  if (prevToken && (prevToken.type === 'num' || prevToken.val === ')')) {
    triggerShakeExtraDisplay();
    return showToast("Cal un operador!", "warning");
  }
  if (nextToken && (nextToken.type === 'num' || nextToken.val === '(')) {
    triggerShakeExtraDisplay();
    return showToast("Cal un operador abans del número següent!", "warning");
  }

  extraModeState.tokens.splice(extraModeState.cursorIndex, 0, { type: 'num', val: String(val), display: String(val) });
  extraModeState.cursorIndex++;
  renderExtraHexagons();
  updateExtraDisplay();
}

function handleExtraHexCenterClick() {
  if (!extraModeState.active || extraModeState.locked) return;
  const val = extraModeState.center;

  if (extraModeState.mode === 'invers') {
    checkReverseAnswer(String(val), 'num', val);
    return;
  }

  if (extraModeState.usedNumbers.has(val)) return;
  const prevToken = extraModeState.cursorIndex > 0 ? extraModeState.tokens[extraModeState.cursorIndex - 1] : null;
  const nextToken = extraModeState.cursorIndex < extraModeState.tokens.length ? extraModeState.tokens[extraModeState.cursorIndex] : null;

  if (nextToken && nextToken.type === 'num') {
    extraModeState.tokens[extraModeState.cursorIndex] = { type: 'num', val: String(val), display: String(val) };
    extraModeState.cursorIndex++;
    renderExtraHexagons();
    updateExtraDisplay();
    return;
  }
  if (prevToken && (prevToken.type === 'num' || prevToken.val === ')')) {
    triggerShakeExtraDisplay();
    return showToast("Cal un operador!", "warning");
  }
  if (nextToken && (nextToken.type === 'num' || nextToken.val === '(')) {
    triggerShakeExtraDisplay();
    return showToast("Cal un operador abans del número següent!", "warning");
  }

  extraModeState.tokens.splice(extraModeState.cursorIndex, 0, { type: 'num', val: String(val), display: String(val) });
  extraModeState.cursorIndex++;
  renderExtraHexagons();
  updateExtraDisplay();
}

function appendExtraChar(char) {
  if (!extraModeState.active || extraModeState.locked) return;

  if (extraModeState.mode === 'invers') {
    if (['+', '−', '×', '÷'].includes(char)) {
      checkReverseAnswer(char, 'op', null);
    }
    return;
  }

  if (extraModeState.mode === 'prohibida' && char === extraModeState.forbiddenOp) {
    triggerShakeExtraDisplay();
    return showToast(`L'operació ${char} està prohibida en aquest repte!`, "error");
  }

  const prevToken = extraModeState.cursorIndex > 0 ? extraModeState.tokens[extraModeState.cursorIndex - 1] : null;
  const nextToken = extraModeState.cursorIndex < extraModeState.tokens.length ? extraModeState.tokens[extraModeState.cursorIndex] : null;

  if (char === '(' && prevToken && (prevToken.type === 'num' || prevToken.val === ')')) {
    triggerShakeExtraDisplay();
    return showToast("Cal un operador abans del parèntesi!", "warning");
  }

  if (char === ')') {
    if (!prevToken || (prevToken.type === 'op' && prevToken.val !== ')')) {
      triggerShakeExtraDisplay();
      return showToast("Operació incompleta abans de tancar parèntesi", "warning");
    }
    const oberts = extraModeState.tokens.filter(t => t.val === '(').length;
    const tancats = extraModeState.tokens.filter(t => t.val === ')').length;
    if (oberts <= tancats) {
      triggerShakeExtraDisplay();
      return showToast("No hi ha cap parèntesi per tancar!", "warning");
    }
  }

  if (['+', '−', '×', '÷'].includes(char)) {
    const mapRaw = { '×': '*', '÷': '/', '−': '-', '+': '+' };
    const rawChar = mapRaw[char];

    if (prevToken && prevToken.type === 'op' && prevToken.val !== '(' && prevToken.val !== ')') {
      extraModeState.tokens[extraModeState.cursorIndex - 1] = { type: 'op', val: rawChar, display: char };
      updateExtraDisplay();
      return;
    }
    if (nextToken && nextToken.type === 'op' && nextToken.val !== '(' && nextToken.val !== ')') {
      extraModeState.tokens[extraModeState.cursorIndex] = { type: 'op', val: rawChar, display: char };
      extraModeState.cursorIndex++;
      updateExtraDisplay();
      return;
    }
    if (!prevToken || prevToken.val === '(') {
      triggerShakeExtraDisplay();
      return showToast("Posa primer un número!", "warning");
    }
  }

  const mapRaw = { '×': '*', '÷': '/', '−': '-', '+': '+', '(': '(', ')': ')' };
  extraModeState.tokens.splice(extraModeState.cursorIndex, 0, { type: 'op', val: mapRaw[char], display: char });
  extraModeState.cursorIndex++;
  updateExtraDisplay();
}

function handleExtraDelete() {
  if (!extraModeState.active || extraModeState.locked || extraModeState.mode === 'invers' || extraModeState.cursorIndex === 0) return;
  const prevToken = extraModeState.tokens[extraModeState.cursorIndex - 1];
  const tokenAbans = extraModeState.cursorIndex > 1 ? extraModeState.tokens[extraModeState.cursorIndex - 2] : null;
  const tokenDespres = extraModeState.cursorIndex < extraModeState.tokens.length ? extraModeState.tokens[extraModeState.cursorIndex] : null;

  if (prevToken && prevToken.type === 'op' && !['(', ')'].includes(prevToken.val)) {
    if (tokenAbans && tokenAbans.type === 'num' && tokenDespres && tokenDespres.type === 'num') {
      extraModeState.tokens.splice(extraModeState.cursorIndex - 1, 1);
      extraModeState.cursorIndex--;
      extraModeState.tokens.splice(extraModeState.cursorIndex - 1, 1);
      extraModeState.cursorIndex--;
      renderExtraHexagons();
      updateExtraDisplay();
      return;
    }
  }

  extraModeState.tokens.splice(extraModeState.cursorIndex - 1, 1);
  extraModeState.cursorIndex--;
  renderExtraHexagons();
  updateExtraDisplay();
}

function clearAllExtraTokens() {
  if (!extraModeState.active || extraModeState.locked || extraModeState.mode === 'invers' || extraModeState.tokens.length === 0) return;
  extraModeState.tokens = [];
  extraModeState.cursorIndex = 0;
  renderExtraHexagons();
  updateExtraDisplay();
  showToast("Operació buidada", "warning");
}

function submitExtraTurn() {
  if (!extraModeState.active || extraModeState.locked || extraModeState.mode === 'invers') return;
  if (extraModeState.tokens.length === 0) {
    triggerShakeExtraDisplay();
    return showToast("Escriu una operació primer", "warning");
  }

  const ultimToken = extraModeState.tokens[extraModeState.tokens.length - 1];
  if (ultimToken && ultimToken.type === 'op' && ultimToken.val !== ')') {
    triggerShakeExtraDisplay();
    return showToast("L'operació està incompleta!", "warning");
  }

  const oberts = extraModeState.tokens.filter(t => t.val === '(').length;
  const tancats = extraModeState.tokens.filter(t => t.val === ')').length;
  if (oberts > tancats) {
    for (let i = 0; i < oberts - tancats; i++) {
      extraModeState.tokens.push({ type: 'op', val: ')', display: ')' });
    }
    extraModeState.cursorIndex = extraModeState.tokens.length;
    updateExtraDisplay();
  }

  const numTokens = extraModeState.tokens.filter(t => t.type === 'num');
  if (numTokens.length < 2) {
    triggerShakeExtraDisplay();
    return showToast("Cal combinar almenys dues xifres!", "warning");
  }

  if (!numTokens.some(t => t.val === String(extraModeState.center))) {
    triggerShakeExtraDisplay();
    return showToast(`Cal fer servir el dígit central (${extraModeState.center})!`, "warning");
  }

  if (extraModeState.mode === 'prohibida' && extraModeState.tokens.some(t => t.display === extraModeState.forbiddenOp)) {
    triggerShakeExtraDisplay();
    return showToast(`L'operació ${extraModeState.forbiddenOp} està prohibida!`, "error");
  }

  const rawExpr = extraModeState.tokens.map(t => t.val).join('');
  const currentTarget = extraModeState.mode === 'encadenat'
    ? extraModeState.targets[extraModeState.step]
    : extraModeState.targets[0];
  const usedSnapshot = new Set(numTokens.map(t => parseInt(t.val, 10)));

  try {
    const { valor } = evalExtraExpressionSafe(rawExpr);
    if (Math.abs(valor - currentTarget) > 0.0001) {
      triggerShakeExtraDisplay();
      return showToast(`El resultat és ${valor}, no pas ${currentTarget}`, "error");
    }

    const digitsUsats = numTokens.length;
    const esTuti = digitsUsats === 7;
    const punts = 10 + (digitsUsats * 4) + (esTuti ? 20 : 0);
    extraModeState.score += punts;

    extraModeState.tokens = [];
    extraModeState.cursorIndex = 0;
    renderExtraHexagons();
    flashExtraUsedHexagons(usedSnapshot);
    updateExtraDisplay();

    if (extraModeState.mode === 'encadenat') {
      extraModeState.step++;
      if (extraModeState.step >= extraModeState.targets.length) {
        extraModeState.locked = true;
        stopExtraModeTimer();
        extraModeState.score += extraModeState.timerSec * 2;
        if (typeof confetti === 'function') {
          try { confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } }); } catch (e) {}
        }
        showToast(`Cim assolit! +${punts} pts`, "success");
        setTimeout(() => {
          extraModeState.locked = false;
          finishExtraMode(true);
        }, 450);
      } else {
        addExtraSeconds(12);
        document.getElementById('extra-box1-val').textContent = extraModeState.targets[extraModeState.step];
        document.getElementById('extra-box2-val').textContent = `${extraModeState.step + 1}/${extraModeState.totalSteps}`;
        showToast(`Graó superat! +12s i +${punts} pts`, "success");
      }
    } else if (extraModeState.mode === 'prohibida') {
      document.getElementById('extra-box3-val').textContent = extraModeState.score;
      if (typeof confetti === 'function') {
        try { confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } }); } catch (e) {}
      }
      extraModeState.locked = true;
      showToast(`Repte sense ${extraModeState.forbiddenOp} superat! +${punts} pts`, "success");
      setTimeout(() => {
        extraModeState.locked = false;
        finishExtraMode(true);
      }, 450);
    }
  } catch (err) {
    triggerShakeExtraDisplay();
    showToast(err.message || "Operació no vàlida", "error");
  }
}

function finishExtraMode(completed) {
  stopExtraModeTimer();
  extraModeState.active = false;
  extraModeState.locked = false;

  const titleEl = document.getElementById('extra-result-title');
  const subEl = document.getElementById('extra-result-subtitle');
  const scoreEl = document.getElementById('extra-result-score');
  const stepEl = document.getElementById('extra-result-steps');

  scoreEl.textContent = extraModeState.score;

  if (extraModeState.mode === 'encadenat') {
    stepEl.textContent = `${extraModeState.step}/${extraModeState.targets.length}`;
    titleEl.textContent = completed ? "Cim conquerit!" : "Temps esgotat!";
    subEl.textContent = completed
      ? "Has superat tots els graons del repte encadenat."
      : `Has arribat fins al graó ${extraModeState.step + 1} de ${extraModeState.targets.length}.`;
  } else if (extraModeState.mode === 'prohibida') {
    stepEl.textContent = `Sense ${extraModeState.forbiddenOp}`;
    titleEl.textContent = "Repte completat!";
    subEl.textContent = `Has assolit l'objectiu ${extraModeState.targets[0]} esquivant el signe ${extraModeState.forbiddenOp}.`;
  } else {
    stepEl.textContent = `${extraModeState.step}/${extraModeState.puzzles.length}`;
    titleEl.textContent = "Repte completat!";
    subEl.textContent = "Has deduït totes les peces ocultes del rusc.";
  }

  openModal('extra-result-modal');
}

function getExtraShareUrl() {
  const modeParamMap = {
    encadenat: 'encadenat',
    prohibida: 'prohibida',
    invers: 'objectiu'
  };
  const paramMode = modeParamMap[extraModeState.mode] || extraModeState.mode;
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}?mode=${paramMode}&repte=${extraModeState.seed}`;
}

async function shareExtraChallenge() {
  const url = getExtraShareUrl();
  const seed = extraModeState.seed;
  let shareMsg = '';

  if (extraModeState.mode === 'encadenat') {
    shareMsg = `🏔️ Matelògic · Objectiu encadenat #${seed}\n` +
               `He arribat al graó ${extraModeState.step}/${extraModeState.targets.length} amb ${extraModeState.score} punts!\n\n` +
               `Juga al mateix repte aquí 👇\n${url}`;
  } else if (extraModeState.mode === 'prohibida') {
    shareMsg = `🚫 Matelògic · Operació prohibida #${seed}\n` +
               `He assolit l'objectiu ${extraModeState.targets[0]} sense fer servir (${extraModeState.forbiddenOp}) i he fet ${extraModeState.score} punts!\n\n` +
               `T'hi atreveixes? 👇\n${url}`;
  } else {
    shareMsg = `🧩 Matelògic · Troba l'objectiu #${seed}\n` +
               `He resolt ${extraModeState.step}/${extraModeState.puzzles.length} igualtats i he fet ${extraModeState.score} punts!\n\n` +
               `Prova el mateix repte aquí 👇\n${url}`;
  }

  if (navigator.share) {
    try {
      await navigator.share({
        title: `Matelògic #${seed}`,
        text: shareMsg,
        url
      });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  try {
    await navigator.clipboard.writeText(shareMsg);
    showToast("Enllaç del repte copiat al porta-retalls!", "success");
  } catch (e) {
    showToast("No s'ha pogut copiar l'enllaç", "error");
  }
}

function checkUrlExtraChallenge() {
  try {
    const params = new URLSearchParams(window.location.search);
    const rawMode = (params.get('mode') || '').toLowerCase().trim();
    const rawSeed = params.get('repte') || params.get('seed');

    const urlToInternalMode = {
      encadenat: 'encadenat',
      prohibida: 'prohibida',
      objectiu: 'invers',
      invers: 'invers'
    };

    const internalMode = urlToInternalMode[rawMode];
    if (!internalMode) return;

    const parsedSeed = rawSeed ? parseInt(rawSeed, 10) : null;
    startExtraMode(internalMode, parsedSeed);

    if (window.history && window.history.replaceState) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  } catch (e) {}
}

function restartCurrentExtraMode() {
  if (extraModeState.mode) {
    startExtraMode(extraModeState.mode);
  }
}

function exitExtraMode() {
  stopExtraModeTimer();
  extraModeState.active = false;
  extraModeState.locked = false;
  document.getElementById('extra-mode-screen').classList.add('hidden');
  document.body.classList.remove('overflow-hidden');
}

function initExtraModesEvents() {
  const delBtn = document.getElementById('extra-delete-btn');
  if (delBtn) {
    let timer = null;
    let longPress = false;
    const start = () => {
      longPress = false;
      timer = setTimeout(() => { longPress = true; clearAllExtraTokens(); }, 500);
    };
    const end = (e) => {
      clearTimeout(timer);
      if (!longPress && e.type !== 'mouseleave') handleExtraDelete();
    };
    delBtn.addEventListener('mousedown', start);
    delBtn.addEventListener('mouseup', end);
    delBtn.addEventListener('mouseleave', () => clearTimeout(timer));
    delBtn.addEventListener('touchstart', (e) => { e.preventDefault(); start(); }, { passive: false });
    delBtn.addEventListener('touchend', (e) => { e.preventDefault(); end(e); }, { passive: false });
  }

  const displayEl = document.getElementById('extra-display-container');
  if (displayEl) {
    let sx = 0;
    let sy = 0;
    let sLeft = 0;
    displayEl.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      sLeft = displayEl.scrollLeft;
    }, { passive: true });
    displayEl.addEventListener('touchend', (e) => {
      if (!extraModeState.active || extraModeState.locked || e.changedTouches.length !== 1 || extraModeState.tokens.length === 0) return;
      const dx = e.changedTouches[0].clientX - sx;
      const dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(displayEl.scrollLeft - sLeft) <= 8 && dx < -48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (extraModeState.cursorIndex === 0) extraModeState.cursorIndex = extraModeState.tokens.length;
        handleExtraDelete();
      }
    }, { passive: true });
  }

  window.addEventListener('keydown', (e) => {
    if (!extraModeState.active || extraModeState.locked) return;
    if (['input', 'textarea'].includes(document.activeElement.tagName.toLowerCase())) return;

    const modalObert = document.querySelector('[id$="-modal"]:not(.hidden)');
    if (modalObert) {
      if (e.key === 'Escape') closeModal(modalObert.id);
      return;
    }

    if (e.key === 'Escape') {
      if (extraModeState.mode === 'invers' || extraModeState.tokens.length === 0) {
        exitExtraMode();
      } else {
        clearAllExtraTokens();
      }
      return;
    }

    if (['+', '-', '*', '/', 'x', 'X', ':'].includes(e.key)) {
      e.preventDefault();
      const mapOp = { '+': '+', '-': '−', '*': '×', 'x': '×', 'X': '×', '/': '÷', ':': '÷' };
      appendExtraChar(mapOp[e.key]);
      return;
    }

    if (/^[1-9]$/.test(e.key)) {
      e.preventDefault();
      const val = parseInt(e.key, 10);
      if (val === extraModeState.center) {
        handleExtraHexCenterClick();
      } else {
        const idx = extraModeState.outer.findIndex(v => v === val && (extraModeState.mode === 'invers' || !extraModeState.usedNumbers.has(v)));
        if (idx !== -1) handleExtraHexClick(idx);
      }
      return;
    }

    if (extraModeState.mode === 'invers') return;

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      if (e.repeat) clearAllExtraTokens();
      else handleExtraDelete();
    } else if (e.key === ' ') {
      e.preventDefault();
      shuffleExtraHexagons();
    } else if (e.key === 'ArrowLeft') {
      moveExtraCursor(-1);
    } else if (e.key === 'ArrowRight') {
      moveExtraCursor(1);
    } else if (e.key === 'Enter') {
      submitExtraTurn();
    } else if (e.key === '(' || e.key === ')') {
      appendExtraChar(e.key);
    }
  });

  checkUrlExtraChallenge();
}
