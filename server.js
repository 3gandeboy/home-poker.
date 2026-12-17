
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public', {
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

const rooms = new Map();
const TURN_TIME_MS = 25000;
const SUITS = ['♠', '♥', '♦', '♣'];
const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const clean = value => String(value || '').trim().slice(0, 20);
const reply = (cb, data) => {
  if (typeof cb === 'function') cb(data);
};

function makeCode() {
  let value;
  do {
    value = crypto.randomBytes(3).toString('hex').toUpperCase();
  } while (rooms.has(value));
  return value;
}

function makeDeck() {
  const cards = SUITS.flatMap(s => VALUES.map(v => ({ s, v })));
  for (let i = cards.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function cardValue(card) {
  return VALUES.indexOf(card.v) + 2;
}

function evaluate(cards) {
  const values = cards.map(cardValue).sort((a, b) => b - a);
  const counts = {};

  values.forEach(v => counts[v] = (counts[v] || 0) + 1);

  const groups = Object.entries(counts)
    .map(([v, n]) => [n, Number(v)])
    .sort((a, b) => b[0] - a[0] || b[1] - a[1]);

  const flushSuit = SUITS.find(s => cards.filter(c => c.s === s).length >= 5);

  const straightHigh = list => {
    const unique = [...new Set(list)].sort((a, b) => b - a);
    if (unique.includes(14)) unique.push(1);
    for (let i = 0; i <= unique.length - 5; i++) {
      if (unique[i] - unique[i + 4] === 4) return unique[i];
    }
    return 0;
  };

  if (flushSuit) {
    const flushValues = cards
      .filter(c => c.s === flushSuit)
      .map(cardValue);

    const straightFlush = straightHigh(flushValues);
    if (straightFlush) return [8, straightFlush];
  }

  if (groups[0][0] === 4)
    return [7, groups[0][1], groups[1][1]];

  if (groups[0][0] === 3 && groups[1]?.[0] >= 2)
    return [6, groups[0][1], groups[1][1]];

  if (flushSuit) {
    return [5, ...cards
      .filter(c => c.s === flushSuit)
      .map(cardValue)
      .sort((a, b) => b - a)
      .slice(0, 5)];
  }

  const straight = straightHigh(values);
  if (straight) return [4, straight];

  if (groups[0][0] === 3)
    return [3, groups[0][1], ...groups.slice(1).map(g => g[1])];

  if (groups[0][0] === 2 && groups[1]?.[0] === 2)
    return [2, groups[0][1], groups[1][1], groups[2][1]];

  if (groups[0][0] === 2)
    return [1, groups[0][1], ...groups.slice(1).map(g => g[1])];

  return [0, ...values.slice(0, 5)];
}

function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] || 0) - (b[i] || 0);
    if (difference) return difference;
  }
  return 0;
}

function snapshot(room, viewerId) {
  const hand = room.hand;

  return {
    code: room.code,
    name: room.name,
    maxPlayers: room.maxPlayers,

    players: [...room.players.values()].map(p => ({
      id: p.id,
      nick: p.nick,
      stack: p.stack,
      connected: p.connected
    })),

    hand: hand ? {
      phase: hand.phase,
      pot: hand.pot,
      board: hand.board,
      currentBet: hand.currentBet,
      minRaise: hand.minRaise || 20,
      turnId: hand.turnId,
      turnDeadline: hand.turnDeadline || null,
      turnTimeLimit: TURN_TIME_MS,
      winners: hand.winners,
      lastAction: hand.lastAction || null,

      players: hand.players.map(p => ({
        id: p.id,
        nick: p.nick,
        stack: p.stack,
        bet: p.bet,
        folded: p.folded,
        allIn: p.allIn,
        cards: hand.phase === 'showdown' || p.id === viewerId
          ? p.cards
          : []
      }))
    } : null
  };
}

function scheduleTurn(room) {
  const hand = room.hand;
  if (!hand || hand.phase === 'showdown' || !hand.turnId) {
    if (hand?.turnTimer) clearTimeout(hand.turnTimer);
    if (hand) {
      hand.turnTimer = null;
      hand.timerTurnId = null;
      hand.turnDeadline = null;
    }
    return;
  }

  if (hand.timerTurnId === hand.turnId && hand.turnTimer) return;

  if (hand.turnTimer) clearTimeout(hand.turnTimer);
  const timedPlayerId = hand.turnId;
  hand.timerTurnId = timedPlayerId;
  hand.turnDeadline = Date.now() + TURN_TIME_MS;
  hand.turnTimer = setTimeout(() => {
    if (room.hand !== hand || hand.phase === 'showdown' || hand.turnId !== timedPlayerId) return;

    const player = hand.players.find(p => p.id === timedPlayerId);
    hand.turnTimer = null;
    hand.timerTurnId = null;
    if (player && !player.folded && !player.allIn) {
      handleAction(room, timedPlayerId, { action: hand.currentBet > player.bet ? 'fold' : 'check' });
      publish(room);
    }
  }, TURN_TIME_MS);
}

function publish(room) {
  scheduleTurn(room);
  for (const player of room.players.values()) {
    if (player.connected) {
      io.to(player.id).emit('room:update', snapshot(room, player.id));
    }
  }
}

function nextPlayer(hand, fromIndex, condition) {
  for (let n = 1; n <= hand.players.length; n++) {
    const index = (fromIndex + n) % hand.players.length;
    const player = hand.players[index];
    if (condition(player)) return player;
  }
  return null;
}

function finish(room) {
  const hand = room.hand;
  const alive = hand.players.filter(p => !p.folded);

  if (alive.length === 1) {
    alive[0].stack += hand.pot;
    hand.winners = [alive[0].id];
  } else {
    const ranked = alive.map(p => ({
      player: p,
      score: evaluate([...p.cards, ...hand.board])
    })).sort((a, b) => compare(b.score, a.score));

    const winners = ranked.filter(x =>
      compare(x.score, ranked[0].score) === 0
    );

    const share = Math.floor(hand.pot / winners.length);
    let remainder = hand.pot - share * winners.length;

    winners.forEach(x => {
      x.player.stack += share;
      if (remainder > 0) {
        x.player.stack++;
        remainder--;
      }
    });

    hand.winners = winners.map(x => x.player.id);
  }

  hand.pot = 0;
  assertChipInvariant(hand);
  hand.phase = 'showdown';
  hand.turnId = null;
  if (hand.turnTimer) clearTimeout(hand.turnTimer);
  hand.turnTimer = null;
  hand.timerTurnId = null;
  hand.turnDeadline = null;
  // Hand players are working copies; persist their final stacks for the next hand.
  for (const hp of hand.players) {
    const roomPlayer = room.players.get(hp.id);
    if (roomPlayer) roomPlayer.stack = hp.stack;
  }
}

function nextStreet(room) {
  const hand = room.hand;

  if (hand.turnTimer) clearTimeout(hand.turnTimer);
  hand.turnTimer = null;
  hand.timerTurnId = null;
  hand.turnDeadline = null;
  hand.players.forEach(p => p.bet = 0);
  hand.currentBet = 0;
  hand.minRaise = 20;
  hand.acted.clear();

  if (hand.phase === 'preflop') {
    hand.board.push(hand.deck.pop(), hand.deck.pop(), hand.deck.pop());
    hand.phase = 'flop';
  } else if (hand.phase === 'flop') {
    hand.board.push(hand.deck.pop());
    hand.phase = 'turn';
  } else if (hand.phase === 'turn') {
    hand.board.push(hand.deck.pop());
    hand.phase = 'river';
  } else {
    finish(room);
    return;
  }

  // If only one player can still act, there can be no further betting: run out the board.
  const playersAbleToAct = hand.players.filter(p => !p.folded && !p.allIn);
  if (playersAbleToAct.length <= 1) {
    while (hand.board.length < 5) hand.board.push(hand.deck.pop());
    finish(room);
    return;
  }

  const dealerIndex = hand.players.findIndex(p => p.id === hand.dealerId);
  const next = nextPlayer(hand, dealerIndex, p => !p.folded && !p.allIn);

  if (!next) {
    while (hand.board.length < 5) hand.board.push(hand.deck.pop());
    finish(room);
    return;
  }

  hand.turnId = next.id;
  hand.timerTurnId = null;
}

function advance(room) {
  const hand = room.hand;
  if (!hand || hand.phase === 'showdown') return;

  const alive = hand.players.filter(p => !p.folded);

  if (alive.length === 1) {
    finish(room);
    return;
  }

  const canAct = hand.players.filter(p => !p.folded && !p.allIn);

  if (!canAct.length) {
    while (hand.board.length < 5) hand.board.push(hand.deck.pop());
    finish(room);
    return;
  }

  const roundComplete = canAct.every(p =>
    hand.acted.has(p.id) && p.bet === hand.currentBet
  );

  if (roundComplete) {
    nextStreet(room);
    return;
  }

  const index = hand.players.findIndex(p => p.id === hand.turnId);
  const next = nextPlayer(hand, index, p => !p.folded && !p.allIn);

  if (next) hand.turnId = next.id;
}

function assertChipInvariant(hand) {
  const total = hand.players.reduce((sum, player) => sum + Number(player.stack || 0), 0) + Number(hand.pot || 0);
  if (Number.isFinite(hand.totalChips) && total !== hand.totalChips) {
    throw new Error('Chip invariant violated: expected ' + hand.totalChips + ', got ' + total);
  }
  return total;
}

function handleAction(room, playerId, data = {}) {
  const hand = room?.hand;
  if (!hand || hand.phase === 'showdown') return { ok: false, error: 'Нет активной раздачи.' };
  if (hand.turnId !== playerId) return { ok: false, error: 'Сейчас ход другого игрока.' };

  const player = hand.players.find(p => p.id === playerId);
  if (!player || player.folded || player.allIn) return { ok: false, error: 'Сейчас нельзя сделать ход.' };

  const need = Math.max(0, hand.currentBet - player.bet);
  const action = String(data.action || '').toLowerCase();
  const beforeBet = player.bet;
  let paid = 0;

  if (action === 'fold') {
    player.folded = true;
  } else if (action === 'check') {
    if (need !== 0) return { ok: false, error: 'Нельзя сделать чек: сначала уравняйте ставку.' };
  } else if (action === 'call') {
    if (need <= 0) return { ok: false, error: 'Нет ставки для колла — используйте чек.' };
    paid = Math.min(need, player.stack);
    player.stack -= paid;
    player.bet += paid;
    hand.pot += paid;
    player.allIn = player.stack === 0;
  } else if (action === 'raise') {
    const target = Number(data.amount);
    const minRaise = Number(hand.minRaise || 20);
    if (!Number.isFinite(target) || target < hand.currentBet + minRaise) {
      return { ok: false, error: 'Рейз должен быть не меньше минимального повышения: ' + minRaise + '.' };
    }
    paid = target - player.bet;
    if (paid <= need || paid > player.stack) {
      return { ok: false, error: 'Недостаточно фишек для указанного рейза.' };
    }
    player.stack -= paid;
    player.bet = target;
    hand.pot += paid;
    hand.minRaise = target - hand.currentBet;
    hand.currentBet = target;
    player.allIn = player.stack === 0;
    hand.acted.clear();
  } else if (action === 'all-in') {
    if (player.stack <= 0) return { ok: false, error: 'Нет фишек для олл-ина.' };
    paid = player.stack;
    player.stack = 0;
    player.bet += paid;
    hand.pot += paid;
    player.allIn = true;
    if (player.bet > hand.currentBet) {
      const increase = player.bet - hand.currentBet;
      hand.currentBet = player.bet;
      if (increase >= Number(hand.minRaise || 20)) {
        hand.minRaise = increase;
        hand.acted.clear();
      }
    }
  } else {
    return { ok: false, error: 'Неизвестное действие.' };
  }

  const paidAmount = player.bet - beforeBet;
  hand.lastAction = {
    id: ++hand.actionSeq,
    playerId: player.id,
    action: player.allIn ? 'all-in' : action,
    amount: paidAmount,
    allIn: player.allIn
  };
  hand.acted.add(player.id);
  advance(room);
  assertChipInvariant(hand);
  return { ok: true };
}

function startHand(room) {
  const players = [...room.players.values()]
    .filter(p => p.connected && p.stack > 0);

  if (players.length < 2) {
    return 'Для раздачи нужны минимум два игрока с фишками.';
  }

  const previous = room.hand;
  let dealerIndex = 0;

  if (previous && previous.dealerId) {
    const oldIndex = players.findIndex(p => p.id === previous.dealerId);
    if (oldIndex >= 0) dealerIndex = (oldIndex + 1) % players.length;
  }

  const dealer = players[dealerIndex];
  const smallBlind = players.length === 2
    ? dealer
    : players[(dealerIndex + 1) % players.length];

  const bigBlind = players.length === 2
    ? players[(dealerIndex + 1) % players.length]
    : players[(dealerIndex + 2) % players.length];

  const deck = makeDeck();

  // Keep the hand array in clockwise order, with the dealer at index 0.
  const clockwisePlayers = players.slice(dealerIndex).concat(players.slice(0, dealerIndex));
  const handPlayers = clockwisePlayers.map(p => ({
    ...p,
    bet: 0,
    folded: false,
    allIn: false,
    cards: [deck.pop(), deck.pop()]
  }));

  const putBlind = (player, amount) => {
    const p = handPlayers.find(x => x.id === player.id);
    const paid = Math.min(amount, p.stack);
    p.stack -= paid;
    p.bet += paid;
    p.allIn = p.stack === 0;
    return paid;
  };

  const pot = putBlind(smallBlind, 10) + putBlind(bigBlind, 20);

  const firstToAct = players.length === 2
    ? handPlayers.find(p => p.id === dealer.id)
    : nextPlayer(
        { players: handPlayers },
        handPlayers.findIndex(p => p.id === bigBlind.id),
        p => !p.allIn
      );

  room.hand = {
    deck,
    players: handPlayers,
    pot,
    totalChips: handPlayers.reduce((sum, p) => sum + p.stack, 0) + pot,
    board: [],
    phase: 'preflop',
    currentBet: 20,
    minRaise: 20,
    dealerId: dealer.id,
    turnId: firstToAct?.id || null,
    acted: new Set(),
    winners: [],
    actionSeq: 0,
    lastAction: null
  };

  if (!firstToAct) advance(room);

  return null;
}

io.on('connection', socket => {

  socket.on('room:create', (data = {}, cb) => {
    const nick = clean(data.nick);

    if (!nick) return reply(cb, { error: 'Укажи ник.' });

    const room = {
      code: makeCode(),
      name: clean(data.name) || 'Домашняя игра',
      maxPlayers: Math.min(9, Math.max(2, Number(data.maxPlayers) || 6)),
      players: new Map(),
      hand: null
    };

    room.players.set(socket.id, {
      id: socket.id,
      nick,
      stack: 1000,
      connected: true
    });

    rooms.set(room.code, room);
    socket.join(room.code);
    socket.data.code = room.code;

    publish(room);
    reply(cb, { code: room.code });
  });

  socket.on('room:join', (data = {}, cb) => {
    const code = String(data.code || '').trim().toUpperCase();
    const nick = clean(data.nick);
    const room = rooms.get(code);

    if (!room) return reply(cb, { error: 'Стол с таким кодом не найден.' });
    if (!nick) return reply(cb, { error: 'Укажи ник.' });
    if (room.players.size >= room.maxPlayers) {
      return reply(cb, { error: 'За столом нет свободных мест.' });
    }
    if (room.hand && room.hand.phase !== 'showdown') {
      return reply(cb, { error: 'Дождись окончания текущей раздачи.' });
    }

    room.players.set(socket.id, {
      id: socket.id,
      nick,
      stack: 1000,
      connected: true
    });

    socket.join(room.code);
    socket.data.code = room.code;

    publish(room);
    reply(cb, { code: room.code });
  });

  socket.on('hand:start', (cb) => {
    const room = rooms.get(socket.data.code);

    if (!room) return reply(cb, { error: 'Сначала войди за стол.' });

    if (room.hand && room.hand.phase !== 'showdown') {
      return reply(cb, { error: 'Текущая раздача ещё не закончена.' });
    }

    const error = startHand(room);

    if (error) return reply(cb, { error });

    publish(room);
    reply(cb, { ok: true });
  });

  socket.on('game:action', (data = {}, cb) => {
    const room = rooms.get(socket.data.code);
    const result = handleAction(room, socket.id, data);
    if (!result.ok) return reply(cb, { error: result.error });
    publish(room);
    reply(cb, { ok: true });
  });

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.code);
    if (!room) return;

    const player = room.players.get(socket.id);
    if (player) player.connected = false;

    if (room.hand && room.hand.phase !== 'showdown') {
      const handPlayer = room.hand.players.find(p => p.id === socket.id);

      if (handPlayer && !handPlayer.folded) {
        handPlayer.folded = true;
        room.hand.lastAction = { id: ++room.hand.actionSeq, playerId: handPlayer.id, action: 'fold', amount: 0 };
        room.hand.acted.add(socket.id);
        advance(room);
      }
    }

    publish(room);

    if ([...room.players.values()].every(p => !p.connected)) {
      setTimeout(() => {
        if ([...room.players.values()].every(p => !p.connected)) {
          rooms.delete(room.code);
        }
      }, 60000);
    }
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log('HOME POKER listening on ' + PORT);
});

