const CATEGORY_NAMES = [
  "high_card", "one_pair", "two_pair", "three_of_a_kind", "straight",
  "flush", "full_house", "four_of_a_kind", "straight_flush"
];

function combinations(items, size) {
  const result = [];
  function visit(start, chosen) {
    if (chosen.length === size) {
      result.push(chosen);
      return;
    }
    for (let i = start; i <= items.length - (size - chosen.length); i += 1) {
      visit(i + 1, [...chosen, items[i]]);
    }
  }
  visit(0, []);
  return result;
}

function straightHigh(ranks) {
  const unique = [...new Set(ranks)].sort((a, b) => b - a);
  if (unique.includes(14)) unique.push(1);
  let run = 1;
  for (let i = 0; i < unique.length - 1; i += 1) {
    if (unique[i] - 1 === unique[i + 1]) {
      run += 1;
      if (run >= 5) return unique[i - 3];
    } else {
      run = 1;
    }
  }
  return 0;
}

function evaluateFive(cards) {
  if (!Array.isArray(cards) || cards.length !== 5) throw new TypeError("Exactly five cards are required");
  for (const card of cards) {
    if (!card || !Number.isInteger(card.rank) || card.rank < 2 || card.rank > 14 ||
        !["spades", "hearts", "diamonds", "clubs"].includes(card.suit)) {
      throw new TypeError("Invalid card");
    }
  }

  const counts = new Map();
  for (const card of cards) counts.set(card.rank, (counts.get(card.rank) || 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const ranks = cards.map((card) => card.rank).sort((a, b) => b - a);
  const flush = cards.every((card) => card.suit === cards[0].suit);
  const straight = straightHigh(ranks);

  let score;
  if (flush && straight) score = [8, straight];
  else if (groups[0][1] === 4) score = [7, groups[0][0], groups[1][0]];
  else if (groups[0][1] === 3 && groups[1][1] === 2) score = [6, groups[0][0], groups[1][0]];
  else if (flush) score = [5, ...ranks];
  else if (straight) score = [4, straight];
  else if (groups[0][1] === 3) {
    score = [3, groups[0][0], ...groups.slice(1).map((group) => group[0]).sort((a, b) => b - a)];
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    const pairs = groups.filter((group) => group[1] === 2).map((group) => group[0]).sort((a, b) => b - a);
    score = [2, pairs[0], pairs[1], groups.find((group) => group[1] === 1)[0]];
  } else if (groups[0][1] === 2) {
    score = [1, groups[0][0], ...groups.filter((group) => group[1] === 1).map((group) => group[0]).sort((a, b) => b - a)];
  } else score = [0, ...ranks];

  return { category: score[0], name: CATEGORY_NAMES[score[0]], score };
}

function compareScores(a, b) {
  const left = Array.isArray(a) ? a : a.score;
  const right = Array.isArray(b) ? b : b.score;
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const difference = (left[i] || 0) - (right[i] || 0);
    if (difference !== 0) return Math.sign(difference);
  }
  return 0;
}

function evaluateBest(cards) {
  if (!Array.isArray(cards) || cards.length < 5 || cards.length > 7) {
    throw new RangeError("Provide five, six, or seven cards");
  }
  const unique = new Set(cards.map((card) => `${card.rank}:${card.suit}`));
  if (unique.size !== cards.length) throw new TypeError("Duplicate cards are not allowed");

  let best = null;
  for (const hand of combinations(cards, 5)) {
    const evaluated = evaluateFive(hand);
    if (!best || compareScores(evaluated, best) > 0) {
      best = { ...evaluated, cards: hand.map((card) => ({ ...card })) };
    }
  }
  return best;
}

module.exports = { CATEGORY_NAMES, evaluateFive, evaluateBest, compareScores };
