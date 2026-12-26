export function updateCase(events, { ndrId, tenant, note, closed, assignee }) {
  const e = Object.values(events ?? {}).find(
    (x) => x.ndr_id === ndrId && (x.tenant ?? "") === (tenant ?? ""),
  );
  if (!e) return null;
  if (typeof note === "string") e.note = note.slice(0, 500);
  if (typeof assignee === "string") e.assignee = assignee.trim().slice(0, 60);
  if (typeof closed === "boolean") e.case_closed = closed;
  return e;
}
