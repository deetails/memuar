import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { categoryOfKind, type EntityKind } from '../../shared/mask/codes'
import type { EntityResolver, MaskDecisions } from '../../shared/mask/mask'
import type { MaskCounts } from '../../shared/mask/mask'
import type { EntityLookup } from '../../shared/mask/unmask'

/**
 * The code table, in yogurt.db, sealed with the system keychain (safeStorage in mask/ipc.ts): the name a code
 * stands for never exists outside this process in readable form. Lookups happen on the in-memory copy this class
 * builds at startup by decrypting the rows; an entity that will not open (a database restored on another computer)
 * is marked unavailable: its codes are left alone by unmask and counted, never guessed. The mask tables themselves
 * are made by maskTables (main/store.ts), so every database has them and backups know what to do with them.
 */
export type MaskEntity = {
  id: string
  kind: EntityKind
  number: number
  value: string
  /** every key this entity is known by (email, normalized name), for stable codes across meetings */
  keys: Set<string>
  unavailable: boolean
}

export class MaskStore {
  private readonly byId = new Map<string, MaskEntity>()
  private readonly byKey = new Map<string, string>()
  private readonly counters = new Map<EntityKind, number>()

  constructor(private readonly db: DatabaseSync, private readonly seal: (plain: string) => string, private readonly open: (sealed: string) => string | null) {
    this.load()
    this.tidy()
  }

  /** the encrypted rows become the in-memory table; what will not open is kept as unavailable, never dropped here */
  private load() {
    for (const row of this.db.prepare('SELECT id, kind, number, value_enc, variants_enc FROM mask_entities').all() as Array<Record<string, unknown>>) {
      const kind = String(row.kind) as EntityKind
      const entity: MaskEntity = { id: String(row.id), kind, number: Number(row.number), value: '', keys: new Set(), unavailable: false }
      const value = this.tryOpen(String(row.value_enc))
      if (value == null) entity.unavailable = true
      else entity.value = value
      const variants = this.tryOpen(String(row.variants_enc))
      if (variants) {
        try {
          const saved = JSON.parse(variants) as { forms?: string[]; keys?: string[] }
          for (const key of saved.keys ?? []) { entity.keys.add(key); this.remember(key, entity) }
          if (!entity.value && saved.forms?.length) entity.value = saved.forms[0]
        } catch { /* a damaged row is an unavailable row */ }
      }
      this.byId.set(entity.id, entity)
      this.counters.set(kind, Math.max(this.counters.get(kind) ?? 0, entity.number))
    }
  }

  private tryOpen(sealed: unknown): string | null {
    // SQLite hands Buffer columns back as Uint8Array; the cipher speaks strings
    const text = typeof sealed === 'string' ? sealed : Buffer.from(sealed as Uint8Array).toString()
    try { return this.open(text) } catch { return null }
  }

  /** an entity no meeting points at is unreachable: gone (import leftovers included). A meeting's own entities
   *  are linked the moment the mask runs over it (prepare, copy, export), so this only ever removes leftovers. */
  private tidy() {
    this.db.exec('DELETE FROM mask_entities WHERE NOT EXISTS (SELECT 1 FROM mask_meeting_entities WHERE entity_id = mask_entities.id)')
    for (const id of [...this.byId.keys()]) {
      const kept = this.db.prepare('SELECT 1 FROM mask_meeting_entities WHERE entity_id = ?').get(id)
      if (!kept) {
        const entity = this.byId.get(id)!
        this.byId.delete(id)
        for (const key of entity.keys) if (this.byKey.get(key) === id) this.byKey.delete(key)
      }
    }
  }

  /** the entity a key stands for, created when it is new; the resolver the engine asks */
  readonly resolve: EntityResolver = (kind, key, value, aliases = []) => {
    const all = [key, ...aliases]
    for (const k of all) {
      const id = this.byKey.get(k)
      if (id) {
        const entity = this.byId.get(id)!
        const added = all.filter((x) => !entity.keys.has(x))
        if (added.length && !entity.unavailable) {
          for (const a of added) { entity.keys.add(a); this.remember(a, entity) }
          this.save(entity)
        }
        return entity
      }
    }
    const entity: MaskEntity = { id: randomUUID(), kind, number: (this.counters.get(kind) ?? 0) + 1, value, keys: new Set(all), unavailable: false }
    this.counters.set(kind, entity.number)
    this.byId.set(entity.id, entity)
    for (const a of all) this.remember(a, entity)
    this.save(entity)
    return entity
  }

  private remember(key: string, entity: MaskEntity) { this.byKey.set(key, entity.id) }

  private save(entity: MaskEntity) {
    this.db.prepare('INSERT OR REPLACE INTO mask_entities (id, kind, number, value_enc, variants_enc, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(entity.id, entity.kind, entity.number, this.seal(entity.value), this.seal(JSON.stringify({ forms: [entity.value], keys: [...entity.keys] })), Date.now())
  }

  /** the unmask lookup: the initial form, null when the number is not in the table, 'unavailable' when sealed shut */
  readonly lookup: EntityLookup = (kind, number) => {
    for (const entity of this.byId.values()) if (entity.kind === kind && entity.number === number) {
      if (entity.unavailable) return 'unavailable'
      return entity.value
    }
    return null
  }

  /** what one meeting masked: the links are written once the entities are shown (prepare) or sent (copy, save) */
  linkToMeeting(meetingId: string, entityIds: string[]) {
    const add = this.db.prepare('INSERT OR IGNORE INTO mask_meeting_entities (meeting_id, entity_id) VALUES (?, ?)')
    const exists = this.db.prepare('SELECT 1 FROM mask_entities WHERE id = ?')
    for (const id of entityIds) if (exists.get(id)) add.run(meetingId, id)
  }

  /** read the table again (the orphan trigger may have removed rows while the app ran) */
  reload() {
    this.byId.clear(); this.byKey.clear(); this.counters.clear()
    this.load()
  }

  /** the person's decisions for a meeting, decrypted; empty when there are none */
  decisions(meetingId: string): MaskDecisions {
    const row = this.db.prepare('SELECT decisions_enc FROM mask_decisions WHERE meeting_id = ?').get(meetingId) as { decisions_enc?: unknown } | undefined
    if (!row?.decisions_enc) return { hide: [], keep: [], brand: [], marks: [] }
    const plain = this.tryOpen(row.decisions_enc)
    if (plain == null) return { hide: [], keep: [], brand: [], marks: [] }
    try {
      const saved = JSON.parse(plain) as Partial<MaskDecisions>
      return { hide: saved.hide ?? [], keep: saved.keep ?? [], brand: saved.brand ?? [], marks: saved.marks ?? [] }
    } catch { return { hide: [], keep: [], brand: [], marks: [] } }
  }

  saveDecisions(meetingId: string, decisions: MaskDecisions) {
    this.db.prepare('INSERT OR REPLACE INTO mask_decisions (meeting_id, decisions_enc) VALUES (?, ?)').run(meetingId, this.seal(JSON.stringify(decisions)))
  }

  /** how many entities of each group there are: numbers only, never names */
  /** how many entities of each group there are (cut and attention are zero here: the table has no lines) */
  counts(): MaskCounts {
    const counts: MaskCounts = { people: 0, companies: 0, contacts: 0, places: 0, amounts: 0, other: 0, cutLines: 0, attention: 0 }
    const keys: Record<string, keyof MaskCounts> = { person: 'people', company: 'companies', place: 'places', email: 'contacts', phone: 'contacts', link: 'contacts', amount: 'amounts', other: 'other' }
    for (const entity of this.byId.values()) counts[keys[entity.kind]]++
    return counts
  }

  /** entities marked unavailable (a restored database): a count, never a name */
  unavailableCount(): number {
    let n = 0
    for (const entity of this.byId.values()) if (entity.unavailable) n++
    return n
  }

  /** which entities this meeting used (to link after a copy) */
  meetingEntities(meetingId: string): string[] {
    return (this.db.prepare('SELECT entity_id FROM mask_meeting_entities WHERE meeting_id = ?').all(meetingId) as Array<{ entity_id: string }>).map((r) => r.entity_id)
  }

  /** the whole table for the read-only view in Settings: the code's kind and number, and the value it stands for.
   *  Asked for only by the person's own click; unavailable rows keep an empty value, never a guess. */
  list(): Array<{ kind: EntityKind; number: number; value: string; unavailable: boolean }> {
    return [...this.byId.values()]
      .sort((a, b) => a.kind.localeCompare(b.kind) || a.number - b.number)
      .map((e) => ({ kind: e.kind, number: e.number, value: e.unavailable ? '' : e.value, unavailable: e.unavailable }))
  }
}

export { categoryOfKind }
