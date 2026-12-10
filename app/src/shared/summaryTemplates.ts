export type TemplateFields = {
  title: string
  description?: string
  prompt: string
  rules: { kind: 'contains' | 'glob'; pattern: string }[]
  participants: string[]
  peopleCount?: number
  upperBound: boolean
  multiSession: boolean
  recap: boolean
}

export type SummaryTemplate = TemplateFields & { id: string; builtin?: boolean; customized?: boolean }
export type ConversationBoundary = { ms: number; uncertain: boolean }
export type ConversationReport = { start: number; end: number; markdown: string; source: string }
/** Why this template was chosen when the notes were written. */
export type TemplateChoiceReason = 'rule' | 'manual' | 'duration' | 'default'
export type SummaryTemplateRun = {
  templateId: string
  title: string
  boundaries?: ConversationBoundary[]
  reports?: ConversationReport[]
  /** stored with the run; older runs have none and show no hint */
  reason?: TemplateChoiceReason
  rule?: { kind: 'contains' | 'glob'; pattern: string }
}
export type TemplateTitleRule = import('./titleRules').TemplateTitleRule
export type TemplateChoice = { templateId: string; title: string; reason: TemplateChoiceReason; rule?: { kind: 'contains' | 'glob'; pattern: string } }

export type SummaryTemplateRequest = { selection?: string | null; boundaries?: ConversationBoundary[] }

export type TemplateApi = {
  list(): Promise<SummaryTemplate[]>
  save(fields: TemplateFields, id?: string): Promise<SummaryTemplate>
  reset(id: string): Promise<void>
  remove(id: string): Promise<void>
  move(id: string, direction: -1 | 1): Promise<void>
  import(): Promise<void>
  export(id: string): Promise<void>
  /** the ordered title rules shared by all templates */
  titleRules(): Promise<import('./titleRules').TemplateTitleRule[]>
  saveTitleRules(rules: import('./titleRules').TemplateTitleRule[]): Promise<boolean>
  /** the same choice Automatic makes, with the reason, for Settings' title checker */
  checkTitle(title: string, durationMs: number): Promise<TemplateChoice>
}
