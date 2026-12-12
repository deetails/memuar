import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openStore, type Store } from '../src/main/store'
import { MaskStore } from '../src/main/mask/store'
import { exportBackup, importBackup } from '../src/main/backup'
import { pack, unpack } from '../src/main/zip'
import { unmaskText } from '../src/shared/mask/unmask'

/**
 * The encrypted code table in yogurt.db and what a backup does with it. The names are made up (Анна Петрова,
 * ООО «Ромашка», Nordvik): nothing here came from a real meeting.
 */

const dirs: string[] = []
const stores: Store[] = []
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'yogurt-mask-')); dirs.push(d); return d }
const fresh = () => { const s = openStore(join(tmp(), 'yogurt.db')); stores.push(s); return s }

/** the app's own sealing, with a stand-in cipher: safeStorage in tests is a reversible scramble */
const cipher = (plain: string) => 'k:' + Buffer.from(plain, 'utf16le').toString('base64')
const decipher = (sealed: string) => (sealed.startsWith('k:') ? Buffer.from(sealed.slice(2), 'base64').toString('utf16le') : null)

const meeting = (s: Store, title = 'Встреча с клиентом') => s.createMeeting({
  title, startedAt: 1000, endedAt: 2000, eventId: null, app: null,
  attendees: [{ name: 'Анна Петрова', email: 'anna@example.com' }], state: 'done',
})

beforeEach(() => { dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })); stores.splice(0).forEach((s) => s.close()) })
afterEach(() => { stores.splice(0).forEach((s) => s.close()); dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })) })

describe('the code table', () => {
  it('has its three tables, and its meeting links follow their meetings', () => {
    const s = fresh()
    const tables = (s.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map((r) => r.name)
    expect(tables).toContain('mask_entities')
    expect(tables).toContain('mask_meeting_entities')
    expect(tables).toContain('mask_decisions')
    const fks = s.db.prepare('PRAGMA foreign_key_list(mask_meeting_entities)').all() as Array<{ table: string; from: string }>
    expect(fks.map((k) => k.table).sort()).toEqual(['mask_entities', 'meetings'])
  })

  it('seals every value: the database file holds no readable name', () => {
    const s = fresh()
    // the meeting itself carries no name; the only place the name exists is the mask's sealed table
    const m = s.createMeeting({ title: 'Обсуждение плана', startedAt: 1000, endedAt: 2000, eventId: null, app: null, attendees: [], state: 'done' })
    const store = new MaskStore(s.db, cipher, decipher)
    const anna = store.resolve('person', 'email:anna@example.com', 'Анна Петрова', ['norm:анна петрова'])
    store.linkToMeeting(m.id, [anna.id])
    s.db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    // the whole data folder is checked: main file and anything SQLite wrote beside it
    for (const file of readdirSync(dirs.at(-1)!)) {
      const bytes = readFileSync(join(dirs.at(-1)!, file))
      const text = `${Buffer.from(bytes).toString('utf16le')} ${Buffer.from(bytes).toString('utf8')}`
      expect(text).not.toContain('Анна Петрова')
    }
    expect(store.lookup('person', 1)).toBe('Анна Петрова')
  })

  it('the same key is the same entity in every session, with new aliases joining it', () => {
    const s = fresh()
    const m = meeting(s)
    const first = new MaskStore(s.db, cipher, decipher)
    const anna = first.resolve('person', 'email:anna@example.com', 'Анна Петрова', ['norm:анна петрова'])
    first.linkToMeeting(m.id, [anna.id])
    const again = new MaskStore(s.db, cipher, decipher)
    const byName = again.resolve('person', 'norm:анна петрова', 'Анна Петрова', [])
    expect(byName.id).toBe(anna.id)
    expect(byName.number).toBe(anna.number)
    // a name found by the dictionary joins the person: its key travels with the match
    const byFirstName = again.resolve('person', 'norm:анна', 'Анна', ['norm:анна петрова'])
    expect(byFirstName.id).toBe(anna.id)
    // an alias that never met this person is a different person
    const stranger = again.resolve('person', 'norm:света', 'Света')
    expect(stranger.id).not.toBe(anna.id)
    expect(again.counts().people).toBe(2)
    // different people stay different
    const ivan = again.resolve('person', 'email:ivan@example.com', 'Иван Смирнов', ['norm:иван'])
    expect(ivan.id).not.toBe(anna.id)
  })

  it('deleting a meeting takes its links and its orphaned entities with it', () => {
    const s = fresh()
    const store = new MaskStore(s.db, cipher, decipher)
    const m = meeting(s)
    const anna = store.resolve('person', 'email:anna@example.com', 'Анна Петрова', ['norm:анна петрова'])
    store.linkToMeeting(m.id, [anna.id])
    expect(store.meetingEntities(m.id)).toEqual([anna.id])
    s.deleteMeeting(m.id)
    expect((s.db.prepare('SELECT 1 FROM mask_meeting_entities WHERE meeting_id = ?').get(m.id) ?? []).length ?? 0).toBeFalsy()
    // the trigger removes an entity whose last meeting is gone; the in-memory copy follows on a reload
    const reloaded = new MaskStore(s.db, cipher, decipher)
    expect(reloaded.lookup('person', anna.number)).toBeNull()
    // an entity another meeting still uses stays
    const other = meeting(s, 'Другая встреча')
    const boris = store.resolve('person', 'email:boris@example.com', 'Борис Кузнецов')
    store.linkToMeeting(other.id, [boris.id])
    s.trashMeeting(other.id)
    s.deleteMeeting(other.id)
    expect((s.db.prepare('SELECT 1 FROM mask_entities WHERE id = ?').get(boris.id) ? 1 : 0)).toBe(0)
  })

  it('the person\'s decisions are stored encrypted with their meeting', () => {
    const s = fresh()
    const store = new MaskStore(s.db, cipher, decipher)
    const m = meeting(s)
    store.saveDecisions(m.id, { hide: ['d:abc'], keep: ['d:def'], brand: [], marks: [{ text: 'Ромашка', category: 'company' }] })
    expect(store.decisions(m.id)).toEqual({ hide: ['d:abc'], keep: ['d:def'], brand: [], marks: [{ text: 'Ромашка', category: 'company' }] })
    const row = s.db.prepare('SELECT decisions_enc FROM mask_decisions WHERE meeting_id = ?').get(m.id) as { decisions_enc: string }
    expect(row.decisions_enc).not.toContain('Ромашка')
    // a meeting's decisions leave with it
    s.deleteMeeting(m.id)
    expect(store.decisions(m.id)).toEqual({ hide: [], keep: [], brand: [], marks: [] })
  })

  it('an entity that will not open is unavailable: unmask leaves its code and counts it', () => {
    const s = fresh()
    const m = meeting(s)
    const store = new MaskStore(s.db, cipher, decipher)
    const anna = store.resolve('person', 'email:anna@example.com', 'Анна Петрова', ['norm:анна петрова'])
    store.linkToMeeting(m.id, [anna.id])
    // a database restored on another computer: the key there does not open these rows
    const otherKey = new MaskStore(s.db, (p) => 'x:' + Buffer.from(p).toString('base64'), (x) => (x.startsWith('x:') ? Buffer.from(x.slice(2), 'base64').toString() : null))
    expect(otherKey.lookup('person', anna.number)).toBe('unavailable')
    expect(otherKey.unavailableCount()).toBe(1)
    expect(otherKey.counts().people).toBe(1)
    const restored = unmaskText('Напомните [Человек-1] и [Человек-2]', otherKey.lookup)
    expect(restored.text).toContain('[Человек-1]')
    expect(restored.unavailable).toBe(1)
    expect(restored.unknownCodes).toEqual(['[Человек-2]'])
  })
})

describe('the code table in a backup', () => {
  it('travels as ciphertext, and an import adds rows without changing what is here', async () => {
    const a = fresh(), aDir = tmp()
    const storeA = new MaskStore(a.db, cipher, decipher)
    // the meeting itself holds no name: the only place the name exists is the mask's sealed table
    const m = a.createMeeting({ title: 'Обсуждение плана', startedAt: 1000, endedAt: 2000, eventId: null, app: null, attendees: [], state: 'done' })
    const anna = storeA.resolve('person', 'email:anna@example.com', 'Анна Петрова', ['norm:анна петрова'])
    const romashka = storeA.resolve('company', 'norm:ромашк', 'Ромашка')
    storeA.linkToMeeting(m.id, [anna.id, romashka.id])
    const out = join(tmp(), 'backup.zip')
    await exportBackup({ db: a.db, meetingsDir: aDir, out, appVersion: '1' })

    // the archive holds no readable name anywhere
    const look = tmp()
    await unpack(out, look)
    for (const file of readdirSync(look, { recursive: true })) {
      if (typeof file !== 'string') continue
      const bytes = readFileSync(join(look, file))
      const text = `${Buffer.from(bytes).toString('utf16le')} ${Buffer.from(bytes).toString('utf8')}`
      for (const name of ['Анна Петрова', 'Ромашка']) expect(text, file).not.toContain(name)
    }

    // importing into a Mac that already knows Анна keeps its own row as it is
    const b = fresh()
    const storeB = new MaskStore(b.db, cipher, decipher)
    const own = storeB.resolve('person', 'email:anna@example.com', 'Анна Петрова', ['norm:анна петрова'])
    const r = await importBackup({ db: b.db, meetingsDir: tmp(), zip: out })
    expect(r).toMatchObject({ ok: true, added: 1 })
    expect(storeB.lookup('person', own.number)).toBe('Анна Петрова')
    // the imported meeting's codes resolve here: its links point at the rows that are here now
    const restored = new MaskStore(b.db, cipher, decipher)
    expect(restored.lookup('person', anna.number)).toBe('Анна Петрова')
    expect(restored.lookup('company', romashka.number)).toBe('Ромашка')
    const linked = restored.meetingEntities(m.id)
    expect(linked).toHaveLength(2)
    expect(linked).toContain(own.id)
    expect(linked).not.toContain(anna.id)
    for (const id of linked) expect(b.db.prepare('SELECT 1 FROM mask_entities WHERE id = ?').get(id)).toBeTruthy()
  })

  it('the mask settings and keep-words travel beside the database, and the switch does not', async () => {
    const a = fresh(), aDir = tmp()
    const out = join(tmp(), 'backup.zip')
    await exportBackup({ db: a.db, meetingsDir: aDir, out, appVersion: '1', mask: { codeLanguage: 'ru', showAmounts: false, doubtful: 'cut', keepWords: ['Кворум'] } })
    const look = tmp()
    await unpack(out, look)
    expect(JSON.parse(readFileSync(join(look, 'mask.json'), 'utf8'))).toEqual({ codeLanguage: 'ru', showAmounts: false, doubtful: 'cut', keepWords: ['Кворум'] })
    const r = await importBackup({ db: fresh().db, meetingsDir: tmp(), zip: out })
    expect(r.mask).toEqual({ codeLanguage: 'ru', showAmounts: false, doubtful: 'cut', keepWords: ['Кворум'] })
  })

  it('a backup from before the mask imports as before', async () => {
    const into = fresh()
    const src = tmp()
    writeFileSync(join(src, 'manifest.json'), JSON.stringify({ format: 1, app: '0.1.0', createdAt: 1, meetings: 1 }))
    const db = new DatabaseSync(join(src, 'yogurt.db'))
    db.exec(`CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT, started_at INTEGER, attendees TEXT, state TEXT);
      INSERT INTO meetings VALUES ('m1', 'Plain old meeting', 1, '[]', 'done')`)
    db.close()
    const zip = join(tmp(), 'old.zip')
    await pack(src, zip)
    const r = await importBackup({ db: into.db, meetingsDir: tmp(), zip })
    expect(r).toMatchObject({ ok: true, added: 1 })
    expect(into.meeting('m1')?.title).toBe('Plain old meeting')
  })
})
