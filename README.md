# 方块浮岛

一个运行在浏览器中的 3D 体素建造游戏。默认世界为固定种子生成的 `1000x1000` 可编辑地图，出生点附近包含木制与花岗岩房屋、山丘、河流、沙岸和草坪。

玩家可以逐格放置、选择、拆除和回收土、草、沙子、水、木头、花岗岩与玻璃。当前版本专注建造，不包含货币、每秒资源、战斗或生存数值。

## 当前能力

- 固定种子 `quick-game-v1`，相同版本始终生成相同地形。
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
| 工程 | Vite 6、TypeScript 5 |
| UI | React 18、Lucide React |
| 3D | Three.js、React Three Fiber、Drei |
| 地形 | Simplex Noise、固定种子、区块生成 |
| 状态 | Zustand + persist |
| 物理预留 | React Three Rapier |
| 测试 | Vitest |

## 本地运行

```bash
npm install
npm run dev
```

开发服务器默认地址为 <http://localhost:5173/>。

```bash
npm test          # 运行规则、地形和网格测试
npm run build     # TypeScript 检查并构建生产版本
npm run preview   # 预览生产构建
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

```txt
固定种子 + 生成器版本
  -> 按需生成活动区块
  + removedBaseBlockIds  已拆除的生成方块
  + placedBlocks         玩家新增或移动的方块
  = 当前可见世界
```

每个活动区块的方块仍按三个占用层索引：

```txt
WorldCell
  solid[]       土、沙子、木头、花岗岩、玻璃
  decoration[]  草
  liquid[]      水
```

存档版本已升级为 `3`。旧版小地图存档会直接替换为新的固定种子世界。

## 项目结构

```txt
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

- [详细设计](./docs/design.md)
- [七种方块放置规则](./docs/block-placement-rules.md)
- [土](./docs/dirt-block.md)、[草](./docs/grass-block.md)、[沙子](./docs/sand-block.md)、[水](./docs/water-block.md)
- [风与天气环境系统](./docs/environment-system.md)
- [木头](./docs/wood-block.md)、[花岗岩](./docs/stone-block.md)、[玻璃](./docs/glass-block.md)
- [Minecraft 水规则研究](./docs/minecraft-water-rules.md)
- [代码代理开发约束](./agent.md)

## 开发原则

- 基础地形必须由种子确定性生成，玩家改动只保存增量。
- 放置规则集中在 `src/game/placement.ts`，不要在场景或 HUD 复制判断。
- 世界查询通过活动区块的 `WorldGrid`，不能遍历或物化百万格地图。
- 合并网格必须保留面到 `instanceId` 的映射，保证单格交互。
- 行为调整需要同步代码、测试、详细设计和对应方块文档。
- 修改后至少运行 `npm test`、`npm run build` 和 `git diff --check`。
