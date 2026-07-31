# 方块浮岛 - 详细设计

## 1. 设计目标

当前项目是一个中文网页 3D 体素建造游戏。核心循环为：

```txt
探索世界 -> 选择方块 -> 预览 -> 放置 -> 拆除回收 -> 组合方块集
```

世界由固定种子生成，逻辑范围为 `1000x1000`，所有到达的区域都能逐格建造、拆除和保存。当前不包含货币、每秒资源、离线收益、战斗或生存数值。

## 2. 当前功能

- 固定种子 `quick-game-v1` 和版本化地形生成器。
- `16x16` 区块，镜头附近保持 `7x7` 活动区块。
- 出生区固定包含木石房屋、山丘、河流、沙岸、石路和草坪。
- 土、草、沙子、水、木头、石头六种方块。
- Three.js 背包预览、数量徽标和方块集 Tab。
- 悬停预览、点击放置、单格选择、拆除和回收。
- 右键、`Escape` 或点击不可建造区域退出建造。
- 自定义方块集创建和按原配方重复放置。
- 沙子逐格重力、草水同格、静态水面和草叶风摆。
- 合并可见表面、草叶近景 LOD 和面到实例的射线映射。
- 昼夜光照、环境倒影和 Three.js 时间面板。
- 俯视镜头旋转、缩放、平移和世界边界限制。
- Zustand 增量存档以及旧版小地图存档替换。

暂停或未实现：水扩散、角色控制器、战斗、生存合成、多人同步、撤销重做、存档槽和 Blender 正式模型接入。

## 3. 技术选型

| 层级 | 技术 | 用途 |
| --- | --- | --- |
| 工程 | Vite 6、TypeScript 5 | 开发服务器、类型检查和构建 |
| UI | React 18、Lucide React | HUD、背包和操作按钮 |
| 3D | Three.js 0.171 | 合并几何、材质、光照和动画 |
| React 3D | React Three Fiber 8、Drei 9 | 场景声明、OrbitControls |
| 地形 | simplex-noise 4 | 固定种子二维地形噪声 |
| 状态 | Zustand 5 + persist | 活动世界、背包和增量存档 |
| 物理预留 | React Three Rapier 1.5 | 未来角色或动态实体 |
| 测试 | Vitest 3 | 放置、分层、地形和网格测试 |

沙子仍使用确定性的方格 Tick，不使用动态刚体。

## 4. 代码结构

```txt
src/
  game/
    data.ts       # 六种方块定义、世界尺寸和初始库存
    terrain.ts    # 种子噪声、区块生成、河流和出生区蓝图
    placement.ts  # 42 种单方块点击规则和目标坐标
    world.ts      # solid/liquid/decoration 分层坐标索引
    math.ts       # 放置、连通、方块集和沙子重力
    store.ts      # 活动世界、增量存档和 Zustand actions
    types.ts      # 领域类型
    water.ts      # 静态水状态
  scene/
    GameScene.tsx # 场景编排、材质、合并网格和自由镜头
    blocks/
      surfaceGeometry.ts # 可见面生成和实例映射
    environment/
      dayNight.ts
    interaction/
      HorizonGround.tsx
      PlacementPreview.tsx
      SelectedBlockHighlight.tsx
  ui/
    Hud.tsx
docs/
  design.md
  block-placement-rules.md
  *-block.md
```

## 5. 世界坐标与区块

地图边界：

```txt
x = 0..999
z = 0..999
y >= 0
```

逻辑坐标到 Three.js 世界坐标：

```txt
worldX = gridX - 1000 / 2 + 0.5
worldY = gridY + 0.5
worldZ = gridZ - 1000 / 2 + 0.5
```

地图中心 `(500, *, 500)` 映射到 Three.js 原点附近。区块规则：

```txt
chunkSize = 16
activeChunkRadius = 3
活动窗口 = 7 x 7 个区块
```

镜头目标跨越区块边界时，重新生成附近基础区块并合入玩家改动。地图边缘会裁掉越界区块；放置系统拒绝 `x/z` 越界坐标。

## 6. 固定种子生成

种子为 `quick-game-v1`，生成器版本为 `1`。字符串先经 FNV-1a 哈希和稳定伪随机函数转换，再交给 Simplex Noise。相同种子与生成器版本必须产生相同方块 ID、坐标和实例 ID。

基础地形按列生成：

1. 低频和细节噪声决定 `y=1..6` 的普通地形高度。
2. 地表以下主要为石头，靠近表面为土。
3. 河道沿 `z` 方向确定性摆动，河床为石头，水位为 `y=1`。
4. 河岸使用有支撑的沙子。
5. 湿润区域和出生草坪在实体顶面增加独立草格。

出生点附近覆盖确定性蓝图：

- 西侧丘陵高度最高达到 `y=7` 左右并覆盖草。
- 中部河流分隔丘陵和房屋。
- 东侧房屋使用石头地基、木墙、平屋顶和石头烟囱。
- 房屋入口前铺设三格宽石路。
- 蓝图方块仍是普通 `WorldBlock`，可以逐格拆除并回收。

## 7. 数据模型

```ts
type WorldBlock = {
  instanceId: string;
  blockId: BlockId;
  position: GridPosition;
  state?: WaterState | GravityState;
};

type BlockLayer = "solid" | "liquid" | "decoration";
```

生成方块使用稳定 ID：

```txt
base:<blockId>:<x>:<y>:<z>
```

玩家方块使用 `player:` 前缀。生成沙子发生位移时，原生成 ID 被加入删除记录，移动后的沙子转为玩家增量实例。

活动 `worldBlocks` 通过 `WorldGrid` 建立三层索引：

```txt
WorldCell
  solid[]       土、沙子、木头、石头
  decoration[]  草
  liquid[]      水
```

草和水同格时分别进入 `decoration` 与 `liquid`。查询不得依赖数组顺序。

## 8. 存档模型

持久化键仍为：

```txt
voxel-block-inventory-save
```

存档版本为 `3`，保存：

```txt
seed                 固定种子
inventory            六种方块库存
placedBlocks         玩家新增或由环境移动的方块
removedBaseBlockIds  已删除基础方块 ID 集合
customBlockSets      自定义方块集
inventoryTab         当前背包 Tab
gameTimeMinutes      最近游戏时间
```

不保存 `worldBlocks`、`WorldGrid`、区块缓存、合并几何或 Three.js 对象。加载流程：

```txt
生成活动基础区块
  - removedBaseBlockIds
  + 活动范围内 placedBlocks
  = worldBlocks
  -> WorldGrid
```

玩家离开一个区域时，该区域的新增方块仍保留在 `placedBlocks`；再次进入时重新合入。旧版 `8x8` 存档版本低于 `3`，按产品要求直接替换为新世界。

## 9. 方块定义

| ID | 名称 | behavior | layer | isSolid | 核心规则 |
| --- | --- | --- | --- | --- | --- |
| `normalBlock` | 土 | `static` | `solid` | 是 | 可在地平线起建 |
| `grassBlock` | 草 | `static` | `decoration` | 否 | 需要实体支撑，可与水同格 |
| `sandBlock` | 沙子 | `gravity` | `solid` | 是 | 无实体支撑时逐格下落 |
| `waterBlock` | 水 | `liquid` | `liquid` | 否 | 静态水源，不扩散 |
| `woodBlock` | 木头 | `static` | `solid` | 是 | 房屋结构材料，不能在地平线起建 |
| `stoneBlock` | 石头 | `static` | `solid` | 是 | 地基和道路材料，可在地平线起建 |

初始库存：

```txt
土 120 / 草 64 / 沙子 36 / 水 24 / 木头 96 / 石头 128
自定义方块集：空
```

六种方块的 `42` 种点击组合见 [block-placement-rules.md](./block-placement-rules.md)。各自细节见对应 `*-block.md`。

## 10. 放置、重力与回收

- `y<0` 永远不可建造。
- `y=0` 允许土和石头起建；其他四种方块必须由实体支撑。
- 草和水无论从哪个方向放置，都形成同坐标双层。
- 沙子、土和石头点击草时替换草；草水同格时两层都会移除。
- 土、木头和石头点击水时替换水；草形成重叠；沙子进入重力流程。
- 木头和石头与土一样是静态实体，可承重但不自动下落。
- 沙子约每 `180ms` 结算一格；进入草水格时移除所有非实体层。
- 主动拆除返还库存；沙子自动排掉的草和水不返还。
- 生成方块拆除写入 `removedBaseBlockIds`，玩家方块拆除从 `placedBlocks` 删除。
- 方块集只允许从玩家建造的连通结构创建，避免把生成地形整体收取。

## 11. 合并网格与交互

活动区块通常包含数万逻辑方块，不能为每格创建 React 组件。当前按方块类型生成合并表面：

1. 对每个方块检查六方向邻居。
2. 两个实体相邻时移除内部面；同类水或草命中体也移除内部面。
3. 顶面和侧面分别生成几何，以使用不同材质参数。
4. 每个可见面由两个连续三角形构成。
5. `faceOwners[Math.floor(faceIndex / 2)]` 找回被点击的 `WorldBlock`。

因此，渲染只需少量 Mesh，同时仍支持每格独立选择、放置和拆除。

草叶使用 InstancedMesh。每个近景草格生成 `16` 片草叶，只渲染活动区块中心 `42` 格半径内的草叶；完整透明命中格仍在合并几何中。水面使用共享动态法线和颜色纹理，相邻水不生成内部面。

## 12. 镜头与环境

- 初始相机 `[38,30,42]`，FOV `42`，目标靠近出生房屋。
- 左键拖动旋转，滚轮缩放。
- 右键、中键或 `Shift + 左键` 拖动平移。
- 相机目标限制在世界边界，跨区块后触发活动窗口更新。
- 场景不使用距离雾，远景直接由天空和地平线承接。
- 一个昼夜周期为现实 `90s`。
- 环境倒影使用分辨率 `32` 的 CubeCamera，每 `4s` 更新，首次更新延迟以降低首屏开销。
- Canvas DPR 限制为 `1..1.5`。

Rapier 依赖仍保留给未来角色或动态对象；当前自由镜头不需要为数万实体格创建独立碰撞体。

## 13. HUD

- 背包固定在底部，六个 `58x58` 方格横向滚动。
- 数量以右下角徽标显示。
- 六种单方块预览均由 Three.js 渲染并复用场景材质。
- 详情面板显示类型、坐标、同格层和回收操作。
- 生成地形不能直接合成为方块集；玩家放置的连通结构可以。
- 不显示顶部资源栏、重置按钮或单独取消建造按钮。

## 14. 测试与验收

自动化测试覆盖：

- 六种方块与六种目标加地平线，共 `42` 种放置规则。
- 草水分层、沙子排除多个非实体层。
- 固定种子确定性、世界边界、出生区六种方块和活动工作集上限。
- 合并网格内部面剔除，以及每个面两个三角形的实例映射。

浏览器验收：

- 首屏可见房屋、山丘、河流、沙岸和草坪，Canvas 非空。
- 六种背包库存正确，木石预览与实际材质一致。
- 合并网格上预览、放置、单格选择和回收准确。
- 放置后刷新页面仍保留，库存同步恢复。
- 平移跨越区块边界时没有空白或运行错误。
- 无距离雾，远景和地平线正常显示。
- 桌面和 `390x844` 移动视口没有文字或控件重叠。
- `npm test`、`npm run build`、`git diff --check` 通过。
