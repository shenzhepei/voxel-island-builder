# Voxel Island Builder

<!-- repo-languages:start -->
English | [简体中文](README-zh-CN.md)
<!-- repo-languages:end -->

<!-- repo-badges:start -->
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![pnpm 10.33.2](https://img.shields.io/badge/pnpm-10.33.2-F69220?style=flat-square&logo=pnpm&logoColor=white)](https://pnpm.io)
[![React 18.3.1](https://img.shields.io/badge/React-18.3.1-61DAFB?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![Three.js 0.171.0](https://img.shields.io/badge/Three.js-0.171.0-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org)
[![Vite 6.0.5](https://img.shields.io/badge/Vite-6.0.5-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript 5.7.2](https://img.shields.io/badge/TypeScript-5.7.2-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Sass 1.102.0](https://img.shields.io/badge/Sass-1.102.0-CC6699?style=flat-square&logo=sass&logoColor=white)](https://sass-lang.com)
[![Test Coverage](https://img.shields.io/codecov/c/github/shenzhepei/voxel-island-builder?style=flat-square&logo=codecov)](https://codecov.io/gh/shenzhepei/voxel-island-builder)
[![License](https://img.shields.io/github/license/shenzhepei/voxel-island-builder?style=flat-square)](https://github.com/shenzhepei/voxel-island-builder/blob/HEAD/LICENSE)
[![Sponsor](https://img.shields.io/github/sponsors/shenzhepei?style=flat-square&logo=githubsponsors&label=Sponsor)](https://github.com/sponsors/shenzhepei)
<!-- repo-badges:end -->

A browser-based 3D voxel building game set in a deterministic, fully editable `1000x1000` world. The spawn area includes wooden and granite houses, hills, a river, sandy banks, and grassland.

Players can place, select, remove, and recover dirt, grass, sand, water, wood, granite, and glass one cell at a time. The current version focuses on building and does not include currency, passive resources, combat, or survival statistics.

**[Play online](https://shenzhepei.github.io/voxel-island-builder/)**

![Voxel Island Builder gameplay](docs/preview.webp)

## Features

- Complete English and Simplified Chinese interface with an English first-visit default and locally persisted choice.
- Versioned deterministic terrain that remains stable across sessions.
- `16x16` chunk streaming with a `7x7` active-chunk window around the camera.
- Per-cell editing across the entire `1000x1000` world with delta-only persistence.
- A designed spawn area with houses, hills, a river, sandy banks, granite paths, and grassland.
- Orbit, zoom, and pan controls constrained to the world boundary.
- Click-to-place building with translucent previews and right-click or `Escape` cancellation.
- Independent block selection, removal, and inventory recovery.
- Co-located grass and water layers that remain separately selectable and recoverable.
- Cell-by-cell falling sand that displaces grass or water at its landing cell.
- Custom connected block sets that can be collected and placed again from their recipe.
- Merged visible surfaces, near-field grass LOD, procedural PBR materials, and day-night lighting.

## Technology

| Area | Technology |
| --- | --- |
| Tooling | Vite 6, TypeScript 5, Sass/SCSS |
| UI | React 18, Lucide React |
| 3D | Three.js, React Three Fiber, Drei |
| Terrain | Simplex Noise, deterministic chunk generation |
| State | Zustand with persisted deltas |
| Physics foundation | React Three Rapier |
| Testing | Vitest with V8 coverage |

## Local Development

Requires Node.js 24 and pnpm 10.33.2.

```bash
corepack enable
pnpm install
pnpm dev
```

The development server is available at <http://localhost:5173/> by default.

```bash
pnpm test           # Run rule, terrain, and world-grid tests
pnpm test:coverage  # Generate terminal and LCOV coverage reports
pnpm build          # Type-check and create a production build
pnpm preview        # Preview the production build
```

## Controls

| Action | Result |
| --- | --- |
| Click an inventory block | Enter build mode for that block |
| Move over a world block or horizon | Preview the target cell |
| Left-click a valid target | Place a block |
| Left-drag | Rotate the camera |
| Right-drag, middle-drag, or `Shift` + left-drag | Pan the camera and stream nearby chunks |
| Mouse wheel | Zoom |
| Right-click or press `Escape` | Exit build mode |
| Click a block outside build mode | Select it; repeated clicks cycle co-located layers |
| Click **Remove and recover** | Remove the selected instance and return recoverable inventory |
| Click **Create block set** | Collect a connected player-built structure into a reusable set |

## World and Persistence

The logical world covers `x=0..999` and `z=0..999`. Base terrain is reconstructed rather than stored in full:

```text
deterministic seed + generator version
  -> active chunks generated on demand
  + removedBaseBlockIds  removed generated blocks
  + placedBlocks         player additions and moves
  = current visible world
```

Each active cell is indexed by occupancy layer:

```text
WorldCell
  solid[]       dirt, sand, wood, granite, glass
  decoration[]  grass
  liquid[]      water
```

Save format version `3` stores player-authored deltas while reconstructing base terrain from the versioned generator.

## Project Structure

```text
src/game/
  data.ts          block definitions and initial inventory
  terrain.ts       deterministic chunks and spawn blueprint
  placement.ts     target and placement rules
  world.ts         layered coordinate index
  math.ts          validation, connectivity, block sets, and sand gravity
  store.ts         active world, persisted deltas, and state actions
src/scene/
  GameScene.tsx    scene, materials, merged meshes, and camera
  blocks/          visible-surface geometry generation
  environment/     day-night cycle and horizon
  interaction/     placement preview and selection effects
src/ui/Hud.tsx     inventory, details, recovery, and block-set actions
docs/              detailed design and block rules
```

## Documentation

- [Detailed design](docs/design.md)
- [Placement rules for the seven block types](docs/block-placement-rules.md)
- Block rules: [dirt](docs/dirt-block.md), [grass](docs/grass-block.md), [sand](docs/sand-block.md), [water](docs/water-block.md), [wood](docs/wood-block.md), [granite](docs/stone-block.md), and [glass](docs/glass-block.md)
- [Wind and weather system](docs/environment-system.md)
- [Minecraft water-rule research](docs/minecraft-water-rules.md)
- [Repository instructions for coding agents](AGENTS.md)

## Development Principles

- Keep base terrain deterministic and persist only player-authored deltas.
- Centralize placement rules in `src/game/placement.ts` instead of duplicating them in the scene or HUD.
- Query the active world through `WorldGrid`; never iterate or materialize all one million cells.
- Preserve face-to-instance mappings when merging geometry so each cell remains interactive.
- Update code, tests, design documentation, and block documentation together when behavior changes.
- Run `pnpm test`, `pnpm build`, and `git diff --check` before submitting changes.

## License

This project is available under the [MIT License](LICENSE).

## Sponsorship

Support ongoing development through [GitHub Sponsors](https://github.com/sponsors/shenzhepei).
