/* The byte ceiling for AGENTS.md — a ratchet, not a budget.

   AGENTS.md loads on every turn, so its size is a per-prompt cost that no single
   commit notices. Four feature commits once added 28 KB to it, about half the
   file's peak, because each shipped a paragraph of implementation detail beside
   the code.

   The number is the file's size when it was last ratcheted, so there is no
   headroom to spend. A change that needs more bytes must also cut enough to stay
   at or under it:

       npm run agents:cap          # lower the cap to the current size

   Why a ratchet: a cap set above the file (the first draft used 45 KB against a
   38.7 KB file) quietly re-authorises the growth it exists to prevent — it is a
   budget wearing a cap's name. With the number pinned at the measured size, every
   addition is paid for.

   Why not by pruning: this file is at floor. About 25% of its bytes are backticked
   identifiers, paths and commands and only ~5% is narrative, so compressing prose
   saves little. Detail belongs in `docs/`, with one line and a pointer left behind
   — see `docs/shop-internals.md`.

   Read by two enforcers that must agree, which is why this module exists rather
   than two copies of the number: the gate in `tests/docs-sync.test.mjs` fails the
   commit, and `.cursor/hooks/agents-size-guard.mjs` says so mid-session while
   relocating is still cheap. */

export const AGENTS_CAP = 38621;
