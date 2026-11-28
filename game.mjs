import { COLUMNS, ROWS, ROCKS, Game, landingY } from './rules.mjs';
import { drawTerrain } from './terrain.mjs';

const byId = id => document.getElementById(id);
const board = byId('board');
const shaft = byId('shaft');
const terrain = byId('terrain');
const preview = byId('preview');
const previewName = byId('preview-name');
const score = byId('score');
const rows = byId('rows');
const chain = byId('chain');
const boardState = byId('board-state');
const announcement = byId('announcement');
const pause = byId('pause');
const restart = byId('restart');
const overlay = byId('overlay');
const overlayTitle = byId('overlay-title');
const overlayNote = byId('overlay-note');
const overlayAction = byId('overlay-action');
const controls = [...document.querySelectorAll('.controls button')];
const number = new Intl.NumberFormat('en');
const game = new Game();
const cells = Array.from({ length: ROWS * COLUMNS }, () => {
  const cell = document.createElement('div');
  cell.className = 'cell tile';
  return cell;
});
board.replaceChildren(...cells);

const changeText = (element, value) => {
  if (element.textContent !== value) element.textContent = value;
};

function drawTiles() {
  const pieces = new Map();
  if (game.active && game.phase === 'falling') {
    const { x, y, kind, cells: offsets } = game.active;
    const ghostY = landingY(game.board, game.active);
    for (const [dx, dy] of offsets) pieces.set((ghostY + dy) * COLUMNS + x + dx, { kind, state: 'ghost' });
    for (const [dx, dy] of offsets) pieces.set((y + dy) * COLUMNS + x + dx, { kind, state: 'active' });
  }
  const clearing = new Set(game.clearingRows);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLUMNS; x++) {
      const index = y * COLUMNS + x;
      const fixed = game.board[y][x];
      const piece = fixed ? { kind: fixed.kind, state: clearing.has(y) ? 'clearing' : 'locked' } : pieces.get(index);
      const cell = cells[index];
      if (!piece) {
        if (cell.hasAttribute('data-rock')) {
          cell.removeAttribute('data-rock');
          cell.removeAttribute('data-state');
        }
      } else {
        if (cell.dataset.rock !== piece.kind) cell.dataset.rock = piece.kind;
        if (cell.dataset.state !== piece.state) cell.dataset.state = piece.state;
      }
    }
  }
}

let previewKind;
function drawPreview() {
  if (previewKind === game.nextKind) return;
  previewKind = game.nextKind;
  const { name, cells: offsets } = ROCKS[previewKind];
  const width = Math.max(...offsets.map(([x]) => x)) + 1;
  const height = Math.max(...offsets.map(([, y]) => y)) + 1;
  const shape = document.createElement('div');
  shape.className = 'preview-shape';
  shape.style.setProperty('--columns', width);
  shape.style.setProperty('--rows', height);
  for (const [x, y] of offsets) {
    const cell = document.createElement('div');
    cell.className = 'tile';
    cell.dataset.rock = previewKind;
    cell.style.gridColumn = x + 1;
    cell.style.gridRow = y + 1;
    shape.append(cell);
  }
  preview.replaceChildren(shape);
  preview.setAttribute('aria-label', `Next rock: ${name}, ${offsets.length} cells`);
  changeText(previewName, name);
}

function render() {
  drawTiles();
  drawPreview();
  changeText(score, number.format(game.score));
  changeText(rows, number.format(game.rows));
  changeText(chain, game.bestCascade ? `×${game.bestCascade}` : '—');
  pause.disabled = game.phase === 'ready' || game.phase === 'ended';
  changeText(pause, game.paused ? 'Resume' : 'Pause');
  const fieldState = game.paused ? 'paused' : game.phase;
  board.dataset.phase = fieldState;

  const states = {
    ready: 'Ready',
    paused: 'Paused',
    falling: `Speed ${game.level}`,
    clearing: game.wave > 1 ? `Cascade ×${game.wave}` : 'Layer cleared',
    settling: game.wave > 1 ? `Cascade ×${game.wave}` : 'Rock settling',
    ended: 'Dig complete',
  };
  changeText(boardState, states[fieldState]);
  for (const button of controls) button.setAttribute('aria-disabled', String(fieldState !== 'falling'));

  if (fieldState === 'clearing') {
    const count = game.clearingRows.length;
    const cleared = `${count} ${count === 1 ? 'row' : 'rows'} cleared`;
    changeText(announcement, game.wave > 1 ? `${cleared}. Cascade ×${game.wave}.` : `${cleared}.`);
  } else if (fieldState === 'ended') {
    changeText(announcement, `Dig complete. Final score ${number.format(game.score)}.`);
  } else if (fieldState === 'paused') {
    changeText(announcement, 'Game paused.');
  } else if (fieldState === 'falling' && announcement.textContent) {
    changeText(announcement, '');
  }

  const prompts = {
    ready: ['Ready to dig?', 'Start game'],
    paused: ['Paused', 'Resume'],
    ended: ['Dig complete', 'Play again'],
  };
  const prompt = prompts[fieldState];
  overlay.hidden = !prompt;
  if (prompt) {
    changeText(overlayTitle, prompt[0]);
    changeText(overlayAction, prompt[1]);
    overlayNote.hidden = fieldState !== 'ended';
    if (fieldState === 'ended') changeText(overlayNote, `Final score ${number.format(game.score)}`);
  }
}

function perform(action) {
  if (game.act(action)) render();
}

const stopHolds = [];
function pauseGame() {
  if (!game.togglePause()) return;
  if (game.paused) for (const stop of stopHolds) stop();
  render();
}

function startOrContinue() {
  if (game.paused) pauseGame();
  else if (game.phase === 'ready') game.start();
  else game.restart();
  render();
  shaft.focus({ preventScroll: true });
}

function restartGame() {
  for (const stop of stopHolds) stop();
  game.restart();
  render();
  shaft.focus({ preventScroll: true });
}

overlayAction.addEventListener('click', startOrContinue);
pause.addEventListener('click', pauseGame);
restart.addEventListener('click', restartGame);

for (const button of controls) {
  const { action } = button.dataset;
  let pointerId;
  let timeout;
  let interval;
  let held = false;
  const stop = () => {
    clearTimeout(timeout);
    clearInterval(interval);
    pointerId = undefined;
  };
  stopHolds.push(stop);
  button.addEventListener('click', event => {
    if (!held || event.detail === 0) perform(action);
    held = false;
    if (event.detail > 0) shaft.focus({ preventScroll: true });
  });
  if (action === 'drop' || action === 'rotate') continue;
  button.addEventListener('pointerdown', event => {
    if (pointerId !== undefined || event.button !== 0) return;
    held = false;
    if (game.paused || game.phase !== 'falling') return;
    pointerId = event.pointerId;
    button.setPointerCapture(pointerId);
    timeout = setTimeout(() => {
      held = true;
      perform(action);
      interval = setInterval(() => perform(action), 70);
    }, 225);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, event => {
      if (event.pointerId === pointerId) stop();
    });
  }
}

const keyboard = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'rotate',
  ArrowDown: 'lower',
  Space: 'drop',
};
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const { code, repeat, target } = event;
  if (!repeat && code === 'KeyR') {
    restartGame();
    return;
  }
  if (code === 'KeyP' || code === 'Escape') {
    if (!repeat) pauseGame();
    return;
  }
  if ((code === 'Space' || code === 'Enter') && target instanceof HTMLButtonElement) return;
  if (code === 'Enter' || code === 'Space') {
    if (game.phase === 'ready' || game.phase === 'ended' || game.paused) {
      event.preventDefault();
      if (!repeat) startOrContinue();
      return;
    }
  }
  const action = keyboard[code];
  if (!action) return;
  event.preventDefault();
  if (!repeat || (action !== 'drop' && action !== 'rotate')) perform(action);
});

window.addEventListener('blur', () => {
  for (const stop of stopHolds) stop();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !game.paused) pauseGame();
});

let lastFrame;
function frame(now) {
  if (!game.paused && game.phase !== 'ready' && game.phase !== 'ended') {
    const { phase, active, board: previousBoard } = game;
    game.advance(Math.min(now - (lastFrame ?? now), 100));
    if (phase !== game.phase || active !== game.active || previousBoard !== game.board) render();
  }
  lastFrame = now;
  requestAnimationFrame(frame);
}

drawTerrain(terrain);
let resizeFrame;
window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => drawTerrain(terrain));
});
render();
requestAnimationFrame(frame);
