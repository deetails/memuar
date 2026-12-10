import type { TitleRule } from './titleRules'

/** A folder rule: the first matching rule files a meeting that has no folder yet. */
export type FolderRule = TitleRule & { folderId: string }
/** How many meetings the rules would add to each folder. */
export type FolderRulePreview = { folderId: string; folderName: string; count: number }
