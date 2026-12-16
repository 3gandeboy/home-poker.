const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { Server } = require("socket.io");
const { createTable, addPlayer, startHand, act, disconnectPlayer, publicTableState } = require("./poker/engine");

const PORT = Number(process.env.PORT) || 3000;
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, "http://localhost").pathname;
  if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(fs.readFileSync(path.join(__dirname, "../public/index.html")));
  }
  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ok: true, app: "HOME POKER", version: "2.0.0" }));
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

const io = new Server(server, { cors: { origin: true } });
const rooms = new Map();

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
}

function runBotTurn(room) {
  const hand = room.table.hand;
  if (!hand || hand.status !== "playing") return;
  const bot = room.table.players.find((p) => p.id === hand.currentPlayerId && p.isBot);
  if (!bot) return;
  if (room.botTimer) clearTimeout(room.botTimer);
  room.botTimer = setTimeout(() => {
    const currentHand = room.table.hand;
    if (!currentHand || currentHand.status !== "playing" || currentHand.currentPlayerId !== bot.id) return;
    try {
      const toCall = Math.max(0, currentHand.currentBet - bot.streetContribution);
      let action = toCall > 0 ? "call" : "check";
      if (toCall > 0 && toCall > Math.max(40, Math.floor(bot.stack * 0.65)) && Math.random() < 0.18) action = "fold";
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
      const table = createTable({
        id: code,
        name: typeof payload.tableName === "string" ? payload.tableName.slice(0, 40) : "Private table",
        smallBlind: Number.isSafeInteger(payload.smallBlind) ? payload.smallBlind : 10,
        bigBlind: Number.isSafeInteger(payload.bigBlind) ? payload.bigBlind : 20,
        maxPlayers: Number.isInteger(payload.maxPlayers) ? payload.maxPlayers : 9
      });
      const name = typeof payload.playerName === "string" ? payload.playerName.trim() : "";
      if (!name) throw new Error("Enter your nickname");
      addPlayer(table, { id: socket.id, name, stack: 1000 });
      const room = { code, hostId: socket.id, table };
      rooms.set(code, room);
      socket.data.roomCode = code;
      socket.join(code);
      socket.emit("roomCreated", { code });
      sendState(room);
    } catch (error) {
      sendError(socket, error.message);
    }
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
      addPlayer(room.table, { id: socket.id, name, stack: 1000 });
      if (!room.hostId || !io.sockets.sockets.has(room.hostId)) room.hostId = socket.id;
      socket.data.roomCode = code;
      socket.join(code);
      socket.emit("roomJoined", { code });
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
      }
      sendState(room);
    } catch (error) { sendError(socket, error.message); }
  });

  socket.on("startHand", () => {
    try {
      const room = rooms.get(socket.data.roomCode);
      if (!room) throw new Error("You are not seated at a table");
      if (room.hostId !== socket.id) throw new Error("Only the table host can start a hand");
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
    // Keep an empty room alive: a mobile browser may disconnect briefly
    // when its owner switches apps to share the invite code.
    sendState(room);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`HOME POKER v2 listening on port ${PORT}`);
});
