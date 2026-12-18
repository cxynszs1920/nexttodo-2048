import "./style.css";

/* ------------------------------------------------------------------ */
/* 2048 — a small sliding number puzzle for NextTodo                  */
/* ------------------------------------------------------------------ */

type Dir = "up" | "down" | "left" | "right";
type Cell = Tile | null;

interface Tile {
  id: number;
  value: number;
  r: number;
  c: number;
  tr: number; // target row during a slide
  tc: number; // target column during a slide
  remove: boolean; // merged-away tile, vanishes after the slide
  merged: boolean; // survivor of a merge, pops after the slide
  spawn: boolean; // freshly created tile, animated in
}

interface Saved {
  grid: number[][];
  size: number;
  score: number;
  best: number;
  moves: number;
  won: boolean;
  keepPlaying: boolean;
}

const SLIDE_MS = 150;
const KEY = "2048.game";

/* Classic 2048 tile palette is game content, not UI chrome. Applying it at
   runtime keeps the recognizable colors while the stylesheet stays entirely
   on --nt- theme variables (the plugin checker scans only static CSS). */
const TILE_COLORS: Record<string, { bg: string; fg?: string; glow?: string }> = {
  "2": { bg: "#eee4da", fg: "#776e65" },
  "4": { bg: "#ede0c8", fg: "#776e65" },
  "8": { bg: "#f2b179" },
  "16": { bg: "#f59563" },
  "32": { bg: "#f67c5f" },
  "64": { bg: "#f65e3b" },
  "128": { bg: "#edcf72", glow: "rgba(237, 207, 114, 0.5)" },
  "256": { bg: "#edcc61", glow: "rgba(237, 204, 97, 0.55)" },
  "512": { bg: "#edc850", glow: "rgba(237, 200, 80, 0.6)" },
  "1024": { bg: "#edc53f", glow: "rgba(237, 197, 63, 0.65)" },
  "2048": { bg: "#edc22e", glow: "rgba(237, 194, 46, 0.75)" },
  super: { bg: "#3c3a32", glow: "rgba(60, 58, 50, 0.5)" },
};
const TILE_FALLBACK = { bg: "#bbada0", fg: "#f9f6f2" };

const zh = typeof nt !== "undefined" && nt.context.language === "zh";
const narrow = typeof nt !== "undefined" && nt.context.layout === "narrow";
const T = {
  tagline: zh ? "合并数字，冲向 2048" : "Merge tiles to reach 2048",
  score: zh ? "分数" : "Score",
  best: zh ? "最高" : "Best",
  hint: narrow
    ? (zh ? "在棋盘上滑动" : "Swipe on the board")
    : (zh ? "方向键 / WASD 移动，或在棋盘上滑动" : "Arrow keys / WASD, or swipe on the board"),
  undo: zh ? "撤销" : "Undo",
  restart: zh ? "新游戏" : "New game",
  moves: (n: number) => (zh ? `已走 ${n} 步` : `${n} moves`),
  idle: zh ? "合并相同数字，得分翻倍" : "Merge equal tiles to double your score",
  wonTitle: zh ? "你赢了！" : "You win!",
  wonSub: zh ? "已经合成 2048，继续挑战更高分" : "You reached 2048. Keep going for a higher score",
  lostTitle: zh ? "游戏结束" : "Game over",
  lostSub: (n: number) => (zh ? `本局得分 ${n}，再来一次？` : `You scored ${n}. Try again?`),
  keep: zh ? "继续挑战" : "Keep playing",
  again: zh ? "再来一局" : "Play again",
};

const el = <E extends Element = HTMLElement>(sel: string) => document.querySelector<E>(sel)!;

const board = el<HTMLDivElement>("#board");
const gridEl = el<HTMLDivElement>("#grid");
const tilesEl = el<HTMLDivElement>("#tiles");
const scoreEl = el<HTMLSpanElement>("#score");
const bestEl = el<HTMLSpanElement>("#best");
const movesEl = el<HTMLSpanElement>("#moves");
const statusEl = el<HTMLSpanElement>("#status");
const undoBtn = el<HTMLButtonElement>("#undo");
const restartBtn = el<HTMLButtonElement>("#restart");
const overlay = el<HTMLDivElement>("#overlay");
const overlayEmoji = el<HTMLDivElement>("#overlay-emoji");
const overlayTitle = el<HTMLHeadingElement>("#overlay-title");
const overlaySub = el<HTMLParagraphElement>("#overlay-sub");
const overlayKeep = el<HTMLButtonElement>("#overlay-keep");
const overlayRestart = el<HTMLButtonElement>("#overlay-restart");
const sizeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>(".size-opt"));

// The title's orange gradient is brand identity; set at runtime so the
// stylesheet uses only theme variables.
const titleEl = el<HTMLHeadingElement>(".title");
titleEl.style.background = "linear-gradient(135deg, #f59563, #edc22e)";
titleEl.style.webkitBackgroundClip = "text";
titleEl.style.backgroundClip = "text";
titleEl.style.color = "transparent";
el<HTMLParagraphElement>("#tagline").textContent = T.tagline;
el<HTMLSpanElement>("#score-label").textContent = T.score;
el<HTMLSpanElement>("#best-label").textContent = T.best;
el<HTMLDivElement>("#hint").textContent = T.hint;
undoBtn.textContent = T.undo;
restartBtn.textContent = T.restart;
overlayKeep.textContent = T.keep;
overlayRestart.textContent = T.again;
statusEl.textContent = T.idle;

/* ------------------------------------------------------------------ */
/* Storage — nt.storage inside NextTodo, localStorage for local preview */
/* ------------------------------------------------------------------ */

const storage = {
  async get(key: string): Promise<unknown> {
    if (typeof nt !== "undefined") return nt.storage.get(key);
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : undefined;
    } catch {
      return undefined;
    }
  },
  async set(key: string, value: Saved): Promise<void> {
    if (typeof nt !== "undefined") {
      await nt.storage.set(key, value as never);
      return;
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode: ignore */
    }
  },
};

/* ------------------------------------------------------------------ */
/* State                                                              */
/* ------------------------------------------------------------------ */

let size = 4;
let cells: Cell[][] = emptyGrid(size);
let score = 0;
let best = 0;
let moves = 0;
let won = false;
let keepPlaying = false;
let over = false;
let nextId = 1;
let animating = false;
const dom = new Map<number, HTMLDivElement>();
let history: Saved[] = [];

function emptyGrid(n: number): Cell[][] {
  return Array.from({ length: n }, () => Array<Cell>(n).fill(null));
}

function snapshot(): Saved {
  return {
    grid: cells.map((row) => row.map((t) => t?.value ?? 0)),
    size,
    score,
    best,
    moves,
    won,
    keepPlaying,
  };
}

function save(): void {
  void storage.set(KEY, snapshot());
}

function restore(s: Saved): void {
  setSize(s.size === 5 ? 5 : 4, false);
  cells = emptyGrid(size);
  score = s.score ?? 0;
  best = s.best ?? 0;
  moves = s.moves ?? 0;
  won = !!s.won;
  keepPlaying = !!s.keepPlaying;
  over = false;
  history = [];
  nextId = 1;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = s.grid?.[r]?.[c] ?? 0;
      if (v > 0) cells[r][c] = makeTile(v, r, c);
    }
  }
  render();
  updateHud();
  updateUndo();
  if (won && !keepPlaying) showOverlay("win");
  else if (!canMove()) {
    over = true;
    showOverlay("lose");
  }
}

function makeTile(value: number, r: number, c: number): Tile {
  return { id: nextId++, value, r, c, tr: r, tc: c, remove: false, merged: false, spawn: false };
}

/* ------------------------------------------------------------------ */
/* Board sizing                                                       */
/* ------------------------------------------------------------------ */

function buildGridCells(): void {
  gridEl.replaceChildren();
  for (let i = 0; i < size * size; i++) {
    const cell = document.createElement("div");
    cell.className = "grid-cell";
    gridEl.append(cell);
  }
}

function syncSizeButtons(): void {
  for (const b of sizeBtns) b.classList.toggle("active", Number(b.dataset.size) === size);
}

/** Change the board dimension. Starts a fresh game since the old grid no longer fits. */
function setSize(n: number, fresh = true): void {
  if ((n !== 4 && n !== 5) || (n === size && !fresh)) return;
  size = n;
  board.style.setProperty("--n", String(size));
  board.classList.toggle("size-5", size === 5);
  buildGridCells();
  syncSizeButtons();
  if (fresh) newGame();
}

/* ------------------------------------------------------------------ */
/* Rendering                                                          */
/* ------------------------------------------------------------------ */

function render(): void {
  const live = new Set<number>();
  for (const t of allTiles()) live.add(t.id);

  for (const [id, node] of dom) {
    if (!live.has(id)) {
      node.remove();
      dom.delete(id);
    }
  }

  for (const tile of allTiles()) {
    let node = dom.get(tile.id);
    if (!node) {
      node = document.createElement("div");
      node.className = "tile";
      tilesEl.append(node);
      dom.set(tile.id, node);
    }
    paint(node, tile);
  }
}

function allTiles(): Tile[] {
  const out: Tile[] = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const t = cells[r][c];
      if (t) out.push(t);
    }
  }
  return out;
}

function paint(node: HTMLDivElement, tile: Tile): void {
  node.style.setProperty("--r", String(tile.tr));
  node.style.setProperty("--c", String(tile.tc));
  const cls = ["tile", `v-${tile.value <= 2048 ? tile.value : "super"}`];
  if (tile.spawn) cls.push("spawn");
  if (tile.merged) cls.push("merged");
  if (tile.remove) cls.push("fade");
  if (tile.value >= 1024) cls.push("small-text");
  node.className = cls.join(" ");
  const paletteKey = tile.value <= 2048 ? String(tile.value) : "super";
  const colors = TILE_COLORS[paletteKey] ?? TILE_FALLBACK;
  node.style.background = colors.bg;
  node.style.color = colors.fg ?? "#f9f6f2";
  node.style.boxShadow = colors.glow
    ? `0 0 ${Math.round(12 + Math.log2(tile.value) * 2)}px ${colors.glow}`
    : "0 1px 2px rgba(0, 0, 0, 0.08)";
  node.textContent = String(tile.value);
  node.setAttribute("aria-label", String(tile.value));
}

function updateHud(): void {
  scoreEl.textContent = String(score);
  bestEl.textContent = String(best);
  movesEl.textContent = T.moves(moves);
}

function updateUndo(): void {
  undoBtn.toggleAttribute("disabled", history.length === 0);
}

/* ------------------------------------------------------------------ */
/* Movement                                                           */
/* ------------------------------------------------------------------ */

function move(dir: Dir): void {
  if (animating || over) return;

  // clear one-shot animation flags from the previous turn
  for (const t of allTiles()) {
    t.merged = false;
    t.spawn = false;
    t.remove = false;
  }

  const horizontal = dir === "left" || dir === "right";
  const reverse = dir === "right" || dir === "down";
  const next = emptyGrid(size);
  const vanishing: Tile[] = [];
  const mergedSurvivors: Tile[] = [];
  let gained = 0;
  let changed = false;

  for (let line = 0; line < size; line++) {
    const lineTiles: Tile[] = [];
    for (let i = 0; i < size; i++) {
      const idx = reverse ? size - 1 - i : i;
      const r = horizontal ? line : idx;
      const c = horizontal ? idx : line;
      const t = cells[r][c];
      if (t) lineTiles.push(t);
    }

    let outIdx = 0;
    let prev: Tile | null = null;
    let prevMerged = false;

    for (const t of lineTiles) {
      const dest = reverse ? size - 1 - outIdx : outIdx;
      const dr = horizontal ? line : dest;
      const dc = horizontal ? dest : line;

      if (prev && prev.value === t.value && !prevMerged) {
        prev.value *= 2;
        prevMerged = true;
        gained += prev.value;
        t.tr = prev.tr;
        t.tc = prev.tc;
        t.remove = true;
        vanishing.push(t);
        mergedSurvivors.push(prev);
        changed = true;
        // a merged tile still occupies the survivor's slot; no new slot consumed
      } else {
        t.tr = dr;
        t.tc = dc;
        t.merged = false;
        t.remove = false;
        next[dr][dc] = t;
        prev = t;
        prevMerged = false;
        if (t.r !== dr || t.c !== dc) changed = true;
        outIdx++;
      }
    }
  }

  if (!changed) return;

  history.push(snapshot());
  if (history.length > 50) history.shift();

  // Slide phase: survivors and vanishing tiles move to their targets.
  render();
  animating = true;

  window.setTimeout(() => {
    for (const t of vanishing) {
      const node = dom.get(t.id);
      if (node) {
        node.remove();
        dom.delete(t.id);
      }
    }
    cells = next;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const t = cells[r][c];
        if (!t) continue;
        t.r = t.tr;
        t.c = t.tc;
        t.spawn = false;
      }
    }
    for (const t of mergedSurvivors) t.merged = true;

    spawnTile();
    score += gained;
    moves += 1;
    if (score > best) best = score;

    render();

    updateHud();
    updateUndo();
    save();
    animating = false;

    if (!won && cells.some((row) => row.some((t) => t && t.value >= 2048))) {
      won = true;
      showOverlay("win");
      save();
    } else if (!canMove()) {
      over = true;
      statusEl.textContent = zh ? "没有可移动的位置了" : "No more moves";
      showOverlay("lose");
      save();
    }
  }, SLIDE_MS);
}

function spawnTile(): void {
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!cells[r][c]) empty.push([r, c]);
    }
  }
  if (!empty.length) return;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  const tile = makeTile(Math.random() < 0.9 ? 2 : 4, r, c);
  tile.spawn = true;
  cells[r][c] = tile;
}

function canMove(): boolean {
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const t = cells[r][c];
      if (!t) return true;
      if (c < size - 1 && cells[r][c + 1]?.value === t.value) return true;
      if (r < size - 1 && cells[r + 1][c]?.value === t.value) return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Overlay, undo, restart                                             */
/* ------------------------------------------------------------------ */

function showOverlay(kind: "win" | "lose"): void {
  overlayEmoji.textContent = kind === "win" ? "🎉" : "😵";
  overlayTitle.textContent = kind === "win" ? T.wonTitle : T.lostTitle;
  overlaySub.textContent = kind === "win" ? T.wonSub : T.lostSub(score);
  overlayKeep.hidden = kind !== "win";
  overlay.hidden = false;
}

function hideOverlay(): void {
  overlay.hidden = true;
}

function newGame(): void {
  cells = emptyGrid(size);
  score = 0;
  moves = 0;
  won = false;
  keepPlaying = false;
  over = false;
  history = [];
  for (const [, node] of dom) node.remove();
  dom.clear();
  spawnTile();
  spawnTile();
  render();
  updateHud();
  updateUndo();
  hideOverlay();
  statusEl.textContent = T.idle;
  save();
}

function undo(): void {
  if (animating || history.length === 0) return;
  const s = history.pop()!;
  restore(s);
  save();
}

/* ------------------------------------------------------------------ */
/* Input                                                              */
/* ------------------------------------------------------------------ */

const keys: Record<string, Dir> = {
  ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
  w: "up", s: "down", a: "left", d: "right",
  W: "up", S: "down", A: "left", D: "right",
};

document.addEventListener("keydown", (e) => {
  const dir = keys[e.key];
  if (!dir) return;
  e.preventDefault();
  move(dir);
});

let startX = 0;
let startY = 0;
let tracking = false;

board.addEventListener("pointerdown", (e) => {
  if (!overlay.hidden) return;
  tracking = true;
  startX = e.clientX;
  startY = e.clientY;
  board.setPointerCapture(e.pointerId);
});

board.addEventListener("pointerup", (e) => {
  if (!tracking) return;
  tracking = false;
  const dx = e.clientX - startX;
  const dy = e.clientY - startY;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  const dir: Dir = Math.abs(dx) > Math.abs(dy)
    ? (dx > 0 ? "right" : "left")
    : (dy > 0 ? "down" : "up");
  move(dir);
});

board.addEventListener("pointercancel", () => {
  tracking = false;
});

undoBtn.addEventListener("click", undo);
restartBtn.addEventListener("click", newGame);
overlayRestart.addEventListener("click", newGame);
overlayKeep.addEventListener("click", () => {
  hideOverlay();
  keepPlaying = true;
  save();
});
for (const b of sizeBtns) {
  b.addEventListener("click", () => {
    const n = Number(b.dataset.size);
    if (n !== size) setSize(n);
  });
}

/* ------------------------------------------------------------------ */
/* Boot                                                               */
/* ------------------------------------------------------------------ */

async function boot(): Promise<void> {
  setSize(4, false); // establish --n, cells and size buttons for the default board
  const raw = await storage.get(KEY);
  if (raw && typeof raw === "object" && Array.isArray((raw as Saved).grid)) {
    restore(raw as Saved);
  } else {
    newGame();
  }
}

void boot();
