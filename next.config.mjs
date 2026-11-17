/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite ships assets the bundler cannot trace, so it must stay external or
  // every query fails when DATABASE_URL is unset (the local PGlite path).
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
};

export default nextConfig;
