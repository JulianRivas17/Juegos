# Juegos

Private, non-commercial platform for playing board games with friends. See [docs/PLAN.md](docs/PLAN.md) for scope and phases.

## Requirements

- Node.js 24 or 26+
- pnpm 12.23 or later

## Commands

```sh
pnpm install --frozen-lockfile
pnpm check       # lint, typecheck, test and build
pnpm lint
pnpm typecheck
pnpm test        # includes a small sample of simulated games
pnpm test:sim    # 10,000 simulated games
pnpm build
```

## Packages

- `@bgp/game-core`: contract shared by all games and the seeded random generator. The server must seed each match with 32 bytes from a secure random source.
- `@bgp/game-hex`: rules engine of the first game.
