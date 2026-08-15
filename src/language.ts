export const supportedLanguages = ["en", "zh-CN"] as const;
export type AppLanguage = (typeof supportedLanguages)[number];
export const defaultLanguage: AppLanguage = "en";
export const languageStorageKey = "voxel-island-builder.language";

export function resolveLanguage(value: string | null | undefined): AppLanguage {
  return supportedLanguages.includes(value as AppLanguage) ? value as AppLanguage : defaultLanguage;
}
