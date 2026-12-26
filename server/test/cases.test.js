import test from "node:test";
import assert from "node:assert";
import { updateCase } from "../src/services/cases.js";
test("case note and close are stored for the matching tenant only", () => {
  const events = { a: { ndr_id: "1", tenant: "t" } };
  assert.equal(
    updateCase(events, { ndrId: "1", tenant: "x", closed: true }),
    null,
  );
  updateCase(events, { ndrId: "1", tenant: "t", note: "called", closed: true });
  assert.deepEqual([events.a.note, events.a.case_closed], ["called", true]);
});
