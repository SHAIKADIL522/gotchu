import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStore } from "../src/store.js";

// Runs in file mode; set TEST_DATABASE_URL to run the same checks against Postgres.
const url = process.env.TEST_DATABASE_URL;
const file = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "gotchu-")),
  "store.json",
);
const open = () => createStore(url ? undefined : file, url);
const chatId = `chat-${Date.now()}`;
const msg = (id, text = "yes") => ({
  id,
  chatId,
  kind: "message",
  body: { text },
});

test("action store", async (t) => {
  const { actions } = await open();
  await t.test("10 simultaneous claims give one winner", async () => {
    const r = await Promise.all(
      Array.from({ length: 10 }, () => actions.claim(msg("m1"))),
    );
    assert.equal(r.filter((x) => x.claimed).length, 1);
    assert.equal(r.filter((x) => x.conflict).length, 0);
  });
  await t.test("same ID with another payload conflicts", async () => {
    assert.equal((await actions.claim(msg("m1", "no"))).conflict, true);
  });
  await t.test("IDs are scoped to their chat", async () => {
    assert.equal(await actions.get("other-chat", "m1"), null);
    assert.equal(await actions.get("__proto__", "m1"), null);
  });
  await t.test("only one caller can retry a failed action", async () => {
    await actions.claim(msg("m2"));
    await actions.move(chatId, "m2", ["processing"], "failed", { error: "x" });
    const r = await Promise.all(
      [1, 2].map(() => actions.move(chatId, "m2", ["failed"], "processing")),
    );
    assert.equal(r.filter(Boolean).length, 1);
  });
  await t.test("after a restart, in-flight rows become checking", async () => {
    const again = await open();
    const rows = (await again.actions.recover()).filter(
      (r) => r.chatId === chatId,
    );
    assert.deepEqual(
      rows.map((r) => [r.id, r.state]),
      [
        ["m1", "checking"],
        ["m2", "checking"],
      ],
    );
  });
});
if (url) test.after(() => process.exit()); // the pool keeps the process alive
