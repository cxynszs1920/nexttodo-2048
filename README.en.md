# 2048

[简体中文](README.md)

The classic sliding number puzzle: swipe tiles across the board, merge equal numbers and work your way up to 2048. Offers 4×4 and 5×5 boards, undo, score and best score, with progress saved locally. Play with a finger swipe or the arrow keys / WASD.

## How to play

- Every move spawns a random 2 or 4; equal tiles that collide merge and double.
- Reach 2048 to win, then choose to keep playing for a higher score; the game ends when the board is full with no moves left.
- Switch between 4×4 and 5×5 boards at the top (switching starts a new game).
- Undo steps back up to 50 moves; score, best score and the board are saved with your progress.

## Install

In NextTodo, paste `cxynszs1920/nexttodo-2048` in Settings → Plugins → Add plugin, or pick `plugin.zip` from a Release under Install from file.

## Development

Requires Node.js 22.12 or later.

1. `npm install`
2. `npm run build` makes `dist/plugin.zip`
3. `npm run dev`, then turn on Developer mode in Settings → Plugins on the web or desktop app; changes reload within seconds.

The interface lives in `index.html` and `src/` and follows NextTodo's `--nt-` theme variables, including light/dark mode and text size. The tile palette is game identity, so it is applied at runtime while the stylesheet itself uses only theme variables.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds on changes for Developer mode |
| `npm run build` | Type-checks and makes `dist/plugin.zip` |
| `npm run check` | Checks the package; `-- --strict` applies the community list's rules |
