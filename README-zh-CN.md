# 方块浮岛

<!-- repo-languages:start -->
[English](README.md) | 简体中文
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

一个运行在浏览器中的 3D 体素建造游戏。默认世界由固定种子生成，地图大小为 `1000x1000` 且全部可编辑，出生点附近包含木制与花岗岩房屋、山丘、河流、沙岸和草坪。

玩家可以逐格放置、选择、拆除和回收土、草、沙子、水、木头、花岗岩与玻璃。当前版本专注建造，不包含货币、每秒资源、战斗或生存数值。

**[在线试玩](https://shenzhepei.github.io/voxel-island-builder/)**

![方块浮岛游戏画面](docs/preview.webp)

## 当前能力

- 完整英文与简体中文界面；首次访问默认使用英文，主动选择会保存在本地。
- 版本化的确定性地形，同一版本在不同会话中保持一致。
- `16x16` 区块流式加载，镜头附近保持 `7x7` 个活动区块。
- 全部 `1000x1000` 区域都可逐格编辑，存档只记录玩家增量改动。
- 出生区固定叠加房屋、山丘、河流、沙岸、花岗岩道路与草坪。
- 俯视镜头支持旋转、缩放和平移，并限制在世界边界内。
- 点击放置、半透明预览、右键或 `Escape` 退出建造。
- 方块独立选择、拆除和库存回收。
- 草与水可以同格存在，并可分别选中和回收。
- 沙子逐格下落，进入草或水格时移除对应非实体层。
- 自定义方块集组合与按原配方重复放置。
- 合并可见表面、近景草叶 LOD、程序化 PBR 材质和昼夜光照。

## 技术栈

| 领域 | 技术 |
| --- | --- |
| 工程 | Vite 6、TypeScript 5、Sass/SCSS |
| UI | React 18、Lucide React |
| 3D | Three.js、React Three Fiber、Drei |
| 地形 | Simplex Noise、固定种子、区块生成 |
| 状态 | Zustand + 增量持久化 |
| 物理预留 | React Three Rapier |
| 测试 | Vitest + V8 覆盖率 |

## 本地运行

需要 Node.js 24 和 pnpm 10.33.2。

```bash
corepack enable
pnpm install
pnpm dev
```

开发服务器默认地址为 <http://localhost:5173/>。

```bash
pnpm test           # 运行规则、地形和网格测试
pnpm test:coverage  # 生成终端与 LCOV 覆盖率报告
pnpm build          # TypeScript 检查并构建生产版本
pnpm preview        # 预览生产构建
```

## 基本操作

| 操作 | 结果 |
| --- | --- |
| 点击背包方块 | 进入对应方块的建造状态 |
| 移动到世界方块或地平线 | 显示目标格预览 |
| 左键点击可建造位置 | 放置方块 |
| 左键拖动 | 旋转视角 |
| 右键拖动、中键拖动或 `Shift` + 左键拖动 | 平移视角并加载沿途区块 |
| 滚轮 | 缩放视角 |
| 右键单击或按 `Escape` | 退出建造状态 |
| 非建造状态点击方块 | 选中方块；同格多层会循环选择 |
| 点击“拆除并回收” | 删除当前实例并返还可回收方块 |
| 点击“合成为方块集” | 收取玩家建造的连通结构并创建组合 |

## 世界与存档

地图逻辑范围为 `x=0..999`、`z=0..999`。基础地形无需整体存入浏览器：

```text
固定种子 + 生成器版本
  -> 按需生成活动区块
  + removedBaseBlockIds  已拆除的生成方块
  + placedBlocks         玩家新增或移动的方块
  = 当前可见世界
```

每个活动区块的方块仍按三个占用层索引：

```text
WorldCell
  solid[]       土、沙子、木头、花岗岩、玻璃
  decoration[]  草
  liquid[]      水
```

存档版本为 `3`，只保存玩家产生的增量改动，基础地形由版本化生成器重新构建。

## 项目结构

```text
src/game/
  data.ts          七种方块定义和初始背包
  terrain.ts       固定种子、区块生成和出生区蓝图
  placement.ts     点击目标与放置规则
  world.ts         分层坐标索引
  math.ts          校验、连通、方块集和沙子重力
  store.ts         活动世界、增量存档和状态动作
src/scene/
  GameScene.tsx    场景、材质、合并网格和镜头
  blocks/          可见表面网格生成
  environment/     昼夜和地平线
  interaction/     放置预览与选中效果
src/ui/Hud.tsx     背包、详情、回收和方块集入口
docs/              详细设计和方块规则
```

## 文档

- [详细设计](docs/design.md)
- [七种方块放置规则](docs/block-placement-rules.md)
- 方块规则：[土](docs/dirt-block.md)、[草](docs/grass-block.md)、[沙子](docs/sand-block.md)、[水](docs/water-block.md)、[木头](docs/wood-block.md)、[花岗岩](docs/stone-block.md)和[玻璃](docs/glass-block.md)
- [风与天气环境系统](docs/environment-system.md)
- [Minecraft 水规则研究](docs/minecraft-water-rules.md)
- [代码代理开发约束](AGENTS.md)

## 开发原则

- 基础地形必须由种子确定性生成，玩家改动只保存增量。
- 放置规则集中在 `src/game/placement.ts`，不要在场景或 HUD 复制判断。
- 世界查询通过活动区块的 `WorldGrid`，不能遍历或物化百万格地图。
- 合并几何必须保留面到 `instanceId` 的映射，保证单格交互。
- 行为调整需要同步代码、测试、详细设计和对应方块文档。
- 修改后至少运行 `pnpm test`、`pnpm build` 和 `git diff --check`。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。

## 赞助

可通过 [GitHub Sponsors](https://github.com/sponsors/shenzhepei) 支持项目持续开发。
