# Blind Gomoku — The Devil's Plan

Five-in-a-row played blind — **Red** vs **Blue** players, where every stone turns identical **White** shortly after placement. Inspired by **The Devil's Plan** Season 1 Hidden Stage & Finale (from [devil-plan-games-01.puter.site](https://devil-plan-games-01.puter.site/)).

**Live Demo:** https://blind-gomoku-dp.puter.site/

## Features

- **Red vs Blue · Blind White Stones:**
  - Player 1 is **Red**, Player 2 / AI is **Blue**, and settled blind stones are identical **White**.
  - Newly placed stones briefly flash **Black / White** (with a subtle Red/Blue ring) for ~1s before smoothly fading into identical blind White.
- **Online P2P Multiplayer (Puter.js Peer):**
  - Host a room via `puter.peer.serve()` and share an invite code or `?join=` link.
  - Join directly over WebRTC via `puter.peer.connect(inviteCode)` with zero backend server, synchronized board/timer settings, rematch support, and live peer chat.
- **1P vs AI & 2P Local:**
  - Three AI difficulty levels: **Challenger** (Easy), **Strategist** (Medium), and **The Devil** (Hard, 2-ply tactical lookahead).
  - Pass-and-play **2P Local** mode.
- **Flexible Boards & Replay:**
  - Grid sizes: **9×9** (Hidden Stage), **11×11**, and **15×15** (Finale).
  - **Strict Blind** and **Practice** (Peek Reality, Undo, live coordinate log) modes.
  - Post-game reality reveal (Red vs Blue) with a move-by-move replay scrubber.

## Run Locally

Zero dependencies — open `index.html` directly in any browser or serve the directory with any static HTTP server:

```bash
python3 -m http.server 8000
```
