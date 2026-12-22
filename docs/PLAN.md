# End-to-End Plan

## Goal

A complete, polished online game for private groups: create a room, invite friends, play a full match with every rule in [RULES.md](RULES.md), survive disconnections, and finish with a results screen. No mocked features and no placeholder screens in a completed phase.

**Fidelity target:** the same mechanics, turn flow, board geometry and tabletop feel as the original. **Not copied:** name, logos, artwork, card illustrations and rulebook text.

## Scope

| Included | Excluded for now |
|---|---|
| Complete base game, 3-4 players | Other expansions and scenarios |
| 5-6 players, after the base game is stable | Computer opponents |
| Private rooms by invitation, text chat | Public matchmaking, rankings, payments |
| Reconnection, match history, replay | Native mobile apps |
| Desktop, tablet and phone browsers | Voice chat |

## Architecture

```text
apps/web            React UI; renders views and animates events
apps/server         Fastify + Socket.IO; rooms, sessions, timers, persistence
packages/game-core  Game contract, seeded random generator, shared types
packages/protocol   Zod schemas for every client and server message
packages/game-hex   Pure rules engine
```

Dependencies point inward: `web` and `server` depend on packages; `game-hex` depends only on `game-core`.

### Game Contract

```ts
interface GameDefinition<State, Action, Event, View, VisibleEvent, Options> {
  setup(players: PlayerId[], options: Options, seed: string): State;
  apply(state: State, action: Action, actor: PlayerId | "system"): Result<{ state: State; events: Event[] }>;
  viewFor(state: State, viewer: PlayerId): View;
  eventFor(event: Event, viewer: PlayerId): VisibleEvent | null;
  legalActions(state: State, player: PlayerId): Action[];
}
```

`eventFor` is as important as `viewFor`: an unfiltered steal event would leak hidden cards. `legalActions` covers enumerable actions such as placements; trades and discards are validated by `apply`.

### Engine

- The board is a graph with stable hex, edge and vertex IDs. Pixel coordinates belong to the UI.
- An explicit state machine covers: starting roll, placement, pre-roll, discard, move robber, steal, main, road building, special building, finished.
- Invariants checked after every simulated action: 19 cards per resource in total, no negative counts, piece limits, legal distances, at most one owner per award.

### Match Data Flow

1. The client sends `{ matchId, commandId, expectedVersion, action }`.
2. The server validates the schema and session, then processes commands for each match one at a time.
3. The engine accepts or rejects the action.
4. The server stores the action and new version in one transaction, then sends each player their filtered view and events.
5. The client animates the events and settles on the received view, which is always the truth.

Repeated `commandId` values are ignored. A stale version causes a resync, except for simultaneous actions such as discards and trade responses, which are validated against current state.

### Reconnection

Socket.IO's [connection state recovery](https://socket.io/docs/v4/connection-state-recovery/) covers brief drops only. Every reconnection must also work by sending a complete fresh view. Active matches are restored from the database after a server restart.

- Turn timers are optional per room and enforced by the server through system actions.
- With a timer, an absent player gets safe defaults: roll, random legal discard, random legal robber move, end turn.
- Without a timer, the match pauses and the host may enable those defaults for the absent player.

### Data

Tables: `players`, `sessions`, `rooms`, `room_members`, `matches`, `match_players`, `match_actions` (append-only), `match_snapshots`, `chat_messages`.

Each match stores its engine version so old replays are never interpreted with new rules. Local development and tests use PGlite because Docker is not installed on the development machine; CI also runs against real PostgreSQL.

### Access and Security

- Players join with an invitation link and nickname; no password. A private recovery link restores identity on another device.
- Sessions use random tokens, hashed in the database and held in an `HttpOnly`, `Secure`, `SameSite` cookie.
- Invitation codes are long, revocable and rate limited. Socket origins are checked.
- Chat is rendered as text, with length and rate limits.
- Match seeds are 32 bytes from the operating system's secure random source, never derived from an ID or the clock, and never logged or sent.
- The server takes the acting player from the authenticated session and reserves `system` for itself.

## Frontend

### Visual Direction

A warm, handcrafted tabletop: the island sits in an animated sea on a wooden table, with carved pieces, paper-textured cards and soft directional light. All artwork is original.

- Each terrain has layered SVG art, several variants and subtle ambient motion: swaying wheat, drifting mist, grazing animals.
- Production numbers are easy to read, with probability pips and highlighted 6 and 8.
- Player colors are always paired with a shape or pattern.
- Design tokens define color, typography, spacing, elevation and motion before screens are built.

### Screens

| Screen | Contents |
|---|---|
| Home | Nickname, create room, join by invitation, resume match |
| Lobby | Seats, colors, readiness, board and timer options, live board preview |
| Match | Board, player panels, hand, actions, dice, trade, log, chat |
| Results | Point breakdown, dice statistics, resource statistics, rematch, replay |
| Settings and help | Volume, reduced motion, language, original rules guide |

On phones, the board fills the screen with pan and pinch zoom; hand and actions sit in a bottom tray. Placement requires confirmation on touch.

### Animations

| Moment | Treatment |
|---|---|
| Match start | Tiles deal in and flip, tokens drop along the spiral, camera settles |
| Dice | 3D tumble that lands on the server's result |
| Production | Matching hexes glow; cards fly from hex to player |
| Building | Road slides in; settlement drops with dust; city rises from the settlement |
| Robber | Lifts, travels and lands; the blocked hex darkens |
| Stealing | Hidden card for spectators, revealed only to thief and victim |
| Trading | Offers slide in; accepted cards cross between players |
| Development cards | Card flip with a distinct effect for each type |
| Awards | Ribbon travels to its new owner; the road glows along its path |
| Victory | Island celebration, camera sweep and animated score reveal |

Technical rules:

- React and SVG for the board, Motion for transitions, CSS 3D for dice, Zustand for local UI state, Howler for sound.
- Motion lists SVG layout animations as a known limitation, so board pieces animate through transforms and attributes. Flying cards live in an HTML overlay.
- An event queue orders animations. It speeds up when behind, can be skipped, and never blocks a required input.
- Respect `prefers-reduced-motion`. Animate transform and opacity where possible.
- Targets: 60 fps on a mid-range laptop, at least 45 fps on a mid-range phone, and no action relying on color alone.
- Text goes through message catalogs, with English and Spanish included.

## Phases

Each phase ends with passing type checks, lint and tests, plus a fresh-context review.

### 0. Foundation

Monorepo, strict TypeScript, linting, Vitest, CI, pinned dependency versions. Confirm compatibility of the toolchain before pinning, especially the TypeScript major version. TypeScript 6 is used until the lint tooling supports version 7.

**Done when:** a clean install, build and test run succeed locally and in CI.

### 1. Rules Engine

Board graph and generation, placement, turns, production, robber, building, trading, development cards, awards, victory and filtered views.

**Done when:** every base rule ID has valid and invalid cases; 10,000 seeded simulations hold every invariant; replaying the same actions gives the same state; no hidden data appears in views or events.

### 2. Online Server

Sessions, rooms, protocol, match processing, persistence, timers, reconnection and chat.

**Done when:** four automated clients finish a match over real sockets, including duplicated commands, a dropped client and a server restart mid-match.

### 3. Design System and Board

Visual tokens, original terrain and piece art, responsive board, cards, dice and sound foundation.

**Done when:** all board states render correctly on desktop and phone, and the user has approved the visual direction in the running app.

### 4. Complete Match Interface

All screens and every game action connected to the real server.

**Done when:** four browser sessions can play from invitation to results without developer tools.

### 5. Animation, Sound and Accessibility

The full animation table, sound design, reduced motion, keyboard support and performance tuning.

**Done when:** performance targets are measured and met, and keyboard and contrast checks pass.

### 6. Private Release

Docker image built in CI, VPS deployment with HTTPS, automated backups, error monitoring and a tested restore. Hosting provider, domain and spending need user approval.

**Done when:** the user and friends finish a real match over the internet.

### 7. Five to Six Players

Larger board, extra components, and special building or paired turns (rule X5).

**Done when:** all section 9 rules are tested and six browser sessions finish a match.

### 8. Second Game Readiness

Replay viewer and a review of the shared contract against a chosen second game. Generalize only what that game proves necessary.

## Testing

| Level | Focus |
|---|---|
| Unit | Each rule ID, longest road edge cases, shortages |
| Property-based | Invariants across random legal games |
| Contract | Schemas and hidden information filtering |
| Integration | Sockets, database, concurrency, restart |
| End-to-end | Full matches with several browsers, desktop and phone |
| Visual | Board and key screens at fixed seeds, reduced motion |

## Main Risks

| Risk | Response |
|---|---|
| Hidden information leaks | Filter in the engine, test every event and view |
| Longest road errors | Dedicated graph fixtures and brute-force comparison on small graphs |
| Animation and state diverge | Server view always wins; animations are disposable |
| Art takes longer than code | Approve one terrain and one piece style before producing the full set |
| Visual similarity to protected work | Original assets only, with a review before release |

## Execution

Opus prepares each phase brief, Sonnet implements it, and Haiku handles searches, as defined in [CLAUDE.md](../CLAUDE.md). Phases run in order; Phase 3 art direction may overlap with Phase 2 because the edited files are separate.
