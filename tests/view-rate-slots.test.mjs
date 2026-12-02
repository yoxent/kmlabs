import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRateSlotUi } from "../lib/view-rate-slots.mjs";

test("view-rate-slots exports only createRateSlotUi", async () => {
  const src = await readFile(new URL("../lib/view-rate-slots.mjs", import.meta.url), "utf8");
  const exports = [...src.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z0-9_$]+)/gm)].map(
    (m) => m[1],
  );
  assert.deepEqual(exports, ["createRateSlotUi"]);
});

test("createRateSlotUi returns the rate-slot UI API", () => {
  const api = createRateSlotUi({
    getState: () => ({ quotes: [], tab: "products", current: null, rateSets: [] }),
    openSlot: () => null,
    rateSetsList: () => [],
    rateIsDirty: () => false,
    rateDirtySummary: () => "",
    defaultRateSetName: () => "Slot",
    findProduct: () => null,
    newestRateSetId: () => "",
    shortDate: () => "",
    kgText: () => "",
    openConfirm: () => {},
    toast: () => {},
    getConfirmCard: () => null,
    openRateSlot: () => false,
    rateCommit: () => ({ captured: 0, recosted: 0, set: null }),
    rateDiscard: () => false,
    newRateSlot: () => null,
    rateRenameSlot: () => null,
    rateDeleteSlot: () => {},
  });
  for (const name of [
    "syncRateBar",
    "syncRateSetPicker",
    "wireRateSlots",
    "guardRateDraft",
    "newRateSlotFlow",
    "askRateSlotName",
    "openRateSlotPicker",
    "openRateSlotView",
    "wireSavedRateRows",
    "handleRateRowAction",
  ]) {
    assert.equal(typeof api[name], "function", name);
  }
});
