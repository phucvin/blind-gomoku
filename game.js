/* ==========================================================================
   Blind Gomoku — Game Engine, Smart AI, Sound, Replay & Puter.js Peer Online
   Players: Red (P1) vs Blue (P2) | Blind Color: White
   Recent Stone: Briefly flashes Red/Blue before transitioning to Blind White
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "dp_blind_gomoku_stats_v1";
  const FLASH_DURATION_MS = 950;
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

  // Game & Online P2P state
  const state = {
    mode: "ai",          // "ai" | "local" | "online"
    difficulty: "medium",// "easy" | "medium" | "hard"
    size: 9,             // 9 | 11 | 15
    protocol: "strict",  // "strict" | "practice"
    timerSeconds: 0,     // 0 | 30 | 60

    board: [],
    moves: [],           // { r, c, player, moveNum }
    turn: 1,             // 1 (Red) or 2 (Blue)
    winner: 0,           // 0 = playing, 1, 2, -1 = draw
    winLine: [],         // [[r, c], ...]

    peekActive: false,
    peeksUsed: 0,
    aiThinking: false,
    aiTimeoutId: null,

    // Brief recent-stone flash before changing to blind white
    flashMoveNum: null,
    flashTimeoutId: null,

    replayIndex: null,
    replayReveal: true,

    timeLeft: 0,
    timerIntervalId: null,

    // Puter.js Peer Online state
    puterUser: null,
    peerServer: null,
    peerConn: null,
    onlineRole: null,      // "host" | "guest" | null
    myOnlinePlayer: null,  // 1 (Red) | 2 (Blue) | null
    onlineConnected: false,
    onlineNames: { 1: "Red (Host)", 2: "Blue (Guest)" },
    inviteCode: "",
  };

  // DOM References
  const dom = {
    piecesCount: document.getElementById("pieces-count"),
    btnAuth: document.getElementById("btn-auth"),
    btnSound: document.getElementById("btn-sound"),
    btnRules: document.getElementById("btn-rules"),
    btnCloseRules: document.getElementById("btn-close-rules"),
    rulesModal: document.getElementById("rules-modal"),

    turnDot: document.getElementById("turn-dot"),
    statusText: document.getElementById("status-text"),
    moveCounter: document.getElementById("move-counter"),
    timerBadge: document.getElementById("timer-badge"),
    connBadge: document.getElementById("conn-badge"),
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

    // P2P UI
    p2pCard: document.getElementById("p2p-card"),
    p2pRolePill: document.getElementById("p2p-role-pill"),
    p2pLobby: document.getElementById("p2p-lobby"),
    p2pWaiting: document.getElementById("p2p-waiting"),
    p2pConnected: document.getElementById("p2p-connected"),
    btnP2pHost: document.getElementById("btn-p2p-host"),
    inputInviteCode: document.getElementById("input-invite-code"),
    btnP2pJoin: document.getElementById("btn-p2p-join"),
    inviteCodeDisplay: document.getElementById("invite-code-display"),
    btnCopyCode: document.getElementById("btn-copy-code"),
    btnCopyLink: document.getElementById("btn-copy-link"),
    btnCancelHost: document.getElementById("btn-cancel-host"),
    p2pPeerName: document.getElementById("p2p-peer-name"),
    p2pSeatLabel: document.getElementById("p2p-seat-label"),
    btnP2pDisconnect: document.getElementById("btn-p2p-disconnect"),
    chatMessages: document.getElementById("chat-messages"),
    chatForm: document.getElementById("chat-form"),
    chatInput: document.getElementById("chat-input"),

    aiDiffGroup: document.getElementById("ai-diff-group"),
    protocolGroup: document.getElementById("protocol-group"),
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
    toastStack: document.getElementById("toast-stack"),
  };

  // =========================================================================
  // Toasts
  // =========================================================================
  function toast(message, kind = "info") {
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.textContent = message;
    dom.toastStack.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3600);
  }

  // =========================================================================
  // Web Audio Sound Synthesizer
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

  function playStoneSound(isSecondPlayer = false) {
    if (!stats.soundOn) return;
    const ctx = getAudioCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isSecondPlayer ? 290 : 340, now);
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
  // Puter Auth & Puter.js Peer Online Multiplayer
  // =========================================================================
  function hasPuterPeer() {
    return typeof window.puter !== "undefined" && window.puter && window.puter.peer;
  }

  async function refreshPuterAuth() {
    if (typeof window.puter === "undefined" || !window.puter.auth) {
      dom.btnAuth.textContent = "Puter Offline";
      dom.btnAuth.disabled = true;
      return;
    }
    try {
      if (window.puter.auth.isSignedIn()) {
        const user = await window.puter.auth.getUser();
        state.puterUser = user;
        dom.btnAuth.textContent = `@${user.username}`;
      } else {
        state.puterUser = null;
        dom.btnAuth.textContent = "Sign in with Puter";
      }
    } catch {
      dom.btnAuth.textContent = "Sign in with Puter";
    }
  }

  async function ensurePuterSignedIn() {
    if (!hasPuterPeer()) {
      toast("Puter.js Peer SDK is not loaded. Check your connection.", "error");
      return false;
    }
    try {
      if (!window.puter.auth.isSignedIn()) {
        await window.puter.auth.signIn();
      }
      const user = await window.puter.auth.getUser();
      state.puterUser = user;
      dom.btnAuth.textContent = `@${user.username}`;
      return true;
    } catch (err) {
      toast(`Puter sign-in cancelled or failed: ${err?.message || err}`, "error");
      return false;
    }
  }

  function setConnBadge(kind, text) {
    if (state.mode !== "online") {
      dom.connBadge.classList.add("hidden");
      return;
    }
    dom.connBadge.classList.remove("hidden", "waiting", "connected", "error");
    if (kind) dom.connBadge.classList.add(kind);
    dom.connBadge.textContent = text;
  }

  function sendPeer(payload) {
    if (!state.peerConn || !state.onlineConnected) return;
    try {
      state.peerConn.send(JSON.stringify(payload));
    } catch (err) {
      toast(`Failed to send to peer: ${err?.message || err}`, "error");
    }
  }

  function cleanupOnlineSession(silent = false) {
    if (state.peerConn) {
      try {
        state.peerConn.close();
      } catch {
        // ignore
      }
      state.peerConn = null;
    }
    if (state.peerServer) {
      try {
        state.peerServer.close();
      } catch {
        // ignore
      }
      state.peerServer = null;
    }
    state.onlineRole = null;
    state.myOnlinePlayer = null;
    state.onlineConnected = false;
    state.inviteCode = "";
    state.onlineNames = { 1: "Red (Host)", 2: "Blue (Guest)" };

    dom.chatMessages.innerHTML = `<div class="chat-empty">Live P2P chat ready.</div>`;
    renderP2PPanel();
    setConnBadge("error", "P2P Idle");
    if (!silent) toast("Disconnected from P2P room.", "info");
  }

  async function startHostingRoom() {
    if (!(await ensurePuterSignedIn())) return;
    cleanupOnlineSession(true);

    dom.btnP2pHost.disabled = true;
    dom.btnP2pHost.textContent = "Creating Room…";

    try {
      const server = await window.puter.peer.serve();
      state.peerServer = server;
      state.onlineRole = "host";
      state.myOnlinePlayer = 1;
      state.inviteCode = server.inviteCode;

      dom.inviteCodeDisplay.textContent = server.inviteCode;
      renderP2PPanel();
      setConnBadge("waiting", "Waiting for peer…");
      toast("P2P Room created! Share your invite code or link.", "success");

      server.addEventListener("connection", (event) => {
        const conn = event.conn;
        const remoteUser = event.user;

        if (state.peerConn) {
          try {
            conn.close("Room is already full.");
          } catch {
            // ignore
          }
          return;
        }

        state.peerConn = conn;
        const hostName = state.puterUser?.username ? `@${state.puterUser.username}` : "Host";
        const guestName = remoteUser?.username ? `@${remoteUser.username}` : "Guest";
        state.onlineNames = { 1: `${hostName} (Red)`, 2: `${guestName} (Blue)` };

        attachPeerHandlers(conn, () => {
          state.onlineConnected = true;
          renderP2PPanel();
          setConnBadge("connected", `P2P · ${guestName}`);
          sendPeer({
            type: "START",
            size: state.size,
            timerSeconds: state.timerSeconds,
            hostName: state.onlineNames[1],
            guestName: state.onlineNames[2],
            firstTurn: 1,
          });
          resetGame({ skipRemoteSync: true });
          toast(`${guestName} connected! You play Red (first).`, "success");
        });
      });
    } catch (err) {
      toast(`Could not create Puter Peer room: ${err?.message || err}`, "error");
      cleanupOnlineSession(true);
    } finally {
      dom.btnP2pHost.disabled = false;
      dom.btnP2pHost.textContent = "Create P2P Room (Host as Red)";
    }
  }

  async function joinRoomByCode(rawCode) {
    const code = rawCode.trim();
    if (!code) {
      toast("Enter an invite code first.", "error");
      return;
    }
    if (!(await ensurePuterSignedIn())) return;
    cleanupOnlineSession(true);

    dom.btnP2pJoin.disabled = true;
    dom.btnP2pJoin.textContent = "Joining…";
    setConnBadge("waiting", "Connecting…");

    try {
      const conn = await window.puter.peer.connect(code);
      state.peerConn = conn;
      state.onlineRole = "guest";
      state.myOnlinePlayer = 2;

      attachPeerHandlers(conn, () => {
        state.onlineConnected = true;
        renderP2PPanel();
        setConnBadge("connected", "P2P · Connected");
        const myName = state.puterUser?.username ? `@${state.puterUser.username}` : "Guest";
        sendPeer({ type: "HELLO", username: myName });
        toast("Connected to host! Starting match…", "success");
      });
    } catch (err) {
      toast(`Failed to join room: ${err?.message || err}`, "error");
      cleanupOnlineSession(true);
    } finally {
      dom.btnP2pJoin.disabled = false;
      dom.btnP2pJoin.textContent = "Join";
    }
  }

  function attachPeerHandlers(conn, onOpen) {
    conn.addEventListener("open", () => {
      onOpen();
    });

    conn.addEventListener("message", (event) => {
      let msg;
      try {
        msg = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      handlePeerMessage(msg);
    });

    conn.addEventListener("error", (err) => {
      toast(`Peer error: ${err?.code || err?.message || "Connection issue"}`, "error");
      setConnBadge("error", "Peer Error");
    });

    conn.addEventListener("close", (event) => {
      const reason = event?.reason ? ` (${event.reason})` : "";
      toast(`Opponent disconnected${reason}.`, "error");
      state.onlineConnected = false;
      state.peerConn = null;
      setConnBadge("error", "Disconnected");
      renderP2PPanel();
      renderAll();
    });
  }

  function handlePeerMessage(msg) {
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case "HELLO": {
        if (state.onlineRole === "host" && msg.username) {
          state.onlineNames[2] = `${msg.username} (Blue)`;
          renderAll();
        }
        break;
      }

      case "START": {
        state.size = Number(msg.size) || 9;
        state.timerSeconds = Number(msg.timerSeconds) || 0;
        syncSegmentedUI(dom.segSize, String(state.size));
        syncSegmentedUI(dom.segTimer, String(state.timerSeconds));
        if (msg.hostName) state.onlineNames[1] = msg.hostName;
        if (msg.guestName) state.onlineNames[2] = msg.guestName;
        setConnBadge("connected", `P2P · ${state.onlineNames[1].replace(" (Red)", "")}`);
        renderP2PPanel();
        resetGame({ skipRemoteSync: true, firstTurn: msg.firstTurn || 1 });
        toast("New online match started!", "info");
        break;
      }

      case "MOVE": {
        const { r, c, player } = msg;
        if (
          typeof r !== "number" ||
          typeof c !== "number" ||
          player !== state.turn ||
          state.winner !== 0
        ) {
          return;
        }
        applyMove(r, c, { fromRemote: true });
        break;
      }

      case "RESIGN": {
        if (state.winner !== 0) return;
        const loser = msg.player === 1 ? 1 : 2;
        const victor = loser === 1 ? 2 : 1;
        finishGame(victor, [], `${getPlayerName(loser)} forfeited & revealed the board.`);
        break;
      }

      case "REMATCH": {
        if (state.onlineRole === "host") {
          sendPeer({
            type: "START",
            size: state.size,
            timerSeconds: state.timerSeconds,
            hostName: state.onlineNames[1],
            guestName: state.onlineNames[2],
            firstTurn: 1,
          });
          resetGame({ skipRemoteSync: true, firstTurn: 1 });
          toast("Opponent requested a rematch — board reset!", "info");
        }
        break;
      }

      case "CHAT": {
        if (msg.text) {
          appendChatMessage(msg.sender || "Opponent", msg.text, false);
        }
        break;
      }
    }
  }

  function appendChatMessage(author, text, isMe) {
    const empty = dom.chatMessages.querySelector(".chat-empty");
    if (empty) empty.remove();
    const row = document.createElement("div");
    row.className = `chat-msg ${isMe ? "me" : "them"}`;
    const authorSpan = document.createElement("span");
    authorSpan.className = "chat-author";
    authorSpan.textContent = `${author}:`;
    const textNode = document.createTextNode(` ${text}`);
    row.appendChild(authorSpan);
    row.appendChild(textNode);
    dom.chatMessages.appendChild(row);
    dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
  }

  function renderP2PPanel() {
    const isOnline = state.mode === "online";
    dom.p2pCard.classList.toggle("hidden", !isOnline);
    if (!isOnline) {
      dom.connBadge.classList.add("hidden");
      return;
    }

    const isWaiting = Boolean(state.peerServer && !state.onlineConnected);
    const isConnected = Boolean(state.onlineConnected);

    dom.p2pLobby.classList.toggle("hidden", isWaiting || isConnected);
    dom.p2pWaiting.classList.toggle("hidden", !isWaiting);
    dom.p2pConnected.classList.toggle("hidden", !isConnected);

    if (isConnected) {
      const oppIdx = state.myOnlinePlayer === 1 ? 2 : 1;
      dom.p2pPeerName.textContent = `Connected to ${state.onlineNames[oppIdx]}`;
      dom.p2pSeatLabel.textContent =
        state.myOnlinePlayer === 1
          ? "You play Red (P1 · First)"
          : "You play Blue (P2 · Second)";
      dom.p2pRolePill.textContent = state.onlineRole === "host" ? "Host · Red" : "Guest · Blue";
    } else if (isWaiting) {
      dom.p2pRolePill.textContent = "Hosting…";
    } else {
      dom.p2pRolePill.textContent = "Puter.js Peer";
    }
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
    if (n === 9) return [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]];
    if (n === 11) return [[2, 2], [2, 8], [5, 5], [8, 2], [8, 8]];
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

    for (const [r, c] of candidates) {
      board[r][c] = ai;
      const win = findWinningLine(board, n, r, c, ai);
      board[r][c] = 0;
      if (win) return [r, c];
    }

    for (const [r, c] of candidates) {
      board[r][c] = opp;
      const win = findWinningLine(board, n, r, c, opp);
      board[r][c] = 0;
      if (win) {
        if (difficulty !== "easy" || Math.random() > 0.12) {
          return [r, c];
        }
      }
    }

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

    const topK = scored.slice(0, Math.min(10, scored.length));
    let bestMove = topK[0];
    let bestVal = -Infinity;

    for (const cand of topK) {
      board[cand.r][cand.c] = ai;
      const aiOwn = scorePointForPlayer(board, n, cand.r, cand.c, ai);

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
  // Turn Timer & Flash Timer
  // =========================================================================
  function clearFlashTimer() {
    if (state.flashTimeoutId) {
      clearTimeout(state.flashTimeoutId);
      state.flashTimeoutId = null;
    }
    state.flashMoveNum = null;
  }

  function triggerStoneFlash(moveNum) {
    clearFlashTimer();
    state.flashMoveNum = moveNum;
    state.flashTimeoutId = setTimeout(() => {
      state.flashTimeoutId = null;
      state.flashMoveNum = null;
      renderBoardStones();
    }, FLASH_DURATION_MS);
  }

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
    if (state.mode === "online" && !state.onlineConnected) {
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
    if (state.mode === "online") {
      return state.onlineNames[p] || (p === 1 ? "Red (Host)" : "Blue (Guest)");
    }
    if (state.mode === "ai") {
      if (p === 1) return "You (Red)";
      if (state.difficulty === "easy") return "Challenger AI (Blue)";
      if (state.difficulty === "medium") return "Strategist AI (Blue)";
      return "The Devil AI (Blue)";
    }
    return p === 1 ? "Player 1 (Red)" : "Player 2 (Blue)";
  }

  function canLocalUserClickBoard() {
    if (state.winner !== 0 || state.aiThinking) return false;
    if (state.mode === "online") {
      return state.onlineConnected && state.turn === state.myOnlinePlayer;
    }
    return true;
  }

  function resetGame(opts = {}) {
    if (state.aiTimeoutId) {
      clearTimeout(state.aiTimeoutId);
      state.aiTimeoutId = null;
    }
    clearTurnTimer();
    clearFlashTimer();

    // If online and host initiated a new match, sync to guest
    if (state.mode === "online" && state.onlineConnected && !opts.skipRemoteSync) {
      if (state.onlineRole === "host") {
        sendPeer({
          type: "START",
          size: state.size,
          timerSeconds: state.timerSeconds,
          hostName: state.onlineNames[1],
          guestName: state.onlineNames[2],
          firstTurn: 1,
        });
      } else {
        sendPeer({ type: "REMATCH" });
        toast("Rematch requested from host…", "info");
        return;
      }
    }

    state.board = createEmptyBoard(state.size);
    state.moves = [];
    state.turn = opts.firstTurn || 1;
    state.winner = 0;
    state.winLine = [];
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

  function applyMove(r, c, opts = {}) {
    if (state.winner !== 0) return;
    if (state.board[r][c] !== 0) return;

    const player = state.turn;
    const moveNum = state.moves.length + 1;
    state.board[r][c] = player;
    state.moves.push({ r, c, player, moveNum });
    playStoneSound(player === 2);

    // Send move to remote peer if online & local move
    if (state.mode === "online" && !opts.fromRemote && state.onlineConnected) {
      sendPeer({ type: "MOVE", r, c, player, moveNum });
    }

    const winLine = findWinningLine(state.board, state.size, r, c, player);
    if (winLine) {
      finishGame(player, winLine, null);
      return;
    }

    if (state.moves.length >= state.size * state.size) {
      finishGame(-1, [], "The board is completely full — a stalemate!");
      return;
    }

    // Briefly flash Red/Blue for the newly placed stone before fading to blind white
    triggerStoneFlash(moveNum);

    state.turn = player === 1 ? 2 : 1;
    renderAll();
    startTurnTimer();

    if (state.mode === "ai" && state.turn === 2 && state.winner === 0) {
      triggerAITurn();
    }
  }

  function handleCellClick(r, c) {
    if (!canLocalUserClickBoard()) return;
    applyMove(r, c, { fromRemote: false });
  }

  function triggerAITurn() {
    state.aiThinking = true;
    renderStatus();

    const delay = state.difficulty === "hard" ? 450 : 360;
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
      applyMove(move[0], move[1], { fromRemote: false });
    }, delay);
  }

  function finishGame(winner, winLine, customReason) {
    clearTurnTimer();
    clearFlashTimer();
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

    const didLocalWin =
      state.mode === "online"
        ? winner === state.myOnlinePlayer
        : winner === 1;

    if (winner === 1) {
      stats.p1Wins++;
      if (state.mode === "ai") {
        stats.streak++;
        stats.pieces += state.protocol === "strict" ? 10 : 5;
      }
      playWinSound(didLocalWin);
    } else if (winner === 2) {
      stats.p2Wins++;
      if (state.mode === "ai") {
        stats.streak = 0;
        stats.pieces = Math.max(0, stats.pieces - 1);
      }
      playWinSound(didLocalWin);
    }
    saveStats();

    if (winner === -1) {
      dom.winnerEyebrow.textContent = "MATCH CONCLUDED";
      dom.winnerTitle.textContent = "Draw Game";
      dom.winnerSub.textContent = customReason || "All intersections filled. True Red & Blue colors are now revealed.";
    } else {
      const winnerName = getPlayerName(winner);
      if (state.mode === "ai") {
        if (winner === 1) {
          const bonus = state.protocol === "strict" ? "+10 Pieces" : "+5 Pieces";
          dom.winnerEyebrow.textContent = `HIDDEN STAGE CLEARED · ${bonus}`;
          dom.winnerTitle.textContent = "Red Victory!";
        } else {
          dom.winnerEyebrow.textContent = "ELIMINATED · -1 PIECE";
          dom.winnerTitle.textContent = `${winnerName} Wins`;
        }
      } else if (state.mode === "online") {
        dom.winnerEyebrow.textContent = didLocalWin ? "ONLINE P2P VICTORY" : "ONLINE P2P DEFEAT";
        dom.winnerTitle.textContent = `${winnerName} Wins!`;
      } else {
        dom.winnerEyebrow.textContent = "FINALE TIEBREAKER DECIDED";
        dom.winnerTitle.textContent = `${winnerName} Wins!`;
      }

      dom.winnerSub.textContent =
        customReason ||
        `${winnerName} connected 5 in a row on Move ${state.moves.length}. All Red & Blue stones are now revealed.`;
    }

    dom.replaySlider.max = String(state.moves.length);
    dom.replaySlider.value = String(state.moves.length);
    dom.replayBar.classList.remove("hidden");
    dom.winnerBanner.classList.remove("hidden");

    renderAll();
  }

  function undoMove() {
    if (state.mode === "online" || state.protocol !== "practice" || state.winner !== 0 || state.aiThinking) return;
    if (state.moves.length === 0) return;

    clearFlashTimer();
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

    let coordsHtml = "";
    for (let i = 0; i < n; i++) {
      const pos = (i * step).toFixed(4);
      coordsHtml += `<span class="coord-col" style="left:${pos}%">${COL_LABELS[i]}</span>`;
      coordsHtml += `<span class="coord-row" style="top:${pos}%">${n - i}</span>`;
    }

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
      handleCellClick(r, c);
    });
  }

  function getDisplayedMoves() {
    if (state.replayIndex !== null) {
      return state.moves.slice(0, state.replayIndex);
    }
    return state.moves;
  }

  function isRevealActive() {
    if (state.winner !== 0) return state.replayReveal;
    if (state.mode === "online") return false;
    return state.peekActive;
  }

  function renderBoardStones() {
    const n = state.size;
    const displayed = getDisplayedMoves();
    const reveal = isRevealActive();
    const lastMove = displayed.length ? displayed[displayed.length - 1] : null;
    const clickable = canLocalUserClickBoard();

    const map = new Map();
    for (const m of displayed) {
      map.set(m.r * n + m.c, m);
    }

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
        if (btn.firstChild) btn.innerHTML = "";
        btn.disabled = !clickable;
      } else {
        btn.disabled = true;
        const classes = ["stone"];
        if (reveal) {
          classes.push(move.player === 1 ? "revealed-p1" : "revealed-p2");
        } else if (state.flashMoveNum === move.moveNum) {
          // Briefly show Red (P1) / Blue (P2) before fading to Blind White
          classes.push(move.player === 1 ? "flash-p1" : "flash-p2");
        } else {
          classes.push("blind");
        }

        if (lastMove && lastMove.r === r && lastMove.c === c) {
          classes.push("last-move");
        }
        if (winSet.has(key)) {
          classes.push("winning");
        }

        // Update stone element in place so CSS transitions smoothly from flash -> blind white
        let stoneEl = btn.querySelector(".stone");
        if (!stoneEl) {
          stoneEl = document.createElement("span");
          btn.appendChild(stoneEl);
        }
        stoneEl.className = classes.join(" ");

        let orderEl = stoneEl.querySelector(".stone-order");
        if (reveal) {
          if (!orderEl) {
            orderEl = document.createElement("span");
            orderEl.className = "stone-order";
            stoneEl.appendChild(orderEl);
          }
          orderEl.textContent = String(move.moveNum);
        } else if (orderEl) {
          orderEl.remove();
        }
      }
    });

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
    dom.blindBadge.textContent = reveal ? "👁 Red / Blue Revealed" : "⚪ Blind White";
    dom.blindBadge.classList.toggle("revealed", reveal);

    dom.turnDot.classList.remove("p1", "p2", "won");

    if (state.mode === "online" && !state.onlineConnected) {
      dom.turnDot.classList.add("p1");
      dom.statusText.textContent = state.peerServer
        ? "Waiting for opponent to join your P2P room…"
        : "Create or join a Puter.js Peer room to play online";
      return;
    }

    if (state.winner !== 0) {
      dom.turnDot.classList.add("won");
      if (state.winner === -1) {
        dom.statusText.textContent = "Draw — All Red & Blue stones revealed";
      } else {
        dom.statusText.textContent = `${getPlayerName(state.winner)} wins!`;
      }
    } else if (state.aiThinking) {
      dom.turnDot.classList.add("p2");
      dom.statusText.textContent = `${getPlayerName(2)} is contemplating…`;
    } else {
      dom.turnDot.classList.add(state.turn === 1 ? "p1" : "p2");
      if (state.mode === "online") {
        dom.statusText.textContent =
          state.turn === state.myOnlinePlayer
            ? `Your Turn (${state.turn === 1 ? "Red" : "Blue"}) — Place a stone`
            : `Waiting for ${getPlayerName(state.turn)}…`;
      } else {
        dom.statusText.textContent = `${getPlayerName(state.turn)}'s Turn — Place a stone`;
      }
    }
  }

  function renderSidebar() {
    const isAI = state.mode === "ai";
    const isOnline = state.mode === "online";

    dom.modePill.textContent = isOnline ? "Online P2P" : isAI ? "1P vs AI" : "2P Local";
    dom.aiDiffGroup.classList.toggle("hidden", !isAI);
    dom.protocolGroup.classList.toggle("hidden", isOnline);

    dom.p1Label.textContent = getPlayerName(1);
    dom.p2Label.textContent = getPlayerName(2);
    dom.legendP1.textContent = isOnline ? "Host / P1 (Red)" : isAI ? "Your Stones (Red)" : "Player 1 (Red)";
    dom.legendP2.textContent = isOnline ? "Guest / P2 (Blue)" : isAI ? "AI Stones (Blue)" : "Player 2 (Blue)";

    dom.p1Wins.textContent = String(stats.p1Wins);
    dom.p2Wins.textContent = String(stats.p2Wins);
    dom.winStreak.textContent = String(stats.streak);
    dom.peeksUsed.textContent = String(state.peeksUsed);

    const p1Count = state.moves.filter((m) => m.player === 1).length;
    const p2Count = state.moves.filter((m) => m.player === 2).length;
    dom.p1Stones.textContent = `${p1Count} stone${p1Count === 1 ? "" : "s"}`;
    dom.p2Stones.textContent = `${p2Count} stone${p2Count === 1 ? "" : "s"}`;

    dom.scoreBox1.classList.toggle("active-p1", state.winner === 0 && state.turn === 1);
    dom.scoreBox2.classList.toggle("active-p2", state.winner === 0 && state.turn === 2);

    const isPractice = !isOnline && state.protocol === "practice";
    dom.btnPeek.classList.toggle("hidden", !isPractice);
    dom.btnUndo.classList.toggle("hidden", !isPractice);

    dom.btnPeek.disabled = state.winner !== 0;
    dom.btnPeek.textContent = state.peekActive ? "🙈 Hide Colors" : "👁 Peek Reality";
    dom.btnPeek.classList.toggle("btn-peek-active", state.peekActive && state.winner === 0);

    dom.btnUndo.disabled = state.winner !== 0 || state.moves.length === 0 || state.aiThinking;
    dom.btnResign.disabled =
      state.winner !== 0 ||
      state.moves.length === 0 ||
      (isOnline && !state.onlineConnected);
    dom.btnNewGame.disabled = isOnline && !state.onlineConnected;
    dom.btnNewGame.textContent = isOnline ? "Rematch" : "New Match";
  }

  function renderMoveLog() {
    const showDetails =
      state.winner !== 0 || (state.mode !== "online" && state.protocol === "practice");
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
  function syncSegmentedUI(container, value) {
    container.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.value === value);
    });
  }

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
    if (state.mode === "online" && val !== "online") {
      cleanupOnlineSession(true);
    }
    state.mode = val;
    renderP2PPanel();
    if (val === "online") {
      setConnBadge("", "P2P Idle");
    }
    resetGame({ skipRemoteSync: true });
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

  dom.btnAuth.addEventListener("click", async () => {
    await ensurePuterSignedIn();
  });

  dom.btnP2pHost.addEventListener("click", startHostingRoom);
  dom.btnP2pJoin.addEventListener("click", () => joinRoomByCode(dom.inputInviteCode.value));
  dom.inputInviteCode.addEventListener("keydown", (e) => {
    if (e.key === "Enter") joinRoomByCode(dom.inputInviteCode.value);
  });

  dom.btnCopyCode.addEventListener("click", async () => {
    if (!state.inviteCode) return;
    try {
      await navigator.clipboard.writeText(state.inviteCode);
      toast("Invite code copied!", "success");
    } catch {
      toast("Select and copy the invite code manually.", "info");
    }
  });

  dom.btnCopyLink.addEventListener("click", async () => {
    if (!state.inviteCode) return;
    const url = `${window.location.origin}${window.location.pathname}?join=${encodeURIComponent(state.inviteCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("Invite link copied!", "success");
    } catch {
      toast(url, "info");
    }
  });

  dom.btnCancelHost.addEventListener("click", () => {
    cleanupOnlineSession(false);
    renderAll();
  });

  dom.btnP2pDisconnect.addEventListener("click", () => {
    cleanupOnlineSession(false);
    renderAll();
  });

  dom.chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = dom.chatInput.value.trim();
    if (!text || !state.onlineConnected) return;
    const sender = state.puterUser?.username ? `@${state.puterUser.username}` : "Me";
    appendChatMessage("You", text, true);
    sendPeer({ type: "CHAT", text, sender });
    dom.chatInput.value = "";
  });

  dom.btnNewGame.addEventListener("click", () => resetGame());
  dom.btnPlayAgain.addEventListener("click", () => resetGame());

  dom.btnInspectBoard.addEventListener("click", () => {
    dom.winnerBanner.classList.add("hidden");
  });

  dom.btnResign.addEventListener("click", () => {
    if (state.winner !== 0 || state.moves.length === 0) return;
    if (state.mode === "online") {
      if (!state.onlineConnected) return;
      const loser = state.myOnlinePlayer;
      const victor = loser === 1 ? 2 : 1;
      sendPeer({ type: "RESIGN", player: loser });
      finishGame(victor, [], `${getPlayerName(loser)} forfeited & revealed the board.`);
      return;
    }
    const victor = state.turn === 1 ? 2 : 1;
    finishGame(victor, [], `${getPlayerName(state.turn)} chose to reveal & forfeit.`);
  });

  dom.btnPeek.addEventListener("click", () => {
    if (state.mode === "online" || state.protocol !== "practice" || state.winner !== 0) return;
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

  // Auto-hide sticky header when scrolling down to maximize board space on mobile
  const siteHeader = document.querySelector(".site-header");
  if (siteHeader) {
    let lastScrollY = window.scrollY;
    let ticking = false;
    window.addEventListener(
      "scroll",
      () => {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(() => {
          const currentY = window.scrollY;
          const delta = currentY - lastScrollY;
          if (currentY <= 16) {
            siteHeader.classList.remove("header-hidden");
          } else if (delta > 6 && currentY > 32) {
            siteHeader.classList.add("header-hidden");
          } else if (delta < -6) {
            siteHeader.classList.remove("header-hidden");
          }
          lastScrollY = currentY;
          ticking = false;
        });
      },
      { passive: true }
    );
  }

  // Initialize & check ?join=INVITE_CODE
  refreshPuterAuth();
  const params = new URLSearchParams(window.location.search);
  const joinCode = params.get("join");
  if (joinCode) {
    state.mode = "online";
    syncSegmentedUI(dom.segMode, "online");
    dom.inputInviteCode.value = joinCode;
    renderP2PPanel();
    setConnBadge("waiting", "Invite Ready");
    toast("Invite code loaded! Click Join to connect via Puter.js Peer.", "info");
  }
  resetGame({ skipRemoteSync: true });
})();
