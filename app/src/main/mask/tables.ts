import type { DatabaseSync } from 'node:sqlite'

/**
 * The mask's tables in yogurt.db (see main/store.ts, which calls this from its migrations). Everything the mask
 * keeps about the world is ciphertext here (safeStorage, main/mask/ipc.ts): the name a code stands for, the forms
 * it was seen in, the person's decisions for a meeting. What is only a link is a link:
 *
 *  mask_entities        one row per coded thing: kind + number + the encrypted value and its keys
 *  mask_meeting_entities  which meeting a code appeared in (deleted with the meeting; the trigger below removes
 *                        an entity whose last meeting is gone, so nothing outlives its meetings)
 *  mask_decisions       the person's hide/keep/brand answers and manual marks for one meeting, encrypted
 *
 * The first two are backup tables: mask_meeting_entities belongs to a meeting (found by its foreign key, backup.ts),
 * mask_entities is carried on its own (carriedTables). Decisions travel with their meeting.
 */
export function maskTables(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS mask_entities (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, number INTEGER NOT NULL,
      value_enc TEXT NOT NULL, variants_enc TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS mask_entities_kind_number ON mask_entities(kind, number);
    CREATE TABLE IF NOT EXISTS mask_meeting_entities (
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      entity_id TEXT NOT NULL REFERENCES mask_entities(id) ON DELETE CASCADE,
      PRIMARY KEY (meeting_id, entity_id));
    CREATE TABLE IF NOT EXISTS mask_decisions (
      meeting_id TEXT PRIMARY KEY REFERENCES meetings(id) ON DELETE CASCADE, decisions_enc TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS mask_orphan_entities AFTER DELETE ON mask_meeting_entities BEGIN
      DELETE FROM mask_entities WHERE id = old.entity_id
        AND NOT EXISTS (SELECT 1 FROM mask_meeting_entities WHERE entity_id = old.entity_id);
    END;
  `)
}
