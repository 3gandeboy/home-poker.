# HOME POKER v2 — Architecture

**Audit date:** 2026-12-17  
**Scope:** GitHub branch `home-poker-v2`, Render root directory `v2/`.

## Product boundary
Private Texas Hold'em tables, up to 9 seats, invite-code access, human players and local server-controlled bots, virtual chips only. The server owns the game state. The browser renders the state and submits player intentions.

## Runtime and deployment
- Node.js (package requires Node >=20).
- `socket.io` is the only declared runtime dependency.
- Start command: `node server/index.js`.
- Render service: `home-poker-v2`; production branch: `home-poker-v2`; root directory: `v2/`; build: `npm install`; start: `npm start`.
- Render auto-deploys commits to the configured production branch. Use feature branches for development.
- No database or external state store is currently configured in this application.

## Source map
| Path | Responsibility |
|---|---|
| `package.json` | Runtime version, start and test scripts |
| `server/index.js` | HTTP endpoints, Socket.IO transport, room registry, host rules, bots, turn timeout, automatic next hand, reconnect handling |
| `server/poker/cards.js` | Deck creation, cryptographic shuffle, card dealing |
| `server/poker/evaluator.js` | Five-card scoring, best-five-of-seven selection, score comparison |
| `server/poker/engine.js` | Table/seat state, hand lifecycle, blinds, legal actions, street progression, side-pot settlement, disconnect folding, client-safe state projection |
| `server/poker/*.test.js` | Node built-in test runner tests |
| `public/index.html` | Single-page browser UI, CSS, rendering, controls, sounds, timers, local session restoration |

## Request and state flow
1. Browser connects to Socket.IO.
2. Browser emits a command (create/join/resume, add bot, start hand, or player action).
3. `server/index.js` validates room/host context and calls the poker engine.
4. The engine mutates the authoritative table/hand state and returns a public state projection.
5. The transport sends a per-player `tableState` payload. Before showdown, the projection includes only that viewer's hole cards; at showdown, it also includes every non-folded contender's cards.
6. The browser renders the payload and emits the next user intention.

## Current Socket.IO contract

### Client → server
- `createRoom`: `{ playerName, tableName, smallBlind, bigBlind, maxPlayers }`
- `joinRoom`: `{ playerName, code }`
- `resumeRoom`: `{ code, playerName }`
- `addBot`: `{ count }`
- `startHand`: no payload
- `playerAction`: `{ action, amount? }`, with engine actions `fold`, `check`, `call`, `bet`, `raise`, `all_in`

### Server → client
- `connected`
- `roomCreated`: `{ code }`
- `roomJoined`: `{ code }`
- `roomResumed`: `{ code, isHost }`
- `tableState`: viewer-specific public table state, plus `isHost`
- `actionError`: `{ message }`

Treat these names and payloads as compatibility contracts. Update client, server, tests, and this document together if a protocol change is approved.

## Current strengths
- Poker rules are separated from the socket server.
- Card shuffling uses Node's cryptographic random integer source.
- Best-hand evaluation considers all five-card combinations from five to seven cards.
- The engine models player seats, stacks, street/hand contributions, all-in/folded state, action history, and side-pot layers.
- At a real showdown, every non-folded contender's hole cards are revealed to all viewers; folded players' cards remain private. A pot won by folds does not trigger a showdown reveal.
- A disconnected player who is already all-in remains eligible at showdown; disconnected players who can still act are folded.
- Short all-in raises do not reopen action for players who have already acted; a full raise resets the acted set.
- Reconnect uses a server-generated 256-bit bearer token per seat. The token is stored in browser localStorage and rotated after a successful resume; nicknames are display names, not reconnect credentials.
- Abandoned rooms are removed 30 minutes after the last connected human disconnects.
- Bot and turn callbacks are scoped to the exact hand object so stale callbacks cannot act on a later hand.
- The browser includes a private-club UI, player action controls, card/stack rendering, sound effects, timers, bots, and localStorage session restoration.
- Node's built-in test runner covers the engine and Socket.IO integration; GitHub Actions runs tests and syntax checks on pull requests.

## Known risks and gaps to verify
These are audit findings or open verification items, not claims that every scenario is currently broken.

1. **Ephemeral rooms:** room state lives in a process-local `Map`. A process restart, redeploy, or instance replacement loses active tables and stacks. Product decision required: are tables intentionally ephemeral, or must they survive restarts?
2. **Reconnect identity:** `resumeRoom` locates a disconnected player by room code and nickname. Duplicate nicknames can be ambiguous, and the browser's localStorage value is not an authenticated identity.
3. **Engine coverage:** current tests cover basic dealing, turn ownership, folds, a short all-in call, dealer rotation, a preflop-to-flop transition, disconnect exclusion, and several evaluator cases. Side-pot layers, split pots, odd chips, multi-way all-ins, short raises/reopening, and chip conservation need dedicated tests.
4. **Disconnect progression:** verify that a disconnect by a player who is not currently acting cannot leave a completed betting round waiting indefinitely.
5. **All-in runout:** verify that no additional wager is accepted when only one non-all-in player remains and all opponents are all-in.
6. **Bot lifecycle:** verify bot turns and timers cannot act on a stale hand or after a human action/room transition.
7. **HTTP serving:** the server currently serves the main HTML and `/health`; verify response behavior, caching, and health-check semantics.
8. **Operational state:** there is no persistence, room expiry policy, metrics, or structured application logging documented yet.
9. **UI maintainability:** the browser application is concentrated in one large HTML file. Split it only in a controlled UI task with visual and interaction regression checks.

## Invariants to preserve
- One physical card exists at most once in a deck/hand/board.
- Each player has at most two hole cards in Hold'em.
- Only the current player can act.
- Folded players cannot win a pot.
- A player cannot contribute more chips than their stack.
- All chip movements are integer-valued.
- At settlement, every pot layer is awarded exactly once; total chips are conserved.
- A viewer never receives opponents' private hole cards before showdown.
- A stale timer cannot act on a later turn or later hand.
