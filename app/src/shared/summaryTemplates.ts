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
export type SummaryTemplateRun = {
  templateId: string
  title: string
  boundaries?: ConversationBoundary[]
  reports?: ConversationReport[]
}

export type SummaryTemplateRequest = { selection?: string | null; boundaries?: ConversationBoundary[] }

export type TemplateApi = {
  list(): Promise<SummaryTemplate[]>
  save(fields: TemplateFields, id?: string): Promise<SummaryTemplate>
  reset(id: string): Promise<void>
  remove(id: string): Promise<void>
  move(id: string, direction: -1 | 1): Promise<void>
  import(): Promise<void>
  export(id: string): Promise<void>
}
