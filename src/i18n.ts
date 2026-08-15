import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { languageStorageKey, resolveLanguage } from "./language";

const en = {
  meta: { title: "Voxel Island Builder", description: "Build a persistent voxel island with compact tools and a living Three.js environment." },
  language: { label: "Language", english: "English", chinese: "简体中文" },
  debug: { panel: "Environment debug", weather: "Fixed weather", auto: "Auto", clear: "Clear", rain: "Rain", snow: "Snow", wind: "Wind strength" },
  inventory: { title: "Inventory", categories: "Inventory categories", blocks: "Blocks", sets: "Block sets", emptySets: "No block sets" },
  block: { normalBlock: "Dirt", grassBlock: "Grass", sandBlock: "Sand", waterBlock: "Water", woodBlock: "Wood", stoneBlock: "Granite", glassBlock: "Glass", normal: "Standard", special: "Special" },
  detail: { type: "Type", size: "Size", coordinates: "Coordinates", sameCell: "Same cell", selected: "{{name}} is selected for placement. Removing this block returns it to inventory for reuse.", idle: "Build mode is inactive. Choose a block in the inventory, then select a world block to place it.", makeSet: "Combine as block set", remove: "Remove and recover" },
  placement: { waterSurface: "Place on water", replace: "Replace this {{name}} cell", overlapGrass: "Overlap with grass", waterExists: "Water already exists", above: "Place above", inventory: "Inventory {{count}}" },
} as const;

type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };
const zhCN: Shape<typeof en> = {
  meta: { title: "体素岛屿建造器", description: "使用紧凑工具和动态 Three.js 环境建造可持久保存的体素岛屿。" },
  language: { label: "语言", english: "English", chinese: "简体中文" },
  debug: { panel: "环境调试", weather: "固定天气", auto: "自动", clear: "晴", rain: "雨", snow: "雪", wind: "风力" },
  inventory: { title: "背包", categories: "背包分类", blocks: "方块", sets: "方块集", emptySets: "暂无方块集" },
  block: { normalBlock: "土", grassBlock: "草", sandBlock: "沙子", waterBlock: "水", woodBlock: "木头", stoneBlock: "花岗岩", glassBlock: "玻璃", normal: "普通", special: "特殊" },
  detail: { type: "类型", size: "尺寸", coordinates: "坐标", sameCell: "同格", selected: "当前选中要放置的是「{{name}}」。拆除后会把这个方块放回库存，之后可以再次放置。", idle: "当前未进入建造状态。点击背包里的方块后，再点击世界方块即可放置。", makeSet: "合成为方块集", remove: "拆除并回收" },
  placement: { waterSurface: "放到水面", replace: "替换当前{{name}}格", overlapGrass: "与草重叠", waterExists: "已有水", above: "放到上方", inventory: "库存 {{count}}" },
};

const stored = typeof window === "undefined" ? null : window.localStorage?.getItem(languageStorageKey);
void i18n.use(initReactI18next).init({ resources: { en: { translation: en }, "zh-CN": { translation: zhCN } }, lng: resolveLanguage(stored), fallbackLng: "en", interpolation: { escapeValue: false }, initAsync: false });

function applyLanguage(language: string): void {
  const resolved = resolveLanguage(language);
  if (typeof document !== "undefined") {
    document.documentElement?.setAttribute?.("lang", resolved);
    if ("title" in document) document.title = i18n.t("meta.title");
    document.querySelector?.('meta[name="description"]')?.setAttribute("content", i18n.t("meta.description"));
  }
  if (typeof window !== "undefined") window.localStorage?.setItem(languageStorageKey, resolved);
}

i18n.on("languageChanged", applyLanguage);
applyLanguage(i18n.language);
export default i18n;
