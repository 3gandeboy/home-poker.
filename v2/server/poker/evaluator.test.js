const test = require("node:test");
const assert = require("node:assert/strict");
const { createDeck, shuffleDeck, dealCards } = require("./cards");
const { evaluateFive, evaluateBest, compareScores } = require("./evaluator");

const c = (rank, suit = "spades") => ({ rank, suit });

test("deck contains 52 unique cards and shuffle preserves all cards", () => {
  const deck = createDeck();
  assert.equal(deck.length, 52);
  assert.equal(new Set(deck.map((x) => `${x.rank}:${x.suit}`)).size, 52);
  assert.equal(shuffleDeck(deck).length, 52);
});

test("deal removes exactly the requested number of cards", () => {
  const dealt = dealCards(createDeck(), 2);
  assert.equal(dealt.cards.length, 2);
  assert.equal(dealt.remaining.length, 50);
});

test("recognizes a wheel straight with five high", () => {
  const hand = evaluateFive([c(14, "spades"), c(2, "hearts"), c(3, "clubs"), c(4, "diamonds"), c(5, "spades")]);
  assert.equal(hand.name, "straight");
  assert.deepEqual(hand.score, [4, 5]);
});

test("recognizes a king-high straight flush", () => {
  const hand = evaluateFive([c(9), c(10), c(11), c(12), c(13)]);
  assert.equal(hand.name, "straight_flush");
  assert.deepEqual(hand.score, [8, 13]);
});

test("full house beats a flush", () => {
  const fullHouse = evaluateFive([c(9), c(9, "hearts"), c(9, "clubs"), c(4), c(4, "hearts")]);
  const flush = evaluateFive([c(2, "hearts"), c(5, "hearts"), c(8, "hearts"), c(11, "hearts"), c(13, "hearts")]);
  assert.equal(fullHouse.name, "full_house");
  assert.equal(compareScores(fullHouse, flush), 1);
});

test("pair kickers decide otherwise equal hands", () => {
  const aceKicker = evaluateFive([c(10), c(10, "hearts"), c(14), c(8), c(3)]);
  const kingKicker = evaluateFive([c(10), c(10, "clubs"), c(13), c(8, "clubs"), c(3, "hearts")]);
  assert.equal(compareScores(aceKicker, kingKicker), 1);
});

test("best hand is selected from seven cards", () => {
  const hand = evaluateBest([c(14), c(13), c(12), c(11), c(10, "hearts"), c(2, "hearts"), c(3, "clubs")]);
  assert.equal(hand.name, "straight");
  assert.deepEqual(hand.score, [4, 14]);
});

test("duplicate cards are rejected", () => {
  assert.throws(() => evaluateBest([c(2), c(2), c(3), c(4), c(5)]), /Duplicate/);
});
