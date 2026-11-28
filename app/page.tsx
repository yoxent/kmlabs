import { appMarkup } from "./generated/markup";
import { resolveDatabaseUrl } from "../lib/database-url.mjs";
import AppScript from "./AppScript";

/* The shop UI is the markup and script from webapp/index.html. Rendering the
   markup here, then starting the script after hydration, keeps React from
   wiping the DOM the script builds.

   A server with no POSTGRES_URL is running the in-memory PGlite database: either
   scripts/pglite-dev.mjs or a main-directory dev run with the URL unset. That is
   never the live shop, so it is flagged on screen — the two are otherwise
   identical, and writing to the wrong one is how the recorded costs were
   destroyed on 2026-11-28.

   Read on the server, per request, rather than baked in at build time: a flag
   fixed at build would say "dev" on a production build that happens to point at
   Postgres, which is worse than saying nothing. */
export const dynamic = "force-dynamic";

export default function Page() {
  const inMemoryDatabase = resolveDatabaseUrl() === "";
  return (
    <>
      {inMemoryDatabase ? (
        <div className="dev-flag" role="status" aria-live="polite">
          <span className="dev-flag-dot" aria-hidden="true" />
          Dev mode
          <span className="dev-flag-sub">test data — not the live shop</span>
        </div>
      ) : null}
      {/* The class is what makes room for the flag: a neighbouring-element
          selector was dropped by the CSS pipeline, a plain class is not. */}
      <div className={inMemoryDatabase ? "dev-shell" : undefined}
        dangerouslySetInnerHTML={{ __html: appMarkup }} />
      <AppScript />
    </>
  );
}
