import { beforeEach, describe, expect, it } from 'vitest';

import { listAnnouncements } from '../announcements/store.js';
import { listEveryCourse } from '../courses/store.js';
import { listEveryPerson } from '../people/store.js';
import { listPolicies } from '../policies/store.js';
import { bootstrap, createEphemeralDatabase, deleteSeededContent, once, type Db } from './client.js';
import { MIGRATIONS } from './migrations.js';

/**
 * The empty-lists seam (#197). The migrations seed a full catalogue, staff
 * list, announcement history and policy set, so on any ordinary database the
 * four admin lists are never empty — which is exactly why their empty states
 * would otherwise ship untested. `deleteSeededContent` is what the suite server
 * runs under `E2E_EMPTY_LISTS`; what matters here is that it leaves all four
 * lists empty, in an order the foreign keys allow (a course points at its
 * teacher, a policy version at its policy).
 */
let db: Db;

// Opening the database is a `beforeEach`, as `src/lib/admin/store.test.ts` does
// it: migrating a fresh PGlite outlasts a test's own budget on a loaded
// machine, and a hook has its own.
beforeEach(async () => {
  db = await createEphemeralDatabase();
});

/**
 * A PGlite with nothing applied, and every SQL string it is sent, in order.
 * Every drizzle query on PGlite goes through `client.query`, so this sees the
 * applied-ids select and each migration statement alike.
 */
async function unmigratedDatabase(): Promise<{ raw: Db; sent: string[] }> {
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const client = new PGlite();
  const sent: string[] = [];
  const query = client.query.bind(client);
  client.query = ((text: string, ...rest: unknown[]) => {
    sent.push(text);
    return (query as (...args: unknown[]) => unknown)(text, ...rest);
  }) as typeof client.query;
  return { raw: drizzle(client) as unknown as Db, sent };
}

const migrationStatements = new Set(MIGRATIONS.flatMap((m) => m.statements));
const statementsIn = (sent: string[]) => sent.filter((text) => migrationStatements.has(text));
const firstStatements = MIGRATIONS.map((m) => m.statements[0]!);

describe('migrating on first use (#47)', () => {
  it('applies each migration exactly once when two requests arrive cold together', async () => {
    const { raw, sent } = await unmigratedDatabase();
    const getDb = once(() => bootstrap(raw, {}));

    const [a, b] = await Promise.all([getDb(), getDb()]);

    expect(a).toBe(b);
    const counts = firstStatements.map((s) => sent.filter((text) => text === s).length);
    expect(counts).toEqual(firstStatements.map(() => 1));
  });
});

describe('deleteSeededContent', () => {
  it('empties all four seeded lists without tripping a foreign key', async () => {
    await deleteSeededContent(db);

    expect(await listEveryCourse(db)).toEqual([]);
    expect(await listEveryPerson(db)).toEqual([]);
    expect(await listAnnouncements(db)).toEqual([]);
    expect(await listPolicies(db)).toEqual([]);
  });
});
