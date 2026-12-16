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
