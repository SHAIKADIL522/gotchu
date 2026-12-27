import fs from "node:fs";
import { createActions } from "./actions.js";
// Postgres when DATABASE_URL is set (one JSONB row), otherwise a local file. Single server process only.
export async function createStore(file, url) {
  let db,
    pool,
    queue = Promise.resolve();
  if (url) {
    const { default: pg } = await import("pg");
    pool = new pg.Pool({ connectionString: url });
    pool.on("error", (e) => console.error("pg pool error:", e.message));
    await pool.query(
      "CREATE TABLE IF NOT EXISTS gotchu_state (id int PRIMARY KEY, data jsonb NOT NULL)",
    );
    db = (await pool.query("SELECT data FROM gotchu_state WHERE id=1")).rows[0]
      ?.data;
  } else if (file && fs.existsSync(file))
    db = JSON.parse(fs.readFileSync(file, "utf8"));
  db = { keys: {}, optOut: {}, optOutPhones: {}, chats: {}, ...db };
  db.optOutPhones ??= {};
  const persist = async (snapshot) => {
    const json = JSON.stringify(snapshot);
    if (pool)
      return pool.query(
        "INSERT INTO gotchu_state VALUES (1,$1) ON CONFLICT (id) DO UPDATE SET data=$1",
        [json],
      );
    if (file) fs.writeFileSync(file, json);
  };
  const save = () => {
    // Snapshot at execution time, not call time, so queued saves cannot persist stale state.
    const run = queue.then(() => persist(JSON.parse(JSON.stringify(db))));
    queue = run.catch(() => {});
    return run;
  };
  const transaction = async (mutate) => {
    const run = queue.then(async () => {
      const draft = JSON.parse(JSON.stringify(db));
      await mutate(draft);
      await persist(draft);
      // Re-apply to live state (mutate must be synchronous and repeatable). Copying the draft back
      // would erase STOPs, messages and keys that changed while the write was in flight.
      mutate(db);
    });
    queue = run.catch(() => {});
    return run;
  };
  const actions = await createActions({ db, save, pool });
  return { db, save, transaction, actions };
}
