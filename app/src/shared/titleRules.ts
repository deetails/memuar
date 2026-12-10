/** How a title rule matches a meeting's title: a substring, or a wildcard mask written after "=". */
export type TitleRuleKind = 'contains' | 'glob'
export type TitleRule = { id: string; kind: TitleRuleKind; pattern: string }
/**
 * One rule by title: the template to use, the folder to file the meeting into, and who is expected.
 * Participants and the count used to live on the template; they are kept optional there for older files and
 * migrated onto the rules a template already has.
 */
export type TemplateTitleRule = TitleRule & {
  templateId: string
  folderId?: string
  participants?: string[]
  peopleCount?: number
  /** true: the count is a maximum, false: exactly that many people */
  upperBound?: boolean
}

export type RulePeople = { participants: string[]; peopleCount?: number; upperBound: boolean }

/** The people a rule knows, or the template's older fields when the rule has none. */
export function rulePeople(rule: Pick<TemplateTitleRule, 'participants' | 'peopleCount' | 'upperBound'> | undefined, template?: { participants?: string[]; peopleCount?: number; upperBound?: boolean }): RulePeople {
  return {
    participants: rule?.participants !== undefined ? rule.participants : template?.participants ?? [],
    peopleCount: rule?.peopleCount !== undefined ? rule.peopleCount : template?.peopleCount,
    upperBound: rule?.upperBound !== undefined ? rule.upperBound : template?.upperBound ?? false,
  }
}

/** The most speakers diarization may find, less the recording owner when they are not on the diarized track. */
export function diarizationLimit(people: RulePeople, ownerOnTrack: boolean): { count: number; upperBound: boolean } | undefined {
  if (!people.peopleCount) return undefined
  const count = ownerOnTrack ? people.peopleCount : Math.max(1, people.peopleCount - 1)
  return { count, upperBound: people.upperBound }
}

export const foldTitle = (value: string) => value.normalize('NFKC').toLowerCase()

/** Wildcards are matched in order. All other characters are literal. */
function glob(line: string, mask: string): boolean {
  let i = 0, j = 0, star = -1, retry = 0
  while (i < line.length) {
    if (mask[j] === '*') { star = j++; retry = i }
    else if (mask[j] === '?' || mask[j] === line[i]) { i++; j++ }
    else if (star !== -1) { j = star + 1; i = ++retry }
    else return false
  }
  while (mask[j] === '*') j++
  return j === mask.length
}

export function matchesTitle(kind: TitleRuleKind, pattern: string, title: string): boolean {
  const value = foldTitle(pattern)
  if (kind === 'contains') return foldTitle(title).includes(value)
  return glob(foldTitle(title), value)
}

/** The first rule in the explicit order that matches, or none. */
export function firstMatchingRule<T extends Pick<TitleRule, 'kind' | 'pattern'>>(rules: readonly T[], title: string): T | undefined {
  return rules.find(rule => matchesTitle(rule.kind, rule.pattern, title))
}
