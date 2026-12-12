/**
 * Names back into a text an AI app wrote from a masked copy: the codes the answer still carries are replaced with
 * the entity's initial form ("Иван", not the case it appeared in), the way the rulebook's unmask does. Codes are
 * understood in any language's words ([Человек-1] and [Person-1] alike), because the table stores kind and number.
 * Codes the table does not know (the AI may have invented one) stay as they are and are reported; entities that no
 * longer open (a database restored on another computer) stay as codes and are counted, never guessed.
 */
import { CODE_RE, parseCode, type EntityKind } from './codes'

/** what the local, encrypted table says a code is; null when the number is unknown, 'unavailable' when it will not open */
export type EntityLookup = (kind: EntityKind, number: number) => string | null | 'unavailable'

export type UnmaskResult = { text: string; restored: number; unknownCodes: string[]; unavailable: number }

export function unmaskText(text: string, lookup: EntityLookup): UnmaskResult {
  const unknown = new Set<string>()
  let restored = 0
  let unavailable = 0
  const out = text.replace(CODE_RE, (token) => {
    const code = parseCode(token)
    if (!code) return token
    const value = lookup(code.kind, code.number)
    if (value === 'unavailable') { unavailable++; return token }
    if (value == null) { unknown.add(token); return token }
    restored++
    return value
  })
  return { text: out, restored, unknownCodes: [...unknown], unavailable }
}
