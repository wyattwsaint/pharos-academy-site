import { beforeEach, describe, expect, it, vi } from 'vitest';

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

// The 30s the config gives hooks, here given to the tests: migrating a fresh
// PGlite *is* the behaviour under test, so it happens inside `it`, not a hook.
describe('migrating on first use (#47)', { timeout: 30_000 }, () => {
  it('applies each migration exactly once when two requests arrive cold together', async () => {
    const { raw, sent } = await unmigratedDatabase();
    const getDb = once(() => bootstrap(raw, {}));

    const [a, b] = await Promise.all([getDb(), getDb()]);

    expect(a).toBe(b);
    const counts = firstStatements.map((s) => sent.filter((text) => text === s).length);
    expect(counts).toEqual(firstStatements.map(() => 1));
  });

  it('issues no migration statement when SKIP_RUNTIME_MIGRATIONS is set', async () => {
    const { raw, sent } = await unmigratedDatabase();

    await bootstrap(raw, { SKIP_RUNTIME_MIGRATIONS: '1' });

    expect(sent).toEqual([]);
  });

  it('says in the log that it ran, and what it applied', async () => {
    const { raw } = await unmigratedDatabase();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});

    await bootstrap(raw, {});
    await bootstrap(raw, {});

    expect(info.mock.calls.map((call) => call.join(' '))).toEqual([
      `[db] bootstrap applied ${MIGRATIONS.length} migration(s): ${MIGRATIONS.map((m) => m.id).join(', ')}`,
      '[db] bootstrap: schema up to date',
    ]);
    info.mockRestore();
  });

  it('sends only the applied-ids query to an up-to-date database', async () => {
    const { raw, sent } = await unmigratedDatabase();
    await bootstrap(raw, {});
    sent.length = 0;

    await bootstrap(raw, {});

    expect(statementsIn(sent)).toEqual([]);
    expect(sent.filter((text) => /from "_migrations"/.test(text))).toHaveLength(1);
  });

  it('rejects when a migration fails, and the next caller tries again', async () => {
    const { raw } = await unmigratedDatabase();
    const execute = raw.execute.bind(raw);
    const first = JSON.stringify(firstStatements[0]).slice(1, -1);
    let failing = true;
    raw.execute = ((query: Parameters<typeof execute>[0]) =>
      failing && JSON.stringify(query).includes(first)
        ? Promise.reject(new Error('relation already broken'))
        : execute(query)) as typeof raw.execute;
    const getDb = once(() => bootstrap(raw, {}));

    await expect(getDb()).rejects.toThrow('relation already broken');
    failing = false;
    await expect(getDb()).resolves.toBe(raw);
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
