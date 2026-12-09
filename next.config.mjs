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
  // Next trusts only `localhost` for dev resources by default. Agents and
  // previews open 127.0.0.1, which Next then treats as cross-origin: its HMR
  // socket is refused and the page renders without hydrating, so the shop never
  // starts. This is development only; production is unaffected.
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
