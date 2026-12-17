const test = require("node:test");
const assert = require("node:assert/strict");
const { createTable, addPlayer, startHand, act, disconnectPlayer } = require("./engine");

test("creates a private table and deals a hand to seated players", () => {
  const table = createTable({ id: "room1", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "Artem", stack: 500 });
  addPlayer(table, { id: "b", name: "Vlad", stack: 500 });
  const state = startHand(table);
  assert.equal(state.hand.status, "playing");
  assert.equal(state.players.length, 2);
  assert.equal(table.players.every((p) => p.holeCards.length === 2), true);
  assert.equal(state.hand.pot, 15);
});

test("rejects an action from the player who is not on turn", () => {
  const table = createTable({ id: "room2" });
  addPlayer(table, { id: "a", name: "A" });
  addPlayer(table, { id: "b", name: "B" });
  startHand(table);
  const wrongPlayer = table.hand.currentPlayerId === "a" ? "b" : "a";
  assert.throws(() => act(table, wrongPlayer, "fold"), /not your turn/);
});

test("fold awards the pot to the last remaining player", () => {
  const table = createTable({ id: "room3", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 100 });
  addPlayer(table, { id: "b", name: "B", stack: 100 });
  startHand(table);
  const actor = table.hand.currentPlayerId;
  const other = table.players.find((p) => p.id !== actor);
  const before = other.stack;
  act(table, actor, "fold");
  assert.equal(table.hand.status, "complete");
  assert.equal(other.stack, before + 15);
});

test("allows a short all-in call that does not cover the big blind", () => {
  const table = createTable({ id: "room4", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "Short stack", stack: 10 });
  addPlayer(table, { id: "b", name: "Big blind", stack: 100 });
  startHand(table);
  assert.equal(table.hand.currentPlayerId, "a");
  act(table, "a", "all_in");
  const short = table.players.find((p) => p.id === "a");
  assert.equal(short.stack, 0);
  assert.equal(short.allIn, true);
  assert.equal(short.streetContribution, 10);
});

test("disconnected players are excluded from the next hand", () => {
  const table = createTable({ id: "room5", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 100 });
  addPlayer(table, { id: "b", name: "B", stack: 100 });
  addPlayer(table, { id: "c", name: "C", stack: 100 });
  startHand(table);
  disconnectPlayer(table, "c");
  assert.equal(table.players.find((p) => p.id === "c").folded, true);
  table.hand.status = "complete";
  const next = startHand(table);
  assert.equal(next.players.length, 3);
  assert.equal(next.players.find((p) => p.id === "c").holeCards, undefined);
  assert.equal(table.players.find((p) => p.id === "c").folded, true);
  assert.equal(table.hand.currentPlayerId === "c", false);
});

test("dealer button rotates to the next funded connected seat", () => {
  const table = createTable({ id: "room6", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 200 });
  addPlayer(table, { id: "b", name: "B", stack: 200 });
  addPlayer(table, { id: "c", name: "C", stack: 200 });
  const first = startHand(table);
  const firstDealer = first.hand.dealerPlayerId;
  act(table, table.hand.currentPlayerId, "fold");
  act(table, table.hand.currentPlayerId, "fold");
  assert.equal(table.hand.status, "complete");
  const second = startHand(table);
  assert.notEqual(second.hand.dealerPlayerId, firstDealer);
  assert.equal(second.hand.dealerPlayerId, "b");
});

test("preflop betting advances to the flop after all live players act and match", () => {
  const table = createTable({ id: "room7", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 200 });
  addPlayer(table, { id: "b", name: "B", stack: 200 });
  addPlayer(table, { id: "c", name: "C", stack: 200 });
  startHand(table);
  for (let i = 0; i < 3 && table.hand.street === "preflop"; i += 1) {
    const actor = table.hand.currentPlayerId;
    const player = table.players.find((p) => p.id === actor);
    const action = player.streetContribution < table.hand.currentBet ? "call" : "check";
    act(table, actor, action);
  }
  assert.equal(table.hand.street, "flop");
  assert.equal(table.hand.board.length, 3);
  assert.ok(table.hand.currentPlayerId);
});

test("a disconnected player is not dealt into a new hand", () => {
  const table = createTable({ id: "room8", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 200 });
  addPlayer(table, { id: "b", name: "B", stack: 200 });
  addPlayer(table, { id: "c", name: "C", stack: 200 });
  startHand(table);
  disconnectPlayer(table, "c");
  const cPlayer = table.players.find((p) => p.id === "c");
  assert.equal(cPlayer.connected, false);
  assert.deepEqual(cPlayer.holeCards, []);
  // End the hand and start another one: the disconnected seat stays out.
  table.hand.status = "complete";
  startHand(table);
  assert.deepEqual(cPlayer.holeCards, []);
  assert.equal(table.hand.currentPlayerId === "c", false);
});
