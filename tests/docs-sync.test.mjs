import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { QUOTATION_SPECS } from "../e2e/quotation-job.mjs";
/* The cap has one owner; the mid-session hook imports the same number. */
import { AGENTS_CAP as AGENTS_CAP_BYTES } from "../lib/agents-size-cap.mjs";

/* Documentation drifts silently. Nothing fails when a doc names a command that was
   renamed, and the person who finds out is whoever follows it and gets "missing
   script". This session produced exactly that: the README claimed 457 tests while
   492 ran, because the count was written down in prose.

   Only the mechanically checkable claims are checked here. Whether the prose is
   still TRUE is not something a test can decide — that is the judgement the
   workflow deliberately keeps with the person doing the work.

   What is checkable:
     - every `npm run <script>` named in a doc exists in package.json
     - a doc does not state a test count, because that changes on every commit
     - the browser-spec count a doc states is the number `e2e:quotation` runs
     - the specs AGENTS.md lists are the ones `e2e:quotation` runs

   The second is a rule rather than a check on a number: a count that is not written
   down cannot be wrong. Where the number matters, point at `npm test`, which prints
   it. */

const readme = await readFile("README.md", "utf8");
const agents = await readFile("AGENTS.md", "utf8");
/* The one spec that describes a rule the code no longer has, so its claims are
   read here as well. */
const SPEC_DOC = "docs/superpowers/specs/2026-12-08-first-order-flow-tightening.md";
const firstOrder = await readFile(SPEC_DOC, "utf8");
const blob = await readFile("webapp/index.html", "utf8");
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const scripts = new Set(Object.keys(pkg.scripts));

test("every npm script named in the README exists", () => {
  /* `--` separates a script from its arguments; the name is what precedes it. */
  const named = [...readme.matchAll(/npm run ([a-z][\w:-]*)/g)].map((m) => m[1]);
  const unique = [...new Set(named)];
  const missing = unique.filter((name) => !scripts.has(name));

  assert.deepEqual(
    missing,
    [],
    "the README names scripts that package.json does not have:\n"
      + missing.map((m) => `  npm run ${m}`).join("\n"),
  );
  assert.ok(unique.length > 0, "the README documents at least one script");
});

test("the README does not state a test count", () => {
  /* A written count is wrong after the next test is added, and nothing notices.
     `npm test` prints the real one. */
  const claims = [...readme.matchAll(/\b\d{2,4}\s+tests?\b/gi)].map((m) => m[0]);
  assert.deepEqual(
    claims,
    [],
    "the README states a test count, which drifts on every commit. "
      + "Say `npm test` prints how many it ran instead:\n  " + claims.join(", "),
  );
});

test("the documented workflow order is the one that works", () => {
  /* `db:copy` then `pg:dev`: the copy has to exist before the server seeds from it.
     Reversing them would start an empty shop, which looks like a broken app. */
  const copyAt = readme.indexOf("npm run db:copy");
  const devAt = readme.indexOf("npm run pg:dev");
  assert.ok(copyAt > 0 && devAt > 0, "both commands are documented");
  assert.ok(copyAt < devAt, "db:copy is documented before pg:dev, which is the order that works");
});

/* The browser specs are counted in prose away from package.json: the README's
   `e2e:quotation` line, its description of the `e2e-quotation` job, the workflow's
   job comment and two counts on one AGENTS.md line. The first two read "ten" while
   the script ran five, and nothing looked at any of them. The script is the owner —
   it is the only one that runs — so every claim states the number of specs it names
   and is checked against the script rather than against another doc. */

const SPEC_FILE = /e2e\/[\w-]+\.spec\.mjs/g;

const COUNT_WORDS = new Map([
  ["one", 1], ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6],
  ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10], ["eleven", 11], ["twelve", 12], ["thirteen", 13],
  ["fourteen", 14], ["fifteen", 15], ["sixteen", 16], ["seventeen", 17],
  ["eighteen", 18], ["nineteen", 19], ["twenty", 20],
  ["twenty-one", 21], ["twenty-two", 22], ["twenty-three", 23], ["twenty-four", 24],
  ["twenty-five", 25], ["twenty-six", 26], ["twenty-seven", 27], ["twenty-eight", 28],
  ["twenty-nine", 29],
]);

/* Reads "five" or "5" out of one line. A count written some other way fails
   loudly rather than being skipped, because a skipped claim is exactly the drift
   this test exists to catch.

   `where` names the claim; `file` and the match offset make the failure print
   `README.md:627`, the shape `docs-identifiers.test.mjs` already uses, so a red
   run jumps to the sentence. The label stays because two AGENTS.md claims share
   one line. */
function statedSpecs(where, file, text, pattern) {
  const found = text.match(pattern);
  assert.ok(found, `${file} no longer states ${where} in a form this check reads`);
  const line = text.slice(0, found.index).split("\n").length;
  const raw = found[1].toLowerCase();
  const count = /^\d+$/.test(raw) ? Number(raw) : COUNT_WORDS.get(raw);
  assert.ok(count, `${file}:${line} says "${found[1]}", which is not a number this check reads`);
  return { at: `${file}:${line}`, where, count };
}

test("the docs count and name the browser specs that e2e:quotation runs", async () => {
  const verify = await readFile(".github/workflows/verify.yml", "utf8");
  const script = pkg.scripts["e2e:quotation"] || "";
  /* The job list lives in `e2e/quotation-job.mjs`; the npm script only points at
     the wrapper. Parsing package.json for `e2e/*.spec.mjs` would read nothing. */
  assert.match(
    script,
    /scripts\/e2e\.mjs --quotation/,
    "e2e:quotation must run through scripts/e2e.mjs --quotation (catalogue seed)",
  );
  const specNames = new Set(QUOTATION_SPECS);
  const specCount = specNames.size;

  /* `[\w-]` because a count above twenty is one of the hyphenated words, and a
     plain `\w+` would stop at the hyphen and stop matching the line. */
  const claims = [
    statedSpecs("the e2e:quotation npm line", "README.md", readme, /# the ([\w-]+) shop browser specs/),
    statedSpecs("the e2e-quotation job description", "README.md", readme, /runs ([\w-]+) browser specs/),
    statedSpecs("the e2e job comment", ".github/workflows/verify.yml", verify, /# The ([\w-]+) shop browser specs/),
    statedSpecs("the shop-specs line", "AGENTS.md", agents, /The ([\w-]+) shop browser specs are outside/),
    statedSpecs("the e2e:quotation sentence", "AGENTS.md", agents, /`npm run e2e:quotation` runs all ([\w-]+) \(/),
    /* The first-order spec states the count twice: the header's current figure and
       the close-out's standing-job line. Its 2026-12-09 figures are dated history,
       and neither pattern below reads them. */
    statedSpecs("the header's current spec count", SPEC_DOC, firstOrder, /and is ([\w-]+) specs on \d{4}-\d{2}-\d{2}/),
    statedSpecs("the close-out's standing-job count", SPEC_DOC, firstOrder, /Standing job\*\* — ([\w-]+) specs on/),
  ];
  const wrong = claims.filter((claim) => claim.count !== specCount);

  assert.deepEqual(
    wrong,
    [],
    "the docs state a browser-spec count the CI script does not run:\n"
      + wrong.map((c) => `  ${c.at}  ${c.where} says ${c.count}; quotation-job names ${specCount}`).join("\n")
      + "\nCount the entries in e2e/quotation-job.mjs and say that number.",
  );
  /* Guards the guard: an empty list makes every count look wrong, and a pattern
     that stopped matching makes every count look right. */
  assert.ok(specCount > 0, "quotation-job names at least one spec");

  /* The AGENTS.md line also spells the specs out by name, which is where a rename
     goes stale while the count stays right. The slice runs between the two anchors
     the count claims read, so a spec named earlier in that bullet — customer-pick,
     in the seam sentence — never reaches this comparison. */
  const listed = agents.match(/The [\w-]+ shop browser specs are outside[\s\S]*?runs all [\w-]+ \(/);
  assert.ok(listed, "AGENTS.md still lists its shop browser specs in a form this check reads");
  const listedNames = new Set(listed[0].match(SPEC_FILE) || []);

  const drift = [
    ...[...specNames]
      .filter((name) => !listedNames.has(name))
      .map((name) => `  e2e:quotation runs ${name}; AGENTS.md does not list it`),
    ...[...listedNames]
      .filter((name) => !specNames.has(name))
      .map((name) => `  AGENTS.md lists ${name}; e2e:quotation does not run it`),
  ];

  assert.deepEqual(
    drift,
    [],
    "AGENTS.md's spec list and e2e:quotation disagree:\n"
      + drift.join("\n")
      + "\nList exactly the `e2e/*.spec.mjs` files in e2e/quotation-job.mjs.",
  );
});

/* The first-order spec is the one doc that described a rule the code no longer
   had. It kept a live "Soft freeze when order status is Quote Sent" after
   2026-12-13 removed the freeze, because no check read that file, and two of its
   sentences still called the freeze a reason for a rename. Two claims are
   mechanical enough to watch.

     - a freeze may be named only as history: blockquoted, inside the §6 build
       record, after "## Done / history", or beside its own superseded/removed note
     - the rule the doc states must be the one the blob answers */

test("the first-order spec names a freeze only as history", () => {
  const lines = firstOrder.split(/\r?\n/);
  const historyFrom = lines.findIndex((line) => line.includes("kept as history"));
  assert.ok(
    historyFrom >= 0,
    `${SPEC_DOC} no longer marks its §6 build record as history in a form this check reads`,
  );
  const after = lines.slice(historyFrom + 1);
  const historyTo = historyFrom + 1 + after.findIndex((line) => /^### /.test(line));
  const doneFrom = lines.findIndex((line) => line.startsWith("## Done / history"));
  assert.ok(doneFrom - historyFrom > 0, `${SPEC_DOC} keeps Done / history after its §6 record`);

  /* A sentence can wrap, and a question can be answered on the next line, so the
     note is looked for on the line and its two neighbours. */
  const marked = (at) =>
    /superseded|removed|deleted|history/i.test(lines.slice(Math.max(0, at - 2), at + 3).join(" "));

  const stray = [];
  lines.forEach((line, at) => {
    if (!/freez/i.test(line)) return;
    if (/^\s*>/.test(line)) return;                 /* the dated note over §6 */
    if (at - historyFrom >= 0 && at - historyTo < 0) return; /* the build record */
    if (at - doneFrom >= 0) return;                 /* dated entries */
    if (marked(at)) return;                         /* beside its own note */
    stray.push(`  ${SPEC_DOC}:${at + 1}  ${line.trim()}`);
  });

  assert.deepEqual(
    stray,
    [],
    "the spec states a freeze as if the code still had one:\n"
      + stray.join("\n")
      + "\nThe freeze was removed on 2026-12-13: say it in a dated note or leave it in the history.",
  );

  /* Guards the guard: with the build record gone, every line would look historical
     and the check would pass for the wrong reason. */
  assert.ok(
    lines.some((line) => line.includes("Soft freeze when order status is")),
    "§6's build record is kept, so the note above it has something to sit on",
  );
});

/* The same freeze was written down in AGENTS.md, where the check above cannot
   see it: two sentences in the completed-quote bullet still said a frozen paper
   answers with the reopen dialog and that a sent paper keeps its payments
   frozen, both false since 2026-12-13. That file is one line per rule with a
   dozen sentences on it, so the claim is looked for by sentence rather than by
   line.

   Two kinds of sentence may keep the word:
     - one where a bill freezes something, because `invoiceFromQuote` still
       freezes a bill at issue and the void's note talks about what it froze
     - one that denies the quote freeze, which is how the rule reads now
   Everything else above the marker is the rule being claimed again, and that is
   what this fails on. */

const FREEZE_WORD = /freez|froze/i;
/* The bill has to come first and be near, because the bill is the thing that
   freezes ("the bill froze", "frozen at issue"). A bare mention of a bill is not
   enough: "a sent quote is frozen, and its bill is issued" is the claim this
   check exists for, and it names a bill. */
const FREEZE_BILL =
  /\b(?:bills?|billed|invoices?|replacement)\b[^.]{0,60}?\b(?:freez|froze)/i;
/* The word may stay where the sentence denies the flag — `snap.frozen` is false,
   the word is a display fact, a guard answers false — because that is the code's
   own denial, not the rule being claimed. `is false` alone is not enough: a live
   claim can carry it ("the admin test is false, so a sent paper stays frozen"). */
const FREEZE_DENIED =
  /\bfrozen\b[^.]{0,40}?\b(?:is|stays)\s+false\b|display fact|answers?\s+false|no writer is refused|not a lock|superseded|removed/i;

function statesLiveFreeze(sentence) {
  if (!FREEZE_WORD.test(sentence)) return false;
  if (FREEZE_BILL.test(sentence)) return false;
  if (FREEZE_DENIED.test(sentence)) return false;
  return true;
}

/* A sentence ends at `.`, `!` or `?` followed by whitespace and something that
   opens the next one. The whitespace is what keeps `snap.frozen`,
   `lib/view-orders.mjs` and `3.5` in one piece. */
function sentencesWithLines(text) {
  const out = [];
  text.split(/\r?\n/).forEach((line, index) => {
    let start = 0;
    for (const end of line.matchAll(/[.!?](?=\s+[A-Z0-9("*`])/g)) {
      out.push({ line: index + 1, text: line.slice(start, end.index + 1) });
      start = end.index + 1;
    }
    out.push({ line: index + 1, text: line.slice(start) });
  });
  return out;
}

test("AGENTS.md names a quote freeze only as a fact the code no longer has", () => {
  const lines = agents.split(/\r?\n/);
  /* Everything under the marker is kept as history, not as a rule. Anchored to
     the comment: a preference bullet names the same phrase mid-sentence. */
  const historyFrom = lines.findIndex((line) => /^<!--\s*skip:\s*done\/history/.test(line));
  assert.ok(historyFrom > 0, "AGENTS.md keeps its done/history marker in a form this check reads");

  const read = [];
  const stray = [];
  sentencesWithLines(agents).forEach((sentence) => {
    if (sentence.line - 1 >= historyFrom) return;  /* kept as history */
    if (!FREEZE_WORD.test(sentence.text)) return;
    read.push(sentence);
    if (!statesLiveFreeze(sentence.text)) return;
    stray.push(`  AGENTS.md:${sentence.line}  ${sentence.text.trim().slice(0, 220)}…`);
  });

  assert.deepEqual(
    stray,
    [],
    "AGENTS.md states a quote freeze as if the code still had one:\n"
      + stray.join("\n")
      + "\nThe freeze was removed on 2026-12-13 (every quote is editable). Say it in the"
      + "\ndone/history region, or name the bill, whose freeze at issue is the real one.",
  );

  /* Guards the guard: a broken sentence split would stop at the word and pass
     for the wrong reason, and the exemptions would then be untested. */
  assert.ok(
    read.length > 0,
    "AGENTS.md still mentions a freeze in a sentence this check reads",
  );
  assert.equal(
    statesLiveFreeze("A sent paper that is not completed keeps its payments frozen."),
    true,
    "the claim this check exists for is read as a live rule",
  );
  assert.equal(
    statesLiveFreeze("The add button follows `canAddPayment`, so a frozen paper still answers with the reopen dialog."),
    true,
    "the other claim this check was written for is read as a live rule",
  );
  assert.equal(
    statesLiveFreeze("`state.invoices` records are frozen at issue."),
    false,
    "the bill's freeze is still real and is exempt",
  );
  assert.equal(
    statesLiveFreeze("It issues straight away when the quote still totals what the voided bill froze."),
    false,
    "a sentence about what a bill froze is exempt",
  );
  assert.equal(
    statesLiveFreeze("A sent paper stays frozen, and its bill is issued on the send."),
    true,
    "merely naming a bill does not excuse a live quote freeze",
  );
  assert.equal(
    statesLiveFreeze("The paper's frozen flag is a display fact only."),
    false,
    "a sentence that denies the freeze is exempt",
  );
  assert.equal(
    statesLiveFreeze("The payments box is open on every status (`snap.frozen` is false, so `moneyOpen` is)."),
    false,
    "naming the flag as false is the code's own denial, so it is exempt",
  );
  assert.equal(
    statesLiveFreeze("The admin test is false, so a sent paper stays frozen."),
    true,
    "a bare `is false` about something else does not excuse a live freeze claim",
  );
});

test("the first-order spec's editable claim is the one the blob answers", () => {
  const bodyOf = (name) => {
    /* Read the body by its braces, not by a built pattern: the escape levels of a
       RegExp inside a template string are one mistake away from matching nothing,
       and a null body would look like a guard that answers something. */
    const head = blob.indexOf("function " + name + "(");
    if (head - 0 < 0) return null;
    const open = blob.indexOf("{", blob.indexOf(")", head));
    const close = blob.indexOf("}", open);
    return blob.slice(open + 1, close).trim();
  };
  const guards = [
    "sentQuoteBlocksEdit",
    "completedOrderBlocksEdit",
    "quoteIsLocked",
    "completedOrderLocked",
  ];
  const closed = guards.filter((name) => bodyOf(name) !== "return false;");

  assert.deepEqual(
    closed,
    [],
    "the spec says every quote is editable, whatever its status, but these blob guards no longer answer false:\n"
      + closed.map((name) => `  ${name}() ${JSON.stringify(bodyOf(name))}`).join("\n")
      + "\nEither restore the rule in the blob, or change the spec's claim and its 2026-12-13 entry.",
  );

  /* The reopen dialog went with the freeze (2026-12-13) and was cut on
     2026-12-13 too: nothing is disabled, so nothing needs unlocking, and a
     status move asks nothing. A name coming back means a confirm was re-wired
     to a lock that no guard answers. */
  const reopened = [
    "confirmReopenSentQuote",
    "reopenSentQuoteToPending",
    "offerReopenSentQuote",
  ].filter((name) => blob.includes("function " + name + "("));

  assert.deepEqual(
    reopened,
    [],
    "the reopen dialog was removed with the freeze, but the blob defines it again:\n"
      + reopened.map((name) => `  ${name}()`).join("\n")
      + "\nNo guard answers false any more, so there is nothing for a reopen to unlock.",
  );
  assert.doesNotMatch(
    blob,
    /quoteSentFrozen/,
    "`quoteSentFrozen` had one caller (the Pending confirm) and went with it; nothing reads the flag now",
  );

  const frozen = blob.match(/snap\.frozen\s*=\s*([^;]+);/);
  assert.ok(frozen, "the blob still builds the quotation snapshot with a frozen flag");
  assert.equal(
    frozen[1].trim(),
    "false",
    "the spec says no field is painted disabled, so snap.frozen must stay false",
  );

  const claim = firstOrder.replace(/\s+/g, " ");
  assert.ok(
    claim.includes("every quote is editable, whatever its status"),
    `${SPEC_DOC} still states the rule this check compares with the blob`,
  );
  assert.ok(
    claim.includes("Superseded 2026-12-13"),
    `${SPEC_DOC} still carries the dated note the rule sits in`,
  );
});

/* AGENTS.md is loaded on every turn, so its size is a per-prompt cost that no
   single commit notices. Four feature commits added 28 KB to it, about half its
   peak, because each shipped a paragraph of implementation detail beside the code.

   The rule is a ceiling, not a diet. Compressing this file is not the fix: 25% of
   its bytes are backticked identifiers, paths and commands, and only ~5% is
   narrative, so a prune pass that must not drop a directive reaches floor quickly.
   Detail belongs in `docs/`, with one line and a pointer left here.

   The number has one owner, `lib/agents-size-cap.mjs`, which the mid-session hook
   (`.cursor/hooks/agents-size-guard.mjs`) imports too. This test is the gate that
   fails the commit; the hook is the earlier nudge. Raise the cap only together with
   a matching cut, or it is decoration. */
const AGENTS_CAP = AGENTS_CAP_BYTES;
test("AGENTS.md stays under its byte cap", () => {
  const bytes = Buffer.byteLength(agents, "utf8");
  assert.ok(
    bytes <= AGENTS_CAP,
    `AGENTS.md is ${bytes} bytes, over its ${AGENTS_CAP}-byte cap by ${bytes - AGENTS_CAP}.\n`
      + "Relocate detail to `docs/` and leave a one-line rule plus a pointer. Do not\n"
      + "compress prose to fit: the file is at floor, mostly identifiers and pins.\n"
      + "Raise AGENTS_CAP only in the same commit that cuts at least as much.",
  );

  /* Guards the guard: a cap that no file could exceed would pass for the wrong
     reason, and a byte count read from the wrong file would too. */
  assert.ok(agents.length > 1000, "AGENTS.md was actually read");
  assert.ok(AGENTS_CAP < 200000, "the cap is a real ceiling, not an always-pass");
});
