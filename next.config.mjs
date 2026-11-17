/** @type {import('next').NextConfig} */
const nextConfig = {
  // PGlite ships assets the bundler cannot trace, so it must stay external or
  // every query fails when DATABASE_URL is unset (the local PGlite path).
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Production never opens PGlite. Leaving the WASM package in the function
  // makes cold starts large and can fail the deploy size limit.
  outputFileTracingExcludes: process.env.VERCEL
    ? { "*": ["./node_modules/@electric-sql/**"] }
    : undefined,
};

export default nextConfig;
