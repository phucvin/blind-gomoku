/* ==========================================================================
   Blind Gomoku — Game Engine, Smart AI, Sound & Replay Controller
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "dp_blind_gomoku_stats_v1";
  const DIRS = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  const COL_LABELS = "ABCDEFGHIJKLMNO";

  // Persistent stats
  const defaultStats = {
    pieces: 10,
    p1Wins: 0,
    p2Wins: 0,
    streak: 0,
    soundOn: true,
  };

  function loadStats() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultStats };
      return { ...defaultStats, ...JSON.parse(raw) };
    } catch {
      return { ...defaultStats };
    }
  }

  function saveStats() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    } catch {
      // ignore storage errors
    }
  }

  const stats = loadStats();

  // Game state
  const state = {
    mode: "ai",          // "ai" | "local"
    difficulty: "medium",// "easy" | "medium" | "hard"
    size: 9,             // 9 | 11 | 15
    protocol: "strict",  // "strict" | "practice"
    timerSeconds: 0,     // 0 | 30 | 60

    board: [],
    moves: [],           // { r, c, player, moveNum }
    turn: 1,             // 1 or 2
    winner: 0,           // 0 = playing, 1, 2, -1 = draw
    winLine: [],         // [[r, c], ...]
    resignedBy: 0,

    peekActive: false,
    peeksUsed: 0,
    aiThinking: false,
    aiTimeoutId: null,

    replayIndex: null,   // null when live; number 0..moves.length when scrubbing
    replayReveal: true,

    timeLeft: 0,
    timerIntervalId: null,
  };

  // DOM References
  const dom = {
    piecesCount: document.getElementById("pieces-count"),
    btnSound: document.getElementById("btn-sound"),
    btnRules: document.getElementById("btn-rules"),
    btnCloseRules: document.getElementById("btn-close-rules"),
    rulesModal: document.getElementById("rules-modal"),

    turnDot: document.getElementById("turn-dot"),
    statusText: document.getElementById("status-text"),
    moveCounter: document.getElementById("move-counter"),
    timerBadge: document.getElementById("timer-badge"),
    blindBadge: document.getElementById("blind-badge"),

    boardWrapper: document.getElementById("board-wrapper"),
    winnerBanner: document.getElementById("winner-banner"),
    winnerEyebrow: document.getElementById("winner-eyebrow"),
    winnerTitle: document.getElementById("winner-title"),
    winnerSub: document.getElementById("winner-sub"),
    btnPlayAgain: document.getElementById("btn-play-again"),
    btnInspectBoard: document.getElementById("btn-inspect-board"),

    replayBar: document.getElementById("replay-bar"),
    replayRevealToggle: document.getElementById("replay-reveal-toggle"),
    replayStart: document.getElementById("replay-start"),
    replayPrev: document.getElementById("replay-prev"),
    replaySlider: document.getElementById("replay-slider"),
    replayNext: document.getElementById("replay-next"),
    replayEnd: document.getElementById("replay-end"),
    replayStepLabel: document.getElementById("replay-step-label"),

    legendP1: document.getElementById("legend-p1"),
    legendP2: document.getElementById("legend-p2"),

    modePill: document.getElementById("mode-pill"),
    scoreBox1: document.getElementById("score-box-1"),
    scoreBox2: document.getElementById("score-box-2"),
    p1Label: document.getElementById("p1-label"),
    p2Label: document.getElementById("p2-label"),
    p1Wins: document.getElementById("p1-wins"),
    p2Wins: document.getElementById("p2-wins"),
    p1Stones: document.getElementById("p1-stones"),
    p2Stones: document.getElementById("p2-stones"),
    winStreak: document.getElementById("win-streak"),
    peeksUsed: document.getElementById("peeks-used"),

    aiDiffGroup: document.getElementById("ai-diff-group"),
    segMode: document.getElementById("seg-mode"),
    segDiff: document.getElementById("seg-diff"),
    segSize: document.getElementById("seg-size"),
    segProtocol: document.getElementById("seg-protocol"),
    segTimer: document.getElementById("seg-timer"),

    btnNewGame: document.getElementById("btn-new-game"),
    btnResign: document.getElementById("btn-resign"),
    btnPeek: document.getElementById("btn-peek"),
    btnUndo: document.getElementById("btn-undo"),

    logNote: document.getElementById("log-note"),
    moveLog: document.getElementById("move-log"),
  };

  // =========================================================================
  // Web Audio Sound Synthesizer (Zero External Assets)
  // =========================================================================
  let audioCtx = null;

  function getAudioCtx() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playStoneSound(isAI = false) {
    if (!stats.soundOn) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isAI ? 290 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.065);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  function playWinSound(isVictory) {
    if (!stats.soundOn) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const notes = isVictory ? [392, 493.88, 587.33, 783.99] : [329.63, 293.66, 246.94];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    });
  }

  // =========================================================================
  // Core Gomoku Rules & Win Detection
  // =========================================================================
  function createEmptyBoard(n) {
    return Array.from({ length: n }, () => Array(n).fill(0));
  }

  function coordToText(r, c) {
    return `${COL_LABELS[c]}${state.size - r}`;
  }

  function findWinningLine(board, n, r, c, player) {
    for (const [dr, dc] of DIRS) {
      const line = [[r, c]];
      for (let s = 1; s < n; s++) {
        const nr = r + dr * s;
        const nc = c + dc * s;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && board[nr][nc] === player) {
          line.push([nr, nc]);
        } else break;
      }
      for (let s = 1; s < n; s++) {
        const nr = r - dr * s;
        const nc = c - dc * s;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && board[nr][nc] === player) {
          line.unshift([nr, nc]);
        } else break;
      }
      if (line.length >= 5) return line;
    }
    return null;
  }

  function getStarPoints(n) {
    if (n === 9) {
      return [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]];
    }
    if (n === 11) {
      return [[2, 2], [2, 8], [5, 5], [8, 2], [8, 8]];
    }
    // 15x15
    return [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]];
  }

  // =========================================================================
  // Smart Gomoku AI (Challenger / Strategist / The Devil)
  // =========================================================================
  function getCandidateMoves(board, n) {
    const hasStone = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (board[r][c] !== 0) hasStone.push([r, c]);
      }
    }
    if (hasStone.length === 0) {
      const mid = Math.floor(n / 2);
      return [[mid, mid]];
    }

    const seen = new Set();
    const candidates = [];
    for (const [sr, sc] of hasStone) {
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = sr + dr;
          const nc = sc + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && board[nr][nc] === 0) {
            const key = nr * n + nc;
            if (!seen.has(key)) {
              seen.add(key);
              candidates.push([nr, nc]);
            }
          }
        }
      }
    }
    return candidates;
  }

  function scorePointForPlayer(board, n, r, c, player) {
    let total = 0;
    let openThrees = 0;
    let fours = 0;

    for (const [dr, dc] of DIRS) {
      let count = 1;
      let openEnds = 0;

      // Forward
      let s = 1;
      while (true) {
        const nr = r + dr * s;
        const nc = c + dc * s;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
        if (board[nr][nc] === player) {
          count++;
          s++;
        } else {
          if (board[nr][nc] === 0) openEnds++;
          break;
        }
      }

      // Backward
      s = 1;
      while (true) {
        const nr = r - dr * s;
        const nc = c - dc * s;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n) break;
        if (board[nr][nc] === player) {
          count++;
          s++;
        } else {
          if (board[nr][nc] === 0) openEnds++;
          break;
        }
      }

      if (count >= 5) {
        total += 1000000;
      } else if (count === 4) {
        if (openEnds === 2) {
          total += 120000;
          fours++;
        } else if (openEnds === 1) {
          total += 16000;
          fours++;
        }
      } else if (count === 3) {
        if (openEnds === 2) {
          total += 11000;
          openThrees++;
        } else if (openEnds === 1) {
          total += 1200;
        }
      } else if (count === 2) {
        if (openEnds === 2) total += 650;
        else if (openEnds === 1) total += 130;
      } else if (count === 1 && openEnds === 2) {
        total += 35;
      }
    }

    // Fork bonuses
    if (fours >= 2) total += 80000;
    else if (fours >= 1 && openThrees >= 1) total += 65000;
    else if (openThrees >= 2) total += 45000;

    return total;
  }

  function evaluateMove(board, n, r, c, aiPlayer) {
    const opp = aiPlayer === 1 ? 2 : 1;
    const mid = (n - 1) / 2;
    const centerBonus = Math.max(0, 40 - (Math.abs(r - mid) + Math.abs(c - mid)) * 4);
    const attack = scorePointForPlayer(board, n, r, c, aiPlayer);
    const defend = scorePointForPlayer(board, n, r, c, opp);
    return attack * 1.06 + defend * 0.98 + centerBonus;
  }

  function chooseAIMove(board, n, difficulty) {
    const ai = 2;
    const opp = 1;
    const candidates = getCandidateMoves(board, n);
    if (candidates.length === 0) return null;

    // 1. Immediate AI win
    for (const [r, c] of candidates) {
      board[r][c] = ai;
      const win = findWinningLine(board, n, r, c, ai);
      board[r][c] = 0;
      if (win) return [r, c];
    }

    // 2. Immediate block opponent win
    for (const [r, c] of candidates) {
      board[r][c] = opp;
      const win = findWinningLine(board, n, r, c, opp);
      board[r][c] = 0;
      if (win) {
        // Easy AI occasionally misses a block on a crowded board
        if (difficulty !== "easy" || Math.random() > 0.12) {
          return [r, c];
        }
      }
    }

    // Score all candidates
    const scored = candidates.map(([r, c]) => ({
      r,
      c,
      score: evaluateMove(board, n, r, c, ai),
    }));
    scored.sort((a, b) => b.score - a.score);

    if (difficulty === "easy") {
      const pool = scored.slice(0, Math.min(5, scored.length));
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return [pick.r, pick.c];
    }

    if (difficulty === "medium") {
      const topScore = scored[0].score;
      const nearTop = scored.filter((m) => m.score >= topScore * 0.92).slice(0, 3);
      const pick = nearTop[Math.floor(Math.random() * nearTop.length)];
      return [pick.r, pick.c];
    }

    // Hard ("The Devil"): 2-ply lookahead over top candidates
    const topK = scored.slice(0, Math.min(10, scored.length));
    let bestMove = topK[0];
    let bestVal = -Infinity;

    for (const cand of topK) {
      board[cand.r][cand.c] = ai;
      const aiOwn = scorePointForPlayer(board, n, cand.r, cand.c, ai);

      // Find opponent's strongest reply
      const replies = getCandidateMoves(board, n);
      let worstReply = 0;
      for (const [rr, rc] of replies) {
        const oppThreat = scorePointForPlayer(board, n, rr, rc, opp);
        const oppBlock = scorePointForPlayer(board, n, rr, rc, ai) * 0.45;
        const replyVal = oppThreat + oppBlock;
        if (replyVal > worstReply) worstReply = replyVal;
      }

      board[cand.r][cand.c] = 0;
      const netVal = cand.score + aiOwn * 0.35 - worstReply * 0.72;
      if (netVal > bestVal) {
        bestVal = netVal;
        bestMove = cand;
      }
    }

    return [bestMove.r, bestMove.c];
  }

  // =========================================================================
  // Turn Timer
  // =========================================================================
  function clearTurnTimer() {
    if (state.timerIntervalId) {
      clearInterval(state.timerIntervalId);
      state.timerIntervalId = null;
    }
  }

  function startTurnTimer() {
    clearTurnTimer();
    if (!state.timerSeconds || state.winner !== 0) {
      dom.timerBadge.classList.add("hidden");
      return;
    }

    state.timeLeft = state.timerSeconds;
    dom.timerBadge.classList.remove("hidden");
    updateTimerDisplay();

    state.timerIntervalId = setInterval(() => {
      if (state.winner !== 0) {
        clearTurnTimer();
        return;
      }
      state.timeLeft--;
      updateTimerDisplay();
      if (state.timeLeft <= 0) {
        clearTurnTimer();
        const loser = state.turn;
        const victor = loser === 1 ? 2 : 1;
        finishGame(victor, [], `${getPlayerName(loser)} ran out of time!`);
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    const s = Math.max(0, state.timeLeft);
    const mins = String(Math.floor(s / 60)).padStart(2, "0");
    const secs = String(s % 60).padStart(2, "0");
    dom.timerBadge.textContent = `${mins}:${secs}`;
    dom.timerBadge.classList.toggle("urgent", s <= 8);
  }

  // =========================================================================
  // Game Flow
  // =========================================================================
  function getPlayerName(p) {
    if (state.mode === "ai") {
      if (p === 1) return "You";
      if (state.difficulty === "easy") return "Challenger AI";
      if (state.difficulty === "medium") return "Strategist AI";
      return "The Devil AI";
    }
    return p === 1 ? "Player 1" : "Player 2";
  }

  function resetGame() {
    if (state.aiTimeoutId) {
      clearTimeout(state.aiTimeoutId);
      state.aiTimeoutId = null;
    }
    clearTurnTimer();

    state.board = createEmptyBoard(state.size);
    state.moves = [];
    state.turn = 1;
    state.winner = 0;
    state.winLine = [];
    state.resignedBy = 0;
    state.peekActive = false;
    state.peeksUsed = 0;
    state.aiThinking = false;
    state.replayIndex = null;
    state.replayReveal = true;

    dom.winnerBanner.classList.add("hidden");
    dom.replayBar.classList.add("hidden");
    dom.replayRevealToggle.checked = true;

    buildBoardDOM();
    renderAll();
    startTurnTimer();
  }

  function placeStone(r, c) {
    if (state.winner !== 0 || state.aiThinking) return;
    if (state.board[r][c] !== 0) return;

    const player = state.turn;
    state.board[r][c] = player;
    state.moves.push({ r, c, player, moveNum: state.moves.length + 1 });
    playStoneSound(state.mode === "ai" && player === 2);

    const winLine = findWinningLine(state.board, state.size, r, c, player);
    if (winLine) {
      finishGame(player, winLine, null);
      return;
    }

    if (state.moves.length >= state.size * state.size) {
      finishGame(-1, [], "The board is completely full — a stalemate!");
      return;
    }

    state.turn = player === 1 ? 2 : 1;
    renderAll();
    startTurnTimer();

    if (state.mode === "ai" && state.turn === 2 && state.winner === 0) {
      triggerAITurn();
    }
  }

  function triggerAITurn() {
    state.aiThinking = true;
    renderStatus();

    const delay = state.difficulty === "hard" ? 420 : 320;
    state.aiTimeoutId = setTimeout(() => {
      state.aiTimeoutId = null;
      if (state.winner !== 0) {
        state.aiThinking = false;
        return;
      }

      const move = chooseAIMove(state.board, state.size, state.difficulty);
      state.aiThinking = false;
      if (!move) {
        finishGame(-1, [], "No valid moves remaining.");
        return;
      }
      placeStone(move[0], move[1]);
    }, delay);
  }

  function finishGame(winner, winLine, customReason) {
    clearTurnTimer();
    if (state.aiTimeoutId) {
      clearTimeout(state.aiTimeoutId);
      state.aiTimeoutId = null;
    }
    state.aiThinking = false;
    state.winner = winner;
    state.winLine = winLine || [];
    state.peekActive = true;
    state.replayIndex = state.moves.length;
    state.replayReveal = true;

    // Update persistent stats
    if (winner === 1) {
      stats.p1Wins++;
      if (state.mode === "ai") {
        stats.streak++;
        stats.pieces += state.protocol === "strict" ? 10 : 5;
      }
      playWinSound(true);
    } else if (winner === 2) {
      stats.p2Wins++;
      if (state.mode === "ai") {
        stats.streak = 0;
        stats.pieces = Math.max(0, stats.pieces - 1);
      }
      playWinSound(false);
    }
    saveStats();

    // Configure Winner Banner
    if (winner === -1) {
      dom.winnerEyebrow.textContent = "MATCH CONCLUDED";
      dom.winnerTitle.textContent = "Draw Game";
      dom.winnerSub.textContent = customReason || "All intersections filled. True stone colors are now revealed.";
    } else {
      const winnerName = getPlayerName(winner);
      if (state.mode === "ai") {
        if (winner === 1) {
          const bonus = state.protocol === "strict" ? "+10 Pieces" : "+5 Pieces";
          dom.winnerEyebrow.textContent = `HIDDEN STAGE CLEARED · ${bonus}`;
          dom.winnerTitle.textContent = "Victory!";
        } else {
          dom.winnerEyebrow.textContent = "ELIMINATED · -1 PIECE";
          dom.winnerTitle.textContent = `${winnerName} Wins`;
        }
      } else {
        dom.winnerEyebrow.textContent = "FINALE TIEBREAKER DECIDED";
        dom.winnerTitle.textContent = `${winnerName} Wins!`;
      }

      dom.winnerSub.textContent =
        customReason ||
        `${winnerName} connected 5 in a row on Move ${state.moves.length}. All stone identities have been revealed.`;
    }

    // Setup Replay Bar
    dom.replaySlider.max = String(state.moves.length);
    dom.replaySlider.value = String(state.moves.length);
    dom.replayBar.classList.remove("hidden");
    dom.winnerBanner.classList.remove("hidden");

    renderAll();
  }

  function undoMove() {
    if (state.protocol !== "practice" || state.winner !== 0 || state.aiThinking) return;
    if (state.moves.length === 0) return;

    const steps = state.mode === "ai" && state.moves.length >= 2 ? 2 : 1;
    for (let i = 0; i < steps; i++) {
      const last = state.moves.pop();
      if (last) {
        state.board[last.r][last.c] = 0;
        state.turn = last.player;
      }
    }
    renderAll();
    startTurnTimer();
  }

  // =========================================================================
  // Rendering
  // =========================================================================
  function buildBoardDOM() {
    const n = state.size;
    const step = 100 / (n - 1);

    // SVG Grid + Star Points + Winning Line Layer
    let linesSvg = "";
    for (let i = 0; i < n; i++) {
      const pos = (i * step).toFixed(4);
      linesSvg += `<line x1="0%" y1="${pos}%" x2="100%" y2="${pos}%" stroke="rgba(212,175,55,0.28)" stroke-width="1" />`;
      linesSvg += `<line x1="${pos}%" y1="0%" x2="${pos}%" y2="100%" stroke="rgba(212,175,55,0.28)" stroke-width="1" />`;
    }

    const stars = getStarPoints(n);
    let starsSvg = "";
    for (const [r, c] of stars) {
      const cx = (c * step).toFixed(4);
      const cy = (r * step).toFixed(4);
      starsSvg += `<circle cx="${cx}%" cy="${cy}%" r="3.2" fill="rgba(212,175,55,0.65)" />`;
    }

    // Coordinate labels
    let coordsHtml = "";
    for (let i = 0; i < n; i++) {
      const pos = (i * step).toFixed(4);
      coordsHtml += `<span class="coord-col" style="left:${pos}%">${COL_LABELS[i]}</span>`;
      coordsHtml += `<span class="coord-row" style="top:${pos}%">${n - i}</span>`;
    }

    // Intersection buttons
    const cellPct = Math.min(step * 0.94, 12.5).toFixed(3);
    let cellsHtml = "";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const left = (c * step).toFixed(4);
        const top = (r * step).toFixed(4);
        cellsHtml += `<button class="cell-btn" data-r="${r}" data-c="${c}" style="left:${left}%;top:${top}%;width:${cellPct}%;height:${cellPct}%" aria-label="Intersection ${COL_LABELS[c]}${n - r}"></button>`;
      }
    }

    dom.boardWrapper.innerHTML = `
      <div class="board-surface">
        <div class="board-inner">
          ${coordsHtml}
          <svg class="board-svg" id="board-svg" preserveAspectRatio="none">
            ${linesSvg}
            ${starsSvg}
            <g id="win-line-layer"></g>
          </svg>
          <div class="intersections-layer" id="intersections-layer">
            ${cellsHtml}
          </div>
        </div>
      </div>
    `;

    const layer = document.getElementById("intersections-layer");
    layer.addEventListener("click", (e) => {
      const btn = e.target.closest(".cell-btn");
      if (!btn || btn.disabled) return;
      const r = Number(btn.dataset.r);
      const c = Number(btn.dataset.c);
      placeStone(r, c);
    });
  }

  function getDisplayedMoves() {
    if (state.replayIndex !== null) {
      return state.moves.slice(0, state.replayIndex);
    }
    return state.moves;
  }

  function isRevealActive() {
    if (state.winner !== 0) {
      return state.replayReveal;
    }
    return state.peekActive;
  }

  function renderBoardStones() {
    const n = state.size;
    const displayed = getDisplayedMoves();
    const reveal = isRevealActive();
    const lastMove = displayed.length ? displayed[displayed.length - 1] : null;

    // Build lookup map
    const map = new Map();
    for (const m of displayed) {
      map.set(m.r * n + m.c, m);
    }

    // Winning set (only show when at final state)
    const winSet = new Set();
    const showWin =
      state.winLine.length >= 5 &&
      (state.replayIndex === null || state.replayIndex === state.moves.length);
    if (showWin) {
      for (const [wr, wc] of state.winLine) {
        winSet.add(wr * n + wc);
      }
    }

    const cells = dom.boardWrapper.querySelectorAll(".cell-btn");
    cells.forEach((btn) => {
      const r = Number(btn.dataset.r);
      const c = Number(btn.dataset.c);
      const key = r * n + c;
      const move = map.get(key);

      if (!move) {
        btn.innerHTML = "";
        btn.disabled = state.winner !== 0 || state.aiThinking;
      } else {
        btn.disabled = true;
        const classes = ["stone"];
        if (reveal) {
          classes.push(move.player === 1 ? "revealed-p1" : "revealed-p2");
        } else {
          classes.push("blind");
        }
        if (lastMove && lastMove.r === r && lastMove.c === c) {
          classes.push("last-move");
        }
        if (winSet.has(key)) {
          classes.push("winning");
        }

        const orderTag = reveal ? `<span class="stone-order">${move.moveNum}</span>` : "";
        btn.innerHTML = `<span class="${classes.join(" ")}">${orderTag}</span>`;
      }
    });

    // Draw glowing golden SVG line across winning 5-in-a-row
    const winLayer = document.getElementById("win-line-layer");
    if (winLayer) {
      if (showWin) {
        const step = 100 / (n - 1);
        const first = state.winLine[0];
        const last = state.winLine[state.winLine.length - 1];
        winLayer.innerHTML = `
          <line
            x1="${(first[1] * step).toFixed(4)}%"
            y1="${(first[0] * step).toFixed(4)}%"
            x2="${(last[1] * step).toFixed(4)}%"
            y2="${(last[0] * step).toFixed(4)}%"
            stroke="#f2d06b"
            stroke-width="4"
            stroke-linecap="round"
            opacity="0.9"
          />
        `;
      } else {
        winLayer.innerHTML = "";
      }
    }
  }

  function renderStatus() {
    dom.moveCounter.textContent = `Move ${state.moves.length}`;
    dom.piecesCount.textContent = String(stats.pieces);
    dom.btnSound.textContent = stats.soundOn ? "🔊 Sound" : "🔇 Muted";

    const reveal = isRevealActive();
    dom.blindBadge.textContent = reveal ? "👁 Reality Revealed" : "👁 Blind Active";
    dom.blindBadge.classList.toggle("revealed", reveal);

    dom.turnDot.classList.remove("p2", "won");

    if (state.winner !== 0) {
      dom.turnDot.classList.add("won");
      if (state.winner === -1) {
        dom.statusText.textContent = "Draw — All stones revealed";
      } else {
        dom.statusText.textContent = `${getPlayerName(state.winner)} wins!`;
      }
    } else if (state.aiThinking) {
      dom.turnDot.classList.add("p2");
      dom.statusText.textContent = `${getPlayerName(2)} is contemplating…`;
    } else {
      if (state.turn === 2) dom.turnDot.classList.add("p2");
      dom.statusText.textContent = `${getPlayerName(state.turn)}'s Turn — Place a stone`;
    }
  }

  function renderSidebar() {
    const isAI = state.mode === "ai";
    dom.modePill.textContent = isAI ? "1P vs AI" : "2P Local";
    dom.aiDiffGroup.classList.toggle("hidden", !isAI);

    dom.p1Label.textContent = isAI ? "You (P1)" : "Player 1";
    dom.p2Label.textContent = isAI ? getPlayerName(2) : "Player 2";
    dom.legendP1.textContent = isAI ? "Your Stones (Revealed)" : "Player 1 (Revealed)";
    dom.legendP2.textContent = isAI ? "AI Stones (Revealed)" : "Player 2 (Revealed)";

    dom.p1Wins.textContent = String(stats.p1Wins);
    dom.p2Wins.textContent = String(stats.p2Wins);
    dom.winStreak.textContent = String(stats.streak);
    dom.peeksUsed.textContent = String(state.peeksUsed);

    const p1Count = state.moves.filter((m) => m.player === 1).length;
    const p2Count = state.moves.filter((m) => m.player === 2).length;
    dom.p1Stones.textContent = `${p1Count} stone${p1Count === 1 ? "" : "s"}`;
    dom.p2Stones.textContent = `${p2Count} stone${p2Count === 1 ? "" : "s"}`;

    dom.scoreBox1.classList.toggle("active", state.winner === 0 && state.turn === 1);
    dom.scoreBox2.classList.toggle("active-p2", state.winner === 0 && state.turn === 2);

    // Practice-only buttons
    const isPractice = state.protocol === "practice";
    dom.btnPeek.classList.toggle("hidden", !isPractice);
    dom.btnUndo.classList.toggle("hidden", !isPractice);

    dom.btnPeek.disabled = state.winner !== 0;
    dom.btnPeek.textContent = state.peekActive ? "🙈 Hide Colors" : "👁 Peek Reality";
    dom.btnPeek.classList.toggle("btn-peek-active", state.peekActive && state.winner === 0);

    dom.btnUndo.disabled = state.winner !== 0 || state.moves.length === 0 || state.aiThinking;
    dom.btnResign.disabled = state.winner !== 0 || state.moves.length === 0;
  }

  function renderMoveLog() {
    const showDetails = state.winner !== 0 || state.protocol === "practice";
    dom.logNote.textContent = showDetails
      ? `${state.moves.length} move${state.moves.length === 1 ? "" : "s"}`
      : "Sealed until reveal";

    if (state.moves.length === 0) {
      dom.moveLog.innerHTML = `<div class="log-empty">No stones placed yet.</div>`;
      return;
    }

    if (!showDetails) {
      dom.moveLog.innerHTML = `
        <div class="log-empty">
          <strong>Strict Blind Protocol</strong><br />
          ${state.moves.length} stone${state.moves.length === 1 ? "" : "s"} placed. Move history unlocks on reveal.
        </div>
      `;
      return;
    }

    const rows = [...state.moves].reverse().map((m, idx) => {
      const whoClass = m.player === 1 ? "p1" : "p2";
      const latestClass = idx === 0 ? " latest" : "";
      return `
        <div class="log-row${latestClass}">
          <span class="log-num">#${m.moveNum}</span>
          <span class="log-who ${whoClass}">${getPlayerName(m.player)}</span>
          <span class="log-coord">${coordToText(m.r, m.c)}</span>
        </div>
      `;
    });
    dom.moveLog.innerHTML = rows.join("");
  }

  function renderReplayControls() {
    if (state.winner === 0) return;
    const total = state.moves.length;
    const idx = state.replayIndex === null ? total : state.replayIndex;
    dom.replaySlider.max = String(total);
    dom.replaySlider.value = String(idx);
    dom.replayStepLabel.textContent = `${idx} / ${total}`;
  }

  function renderAll() {
    renderBoardStones();
    renderStatus();
    renderSidebar();
    renderMoveLog();
    renderReplayControls();
  }

  // =========================================================================
  // UI Event Wiring
  // =========================================================================
  function bindSegmented(container, onSelect) {
    container.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn || btn.classList.contains("active")) return;
      container.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      onSelect(btn.dataset.value);
    });
  }

  bindSegmented(dom.segMode, (val) => {
    state.mode = val;
    resetGame();
  });

  bindSegmented(dom.segDiff, (val) => {
    state.difficulty = val;
    resetGame();
  });

  bindSegmented(dom.segSize, (val) => {
    state.size = Number(val);
    resetGame();
  });

  bindSegmented(dom.segProtocol, (val) => {
    state.protocol = val;
    if (val === "strict" && state.winner === 0) {
      state.peekActive = false;
    }
    renderAll();
  });

  bindSegmented(dom.segTimer, (val) => {
    state.timerSeconds = Number(val);
    startTurnTimer();
  });

  dom.btnNewGame.addEventListener("click", resetGame);
  dom.btnPlayAgain.addEventListener("click", resetGame);

  dom.btnInspectBoard.addEventListener("click", () => {
    dom.winnerBanner.classList.add("hidden");
  });

  dom.btnResign.addEventListener("click", () => {
    if (state.winner !== 0 || state.moves.length === 0) return;
    const victor = state.turn === 1 ? 2 : 1;
    finishGame(victor, [], `${getPlayerName(state.turn)} chose to reveal & forfeit.`);
  });

  dom.btnPeek.addEventListener("click", () => {
    if (state.protocol !== "practice" || state.winner !== 0) return;
    state.peekActive = !state.peekActive;
    if (state.peekActive) state.peeksUsed++;
    renderAll();
  });

  dom.btnUndo.addEventListener("click", undoMove);

  dom.btnSound.addEventListener("click", () => {
    stats.soundOn = !stats.soundOn;
    saveStats();
    renderStatus();
  });

  // Replay controls
  dom.replayRevealToggle.addEventListener("change", () => {
    state.replayReveal = dom.replayRevealToggle.checked;
    renderAll();
  });

  dom.replaySlider.addEventListener("input", () => {
    state.replayIndex = Number(dom.replaySlider.value);
    renderAll();
  });

  dom.replayStart.addEventListener("click", () => {
    state.replayIndex = 0;
    renderAll();
  });

  dom.replayPrev.addEventListener("click", () => {
    const cur = state.replayIndex === null ? state.moves.length : state.replayIndex;
    state.replayIndex = Math.max(0, cur - 1);
    renderAll();
  });

  dom.replayNext.addEventListener("click", () => {
    const cur = state.replayIndex === null ? state.moves.length : state.replayIndex;
    state.replayIndex = Math.min(state.moves.length, cur + 1);
    renderAll();
  });

  dom.replayEnd.addEventListener("click", () => {
    state.replayIndex = state.moves.length;
    renderAll();
  });

  // Rules Modal
  dom.btnRules.addEventListener("click", () => dom.rulesModal.classList.remove("hidden"));
  dom.btnCloseRules.addEventListener("click", () => dom.rulesModal.classList.add("hidden"));
  dom.rulesModal.addEventListener("click", (e) => {
    if (e.target === dom.rulesModal) dom.rulesModal.classList.add("hidden");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") dom.rulesModal.classList.add("hidden");
  });

  // Initialize
  resetGame();
})();
