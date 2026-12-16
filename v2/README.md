# HOME POKER — Private Club v2

New development workspace. The production version on `main` remains unchanged.

## Principles
- Server-authoritative Texas Hold'em: cards, turns, bets, and winners are decided on the server.
- Private rooms with invite codes.
- Up to 9 players per table.
- Virtual chips only; no real-money betting or cash-out.

## First milestone
Establish an isolated server health check before adding the poker engine, Socket.IO rooms, and responsive interface.

The current root `package.json` and Render entry point are intentionally unchanged until the v2 implementation is tested.
