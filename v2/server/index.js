const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { Server } = require("socket.io");
const { createTable, addPlayer, startHand, act, disconnectPlayer, publicTableState } = require("./poker/engine");

const PORT = Number(process.env.PORT) || 3000;
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (req.method === "GET" && pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    return res.end(JSON.stringify({ ok: true, app: "HOME POKER", version: "2.0.0" }));
  }
  if (req.method === "GET" && pathname === "/room-background.avif") {
    res.writeHead(200, {
      "content-type": "image/avif",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff"
    });
    return res.end(fs.readFileSync(path.join(__dirname, "../public/room-background.avif")));
  }
  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-frame-options": "DENY",
      "cache-control": "no-store"
    });
    return res.end(fs.readFileSync(path.join(__dirname, "../public/index.html")));
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

const io = new Server(server, { cors: { origin: false }, maxHttpBufferSize: 1e5 });
const rooms = new Map();
const ROOM_IDLE_TTL_MS = 30 * 60 * 1000;

function clearRoomExpiry(room) {
  if (room.expiryTimer) clearTimeout(room.expiryTimer);
  room.expiryTimer = null;
}

function scheduleRoomExpiry(room) {
  clearRoomExpiry(room);
  const hasConnectedHuman = room.table.players.some((player) => !player.isBot && player.connected);
  if (hasConnectedHuman) return;

  room.expiryTimer = setTimeout(() => {
    const current = rooms.get(room.code);
    if (current !== room) return;
    const stillHasHuman = room.table.players.some((player) => !player.isBot && player.connected);
    if (stillHasHuman) return;
    for (const key of ["turnTimer", "botTimer", "nextHandTimer"]) {
      if (room[key]) clearTimeout(room[key]);
      room[key] = null;
    }
    rooms.delete(room.code);
  }, ROOM_IDLE_TTL_MS);
}

function makeRoomCode() {
  let code;
  do {
    code = crypto.randomBytes(3).toString("hex").toUpperCase();
  } while (rooms.has(code));
  return code;
}

function sendState(room) {
  for (const player of room.table.players) {
    const client = io.sockets.sockets.get(player.id);
    if (client) client.emit("tableState", { ...publicTableState(room.table, player.id), isHost: player.id === room.hostId });
  }
  scheduleNextHand(room);
  scheduleTurnTimeout(room);
}

function scheduleTurnTimeout(room) {
  if (room.turnTimer) { clearTimeout(room.turnTimer); room.turnTimer = null; }
  const hand = room.table.hand;
  if (!hand || hand.status !== "playing" || !hand.currentPlayerId || !hand.turnDeadlineAt) return;
  const expectedHand = hand;
  const expectedPlayerId = hand.currentPlayerId;
  const expectedDeadline = hand.turnDeadlineAt;
  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    const current = room.table.hand;
    if (current !== expectedHand || current.status !== "playing" || current.currentPlayerId !== expectedPlayerId || current.turnDeadlineAt !== expectedDeadline) return;
    try {
      const player = room.table.players.find(p => p.id === expectedPlayerId);
      if (!player) return;
      const toCall = Math.max(0, current.currentBet - player.streetContribution);
      act(room.table, expectedPlayerId, toCall === 0 ? "check" : "fold");
      sendState(room);
      runBotTurn(room);
    } catch (error) { console.error("Turn timeout action failed:", error.message); }
  }, Math.max(0, expectedDeadline - Date.now()));
}

function scheduleNextHand(room) {
  const hand = room.table.hand;
  if (!hand || hand.status !== "complete" || room.nextHandTimer) return;
  const completedHandNumber = hand.number;
  room.nextHandTimer = setTimeout(() => {
    room.nextHandTimer = null;
    const current = room.table.hand;
    const funded = room.table.players.filter(p => p.connected && p.stack > 0);
    if (!current || current.status !== "complete" || current.number !== completedHandNumber || funded.length < 2) return;
    try {
      startHand(room.table);
      sendState(room);
      runBotTurn(room);
    } catch (error) {
      console.error("Automatic next hand failed:", error.message);
    }
  }, 5500);
}

function runBotTurn(room) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  const hand = room.table.hand;
  if (!hand || hand.status !== "playing") return;
  const bot = room.table.players.find((p) => p.id === hand.currentPlayerId && p.isBot);
  if (!bot) return;
  const expectedHand = hand;
  room.botTimer = setTimeout(() => {
    const currentHand = room.table.hand;
    if (currentHand !== expectedHand || currentHand.status !== "playing" || currentHand.currentPlayerId !== bot.id) return;
    try {
      const toCall = Math.max(0, currentHand.currentBet - bot.streetContribution);
      const cards = bot.holeCards || [];
      let strength = 0;
      if (currentHand.board.length >= 3 && cards.length === 2) {
        const { evaluateBest } = require("./poker/evaluator");
        strength = evaluateBest([...cards, ...currentHand.board]).category / 8;
      } else if (cards.length === 2) {
        const [a, b] = cards;
        const high = Math.max(a.rank, b.rank), low = Math.min(a.rank, b.rank);
        strength = (high - 2) / 12 * 0.48 + (low - 2) / 12 * 0.22;
        if (a.rank === b.rank) strength += 0.28;
        if (a.suit === b.suit) strength += 0.08;
        if (high - low <= 2) strength += 0.05;
      }
      const style = bot.botStyle || "balanced";
      const threshold = style === "tight" ? 0.48 : style === "loose" ? 0.25 : 0.36;
      const pressure = toCall / Math.max(1, bot.stack + toCall);
      let action = toCall > 0 ? "call" : "check";
      if (toCall > 0 && ((strength < threshold && pressure > 0.12) || pressure > 0.42)) action = "fold";
      else if (strength > (style === "aggressive" ? 0.48 : 0.72) && bot.stack > toCall + currentHand.minRaise) {
        const target = currentHand.currentBet + currentHand.minRaise;
        if (target > currentHand.currentBet && target - bot.streetContribution <= bot.stack) {
          action = currentHand.currentBet > 0 ? "raise" : "bet";
          act(room.table, bot.id, action, target);
          sendState(room); runBotTurn(room); return;
        }
      }
      act(room.table, bot.id, action);
      sendState(room);
      runBotTurn(room);
    } catch (error) { console.error("Bot action failed:", error.message); }
  }, 650 + Math.floor(Math.random() * 650));
}

function sendError(socket, message) {
  socket.emit("actionError", { message });
}

io.on("connection", (socket) => {
  socket.emit("connected", { ok: true, message: "Connected to HOME POKER" });

  socket.on("createRoom", (payload = {}) => {
    try {
      if (socket.data.roomCode) throw new Error("You are already seated at a table");
      const code = makeRoomCode();
      const name = typeof payload.playerName === "string" ? payload.playerName.trim() : "";
      if (!name) throw new Error("Enter your nickname");
      if (name.length > 24) throw new Error("Nickname must be 24 characters or fewer");
      const smallBlind = payload.smallBlind === undefined ? 10 : payload.smallBlind;
      const bigBlind = payload.bigBlind === undefined ? 20 : payload.bigBlind;
      const maxPlayers = payload.maxPlayers === undefined ? 9 : payload.maxPlayers;
      const table = createTable({
        id: code,
        name: typeof payload.tableName === "string" ? payload.tableName.trim().slice(0, 40) : "Private table",
        smallBlind,
        bigBlind,
        maxPlayers
      });
      const player = addPlayer(table, { id: socket.id, name, stack: 1000 });
      player.resumeToken = crypto.randomBytes(32).toString("hex");
      const room = { code, hostId: socket.id, table, turnTimer: null, botTimer: null, nextHandTimer: null, expiryTimer: null };
      rooms.set(code, room);
      socket.data.roomCode = code;
      socket.join(code);
      socket.emit("roomCreated", { code, resumeToken: player.resumeToken });
      sendState(room);
    } catch (error) {
      sendError(socket, error.message);
    }
  });

  socket.on("resumeRoom", (payload = {}) => {
    try {
      if (socket.data.roomCode) throw new Error("You are already seated at a table");
      const code = typeof payload.code === "string" ? payload.code.trim().toUpperCase() : "";
      const room = rooms.get(code);
      if (!room) throw new Error("Стол больше не существует. Создай новый стол или войди по коду.");
      const token = typeof payload.resumeToken === "string" ? payload.resumeToken : "";
      if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("Сессия устарела. Войди за стол по коду приглашения.");
      const player = room.table.players.find((candidate) => !candidate.connected && candidate.resumeToken === token);
      if (!player) throw new Error("Не удалось восстановить место. Возможно, оно уже занято или сессия истекла.");
      const oldId = player.id;
      player.id = socket.id;
      player.connected = true;
      player.resumeToken = crypto.randomBytes(32).toString("hex");
      clearRoomExpiry(room);
      if (room.hostId === oldId || !room.hostId) room.hostId = socket.id;
      if (room.table.hand) {
        const hand = room.table.hand;
        if (hand.currentPlayerId === oldId) hand.currentPlayerId = socket.id;
        for (const key of ["smallBlindPlayerId","bigBlindPlayerId","dealerPlayerId"]) if (hand[key] === oldId) hand[key] = socket.id;
        if (Array.isArray(hand.acted)) hand.acted = hand.acted.map(id => id === oldId ? socket.id : id);
        if (Array.isArray(hand.actionHistory)) hand.actionHistory.forEach(a => { if (a.playerId === oldId) a.playerId = socket.id; });
        if (hand.lastAction && hand.lastAction.playerId === oldId) hand.lastAction.playerId = socket.id;
        if (Array.isArray(hand.winners)) hand.winners.forEach(winner => { if (winner.playerId === oldId) winner.playerId = socket.id; });
      }
      socket.data.roomCode = code;
      socket.join(code);
      socket.emit("roomResumed", { code, isHost: room.hostId === socket.id, resumeToken: player.resumeToken });
      sendState(room);
    } catch (error) { sendError(socket, error.message); }
  });

  socket.on("joinRoom", (payload = {}) => {
    try {
      if (socket.data.roomCode) throw new Error("You are already seated at a table");
      const code = typeof payload.code === "string" ? payload.code.trim().toUpperCase() : "";
      const room = rooms.get(code);
      if (!room) throw new Error("Table not found. Check the code.");
      if (room.table.hand && room.table.hand.status === "playing") throw new Error("A game is already in progress");
      const name = typeof payload.playerName === "string" ? payload.playerName.trim() : "";
      if (!name) throw new Error("Enter your nickname");
      if (name.length > 24) throw new Error("Nickname must be 24 characters or fewer");
      const player = addPlayer(room.table, { id: socket.id, name, stack: 1000 });
      player.resumeToken = crypto.randomBytes(32).toString("hex");
      clearRoomExpiry(room);
      if (!room.hostId || !io.sockets.sockets.has(room.hostId)) room.hostId = socket.id;
      socket.data.roomCode = code;
      socket.join(code);
      socket.emit("roomJoined", { code, resumeToken: player.resumeToken });
      sendState(room);
    } catch (error) {
      sendError(socket, error.message);
    }
  });

  socket.on("addBot", (payload = {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room) throw new Error("Сначала создай стол");
      if (room.hostId !== socket.id) throw new Error("Добавлять ботов может только создатель стола");
      if (room.table.hand && room.table.hand.status === "playing") throw new Error("Добавить ботов можно между раздачами");
      const count = Math.max(1, Math.min(8, Number.isInteger(payload.count) ? payload.count : 1));
      const names = ["Алекс", "Макс", "Дэн", "Марк", "Лео", "Ник", "Сэм", "Илья"];
      for (let i = 0; i < count; i += 1) {
        if (room.table.players.length >= room.table.maxPlayers) break;
        const id = "bot-" + room.code + "-" + crypto.randomBytes(4).toString("hex");
        const name = names.find((n) => !room.table.players.some((p) => p.name === n)) || ("Бот " + room.table.players.length);
        const player = addPlayer(room.table, { id, name, stack: 1000 });
        player.isBot = true;
        player.botStyle = ["balanced", "tight", "loose", "aggressive"][room.table.players.length % 4];
      }
      sendState(room);
    } catch (error) { sendError(socket, error.message); }
  });

  socket.on("startHand", () => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room) throw new Error("You are not seated at a table");
      if (room.hostId !== socket.id) throw new Error("Only the table host can start a hand");
      if (room.nextHandTimer) { clearTimeout(room.nextHandTimer); room.nextHandTimer = null; }
      startHand(room.table);
      sendState(room);
      runBotTurn(room);
    } catch (error) {
      sendError(socket, error.message);
    }
  });

  socket.on("playerAction", (payload = {}) => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room) throw new Error("You are not seated at a table");
      act(room.table, socket.id, payload.action, payload.amount);
      sendState(room);
      runBotTurn(room);
    } catch (error) {
      sendError(socket, error.message);
    }
  });

  socket.on("disconnect", () => {
    const code = socket.data.roomCode;
    const room = rooms.get(code);
    if (!room) return;
    const player = room.table.players.find((p) => p.id === socket.id);
    if (player) disconnectPlayer(room.table, socket.id);
    if (room.hostId === socket.id) {
      const nextHost = room.table.players.find((p) => p.connected);
      room.hostId = nextHost ? nextHost.id : null;
    }
    // Keep an idle room available briefly for mobile reconnects, then clean it up.
    sendState(room);
    runBotTurn(room);
    scheduleRoomExpiry(room);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`HOME POKER v2 listening on port ${PORT}`);
});
