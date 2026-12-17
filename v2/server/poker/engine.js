const { createDeck, shuffleDeck } = require("./cards");
const { evaluateBest, compareScores } = require("./evaluator");

const MAX_PLAYERS = 9;
const ACTIONS = new Set(["fold", "check", "call", "bet", "raise", "all_in"]);

function createTable({ id, name = "Private table", smallBlind = 10, bigBlind = 20, maxPlayers = 9 } = {}) {
  if (!id) throw new TypeError("Table id is required");
  if (!Number.isSafeInteger(smallBlind) || !Number.isSafeInteger(bigBlind) ||
      smallBlind < 1 || bigBlind <= smallBlind) throw new RangeError("Invalid blinds");
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > MAX_PLAYERS) {
    throw new RangeError("A table must have 2 to 9 seats");
  }
  return {
    id, name, smallBlind, bigBlind, maxPlayers,
    players: [], dealerSeat: -1, handNumber: 0, hand: null
  };
}

function addPlayer(table, { id, name, stack = 1000 }) {
  if (table.hand && table.hand.status === "playing") throw new Error("Hand is in progress");
  if (!id || !name || table.players.some((p) => p.id === id)) throw new Error("Invalid or duplicate player");
  if (!Number.isSafeInteger(stack) || stack < 0) throw new RangeError("Invalid chip stack");
  if (table.players.length >= table.maxPlayers) throw new Error("Table is full");
  const seat = Array.from({ length: table.maxPlayers }, (_, i) => i)
    .find((i) => !table.players.some((p) => p.seat === i));
  const player = { id, name: String(name).slice(0, 24), seat, stack, connected: true };
  table.players.push(player);
  table.players.sort((a, b) => a.seat - b.seat);
  return player;
}

function nextSeatPlayer(players, afterSeat, predicate = () => true) {
  for (let step = 1; step <= MAX_PLAYERS; step += 1) {
    const seat = (afterSeat + step) % MAX_PLAYERS;
    const player = players.find((p) => p.seat === seat && predicate(p));
    if (player) return player;
  }
  return null;
}

function postChips(player, amount) {
  const paid = Math.min(player.stack, amount);
  player.stack -= paid;
  player.streetContribution += paid;
  player.handContribution += paid;
  return paid;
}

function startHand(table) {
  if (table.hand && table.hand.status === "playing") throw new Error("A hand is already running");
  const ready = table.players.filter((p) => p.stack > 0 && p.connected);
  if (ready.length < 2) throw new Error("At least two funded players are required");
  table.handNumber += 1;
  for (const p of table.players) {
    p.folded = !p.connected;
    p.allIn = false;
    p.holeCards = [];
    p.streetContribution = 0;
    p.handContribution = 0;
  }
  const dealer = nextSeatPlayer(ready, table.dealerSeat);
  table.dealerSeat = dealer.seat;
  const smallBlindPlayer = ready.length === 2 ? dealer : nextSeatPlayer(ready, dealer.seat);
  const bigBlindPlayer = nextSeatPlayer(ready, smallBlindPlayer.seat);
  const deck = shuffleDeck(createDeck());
  for (let round = 0; round < 2; round += 1) {
    for (let step = 1; step <= MAX_PLAYERS; step += 1) {
      const player = nextSeatPlayer(ready, (dealer.seat - 1 + step - 1 + MAX_PLAYERS) % MAX_PLAYERS);
      if (player && player.holeCards.length === round) {
        player.holeCards.push(deck.pop());
      }
    }
  }
  const smallBlindPaid = postChips(smallBlindPlayer, table.smallBlind);
  const bigBlindPaid = postChips(bigBlindPlayer, table.bigBlind);
  smallBlindPlayer.allIn = smallBlindPlayer.stack === 0;
  bigBlindPlayer.allIn = bigBlindPlayer.stack === 0;
  const hand = {
    number: table.handNumber,
    status: "playing",
    street: "preflop",
    board: [],
    deck,
    pot: smallBlindPaid + bigBlindPaid,
    currentBet: Math.max(smallBlindPlayer.streetContribution, bigBlindPlayer.streetContribution),
    minRaise: table.bigBlind,
    smallBlindPlayerId: smallBlindPlayer.id,
    bigBlindPlayerId: bigBlindPlayer.id,
    dealerPlayerId: dealer.id,
    currentPlayerId: null,
    acted: [],
    lastAction: null,
    actionHistory: [],
    winners: [],
    showdown: false
  };
  table.hand = hand;
  const firstActor = ready.length === 2 ? dealer : nextSeatPlayer(ready, bigBlindPlayer.seat, canAct);
  hand.currentPlayerId = firstActor ? firstActor.id : null;
  if (!firstActor) progressHand(table);
  hand.turnDeadlineAt = hand.status === "playing" && hand.currentPlayerId ? Date.now() + 25000 : null;
  return publicTableState(table);
}

function canAct(player) {
  return !player.folded && !player.allIn && player.stack > 0;
}

function getPlayer(table, id) {
  const player = table.players.find((p) => p.id === id);
  if (!player) throw new Error("Player not found");
  return player;
}

function activePlayers(table) {
  return table.players.filter((p) => !p.folded);
}

function nextActor(table, afterSeat) {
  return nextSeatPlayer(table.players, afterSeat, canAct);
}

function roundComplete(table) {
  const hand = table.hand;
  return table.players
    .filter((p) => !p.folded && !p.allIn && p.stack > 0)
    .every((p) => hand.acted.includes(p.id) && p.streetContribution === hand.currentBet);
}

function runoutBoard(table) {
  const hand = table.hand;
  while (hand.board.length < 5) hand.board.push(hand.deck.pop());
  return showdown(table);
}

function progressHand(table) {
  const hand = table.hand;
  if (activePlayers(table).length === 1) return finishByFold(table);

  const actionable = activePlayers(table).filter(canAct);
  if (actionable.length === 0) return runoutBoard(table);

  if (roundComplete(table)) {
    const streets = ["preflop", "flop", "turn", "river"];
    const index = streets.indexOf(hand.street);
    if (index === 3) return showdown(table);

    hand.street = streets[index + 1];
    if (hand.street === "flop") hand.board.push(hand.deck.pop(), hand.deck.pop(), hand.deck.pop());
    else hand.board.push(hand.deck.pop());
    for (const player of table.players) player.streetContribution = 0;
    hand.currentBet = 0;
    hand.acted = [];

    // When only one player can still act, no opponent can call a new wager.
    // Automatically run the remaining board instead of offering meaningless bets.
    if (activePlayers(table).filter(canAct).length <= 1) return runoutBoard(table);

    const first = nextActor(table, table.dealerSeat);
    if (!first) return runoutBoard(table);
    hand.currentPlayerId = first.id;
    return;
  }

  const current = getPlayer(table, hand.currentPlayerId);
  const next = nextActor(table, current.seat);
  if (!next) return runoutBoard(table);
  hand.currentPlayerId = next.id;
}

function act(table, playerId, action, amount = 0) {
  const hand = table.hand;
  if (!hand || hand.status !== "playing") throw new Error("No active hand");
  if (!ACTIONS.has(action)) throw new Error("Unknown action");
  if (hand.currentPlayerId !== playerId) throw new Error("It is not your turn");

  const player = getPlayer(table, playerId);
  if (!canAct(player)) throw new Error("Player cannot act");
  const toCall = Math.max(0, hand.currentBet - player.streetContribution);
  const canBeCalled = activePlayers(table).some((other) => other.id !== player.id && canAct(other));
  let paid = 0;

  if (action === "fold") {
    player.folded = true;
  } else if (action === "check") {
    if (toCall !== 0) throw new Error("Cannot check while facing a bet");
  } else if (action === "call") {
    if (toCall === 0) throw new Error("Nothing to call; use check");
    paid = postChips(player, toCall);
    if (player.stack === 0) player.allIn = true;
  } else if (action === "bet" || action === "raise" || action === "all_in") {
    const target = action === "all_in" ? player.streetContribution + player.stack : amount;
    if (!Number.isSafeInteger(target) || target <= player.streetContribution) throw new Error("Invalid bet amount");
    if (action !== "all_in" && target <= hand.currentBet) throw new Error("Bet must exceed the current bet");
    if (action === "bet" && hand.currentBet !== 0) throw new Error("A bet is not available; use raise");
    if (action === "raise" && hand.currentBet === 0) throw new Error("Use bet when no bet exists");

    const due = target - player.streetContribution;
    if (due > player.stack) throw new Error("Bet exceeds stack");
    const increase = target - hand.currentBet;
    const isShortAllInCall = action === "all_in" && target <= hand.currentBet;

    if (!isShortAllInCall && hand.acted.includes(player.id)) {
      throw new Error("Betting has not been reopened for this player");
    }
    if (!canBeCalled && !isShortAllInCall) {
      throw new Error("No opponent can call this wager");
    }
    if (!isShortAllInCall && action !== "all_in" && increase < hand.minRaise) {
      throw new Error("Raise is below the minimum");
    }
    if (action === "all_in" && !isShortAllInCall && increase < hand.minRaise && due !== player.stack) {
      throw new Error("A short raise is only allowed when going all-in");
    }

    paid = postChips(player, due);
    if (player.stack === 0) player.allIn = true;
    if (!isShortAllInCall && player.streetContribution > hand.currentBet) {
      const actualIncrease = player.streetContribution - hand.currentBet;
      if (actualIncrease >= hand.minRaise) {
        hand.minRaise = actualIncrease;
        hand.acted = [];
      }
      hand.currentBet = player.streetContribution;
    }
  }

  hand.pot += paid;
  hand.acted.push(player.id);
  hand.lastAction = { playerId, action, amount: paid };
  hand.actionHistory.push({ playerId, action, amount: paid, street: hand.street });
  progressHand(table);
  hand.turnDeadlineAt = hand.status === "playing" && hand.currentPlayerId ? Date.now() + 25000 : null;
  return publicTableState(table);
}

function finishByFold(table) {
  const winner = activePlayers(table)[0];
  winner.stack += table.hand.pot;
  table.hand.winners = [{ playerId: winner.id, amount: table.hand.pot, handName: "uncontested" }];
  table.hand.pot = 0;
  table.hand.status = "complete";
  table.hand.currentPlayerId = null;
}

function showdown(table) {
  const hand = table.hand;
  if (hand.status !== "playing") return;
  hand.showdown = true;

  const contenders = activePlayers(table);
  const levels = [...new Set(table.players.map((player) => player.handContribution).filter((amount) => amount > 0))]
    .sort((a, b) => a - b);
  let previous = 0;
  const winnings = new Map();

  for (const level of levels) {
    const contributors = table.players.filter((player) => player.handContribution >= level);
    const layerAmount = (level - previous) * contributors.length;
    previous = level;
    if (!layerAmount) continue;

    const eligible = contenders.filter((player) => player.handContribution >= level);
    if (!eligible.length) {
      // If every player eligible for this layer folded, return that layer
      // to its contributors rather than silently destroying chips.
      const ordered = contributors.slice().sort((a, b) => a.seat - b.seat);
      const share = Math.floor(layerAmount / ordered.length);
      let remainder = layerAmount - share * ordered.length;
      for (const contributor of ordered) {
        const extra = remainder > 0 ? 1 : 0;
        remainder -= extra;
        contributor.stack += share + extra;
      }
      continue;
    }

    const ranked = eligible.map((player) => ({
      player,
      hand: evaluateBest([...player.holeCards, ...hand.board])
    })).sort((a, b) => compareScores(b.hand, a.hand));

    const winners = ranked.filter((entry) => compareScores(entry.hand, ranked[0].hand) === 0);
    const share = Math.floor(layerAmount / winners.length);
    let remainder = layerAmount - share * winners.length;
    const clockwise = winners.slice().sort((a, b) => {
      const da = (a.player.seat - table.dealerSeat + MAX_PLAYERS) % MAX_PLAYERS || MAX_PLAYERS;
      const db = (b.player.seat - table.dealerSeat + MAX_PLAYERS) % MAX_PLAYERS || MAX_PLAYERS;
      return da - db;
    });

    for (const entry of clockwise) {
      const extra = remainder > 0 ? 1 : 0;
      remainder -= extra;
      winnings.set(entry.player.id, (winnings.get(entry.player.id) || 0) + share + extra);
    }
  }

  for (const [id, amount] of winnings) getPlayer(table, id).stack += amount;
  hand.winners = [...winnings.entries()].map(([playerId, amount]) => ({
    playerId,
    amount,
    handName: evaluateBest([...getPlayer(table, playerId).holeCards, ...hand.board]).name
  }));
  hand.pot = 0;
  hand.status = "complete";
  hand.currentPlayerId = null;
}


function disconnectPlayer(table, playerId) {
  const player = getPlayer(table, playerId);
  player.connected = false;

  if (table.hand && table.hand.status === "playing" && !player.folded && !player.allIn && player.stack > 0) {
    player.folded = true;
    const hand = table.hand;
    if (activePlayers(table).length === 1) {
      finishByFold(table);
    } else if (hand.currentPlayerId === playerId) {
      progressHand(table);
    } else if (roundComplete(table)) {
      // A non-acting player may have been the last player preventing the
      // betting round from closing. Advance only when the round is complete.
      progressHand(table);
    }
    hand.turnDeadlineAt = hand.status === "playing" && hand.currentPlayerId ? Date.now() + 25000 : null;
  }
  return publicTableState(table);
}

function publicTableState(table, viewerId = null) {
  const hand = table.hand;
  return {
    id: table.id,
    name: table.name,
    blinds: { small: table.smallBlind, big: table.bigBlind },
    maxPlayers: table.maxPlayers,
    players: table.players.map((p) => ({
      id: p.id, name: p.name, seat: p.seat, stack: p.stack, isBot: Boolean(p.isBot),
      folded: Boolean(p.folded), allIn: Boolean(p.allIn),
      streetContribution: p.streetContribution || 0,
      holeCards: p.id === viewerId || (hand && hand.showdown && !p.folded) ? p.holeCards : undefined
    })),
    hand: hand ? {
      number: hand.number, status: hand.status, street: hand.street,
      board: hand.board, pot: hand.pot, currentBet: hand.currentBet, minRaise: hand.minRaise,
      currentPlayerId: hand.currentPlayerId, dealerPlayerId: hand.dealerPlayerId,
      turnDeadlineAt: hand.turnDeadlineAt || null,
      winners: hand.winners, showdown: Boolean(hand.showdown), lastAction: hand.lastAction,
      actionHistory: hand.actionHistory || []
    } : null
  };
}

module.exports = { createTable, addPlayer, startHand, act, disconnectPlayer, publicTableState };
