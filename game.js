// ═══════════════════════════════════════════════════════
//  기본값 & 설정
// ═══════════════════════════════════════════════════════
const DEFAULTS = {
  keys: {
    left:      'ArrowLeft',
    right:     'ArrowRight',
    rotateCW:  'ArrowUp',
    rotateCCW: 'z',
    rotate180: 'a',
    softDrop:  'ArrowDown',
    hardDrop:  ' ',
    hold:      'c',
    pause:     'p',
  },
  das: 150,
  arr: 50,
  sdf: 50,
};

const LOCK_DELAY = 350;

const ACTION_LABELS = {
  left:      '왼쪽 이동',
  right:     '오른쪽 이동',
  rotateCW:  '회전 (시계방향)',
  rotateCCW: '회전 (반시계방향)',
  rotate180: '회전 (180도)',
  softDrop:  '소프트 드롭',
  hardDrop:  '즉시 드롭',
  hold:      '홀드',
  pause:     '일시정지',
};

function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem('tetrisSettings') || '{}');
    return {
      keys: { ...DEFAULTS.keys, ...(s.keys || {}) },
      das:  s.das ?? DEFAULTS.das,
      arr:  s.arr ?? DEFAULTS.arr,
      sdf:  s.sdf ?? DEFAULTS.sdf,
    };
  } catch {
    return { ...DEFAULTS, keys: { ...DEFAULTS.keys } };
  }
}

function persistSettings(c) {
  localStorage.setItem('tetrisSettings', JSON.stringify(c));
}

let cfg = loadSettings();

// ═══════════════════════════════════════════════════════
//  게임 상수
// ═══════════════════════════════════════════════════════
const COLS  = 10;
const ROWS  = 20;
const BLOCK = 30;
const MAX_LOCK_RESETS = 15;

const PIECES = {
  I: { shape: [[1,1,1,1]],              color: '#00d4ff' },
  O: { shape: [[1,1],[1,1]],            color: '#ffd700' },
  T: { shape: [[0,1,0],[1,1,1]],        color: '#a855f7' },
  S: { shape: [[0,1,1],[1,1,0]],        color: '#22c55e' },
  Z: { shape: [[1,1,0],[0,1,1]],        color: '#ef4444' },
  J: { shape: [[1,0,0],[1,1,1]],        color: '#3b82f6' },
  L: { shape: [[0,0,1],[1,1,1]],        color: '#f97316' },
};
const PIECE_KEYS = Object.keys(PIECES);

// ═══════════════════════════════════════════════════════
//  피벗 기반 회전
//  피벗: 회전 시 고정되는 셀 위치 (row, col) — 스폰 기준
//  J/L/S/T/Z → [1][1],  I → [0][2],  O → 없음
// ═══════════════════════════════════════════════════════
const PIVOTS = {
  I: [0, 2],
  O: null,
  T: [1, 1], S: [1, 1], Z: [1, 1], J: [1, 1], L: [1, 1],
};
// ═══════════════════════════════════════════════════════
//  SRS 킥 테이블 (tetris.wiki/Super_Rotation_System 기준)
//  좌표계 변환: SRS y+ = 위  →  우리 y+ = 아래  ∴ dy = -dy_srs
//  적용 기준점: 피벗 고정 위치 (test 1 = (0,0) = 피벗 위치 유지)
// ═══════════════════════════════════════════════════════

// J / L / S / T / Z 공통 킥 테이블
const _KT = {
  '0>1': [[0,0],[-1,0],[-1,-1],[0, 2],[-1, 2]],
  '1>0': [[0,0],[ 1,0],[ 1, 1],[0,-2],[ 1,-2]],
  '1>2': [[0,0],[ 1,0],[ 1, 1],[0,-2],[ 1,-2]],
  '2>1': [[0,0],[-1,0],[-1,-1],[0, 2],[-1, 2]],
  '2>3': [[0,0],[ 1,0],[ 1,-1],[0, 2],[ 1, 2]],
  '3>2': [[0,0],[-1,0],[-1, 1],[0,-2],[-1,-2]],
  '3>0': [[0,0],[-1,0],[-1, 1],[0,-2],[-1,-2]],
  '0>3': [[0,0],[ 1,0],[ 1,-1],[0, 2],[ 1, 2]],
  // 180 — SRS 미정의, 실용 킥
  '0>2': [[0,0],[0,-1],[1,0],[-1,0],[0,1]],
  '2>0': [[0,0],[0, 1],[1,0],[-1,0],[0,-1]],
  '1>3': [[0,0],[1,0],[0,-1],[0, 1],[-1,0]],
  '3>1': [[0,0],[-1,0],[0,-1],[0, 1],[1,0]],
};

// I 피스 킥 테이블 (I 전용 SRS)
const _KI = {
  '0>1': [[0,0],[-2,0],[ 1,0],[-2, 1],[ 1,-2]],
  '1>0': [[0,0],[ 2,0],[-1,0],[ 2,-1],[-1, 2]],
  '1>2': [[0,0],[-1,0],[ 2,0],[-1,-2],[ 2, 1]],
  '2>1': [[0,0],[ 1,0],[-2,0],[ 1, 2],[-2,-1]],
  '2>3': [[0,0],[ 2,0],[-1,0],[ 2,-1],[-1, 2]],
  '3>2': [[0,0],[-2,0],[ 1,0],[-2, 1],[ 1,-2]],
  '3>0': [[0,0],[ 1,0],[-2,0],[ 1, 2],[-2,-1]],
  '0>3': [[0,0],[-1,0],[ 2,0],[-1,-2],[ 2, 1]],
  '0>2': [[0,0],[0,-1],[0,1],[-1,0],[1,0]],
  '2>0': [[0,0],[0, 1],[0,-1],[1,0],[-1,0]],
  '1>3': [[0,0],[1,0],[-1,0],[0,-1],[0,1]],
  '3>1': [[0,0],[-1,0],[1,0],[0,1],[0,-1]],
};

// O 피스 — 킥 없음
const _KO = {};
['0>1','1>0','1>2','2>1','2>3','3>2','3>0','0>3','0>2','2>0','1>3','3>1']
  .forEach(k => { _KO[k] = [[0,0]]; });

// 미노별 킥 테이블 맵
const KICKS = { J:_KT, L:_KT, S:_KT, T:_KT, Z:_KT, I:_KI, O:_KO };

// 회전 후 피벗의 새 로컬 좌표를 계산
function getNewPivot([pr, pc], shape, type) {
  const R = shape.length, C = shape[0].length;
  if (type === 'cw')  return [pc, R - 1 - pr];
  if (type === 'ccw') return [C - 1 - pc, pr];
  return [R - 1 - pr, C - 1 - pc]; // 180
}

// ═══════════════════════════════════════════════════════
//  캔버스
// ═══════════════════════════════════════════════════════
const canvas       = document.getElementById('gameCanvas');
const ctx          = canvas.getContext('2d');
const nextCanvases = [0,1,2,3,4].map(i => document.getElementById('next' + i));
const nextCtxs     = nextCanvases.map(c => c.getContext('2d'));
const hCanvas      = document.getElementById('holdCanvas');
const hCtx         = hCanvas.getContext('2d');

// ═══════════════════════════════════════════════════════
//  게임 상태 변수
// ═══════════════════════════════════════════════════════
let board, current;
let nextPieces = [];
let score, level, lines;
let dropInterval, dropAccumG, lastTime, animId;
let gameRunning = false, paused = false;

// 홀드
let holdPiece = null, holdUsed = false;

// DAS / ARR / SDF
const keysHeld = {};
let dasTimer = null, arrTimer = null, sdfTimer = null, dasDir = 0;

// 락 딜레이
let lockTimer  = null;
let lockResets = 0;

// 7-bag 랜덤
let bag = [];

// T-스핀 / Back-to-Back
let lastMoveWasRotation = false;
let backToBack          = 0;
let clearEffect         = { lines: [], startTime: 0 };

// 설정 모달 상태
let settingsAutoPaused = false;
let settingsFromMenu   = false;

// ═══════════════════════════════════════════════════════
//  피스 생성 / 회전
// ═══════════════════════════════════════════════════════
function makePiece(key) {
  const p = PIECES[key];
  return {
    key,
    shape: p.shape.map(r => [...r]),
    color: p.color,
    x: Math.floor((COLS - p.shape[0].length) / 2),
    y: 0,
    rot: 0,
    pivot: PIVOTS[key] ? [...PIVOTS[key]] : null,
  };
}

function nextFromBag() {
  if (bag.length === 0) {
    bag = [...PIECE_KEYS];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
  }
  return makePiece(bag.pop());
}

function rotateCW(shape) {
  const R = shape.length, C = shape[0].length;
  const out = Array.from({ length: C }, () => Array(R).fill(0));
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) out[j][R-1-i] = shape[i][j];
  return out;
}

function rotateCCW(shape) {
  const R = shape.length, C = shape[0].length;
  const out = Array.from({ length: C }, () => Array(R).fill(0));
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) out[C-1-j][i] = shape[i][j];
  return out;
}

function rotate180(shape) {
  const R = shape.length, C = shape[0].length;
  const out = Array.from({ length: R }, () => Array(C).fill(0));
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) out[R-1-i][C-1-j] = shape[i][j];
  return out;
}

// ═══════════════════════════════════════════════════════
//  보드 / 충돌
// ═══════════════════════════════════════════════════════
function createBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(0));
}

function isValid(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      if (shape[r][c]) {
        const nx = ox + c, ny = oy + r;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return false;
        if (ny >= 0 && board[ny][nx]) return false;
      }
  return true;
}

function onFloor() {
  return !isValid(current.shape, current.x, current.y + 1);
}

// ═══════════════════════════════════════════════════════
//  락 딜레이
// ═══════════════════════════════════════════════════════
function startLockDelay() {
  clearTimeout(lockTimer);
  if (LOCK_DELAY === 0) {
    lockPiece();
    return;
  }
  lockTimer = setTimeout(lockPiece, LOCK_DELAY);
}

function cancelLockDelay() {
  clearTimeout(lockTimer);
  lockTimer = null;
}

// 이동/회전 성공 시: 아직 바닥이면 타이머 리셋, 들렸으면 타이머 취소
function onMoved() {
  if (!onFloor()) {
    cancelLockDelay();
    lockResets = 0;
    // sdf=0이고 아래키를 누른 채 피스가 바닥에서 떨어지면 즉시 재드롭
    if (cfg.sdf === 0 && keysHeld[nk(cfg.keys.softDrop)]) startSDF();
  } else if (lockTimer !== null && lockResets < MAX_LOCK_RESETS) {
    lockResets++;
    startLockDelay();
  }
}

// T-스핀 감지: 마지막 동작이 회전이고 T피스 주변 4구석 중 3+개 점유 시
// 구석 인덱스: 0=좌상, 1=우상, 2=좌하, 3=우하
// 회전 상태별 '앞면' 구석 (T 개구부 방향)
const T_FRONT = [[2,3],[1,3],[0,1],[0,2]]; // state 0/1/2/3

function detectTSpin() {
  if (current.key !== 'T' || !lastMoveWasRotation || !current.pivot) return null;
  const [pr, pc] = current.pivot;
  const bpy = current.y + pr, bpx = current.x + pc;
  const corners = [[-1,-1],[-1,+1],[+1,-1],[+1,+1]];
  const front = T_FRONT[current.rot] ?? [];
  let occupied = 0, frontOcc = 0;
  for (let i = 0; i < 4; i++) {
    const cy = bpy + corners[i][0], cx = bpx + corners[i][1];
    if (cx < 0 || cx >= COLS || cy >= ROWS || (cy >= 0 && board[cy][cx])) {
      occupied++;
      if (front.includes(i)) frontOcc++;
    }
  }
  if (occupied >= 3) return 'tspin';
  if (occupied === 2 && frontOcc >= 1) return 'mini';
  return null;
}

function lockPiece() {
  lockTimer  = null;
  lockResets = 0;
  if (!gameRunning || paused) return;
  const tspin = detectTSpin();
  merge();
  clearLines(tspin);
  spawnNext();
}

// ═══════════════════════════════════════════════════════
//  게임 로직
// ═══════════════════════════════════════════════════════
function applyRotation(type) {
  const shapeFn = type === 'cw' ? rotateCW : type === 'ccw' ? rotateCCW : rotate180;
  const delta   = type === 'cw' ? 1 : type === 'ccw' ? 3 : 2;
  const toRot   = (current.rot + delta) % 4;
  const newShape = shapeFn(current.shape);

  let baseX = current.x, baseY = current.y;
  let newPivot = null;

  if (current.pivot) {
    newPivot = getNewPivot(current.pivot, current.shape, type);
    // 보드 상의 피벗 위치를 고정시키는 기준 좌표
    baseX = current.x + current.pivot[1] - newPivot[1];
    baseY = current.y + current.pivot[0] - newPivot[0];
  }

  const tKey = `${current.rot}>${toRot}`;
  const kicks = (KICKS[current.key] && KICKS[current.key][tKey]) || [[0,0]];

  for (const [kx, ky] of kicks) {
    if (isValid(newShape, baseX + kx, baseY + ky)) {
      current.shape = newShape;
      current.x    = baseX + kx;
      current.y    = baseY + ky;
      current.rot  = toRot;
      if (newPivot) current.pivot = newPivot;
      lastMoveWasRotation = true;
      onMoved();
      return;
    }
  }
}

function tryMove(dx) {
  if (isValid(current.shape, current.x + dx, current.y)) {
    current.x += dx;
    lastMoveWasRotation = false;
    onMoved();
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c]) {
        const ny = current.y + r;
        if (ny < 0) { endGame(); return; }
        board[ny][current.x + c] = current.color;
      }
}

function clearLines(tspin) {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(c => c !== 0)) {
      board.splice(r, 1);
      board.unshift(Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }

  lines += cleared;
  level = Math.floor(lines / 10) + 1;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);

  if (!cleared && !tspin) {
    document.getElementById('levelVal').textContent = level;
    return;
  }

  const isTSpin = tspin === 'tspin';
  const isMini  = tspin === 'mini';

  // 기본 점수표 (× level)
  const TSPIN_PTS = [400, 800, 1200, 1600];
  const MINI_PTS  = [100, 200, 0, 0];
  const LINE_PTS  = [0, 100, 300, 500, 800];
  let base = isTSpin ? (TSPIN_PTS[cleared] ?? 1600)
           : isMini  ? (MINI_PTS[cleared]  ?? 0)
           :            (LINE_PTS[cleared]  ?? 800);

  // Back-to-Back (+50%)
  const isHard = (cleared === 4) || (isTSpin && cleared > 0) || (isMini && cleared > 0);
  const b2b    = isHard && backToBack > 0;
  if (isHard)        backToBack++;
  else if (cleared)  backToBack = 0;
  if (b2b) base = Math.floor(base * 1.5);

  score += base * level;

  // 화면 효과
  const LINE_NAMES = ['', 'Single', 'Double', 'Triple', 'Quad'];
  const effect = [];
  if (b2b)    effect.push({ text: `Back-to-Back ×${backToBack - 1}`, color: '#ffd700', size: 17 });
  if (isTSpin) {
    effect.push({ text: 'T-Spin', color: '#d899ff', size: 24 });
    if (cleared > 0) effect.push({ text: LINE_NAMES[cleared] ?? 'Triple+', color: '#fff', size: 20 });
  } else if (isMini) {
    effect.push({ text: 'T-Spin Mini', color: '#d899ff', size: 20 });
    if (cleared > 0) effect.push({ text: LINE_NAMES[cleared] ?? '', color: '#fff', size: 18 });
  } else if (cleared > 0) {
    const col = cleared === 4 ? '#00d4ff' : '#fff';
    effect.push({ text: LINE_NAMES[cleared] ?? 'Quad', color: col, size: 24 });
  }
  if (effect.length) clearEffect = { lines: effect, startTime: Date.now() };

  document.getElementById('scoreVal').textContent = score;
  document.getElementById('levelVal').textContent = level;
  document.getElementById('linesVal').textContent = lines;
}

function spawnNext() {
  cancelLockDelay();
  lockResets = 0;
  current = nextPieces.shift();
  nextPieces.push(nextFromBag());
  holdUsed = false;
  lastMoveWasRotation = false;
  if (!isValid(current.shape, current.x, current.y)) { endGame(); return; }
  if (cfg.sdf === 0 && keysHeld[nk(cfg.keys.softDrop)]) startSDF();
}

function hardDrop() {
  cancelLockDelay();
  lockResets = 0;
  while (isValid(current.shape, current.x, current.y + 1)) { current.y++; score += 2; }
  lastMoveWasRotation = false;
  document.getElementById('scoreVal').textContent = score;
  merge();
  clearLines(null);
  spawnNext();
}

function doHold() {
  if (holdUsed) return;
  holdUsed = true;
  lastMoveWasRotation = false;
  cancelLockDelay();

  const prevHold = holdPiece;
  holdPiece = { key: current.key, color: current.color,
                shape: PIECES[current.key].shape.map(r => [...r]) };

  if (prevHold === null) {
    spawnNext();
    holdUsed = true;
  } else {
    current  = makePiece(prevHold.key);
    holdUsed = true;
  }
  drawHold();
}

// ═══════════════════════════════════════════════════════
//  DAS / ARR / SDF
// ═══════════════════════════════════════════════════════
function startDAS(dir) {
  if (dasDir === dir) return;
  stopDAS();
  dasDir = dir;
  tryMove(dir);

  const startARR = () => {
    if (cfg.arr === 0) {
      while (isValid(current.shape, current.x + dir, current.y)) {
        current.x += dir;
      }
      onMoved();
    } else {
      arrTimer = setInterval(() => {
        if (!gameRunning || paused) return;
        tryMove(dir);
      }, cfg.arr);
    }
  };

  if (cfg.das === 0) {
    startARR();
  } else {
    dasTimer = setTimeout(startARR, cfg.das);
  }
}

function stopDAS(dir) {
  if (dir !== undefined && dasDir !== dir) return;
  dasDir = 0;
  clearTimeout(dasTimer);  dasTimer = null;
  clearInterval(arrTimer); arrTimer = null;
}

function startSDF() {
  if (sdfTimer) return;

  if (cfg.sdf === 0) {
    while (isValid(current.shape, current.x, current.y + 1)) { current.y++; score += 1; }
    lastMoveWasRotation = false;
    document.getElementById('scoreVal').textContent = score;
    stopSDF();
    if (lockTimer === null) { lockResets = 0; startLockDelay(); }
    return;
  }

  sdfTimer = setInterval(() => {
    if (!gameRunning || paused) return;
    if (isValid(current.shape, current.x, current.y + 1)) {
      current.y++;
      lastMoveWasRotation = false;
      score += 1;
      document.getElementById('scoreVal').textContent = score;
      cancelLockDelay();
    } else if (lockTimer === null) {
      // 바닥 — 타이머는 유지, 락 딜레이만 시작
      lockResets = 0;
      startLockDelay();
    }
  }, cfg.sdf);
}

function stopSDF() { clearInterval(sdfTimer); sdfTimer = null; }

// ═══════════════════════════════════════════════════════
//  렌더링
// ═══════════════════════════════════════════════════════
function drawBlock(context, x, y, color, size = BLOCK) {
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.fillStyle = 'rgba(255,255,255,0.15)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.fillRect(x * size + 1, y * size + 1, 4, size - 2);
}

function drawMiniPiece(context, cw, ch, piece, dimmed) {
  context.clearRect(0, 0, cw, ch);
  if (!piece) return;
  const s    = Math.floor(Math.min(cw, ch) / 4);
  const xOff = Math.floor((cw - 4 * s) / 2);
  const yOff = Math.floor((ch - 4 * s) / 2);
  const ox   = Math.floor((4 - piece.shape[0].length) / 2);
  const oy   = Math.floor((4 - piece.shape.length)    / 2);
  context.globalAlpha = dimmed ? 0.35 : 1;
  for (let r = 0; r < piece.shape.length; r++)
    for (let c = 0; c < piece.shape[r].length; c++)
      if (piece.shape[r][c]) {
        const px = xOff + (ox + c) * s;
        const py = yOff + (oy + r) * s;
        context.fillStyle = piece.color;
        context.fillRect(px + 1, py + 1, s - 2, s - 2);
        context.fillStyle = 'rgba(255,255,255,0.15)';
        context.fillRect(px + 1, py + 1, s - 2, 4);
        context.fillRect(px + 1, py + 1, 4, s - 2);
      }
  context.globalAlpha = 1;
}

function drawHold() {
  drawMiniPiece(hCtx, hCanvas.width, hCanvas.height, holdPiece, holdUsed);
}

function drawNext() {
  for (let i = 0; i < 5; i++) {
    const c = nextCanvases[i];
    drawMiniPiece(nextCtxs[i], c.width, c.height, nextPieces[i] || null, false);
  }
}

function drawGhost() {
  let gy = current.y;
  while (isValid(current.shape, current.x, gy + 1)) gy++;
  if (gy === current.y) return;
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c] && gy + r >= 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fillRect((current.x + c) * BLOCK + 1, (gy + r) * BLOCK + 1, BLOCK - 2, BLOCK - 2);
      }
}

function drawBoard() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 격자
  ctx.strokeStyle = '#1a1a1a';
  ctx.lineWidth   = 0.5;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      ctx.strokeRect(c * BLOCK, r * BLOCK, BLOCK, BLOCK);

  // 고정된 블록
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (board[r][c]) drawBlock(ctx, c, r, board[r][c]);

  // 고스트
  drawGhost();

  // 현재 블록 (락 딜레이 중이면 살짝 깜빡임)
  const alpha = (lockTimer !== null) ? (0.6 + 0.4 * Math.abs(Math.sin(Date.now() / 120))) : 1;
  ctx.globalAlpha = alpha;
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c] && current.y + r >= 0)
        drawBlock(ctx, current.x + c, current.y + r, current.color);
  ctx.globalAlpha = 1;

  // 회전 축 마커
  if (current.pivot) {
    const [pr, pc] = current.pivot;
    if (current.y + pr >= 0) {
      const cx = (current.x + pc) * BLOCK + BLOCK / 2;
      const cy = (current.y + pr) * BLOCK + BLOCK / 2;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      const r = 4;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
      ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fill();
      ctx.restore();
    }
  }

  // 라인 클리어 효과
  drawClearEffect();
}

function drawClearEffect() {
  if (!clearEffect.lines.length) return;
  const elapsed = Date.now() - clearEffect.startTime;
  const DURATION = 2000;
  if (elapsed >= DURATION) { clearEffect = { lines: [], startTime: 0 }; return; }

  const progress = elapsed / DURATION;
  // 0~30%: 나타남, 30~70%: 유지, 70~100%: 사라짐
  let alpha;
  if (progress < 0.15) alpha = progress / 0.15;
  else if (progress < 0.7) alpha = 1;
  else alpha = 1 - (progress - 0.7) / 0.3;

  // 위로 살짝 이동
  const yOff = -progress * 40;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cx = canvas.width / 2;
  let cy = canvas.height / 2 + yOff;

  for (const line of clearEffect.lines) {
    ctx.font = `bold ${line.size}px "Segoe UI", Arial, sans-serif`;
    // 그림자
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur  = 8;
    ctx.fillStyle = line.color;
    ctx.fillText(line.text, cx, cy);
    cy += line.size + 6;
  }
  ctx.restore();
}

// ═══════════════════════════════════════════════════════
//  게임 루프
// ═══════════════════════════════════════════════════════
function gameLoop(ts) {
  if (!gameRunning) return;
  animId = requestAnimationFrame(gameLoop);
  if (paused) return;

  const dt = ts - (lastTime || ts);
  lastTime = ts;
  dropAccumG += dt;

  if (dropAccumG >= dropInterval) {
    dropAccumG = 0;
    if (isValid(current.shape, current.x, current.y + 1)) {
      current.y++;
      lastMoveWasRotation = false;
      cancelLockDelay();
      lockResets = 0;
    } else if (lockTimer === null) {
      lockResets = 0;
      startLockDelay();
    }
  }

  drawBoard();
  drawNext();
}

// ═══════════════════════════════════════════════════════
//  일시정지
// ═══════════════════════════════════════════════════════
function togglePause() {
  paused = !paused;
  document.getElementById('pauseOverlay').classList.toggle('hidden', !paused);
  if (!paused) {
    lastTime   = performance.now();
    dropAccumG = 0;
    // 언포즈 시 여전히 바닥이면 락 딜레이 재시작
    if (gameRunning && onFloor() && lockTimer === null) {
      lockResets = 0;
      startLockDelay();
    }
  } else {
    stopDAS();
    stopSDF();
    cancelLockDelay();
  }
}

// ═══════════════════════════════════════════════════════
//  화면 전환
// ═══════════════════════════════════════════════════════
function showMainMenu() {
  gameRunning = false;
  paused      = false;
  stopDAS(); stopSDF(); cancelLockDelay();
  cancelAnimationFrame(animId);
  document.getElementById('gameoverOverlay').classList.add('hidden');
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('gameArea').classList.remove('active');
  document.getElementById('mainMenu').style.display = 'flex';
}

function startGame() {
  document.getElementById('mainMenu').style.display  = 'none';
  document.getElementById('gameArea').classList.add('active');
  document.getElementById('gameoverOverlay').classList.add('hidden');

  board = createBoard();
  score = 0; level = 1; lines = 0;
  dropInterval = 1000; dropAccumG = 0; lastTime = null; paused = false;
  holdPiece = null; holdUsed = false;
  lockTimer = null; lockResets = 0;
  bag = [];
  lastMoveWasRotation = false;
  backToBack = 0;
  clearEffect = { lines: [], startTime: 0 };
  Object.keys(keysHeld).forEach(k => delete keysHeld[k]);
  stopDAS(); stopSDF();

  document.getElementById('scoreVal').textContent = 0;
  document.getElementById('levelVal').textContent = 1;
  document.getElementById('linesVal').textContent = 0;
  hCtx.clearRect(0, 0, hCanvas.width, hCanvas.height);

  nextPieces = [];
  for (let i = 0; i < 5; i++) nextPieces.push(nextFromBag());
  current = nextPieces.shift();
  nextPieces.push(nextFromBag());

  gameRunning = true;
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(gameLoop);
}

// ═══════════════════════════════════════════════════════
//  점수 기록 (localStorage)
// ═══════════════════════════════════════════════════════
const SCORES_KEY = 'tetris_scores';
const MAX_SCORES = 10;

function loadScores() {
  try { return JSON.parse(localStorage.getItem(SCORES_KEY)) || []; }
  catch { return []; }
}

function saveScore(s, ln, lv) {
  const scores = loadScores();
  const date   = new Date().toLocaleDateString('ko-KR', { month:'2-digit', day:'2-digit' });
  scores.push({ score: s, lines: ln, level: lv, date });
  scores.sort((a, b) => b.score - a.score);
  scores.splice(MAX_SCORES);
  localStorage.setItem(SCORES_KEY, JSON.stringify(scores));
  return scores.findIndex(e => e.score === s && e.date === date && e.level === lv);
}

function renderScores(highlightIdx = -1) {
  const scores = loadScores();
  const tbody  = document.getElementById('scoresList');
  tbody.innerHTML = '';
  if (!scores.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="no-scores">기록 없음</td></tr>';
    return;
  }
  const MEDAL = ['🥇','🥈','🥉'];
  scores.forEach((e, i) => {
    const tr = document.createElement('tr');
    if (i === highlightIdx) tr.classList.add('highlight');
    tr.innerHTML = `
      <td>${MEDAL[i] ?? (i + 1)}</td>
      <td>${e.score.toLocaleString()}</td>
      <td>${e.lines}</td>
      <td>${e.level}</td>
      <td>${e.date}</td>`;
    tbody.appendChild(tr);
  });
}

function openScoresModal(highlightIdx = -1) {
  renderScores(highlightIdx);
  document.getElementById('scoresModal').classList.remove('hidden');
}

function closeScoresModal() {
  document.getElementById('scoresModal').classList.add('hidden');
}

function endGame() {
  gameRunning = false;
  stopDAS(); stopSDF(); cancelLockDelay();
  document.getElementById('finalScore').textContent = score.toLocaleString();

  const rank    = saveScore(score, lines, level);
  const rankEl  = document.getElementById('rankResult');
  if (rank === 0) {
    rankEl.textContent = '🏆 신기록!';
    rankEl.className   = 'rank-result new-record';
  } else if (rank < MAX_SCORES) {
    const MEDAL = ['🥇','🥈','🥉'];
    rankEl.textContent = `${MEDAL[rank] ?? (rank + 1) + '위'} 달성!`;
    rankEl.className   = 'rank-result ranked';
  } else {
    rankEl.textContent = '';
    rankEl.className   = 'rank-result';
  }

  document.getElementById('gameoverOverlay').classList.remove('hidden');
}

// ═══════════════════════════════════════════════════════
//  키 입력
// ═══════════════════════════════════════════════════════
function keyLabel(k) {
  const map = {
    ' ':           'Space',
    'ArrowLeft':   '←',
    'ArrowRight':  '→',
    'ArrowUp':     '↑',
    'ArrowDown':   '↓',
    'Shift':       'Shift',
    'Control':     'Ctrl',
    'Alt':         'Alt',
    'Tab':         'Tab',
    'Enter':       'Enter',
    'Backspace':   'BS',
  };
  return map[k] ?? (k.length === 1 ? k.toUpperCase() : k);
}

// 모든 키 비교는 소문자로 정규화 (대소문자 & Caps Lock 무관)
function nk(k)               { return k.toLowerCase(); }
function keyEq(k, binding)   { return nk(k) === nk(binding); }

document.addEventListener('keydown', e => {
  const k  = e.key;
  const nKey = nk(k);

  // keysHeld를 소문자로 저장 → 'z'와 'Z'를 같은 물리 키로 취급
  if (keysHeld[nKey]) return;
  keysHeld[nKey] = true;

  if (waitingFor) return;
  if (!document.getElementById('settingsModal').classList.contains('hidden')) return;

  if (keyEq(k, cfg.keys.pause)) {
    if (gameRunning) { e.preventDefault(); togglePause(); }
    return;
  }

  if (!gameRunning || paused) return;

  if      (keyEq(k, cfg.keys.left))       { e.preventDefault(); startDAS(-1); }
  else if (keyEq(k, cfg.keys.right))      { e.preventDefault(); startDAS(+1); }
  else if (keyEq(k, cfg.keys.rotateCW))   { e.preventDefault(); applyRotation('cw'); }
  else if (keyEq(k, cfg.keys.rotateCCW))  { e.preventDefault(); applyRotation('ccw'); }
  else if (keyEq(k, cfg.keys.rotate180))  { e.preventDefault(); applyRotation('180'); }
  else if (keyEq(k, cfg.keys.softDrop))   { e.preventDefault(); startSDF(); }
  else if (keyEq(k, cfg.keys.hardDrop))   { e.preventDefault(); hardDrop(); }
  else if (keyEq(k, cfg.keys.hold))       { e.preventDefault(); doHold(); }
});

document.addEventListener('keyup', e => {
  const nKey = nk(e.key);
  keysHeld[nKey] = false;
  if      (keyEq(e.key, cfg.keys.left))     stopDAS(-1);
  else if (keyEq(e.key, cfg.keys.right))    stopDAS(+1);
  else if (keyEq(e.key, cfg.keys.softDrop)) stopSDF();
});

// 창 포커스를 잃으면 눌린 키 상태 초기화 (stuck key 방지)
window.addEventListener('blur', () => {
  Object.keys(keysHeld).forEach(k => { keysHeld[k] = false; });
  stopDAS();
  stopSDF();
});

// ═══════════════════════════════════════════════════════
//  설정 UI
// ═══════════════════════════════════════════════════════
let waitingFor = null;
let tempKeys   = {};

function fmtMs(v) {
  return +v === 0 ? '즉시' : v + 'ms';
}

function openSettings(fromMenu) {
  settingsFromMenu   = !!fromMenu;
  tempKeys = { ...cfg.keys };
  renderKeybinds();

  document.getElementById('dasSlider').value = cfg.das;
  document.getElementById('arrSlider').value = cfg.arr;
  document.getElementById('sdfSlider').value = cfg.sdf;
  document.getElementById('dasLabel').textContent = fmtMs(cfg.das);
  document.getElementById('arrLabel').textContent = fmtMs(cfg.arr);
  document.getElementById('sdfLabel').textContent = fmtMs(cfg.sdf);

  document.getElementById('settingsModal').classList.remove('hidden');

  settingsAutoPaused = gameRunning && !paused;
  if (settingsAutoPaused) togglePause();
}

function closeSettingsModal() {
  cancelWaiting();
  document.getElementById('settingsModal').classList.add('hidden');
  if (!settingsFromMenu && settingsAutoPaused && gameRunning && paused) {
    togglePause();
  }
  settingsAutoPaused = false;
}

function renderKeybinds() {
  const list = document.getElementById('keybindList');
  list.innerHTML = '';
  for (const [action, label] of Object.entries(ACTION_LABELS)) {
    const row = document.createElement('div');
    row.className = 'keybind-row';
    row.innerHTML = `
      <span class="keybind-label">${label}</span>
      <button class="keybind-btn" data-action="${action}">${keyLabel(tempKeys[action])}</button>
    `;
    row.querySelector('button').addEventListener('click', () => startWaiting(action));
    list.appendChild(row);
  }
}

function startWaiting(action) {
  cancelWaiting();
  waitingFor = action;
  const btn = document.querySelector(`.keybind-btn[data-action="${action}"]`);
  btn.textContent = '키를 누르세요...';
  btn.classList.add('waiting');
}

function cancelWaiting() {
  if (!waitingFor) return;
  const btn = document.querySelector(`.keybind-btn[data-action="${waitingFor}"]`);
  if (btn) { btn.textContent = keyLabel(tempKeys[waitingFor]); btn.classList.remove('waiting'); }
  waitingFor = null;
}

// rebind 키 캡처 (capture phase)
document.addEventListener('keydown', e => {
  if (!waitingFor) return;
  e.preventDefault(); e.stopPropagation();
  if (e.key === 'Escape') { cancelWaiting(); return; }
  tempKeys[waitingFor] = e.key;
  const btn = document.querySelector(`.keybind-btn[data-action="${waitingFor}"]`);
  if (btn) { btn.textContent = keyLabel(e.key); btn.classList.remove('waiting'); }
  waitingFor = null;
}, true);

// 슬라이더 실시간 레이블
['das','arr','sdf'].forEach(id => {
  document.getElementById(id + 'Slider').addEventListener('input', function() {
    document.getElementById(id + 'Label').textContent = fmtMs(this.value);
  });
});

// 저장
document.getElementById('saveSettings').addEventListener('click', () => {
  cfg.keys = { ...tempKeys };
  cfg.das  = parseInt(document.getElementById('dasSlider').value);
  cfg.arr  = parseInt(document.getElementById('arrSlider').value);
  cfg.sdf  = parseInt(document.getElementById('sdfSlider').value);
  persistSettings(cfg);
  updateControlsDisplay();
  closeSettingsModal();
});

// 닫기
document.getElementById('closeSettings').addEventListener('click', closeSettingsModal);

// 기본값으로
document.getElementById('resetDefaults').addEventListener('click', () => {
  tempKeys = { ...DEFAULTS.keys };
  renderKeybinds();
  ['das','arr','sdf'].forEach(id => {
    document.getElementById(id + 'Slider').value = DEFAULTS[id];
    document.getElementById(id + 'Label').textContent = fmtMs(DEFAULTS[id]);
  });
});

// 설정 버튼
document.getElementById('openSettings').addEventListener('click',   () => openSettings(false));
document.getElementById('menuSettingsBtn').addEventListener('click', () => openSettings(true));

// 모달 배경 클릭
document.getElementById('settingsModal').addEventListener('click', function(e) {
  if (e.target === this) closeSettingsModal();
});

// 게임 버튼
document.getElementById('menuStartBtn').addEventListener('click',   startGame);
document.getElementById('restartBtn').addEventListener('click',     startGame);
document.getElementById('gameoverMenuBtn').addEventListener('click', showMainMenu);
document.getElementById('toMenuBtn').addEventListener('click',      showMainMenu);

// 기록 버튼
document.getElementById('menuScoresBtn').addEventListener('click',  () => openScoresModal());
document.getElementById('closeScores').addEventListener('click',    closeScoresModal);
document.getElementById('clearScores').addEventListener('click', () => {
  if (confirm('기록을 모두 삭제하시겠습니까?')) {
    localStorage.removeItem(SCORES_KEY);
    renderScores();
  }
});
document.getElementById('scoresModal').addEventListener('click', function(e) {
  if (e.target === this) closeScoresModal();
});

// ── 조작키 패널 ──
function updateControlsDisplay() {
  const k  = cfg.keys;
  const el = document.getElementById('controlsDisplay');
  el.innerHTML = `<h3>조작키</h3>
    <span>${keyLabel(k.left)}/${keyLabel(k.right)}</span> 이동<br>
    <span>${keyLabel(k.rotateCW)}</span> 시계회전<br>
    <span>${keyLabel(k.rotateCCW)}</span> 반시계<br>
    <span>${keyLabel(k.rotate180)}</span> 180°<br>
    <span>${keyLabel(k.softDrop)}</span> 소프트<br>
    <span>${keyLabel(k.hardDrop)}</span> 즉시<br>
    <span>${keyLabel(k.hold)}</span> 홀드<br>
    <span>${keyLabel(k.pause)}</span> 일시정지`;

  document.getElementById('pauseHint').textContent =
    `[${keyLabel(k.pause)}] 키를 눌러 재개하세요`;
}

updateControlsDisplay();
