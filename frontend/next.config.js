const backend = (process.env.BACKEND_URL || "http://localhost:4000").replace(
  /\/$/,
  "",
);
module.exports = {
  turbopack: { root: __dirname },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${backend}/api/:path*` }];
  },
};