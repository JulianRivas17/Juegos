# Game Rules Specification

Behavioral specification for `packages/game-hex`, written in our own words. Rule IDs are referenced by tests.

Sources:

- [Official rulebook and almanac](https://cdn.shopify.com/s/files/1/0024/8617/3749/files/catan-25th-rules_eng-200313.pdf)
- [Official base game FAQ](https://www.catan.com/faq/basegame)
- [Official 5-6 player extension rules, current edition](https://www.catan.com/sites/default/files/2024-03/Catan%20Game%205-6%20Rules%202022%20240313.pdf)

Base game data was checked against the rulebook diagrams. The knight count is derived: 25 cards minus 5 victory point cards and 6 progress cards.

## 1. Components

| Component | Quantity |
|---|---|
| Players | 3-4 (5-6 in section 9) |
| Land hexes | 19: 4 fields, 4 forest, 4 pasture, 3 hills, 3 mountains, 1 desert |
| Resource cards | 95: 19 of each type |
| Development cards | 25: 14 knights, 5 victory points, 2 road building, 2 year of plenty, 2 monopoly |
| Pieces per player | 15 roads, 5 settlements, 4 cities |
| Number tokens | 18: one 2, one 12, two each of 3-6 and 8-11 |
| Harbors | 9: 4 generic (3:1), 1 special (2:1) per resource; positions in Appendix A |

Terrain production: fields give grain, forest gives lumber, pasture gives wool, hills give brick, mountains give ore. The desert gives nothing.

| Build | Cost | Points |
|---|---|---|
| Road | 1 brick, 1 lumber | 0 |
| Settlement | 1 brick, 1 lumber, 1 wool, 1 grain | 1 |
| City | 3 ore, 2 grain, replaces own settlement | 2 |
| Development card | 1 ore, 1 wool, 1 grain | Varies |

## 2. Board Setup

- **B1** Shuffle terrain and harbor markers. Harbor locations on the frame are fixed.
- **B2** Standard tokens: start at a seeded random corner and spiral counterclockwise to the center in letter order, skipping the desert. Sequence A-R: 5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11.
- **B3** Optional random tokens: red numbers (6 and 8) must not be adjacent.
- **B4** Optional fixed beginner board, including starting pieces, defined in Appendix A.
- **B5** The robber starts in the desert.

## 3. Initial Placement

- **S1** Each player rolls both dice; the highest starts. Tied leaders roll again (our tie-break).
- **S2** Round one, clockwise: place a settlement and an adjacent road.
- **S3** Round two, in reverse order: place a second settlement and a road attached to that settlement.
- **S4** The second settlement immediately yields one card per adjacent producing hex.
- **S5** The distance rule applies. The starting player takes the first turn.

## 4. Turn

- **T1** Roll once for production, then trade and build in any order (combined phase), then end the turn.
- **T2** At most one development card may be played per turn, before or after rolling. It cannot have been bought that turn. Victory point cards are exempt from both limits.
- **T3** A harbor can be used immediately after building on it.

### Production

- **P1** Every hex matching the roll produces: 1 card per settlement, 2 per city, for all players.
- **P2** The hex holding the robber does not produce. Its harbors still work.
- **P3** If the supply cannot cover total demand for a resource, nobody receives it. If only one player is owed that resource, they receive whatever remains. Resources are evaluated independently.
- **P4** Players cannot decline production.

### Rolling a Seven

- **R1** Nobody produces. Each player with more than 7 resource cards discards half, rounded down, once. Development cards do not count.
- **R2** After all discards, the active player must move the robber to a different hex. The desert is allowed.
- **R3** The active player steals one random resource from one opponent with a building on that hex, choosing if there are several. An opponent without cards yields nothing.
- **R4** No trading or building until the seven is resolved.

## 5. Building

- **C1** A road goes on an empty edge connected to the player's road, settlement or city. It cannot connect through an intersection occupied by an opponent.
- **C2** A settlement needs an empty intersection, an adjacent own road, and no building on any neighboring intersection.
- **C3** A city replaces an own settlement, which returns to the player's pool.
- **C4** Piece limits are strict. Any number of builds is allowed while affordable.
- **C5** Development cards cannot be bought when the deck is empty. Played progress cards leave the game.

## 6. Trading

- **M1** Player trades always include the active player. Others may make counteroffers but cannot trade among themselves.
- **M2** Both sides must give at least one card. The same resource cannot appear on both sides. No credit, gifts, services or development cards.
- **M3** Trade terms are public.
- **M4** Supply trades: 4:1 always, 3:1 with a generic harbor, 2:1 for the matching resource with a special harbor. The received resource must differ and be available.
- **M5** Only the active player trades with the supply.

## 7. Development Cards

- **D1 Knight** Move the robber and steal (R2, R3). It does not trigger discards. It stays face up and counts toward Largest Army.
- **D2 Road building** Place up to two free roads under normal rules. Place fewer only when pieces or legal edges run out.
- **D3 Year of plenty** Take two resource cards from the supply, the same or different, subject to availability.
- **D4 Monopoly** Name a resource; every opponent hands over all their cards of that type.
- **D5 Victory point** Worth 1 point and hidden until the game ends.

## 8. Awards and Victory

- **L1** Longest Road (2 points) requires a continuous road of at least 5 segments. Count the longest trail without reusing a segment; loops are allowed. An intersection may be revisited.
- **L2** Opponent buildings break a road. Own buildings do not.
- **L3** A challenger must be strictly longer to take it from the holder.
- **L4** After a break, the holder keeps it if still longest or tied for longest, with at least 5. Otherwise a sole longest player with at least 5 receives it. If tied among others or nobody qualifies, it is set aside.
- **A1** Largest Army (2 points) goes to the first player with 3 played knights. A challenger needs strictly more.
- **V1** A player wins immediately upon having at least 10 points during their own turn, including hidden victory point cards. Winning before rolling is allowed.
- **V2** Reaching 10 on another player's turn does not win until the player's own turn starts, if they still have 10.

The server detects victory automatically, because the game ends even if the player has not noticed.

## 9. Five to Six Players

- **X1** 30 land hexes, 11 harbors, 28 tokens, 120 resource cards and 34 development cards, as listed in Appendix B.
- **X2** After each turn, every other player in clockwise order gets one special building turn.
- **X3** Special building allows building and buying development cards. It forbids trading and playing development cards.
- **X4** Nobody can win during special building. A development card bought there may be played on the player's next turn.
- **X5** The current edition replaces special building with paired turns: after player 1's normal turn, player 2 may trade with the supply only, build and play one development card, and can win. If both would reach 10 points, player 1 wins first. Choose which variant to support, or both, before Phase 7.

## 10. Information Visibility

| Information | Visible to |
|---|---|
| Board, pieces, played knights, awards, public points | Everyone |
| Number of resource and development cards per player | Everyone |
| Resource types in hand, unplayed development cards | Owner only |
| Stolen resource type | Thief and victim |
| Deck order, random seed, random generator state | Server only |
| Exact supply counts | Server only; clients see available or empty, plus shortage results |

## Appendix A. Base Board Data

Pointy-top hexes in axial coordinates `(q, r)`: `x = q + r / 2`, `y` grows downward with `r`. A hex is on the island when `max(|q|, |r|, |q + r|) <= 2`. Edge directions are E, NE, NW, W, SW and SE. Vertex directions are N, NE, SE, S, SW and NW.

### Harbors

Positions are fixed. The type column is the beginner board; other boards shuffle the types.

| Hex | Edge | Beginner type |
|---|---|---|
| (0, -2) | NW | Generic |
| (1, -2) | NE | Grain |
| (2, -1) | NE | Ore |
| (2, 0) | E | Generic |
| (1, 1) | SE | Wool |
| (-1, 2) | SE | Generic |
| (-2, 2) | SW | Generic |
| (-2, 1) | W | Brick |
| (-1, -1) | W | Lumber |

### Beginner Terrain

Each row lists hexes by increasing `q`.

| r | First q | Terrain and token |
|---|---|---|
| -2 | 0 | Mountains 10, pasture 2, forest 9 |
| -1 | -1 | Fields 12, hills 6, pasture 4, hills 10 |
| 0 | -2 | Fields 9, forest 11, desert, forest 3, mountains 8 |
| 1 | -2 | Forest 8, mountains 3, fields 4, pasture 5 |
| 2 | -2 | Hills 5, fields 6, pasture 11 |

### Beginner Pieces

With three players, position 4 is unused. The starred settlement grants the starting resources.

| Position | Starred settlement | Road | Other settlement | Road |
|---|---|---|---|---|
| 1 | (-1, -1) SE | (-1, 0) NW | (1, 0) SE | (1, 0) E |
| 2 | (-1, 1) SE | (-1, 2) NE | (2, -2) S | (2, -2) SW |
| 3 | (-2, 1) SE | (-2, 2) NE | (0, 1) SE | (0, 1) E |
| 4 | (-2, 0) SE | (-2, 1) NE | (0, -2) SE | (0, -1) NE |

Starting resources: position 1 receives grain, brick, lumber; position 2 receives ore, grain, grain; position 3 receives lumber, ore, brick; position 4 receives grain, lumber, lumber.

## Appendix B. Five to Six Player Board Data

Uses the Appendix A coordinate system, with seven rows.

| r | q range |
|---|---|
| -3 | 0 to 2 |
| -2 | -1 to 2 |
| -1 | -2 to 2 |
| 0 | -3 to 2 |
| 1 | -3 to 1 |
| 2 | -3 to 0 |
| 3 | -3 to -1 |

- **Terrain:** 6 fields, 6 forest, 6 pasture, 5 hills, 5 mountains, 2 deserts.
- **Tokens:** 2, 5, 4, 6, 3, 9, 8, 11, 11, 10, 6, 3, 8, 4, 8, 10, 11, 12, 10, 5, 4, 9, 5, 9, 2, 3, 12, 6. Same spiral as B2, starting at any corner and skipping both deserts. The robber starts on either desert.
- **Harbors:** (0, -3) NW, (1, -3) NE, (2, -2) NE, (2, 0) E, (1, 1) SE, (-1, 3) E, (-2, 3) SE, (-3, 3) SW, (-3, 2) W, (-3, 1) W, (-2, -1) W.
- **Harbor types, shuffled:** 5 generic, 2 wool, 1 each of grain, ore, brick and lumber.
- **Resource cards:** 24 of each type. The rulebook gives 25 extra cards; an even split is assumed.
- **Development cards:** 20 knights, 5 victory points, 3 of each progress card. The rulebook gives only the total of 9 extra cards; the split comes from a fan wiki and arithmetic.
