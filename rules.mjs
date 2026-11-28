export const COLUMNS = 9;
export const ROWS = 16;
export const LOCK_MS = 420;
export const CLEAR_MS = 240;
export const SETTLE_MS = 46;

export const ROCKS = {
  seam:   { name: 'Copper seam', cells: [[0, 0], [1, 0], [2, 0]] },
  shale:  { name: 'Blue shale', cells: [[0, 0], [0, 1], [1, 1]] },
  quartz: { name: 'Rose quartz', cells: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  ridge:  { name: 'Sandstone', cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  slate:  { name: 'Violet slate', cells: [[2, 0], [0, 1], [1, 1], [2, 1]] },
  flint:  { name: 'Green flint', cells: [[0, 0], [0, 1], [1, 1], [2, 1]] },
  fault:  { name: 'Serpentine', cells: [[1, 0], [2, 0], [0, 1], [1, 1]] },
  jasper: { name: 'Red jasper', cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
  basalt: { name: 'Basalt', cells: [[0, 0], [1, 0], [2, 0], [3, 0]] },
};

const directions = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const kicks = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1], [0, -2]];
const maxLockResets = 8;

export function emptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLUMNS).fill(null));
}

export function shuffledRocks(random = Math.random) {
  const bag = Object.keys(ROCKS);
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

export function canPlace(board, cells, x, y) {
  return cells.every(([dx, dy]) => {
    const column = x + dx;
    const row = y + dy;
    return column >= 0 && column < COLUMNS && row >= 0 && row < ROWS && !board[row][column];
  });
}

export function landingY(board, { cells, x, y }) {
  while (canPlace(board, cells, x, y + 1)) y++;
  return y;
}

export function rotated(cells) {
  const height = Math.max(...cells.map(([, y]) => y)) + 1;
  return cells.map(([x, y]) => [height - 1 - y, x]);
}

export function fullRows(board) {
  const result = [];
  board.forEach((row, y) => {
    if (row.every(Boolean)) result.push(y);
  });
  return result;
}

export function settleStep(board) {
  const owners = emptyBoard();
  const fragments = [];

  // Each locked piece shares one tile object. A cleared row can split it into
  // separate fragments, while adjacent pieces of the same rock stay separate.
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLUMNS; x++) {
      const tile = board[y][x];
      if (!tile || owners[y][x]) continue;
      const fragment = { tile, cells: [[x, y]], restsOn: new Set(), grounded: false };
      owners[y][x] = fragment;
      fragments.push(fragment);
      for (const [cx, cy] of fragment.cells) {
        for (const [dx, dy] of directions) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (board[ny]?.[nx] !== tile || owners[ny][nx]) continue;
          owners[ny][nx] = fragment;
          fragment.cells.push([nx, ny]);
        }
      }
    }
  }

  for (const fragment of fragments) {
    for (const [x, y] of fragment.cells) {
      if (y === ROWS - 1) {
        fragment.grounded = true;
      } else {
        const below = owners[y + 1][x];
        if (below && below !== fragment) fragment.restsOn.add(below);
      }
    }
  }

  // A stack moves together unless a path of supports reaches the floor.
  let changed;
  do {
    changed = false;
    for (const fragment of fragments) {
      if (fragment.grounded) continue;
      for (const support of fragment.restsOn) {
        if (!support.grounded) continue;
        fragment.grounded = true;
        changed = true;
        break;
      }
    }
  } while (changed);

  if (fragments.every(fragment => fragment.grounded)) return board;
  const next = emptyBoard();
  for (const { cells, grounded, tile } of fragments) {
    for (const [x, y] of cells) next[y + (grounded ? 0 : 1)][x] = tile;
  }
  return next;
}

export class Game {
  constructor(random = Math.random) {
    this.random = random;
    this.reset();
  }

  reset() {
    this.board = emptyBoard();
    this.phase = 'ready';
    this.paused = false;
    this.score = 0;
    this.rows = 0;
    this.bestCascade = 0;
    this.wave = 0;
    this.clearingRows = [];
    this.bag = [];
    this.nextKind = this.#draw();
    this.#spawn();
    this.phase = 'ready';
  }

  get level() {
    return 1 + Math.floor(this.rows / 6);
  }

  get gravityMs() {
    return Math.max(115, Math.round(760 * 0.82 ** (this.level - 1)));
  }

  start() {
    if (this.phase !== 'ready') return false;
    this.phase = 'falling';
    return true;
  }

  restart() {
    this.reset();
    this.start();
  }

  togglePause() {
    if (this.phase === 'ready' || this.phase === 'ended') return false;
    this.paused = !this.paused;
    return true;
  }

  #draw() {
    if (!this.bag.length) this.bag = shuffledRocks(this.random);
    return this.bag.pop();
  }

  #spawn() {
    const kind = this.nextKind;
    this.nextKind = this.#draw();
    const { cells } = ROCKS[kind];
    const width = Math.max(...cells.map(([x]) => x)) + 1;
    const piece = { kind, cells, x: Math.floor((COLUMNS - width) / 2), y: 0 };
    this.active = canPlace(this.board, cells, piece.x, piece.y) ? piece : null;
    this.phase = this.active ? 'falling' : 'ended';
    this.gravityRemaining = this.gravityMs;
    this.lockRemaining = LOCK_MS;
    this.lockResets = 0;
    this.wave = 0;
  }

  #grounded() {
    const { cells, x, y } = this.active;
    return !canPlace(this.board, cells, x, y + 1);
  }

  #place(cells, x, y, playerAdjustment = false) {
    if (!canPlace(this.board, cells, x, y)) return false;
    if (playerAdjustment && this.#grounded() && this.lockResets < maxLockResets) {
      this.lockRemaining = LOCK_MS;
      this.lockResets++;
    }
    this.active = { ...this.active, cells, x, y };
    return true;
  }

  act(action) {
    if (this.paused || this.phase !== 'falling') return false;
    const { cells, x, y } = this.active;
    switch (action) {
      case 'left':
        return this.#place(cells, x - 1, y, true);
      case 'right':
        return this.#place(cells, x + 1, y, true);
      case 'rotate': {
        const turn = rotated(cells);
        const sameShape = turn.every(([tx, ty]) => cells.some(([cx, cy]) => cx === tx && cy === ty));
        if (sameShape) return false;
        return kicks.some(([dx, dy]) => this.#place(turn, x + dx, y + dy, true));
      }
      case 'lower':
        if (!this.#place(cells, x, y + 1)) return false;
        this.score++;
        this.gravityRemaining = this.gravityMs;
        return true;
      case 'drop': {
        const destination = landingY(this.board, this.active);
        this.score += 2 * (destination - y);
        this.#place(cells, x, destination);
        this.#lock();
        return true;
      }
      default:
        return false;
    }
  }

  #lock() {
    const { kind, cells, x, y } = this.active;
    const tile = { kind };
    for (const [dx, dy] of cells) this.board[y + dy][x + dx] = tile;
    this.active = null;
    this.#clearOrSpawn();
  }

  #clearOrSpawn() {
    this.clearingRows = fullRows(this.board);
    const count = this.clearingRows.length;
    if (count === 0) {
      this.#spawn();
      return;
    }
    this.wave++;
    this.bestCascade = Math.max(this.bestCascade, this.wave);
    this.rows += count;
    this.score += 100 * count ** 2 * this.wave;
    this.phase = 'clearing';
    this.phaseRemaining = CLEAR_MS;
  }

  #tickFalling(remaining) {
    const grounded = this.#grounded();
    const timer = grounded ? 'lockRemaining' : 'gravityRemaining';
    const elapsed = Math.min(remaining, this[timer]);
    this[timer] -= elapsed;
    if (this[timer] === 0) {
      if (grounded) {
        this.#lock();
      } else {
        const { cells, x, y } = this.active;
        this.#place(cells, x, y + 1);
        this.gravityRemaining = this.gravityMs;
      }
    }
    return elapsed;
  }

  #tickCascade(remaining) {
    const elapsed = Math.min(remaining, this.phaseRemaining);
    this.phaseRemaining -= elapsed;
    if (this.phaseRemaining > 0) return elapsed;
    if (this.phase === 'clearing') {
      for (const row of this.clearingRows) this.board[row].fill(null);
      this.clearingRows = [];
      this.phase = 'settling';
      this.phaseRemaining = SETTLE_MS;
    } else {
      const settled = settleStep(this.board);
      if (settled === this.board) {
        this.#clearOrSpawn();
      } else {
        this.board = settled;
        this.phaseRemaining = SETTLE_MS;
      }
    }
    return elapsed;
  }

  advance(milliseconds) {
    if (this.paused || !Number.isFinite(milliseconds)) return;
    let remaining = milliseconds;
    while (remaining > 0 && this.phase !== 'ready' && this.phase !== 'ended') {
      remaining -= this.phase === 'falling'
        ? this.#tickFalling(remaining)
        : this.#tickCascade(remaining);
    }
  }
}
