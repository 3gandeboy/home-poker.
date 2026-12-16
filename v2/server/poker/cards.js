const crypto = require("node:crypto");

const SUITS = ["spades", "hearts", "diamonds", "clubs"];
const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

function createDeck() {
  return SUITS.flatMap((suit) => RANKS.map((rank) => ({ rank, suit })));
}

function shuffleDeck(deck = createDeck()) {
  const shuffled = deck.map((card) => ({ ...card }));
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

function dealCards(deck, count) {
  if (!Array.isArray(deck) || !Number.isInteger(count) || count < 0 || count > deck.length) {
    throw new RangeError("Invalid deck or card count");
  }
  return {
    cards: deck.slice(0, count).map((card) => ({ ...card })),
    remaining: deck.slice(count).map((card) => ({ ...card }))
  };
}

module.exports = { SUITS, RANKS, createDeck, shuffleDeck, dealCards };
