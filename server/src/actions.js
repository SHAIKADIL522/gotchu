// One row per message or TMS action. Postgres table when a pool is given, otherwise store.db.actions.
// IDs are scoped to a chat, so a browser-made ID can never reach another conversation's row.
export const STATES = ["processing", "checking", "failed", "success"];
const stable = (v) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  );
const same = (a, b) => a.kind === b.kind && stable(a.body) === stable(b.body);
const outcome = (row, claimed, wanted) => ({
  claimed,
  conflict: !claimed && !same(row, wanted),
  row,
});

export async function createActions({ db, save, pool }) {
  return pool ? postgres(pool) : memory(db, save);
}

function memory(db, save) {
  db.actions ??= {};
  const copy = (row) => row && structuredClone(row);
  const find = (chatId, id) =>
    Object.hasOwn(db.actions, chatId) && Object.hasOwn(db.actions[chatId], id)
      ? db.actions[chatId][id]
      : null;
  return {
    async claim({ id, chatId, kind, body, tmsKey = null }) {
      const old = find(chatId, id);
      if (old) return outcome(copy(old), false, { kind, body });
      const now = Date.now();
      const row = {
        id,
        chatId,
        kind,
        body: structuredClone(body),
        state: "processing",
        tmsKey,
        result: null,
        createdAt: now,
        updatedAt: now,
      };
      (db.actions[chatId] ??= {})[id] = row; // set before any await, so two callers cannot both claim
      try {
        await save();
      } catch (e) {
        delete db.actions[chatId][id];
        throw e;
      }
      return outcome(copy(row), true);
    },
    async get(chatId, id) {
      return copy(find(chatId, id));
    },
    // Changes state only if it is still one of `from`; returns null if another caller got there first.
    async move(chatId, id, from, state, result = null) {
      const row = find(chatId, id);
      if (!row || !from.includes(row.state)) return null;
      const before = { ...row };
      Object.assign(row, { state, result, updatedAt: Date.now() });
      try {
        await save();
      } catch (e) {
        Object.assign(row, before);
        throw e;
      }
      return copy(row);
    },
    async checking() {
      return Object.values(db.actions)
        .flatMap((x) => Object.values(x))
        .filter((r) => r.state === "checking")
        .sort((a, b) => a.createdAt - b.createdAt)
        .map(copy);
    },
    // Call once at startup: whatever was in flight has an unknown outcome.
    async recover() {
      const rows = Object.values(db.actions).flatMap((x) => Object.values(x));
      for (const r of rows)
        if (r.state === "processing")
          Object.assign(r, { state: "checking", updatedAt: Date.now() });
      await save();
      return this.checking();
    },
  };
}

async function postgres(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS gotchu_actions (
    chat_id text NOT NULL, id text NOT NULL, kind text NOT NULL, body jsonb NOT NULL,
    state text NOT NULL CHECK (state IN ('processing','checking','failed','success')),
    tms_key text, result jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (chat_id, id))`);
  const map = (r) =>
    r && {
      id: r.id,
      chatId: r.chat_id,
      kind: r.kind,
      body: r.body,
      state: r.state,
      tmsKey: r.tms_key,
      result: r.result,
      createdAt: r.created_at.getTime(),
      updatedAt: r.updated_at.getTime(),
    };
  const json = (v) => (v === null ? null : JSON.stringify(v));
  const get = async (chatId, id) =>
    map(
      (
        await pool.query(
          "SELECT * FROM gotchu_actions WHERE chat_id=$1 AND id=$2",
          [chatId, id],
        )
      ).rows[0],
    ) ?? null;
  return {
    get,
    async checking() {
      return (
        await pool.query(
          "SELECT * FROM gotchu_actions WHERE state='checking' ORDER BY created_at",
        )
      ).rows.map(map);
    },
    async claim({ id, chatId, kind, body, tmsKey = null }) {
      const { rows } = await pool.query(
        `INSERT INTO gotchu_actions (chat_id,id,kind,body,state,tms_key)
        VALUES ($1,$2,$3,$4,'processing',$5) ON CONFLICT DO NOTHING RETURNING *`,
        [chatId, id, kind, json(body), tmsKey],
      );
      return rows[0]
        ? outcome(map(rows[0]), true)
        : outcome(await get(chatId, id), false, { kind, body });
    },
    async move(chatId, id, from, state, result = null) {
      const { rows } = await pool.query(
        `UPDATE gotchu_actions SET state=$4, result=$5, updated_at=now()
        WHERE chat_id=$1 AND id=$2 AND state=ANY($3) RETURNING *`,
        [chatId, id, from, state, json(result)],
      );
      return map(rows[0]) ?? null;
    },
    async recover() {
      await pool.query(
        "UPDATE gotchu_actions SET state='checking', updated_at=now() WHERE state='processing'",
      );
      return this.checking();
    },
  };
}
