export const adminAuth = (env) => (req, res, next) =>
  env.ADMIN_TOKEN && req.headers.authorization === `Bearer ${env.ADMIN_TOKEN}`
    ? next()
    : res.sendStatus(401);
