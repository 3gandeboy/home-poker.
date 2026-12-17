const test = require("node:test");
const assert = require("node:assert/strict");
const { createTable, addPlayer, startHand, act, disconnectPlayer, publicTableState } = require("./engine");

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
  assert.equal(table.hand.showdown, false);
  const stateForWinner = publicTableState(table, other.id);
  assert.equal(stateForWinner.players.find((player) => player.id === actor).holeCards, undefined);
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
  // A player who disconnects mid-hand keeps the cards already dealt to that hand.
  assert.equal(cPlayer.holeCards.length, 2);
  // After the hand ends, the disconnected seat is not dealt into the next hand.
  table.hand.status = "complete";
  startHand(table);
  assert.deepEqual(cPlayer.holeCards, []);
  assert.equal(table.hand.currentPlayerId === "c", false);
});


// A lone player with chips must not be allowed to build an uncallable side pot
// after every opponent has become all-in.
test("runs out the board when only one player can still act and conserves chips", () => {
  const table = createTable({ id: "side-pot", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 5 });
  addPlayer(table, { id: "b", name: "B", stack: 10 });
  addPlayer(table, { id: "c", name: "C", stack: 20 });
  const totalBefore = table.players.reduce((sum, player) => sum + player.stack, 0);

  startHand(table);
  assert.equal(table.hand.currentPlayerId, "a");
  act(table, "a", "all_in");
  assert.equal(table.hand.currentPlayerId, "b");
  act(table, "b", "call");
  assert.equal(table.hand.currentPlayerId, "c");

  assert.throws(() => act(table, "c", "raise", 20), /No opponent can call/);
  act(table, "c", "check");

  assert.equal(table.hand.status, "complete");
  assert.equal(table.hand.board.length, 5);
  assert.equal(table.hand.pot, 0);
  assert.equal(table.players.reduce((sum, player) => sum + player.stack, 0), totalBefore);
  assert.equal(table.players.find((player) => player.id === "c").stack >= 10, true);
});

// Disconnecting a player who is not currently acting must not steal the turn,
// but it must close the round if that fold makes all remaining bets matched.
test("non-current disconnect preserves the actor and advances a completed round", () => {
  const table = createTable({ id: "disconnect-non-current", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 100 });
  addPlayer(table, { id: "b", name: "B", stack: 100 });
  addPlayer(table, { id: "c", name: "C", stack: 100 });

  startHand(table);
  assert.equal(table.hand.currentPlayerId, "a");
  disconnectPlayer(table, "c");
  assert.equal(table.hand.currentPlayerId, "a");

  act(table, "a", "call");
  act(table, "b", "call");
  assert.equal(table.hand.street, "flop");
  assert.equal(table.hand.board.length, 3);
});

// A viewer receives only their own private cards; public room broadcasts must
// never serialize opponents' hole cards.
test("public table state does not expose another player's hole cards", () => {
  const { publicTableState } = require("./engine");
  const table = createTable({ id: "private-cards" });
  addPlayer(table, { id: "a", name: "A", stack: 100 });
  addPlayer(table, { id: "b", name: "B", stack: 100 });
  startHand(table);

  const stateForA = publicTableState(table, "a");
  const a = stateForA.players.find((player) => player.id === "a");
  const b = stateForA.players.find((player) => player.id === "b");
  assert.equal(a.holeCards.length, 2);
  assert.equal(b.holeCards, undefined);
  assert.equal(JSON.stringify(stateForA).includes(JSON.stringify(table.players.find((player) => player.id === "b").holeCards)), false);
  assert.equal(stateForA.hand.showdown, false);
});


test("side pots are awarded only to eligible players and odd chips go clockwise", () => {
  const table = createTable({ id: "odd-side-pot", smallBlind: 2, bigBlind: 3 });
  addPlayer(table, { id: "a", name: "A", stack: 100 });
  addPlayer(table, { id: "b", name: "B", stack: 100 });
  addPlayer(table, { id: "c", name: "C", stack: 100 });
  startHand(table);

  // A shared royal flush makes the two remaining players tie in both pots.
  table.hand.street = "river";
  table.hand.board = [10, 11, 12, 13, 14].map((rank) => ({ rank, suit: "spades" }));
  table.players.find((player) => player.id === "a").holeCards = [
    { rank: 2, suit: "clubs" }, { rank: 3, suit: "clubs" }
  ];
  table.players.find((player) => player.id === "b").holeCards = [
    { rank: 4, suit: "clubs" }, { rank: 5, suit: "clubs" }
  ];
  table.players.find((player) => player.id === "c").holeCards = [
    { rank: 6, suit: "clubs" }, { rank: 7, suit: "clubs" }
  ];

  act(table, "a", "raise", 6);
  act(table, "b", "call");
  act(table, "c", "fold");

  assert.equal(table.hand.status, "complete");
  assert.equal(table.hand.showdown, true);
  assert.equal(table.hand.pot, 0);
  const stateForA = publicTableState(table, "a");
  assert.deepEqual(stateForA.players.find((player) => player.id === "b").holeCards,
    table.players.find((player) => player.id === "b").holeCards);
  assert.equal(stateForA.players.find((player) => player.id === "c").holeCards, undefined);
  const awards = Object.fromEntries(table.hand.winners.map((winner) => [winner.playerId, winner.amount]));
  assert.equal(awards.b, 8);
  assert.equal(awards.a, 7);
  assert.equal(awards.c, undefined);
  assert.equal(table.players.reduce((sum, player) => sum + player.stack, 0), 300);
});


test("a disconnected all-in player remains eligible to win the pot", () => {
  const table = createTable({ id: "disconnected-all-in", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 5 });
  addPlayer(table, { id: "b", name: "B", stack: 10 });
  addPlayer(table, { id: "c", name: "C", stack: 20 });
  startHand(table);

  table.hand.street = "river";
  table.hand.board = [10, 11, 12, 13, 14].map((rank) => ({ rank, suit: "spades" }));
  table.players.find((player) => player.id === "a").holeCards = [
    { rank: 2, suit: "clubs" }, { rank: 3, suit: "clubs" }
  ];
  table.players.find((player) => player.id === "b").holeCards = [
    { rank: 4, suit: "clubs" }, { rank: 5, suit: "clubs" }
  ];
  table.players.find((player) => player.id === "c").holeCards = [
    { rank: 6, suit: "clubs" }, { rank: 7, suit: "clubs" }
  ];

  act(table, "a", "all_in");
  act(table, "b", "call");
  disconnectPlayer(table, "a");
  assert.equal(table.players.find((player) => player.id === "a").folded, false);
  act(table, "c", "check");

  assert.equal(table.hand.status, "complete");
  const award = table.hand.winners.find((winner) => winner.playerId === "a");
  assert.equal(award.amount, 5);
  assert.equal(table.players.reduce((sum, player) => sum + player.stack, 0), 35);
});


test("a short all-in raise does not reopen betting for players who already acted", () => {
  const table = createTable({ id: "short-raise", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 100 });
  addPlayer(table, { id: "b", name: "B", stack: 100 });
  addPlayer(table, { id: "c", name: "C", stack: 35 });
  table.dealerSeat = 1;
  startHand(table);

  act(table, "c", "call");
  act(table, "a", "call");
  act(table, "b", "check");
  assert.equal(table.hand.street, "flop");
  assert.equal(table.hand.currentPlayerId, "a");

  act(table, "a", "bet", 20);
  act(table, "b", "call");
  act(table, "c", "all_in");
  assert.equal(table.hand.currentPlayerId, "a");
  assert.throws(() => act(table, "a", "raise", 45), /not been reopened/);

  act(table, "a", "call");
  act(table, "b", "call");
  assert.equal(table.hand.street, "turn");
});


test("a full raise reopens betting for players who acted earlier", () => {
  const table = createTable({ id: "full-raise-reopens", smallBlind: 5, bigBlind: 10 });
  addPlayer(table, { id: "a", name: "A", stack: 100 });
  addPlayer(table, { id: "b", name: "B", stack: 100 });
  addPlayer(table, { id: "c", name: "C", stack: 70 });
  table.dealerSeat = 1;
  startHand(table);

  act(table, "c", "call");
  act(table, "a", "call");
  act(table, "b", "check");
  act(table, "a", "bet", 20);
  act(table, "b", "call");
  act(table, "c", "raise", 40);

  assert.equal(table.hand.currentPlayerId, "a");
  act(table, "a", "raise", 60);
  assert.equal(table.hand.currentBet, 60);
  assert.equal(table.hand.currentPlayerId, "b");
});
