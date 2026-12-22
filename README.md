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
pnpm test
pnpm build
```

## Packages

- `@bgp/game-core`: contract shared by all games and the seeded random generator.
- `@bgp/game-hex`: rules engine of the first game.
