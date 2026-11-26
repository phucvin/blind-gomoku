# Blind Gomoku — The Devil's Plan

Five-in-a-row played blind — every stone looks identical once placed. Inspired by **The Devil's Plan** Season 1 Hidden Stage & Finale (from [devil-plan-games-01.puter.site](https://devil-plan-games-01.puter.site/)).

**Live Demo:** https://blind-gomoku-dp.puter.site/

## Features

- **True Blind Gomoku:** All placed stones blend into identical obsidian-bronze orbs immediately upon placement; only a neutral ring highlights the latest move.
- **1P vs AI & 2P Local:**
  - Three AI difficulty levels: **Challenger** (Easy), **Strategist** (Medium), and **The Devil** (Hard, 2-ply tactical lookahead).
  - Pass-and-play **2P Local** Finale Tiebreaker mode.
- **Flexible Rules & Boards:**
  - Grid sizes: **9×9** (Hidden Stage), **11×11**, and **15×15** (Finale).
  - **Strict Blind** (no peeks, sealed move log) and **Practice** (Peek Reality, Undo, live coordinate log).
  - Optional turn timer (**Off / 30s / 60s**), Web Audio API sound effects, and persistent **Pieces** & win-streak tracking.
- **Post-Game Reality Reveal & Replay:** Reveals true stone ownership, highlights the winning 5-in-a-row line, and includes a move-by-move replay scrubber.

## Run Locally

Zero dependencies — open `index.html` directly in any browser or serve the directory with any static HTTP server:

```bash
python3 -m http.server 8000
```
