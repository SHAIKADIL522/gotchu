import { updateCase } from "../services/cases.js";
export const caseRoute = (store) => async (req, res, next) => {
  try {
    const e = updateCase(store.db.ndrEvents, req.body ?? {});
    if (!e) return res.sendStatus(404);
    await store.save();
    res.json(e);
  } catch (err) {
    next(err);
  }
};
