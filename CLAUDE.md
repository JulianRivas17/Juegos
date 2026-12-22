# Board Game Platform

Private, non-commercial online platform for playing board games with friends. The first game is a hex-based resource trading and building game. More games will follow.

## Model Assignments

These rules apply to all work in this repository, including generic (non-SDD) delegation. Always pass `model` explicitly when delegating, except to `implementer`: its definition pins the exact version, and passing `model` would override it.

| Work | Model | How |
|---|---|---|
| Planning: requirements, architecture, design, task breakdown | `opus` | Main session when it runs on Opus; otherwise the `Plan` agent with `model: opus` |
| Writing code: features, fixes, refactors, tests, configuration | `claude-opus-5-5` | `implementer` agent, defined in `.claude/agents/implementer.md` |
| Searching: locating files, symbols and usages | `haiku` | `Explore` agent with `model: haiku` |

- For SDD, `sdd-tasks` counts as planning and uses `opus`. Phases not covered above keep their global model.
- The planner does not write code. It hands over a self-contained brief: goal, exact file paths, contracts, constraints and acceptance checks.
- Search agents return paths, line numbers and a short conclusion, never full file dumps.
- Do not launch a search for a file whose path is already known; read it directly.
- Group related edits into one brief, and continue an existing agent for follow-ups instead of starting a new one.
- Use one writer at a time unless the edited files do not overlap.

## Stack

- TypeScript in strict mode, pnpm workspaces, Turborepo
- Web: React, Vite, SVG board
- Server: Node.js, Fastify, Socket.IO
- Data: PostgreSQL, Drizzle
- Tests: Vitest
- Deployment: Docker

## Structure (planned)

```text
apps/web            User interface
apps/server         Lobby, rooms, authentication, persistence
packages/game-core  Contract shared by all games
packages/protocol   Validated client and server messages
packages/game-hex   First game: pure rules engine
```

Read `docs/PLAN.md` for scope and phases, and `docs/RULES.md` before changing game behavior.

## Architecture Rules

- Build a modular monolith. Do not extract microservices without a demonstrated need.
- Each game is an isolated package that implements the `game-core` contract. Games never import each other.
- Game engines are pure and deterministic: no network, database, UI, system clock or `Math.random()`. Randomness comes from a seed held in the game state.
- The server is authoritative. Clients send intended actions; the server validates and applies them.
- Never send hidden information to a client, including the seed, deck order and other players' cards. Send only the view for that player.
- Every game rule needs tests for valid and invalid actions.

## Intellectual Property

- Do not use the "Catan" name or its logos, artwork or rulebook text in the product. Use original names, graphics and wording.
- Keep access private and by invitation.

## Conventions

- Code, identifiers, comments, documentation and commits are in English.
- Use conventional commits without AI attribution.
