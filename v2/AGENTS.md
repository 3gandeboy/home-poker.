# HOME POKER v2 — Engineering Rules

These instructions apply to every change under `v2/`.

## Product invariants
- This is a private Texas Hold'em app with virtual chips only. Do not add cash wagering, deposits, withdrawals, or real-money flows.
- The server is authoritative. Never calculate or accept authoritative cards, winners, stacks, pots, turn ownership, or legal actions from the browser.
- A player may receive their own hole cards only. Never expose another player's hole cards before showdown.
- Preserve the existing real-time protocol unless a task explicitly includes a versioned migration. Current client/server events are listed in `docs/ARCHITECTURE.md`.
- Preserve game rules and current UI behavior when a task is scoped to styling. Preserve the visual baseline when a task is scoped to game logic.
- Do not reintroduce large rectangular/card-like boxes around player avatars/seats. Do not make unrelated visual changes.

## Required workflow
1. Read the relevant source, tests, architecture notes, and recent diffs before editing.
2. State the affected layer: poker engine, realtime/application server, browser UI, or deployment.
3. Decompose work into small changes with explicit acceptance criteria.
4. Add or update tests before/with behavior changes. Do not rely on screenshots as proof of game correctness.
5. Run `npm test` from `v2/` after every engine/server change. Run the documented browser smoke checks for UI/protocol changes.
6. Review the diff for unrelated edits, event-name/payload drift, card privacy leaks, and mobile regressions.
7. Report exactly what changed, tests actually run, and anything not verified. Never claim a test or deployment succeeded unless its result was observed.

## Architecture rules
- Keep poker rules deterministic and independent of Socket.IO and DOM code.
- Keep transport concerns (socket IDs, rooms, timers, bot scheduling) out of the poker rules engine where practical.
- Treat socket event names and payload shapes as public interfaces.
- Validate all client-supplied values on the server. Client-side disabled buttons are not authorization.
- Use integer chip amounts and preserve chip conservation across calls, raises, folds, all-ins, side pots, and showdown.
- Timer callbacks must verify that the hand, player, and deadline are still current before acting.
- Reconnect must restore the same seat without duplicating a player or changing their stack/cards.
- Avoid adding dependencies unless the benefit is clear and the package/runtime compatibility is checked.

## Deployment safety
- Render production service `home-poker-v2` deploys automatically from branch `home-poker-v2` with root directory `v2/`.
- Never commit exploratory or unverified work directly to `home-poker-v2`. Work on a feature branch and merge only after review and verification.
- Do not change Render settings, environment variables, or production deployment as part of a code task unless explicitly requested.
