/** How a title rule matches a meeting's title: a substring, or a wildcard mask written after "=". */
export type TitleRuleKind = 'contains' | 'glob'
export type TitleRule = { id: string; kind: TitleRuleKind; pattern: string }
export type TemplateTitleRule = TitleRule & { templateId: string }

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
