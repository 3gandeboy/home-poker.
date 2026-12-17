const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");
const net = require("node:net");
const { io } = require("socket.io-client");

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function freePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function startServer(t) {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(__dirname, "index.js")], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "ignore", "pipe"]
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
  t.after(() => {
    if (!child.killed) child.kill("SIGTERM");
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Server exited early: ${stderr}`);
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) {
        const body = await response.json();
        if (body.ok && body.app === "HOME POKER") ready = true;
        break;
      }
    } catch {}
    await delay(50);
  }
  assert.equal(ready, true, `Server did not become ready: ${stderr}`);
  return baseUrl;
}

async function connectClient(url, t) {
  const socket = io(url, { autoConnect: false, reconnection: false, timeout: 3000 });
  t.after(() => socket.disconnect());
  await new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
    socket.connect();
  });
  return socket;
}

function waitFor(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const onEvent = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

test("HTTP health endpoint and realtime table flow protect private cards", async (t) => {
  const url = await startServer(t);
  const host = await connectClient(url, t);
  const guest = await connectClient(url, t);

  const createdPromise = waitFor(host, "roomCreated");
  const hostCreatedStatePromise = waitFor(host, "tableState");
  host.emit("createRoom", {
    playerName: "Host",
    tableName: "Integration table",
    smallBlind: 5,
    bigBlind: 10,
    maxPlayers: 9
  });
  const [created] = await Promise.all([createdPromise, hostCreatedStatePromise]);
  assert.match(created.resumeToken, /^[a-f0-9]{64}$/);

  const joinedPromise = waitFor(guest, "roomJoined");
  const guestJoinedStatePromise = waitFor(guest, "tableState");
  const hostUpdatedStatePromise = waitFor(host, "tableState");
  guest.emit("joinRoom", { playerName: "Guest", code: created.code });
  const [joined] = await Promise.all([joinedPromise, guestJoinedStatePromise, hostUpdatedStatePromise]);
  assert.equal(joined.code, created.code);

  const hostErrorPromise = waitFor(guest, "actionError");
  guest.emit("addBot", { count: 1 });
  assert.match((await hostErrorPromise).message, /создател|host/i);

  const hostHandStatePromise = waitFor(host, "tableState");
  const guestHandStatePromise = waitFor(guest, "tableState");
  host.emit("startHand");
  const [hostState, guestState] = await Promise.all([hostHandStatePromise, guestHandStatePromise]);
  assert.equal(hostState.hand.status, "playing");
  assert.equal(hostState.players.find((player) => player.id === host.id).holeCards.length, 2);
  assert.equal(hostState.players.find((player) => player.id === guest.id).holeCards, undefined);
  assert.equal(guestState.players.find((player) => player.id === guest.id).holeCards.length, 2);
  assert.equal(guestState.players.find((player) => player.id === host.id).holeCards, undefined);
});

test("reconnect restores a seat using a one-time resume token", async (t) => {
  const url = await startServer(t);
  const original = await connectClient(url, t);
  const createdPromise = waitFor(original, "roomCreated");
  const statePromise = waitFor(original, "tableState");
  original.emit("createRoom", { playerName: "Reconnect", smallBlind: 5, bigBlind: 10 });
  const [created] = await Promise.all([createdPromise, statePromise]);
  original.disconnect();
  await delay(150);

  const resumedSocket = await connectClient(url, t);
  const resumedPromise = waitFor(resumedSocket, "roomResumed");
  const resumedStatePromise = waitFor(resumedSocket, "tableState");
  resumedSocket.emit("resumeRoom", { code: created.code, resumeToken: created.resumeToken });
  const [resumed] = await Promise.all([resumedPromise, resumedStatePromise]);
  assert.equal(resumed.code, created.code);
  assert.equal(resumed.isHost, true);
  assert.match(resumed.resumeToken, /^[a-f0-9]{64}$/);
  assert.notEqual(resumed.resumeToken, created.resumeToken);
});
