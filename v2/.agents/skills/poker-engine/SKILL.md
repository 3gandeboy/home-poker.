---
name: poker-engine
description: Use when changing Texas Hold'em rules, cards, hand evaluation, betting, blinds, all-ins, side pots, or settlement.
---

# Poker Engine Specialist

## Read first
- `server/poker/engine.js`
- `server/poker/evaluator.js`
- `server/poker/cards.js`
- Existing `*.test.js` files
- `docs/ARCHITECTURE.md`

## Rules
- Keep the engine independent of Socket.IO, HTTP, DOM, and browser state.
- The server is authoritative for the deck, hole cards, board, legal actions, turn, stacks, pot, winners, and settlement.
- Use integer chip amounts only.
- Preserve table/hand contribution accounting. Side pots must be derived from contribution levels and awarded only to eligible non-folded players.
- Handle split pots and odd chips deterministically.
- A short all-in raise must not incorrectly reopen betting; a full raise must update the minimum raise and reopening state correctly.
- Do not let a lone non-all-in player bet against opponents who are all-in.
- Do not mutate state until an action has passed all validation.
- Never expose private cards through public state projection.
- Preserve existing exported function signatures unless the change explicitly includes all callers and tests.

## Required verification
- Add deterministic tests for each changed rule.
- Assert chip conservation before/after actions and at settlement.
- Cover heads-up and multi-player cases, folds, all-ins, side pots, ties, odd chips, and disconnects.
- Run `npm test` from `v2/`.
- Review the public state projection for private-card leaks.
