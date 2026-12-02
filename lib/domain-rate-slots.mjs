import {
  rateSetInputs,
  rateSetFingerprint,
  productRateSetFingerprint,
  rateSetProducts,
  inputsWithRateSet,
  productsWithRateSet,
  withProductBaseline,
  findRateSetById,
} from "./shop-model.mjs";

export function rateSlotFingerprint(figures) {
  const inputs = figures && figures.inputs ? figures.inputs : {};
  const products = figures && Array.isArray(figures.products) ? figures.products : [];
  return rateSetFingerprint(inputs) + "|" + JSON.stringify(productRateSetFingerprint(products));
}

export function currentWorkingSlotFigures(state) {
  return {
    inputs: rateSetInputs(state && state.inputs ? state.inputs : {}),
    products: rateSetProducts(Array.isArray(state && state.products) ? state.products : []),
  };
}

export function isRateSlotDirty(state, slot, figures) {
  if (!slot) return false;
  if (!state || !state.rateDraft) return false;
  const working = figures || currentWorkingSlotFigures(state);
  return (
    rateSlotFingerprint(working) !==
    rateSlotFingerprint({
      inputs: rateSetInputs(slot.inputs || {}),
      products: Array.isArray(slot.products) ? slot.products : [],
    })
  );
}

export function ensureSlotHasProductBaseline(state, slot) {
  if (!slot) return null;
  const filled = withProductBaseline(slot, state.products);
  if (filled === slot) return slot;
  const list = (Array.isArray(state.rateSets) ? state.rateSets : []).map(function (s) {
    if (!s || s.id !== slot.id) return s;
    return Object.assign({}, s, { products: filled.products });
  });
  state.rateSets = list;
  return findRateSetById(list, slot.id) || filled;
}

export function restoreWorkingCopyFromSlot(state, slot) {
  if (!slot) return false;
  slot = ensureSlotHasProductBaseline(state, slot) || slot;
  state.inputs = inputsWithRateSet(state.inputs, slot.inputs || {});
  if (Array.isArray(slot.products) && slot.products.length) {
    state.products = productsWithRateSet(state.products, slot.products);
  }
  return true;
}

/* Clears draft and loads slot figures onto the working copy. Does not commit. */
export function applyOpenSlotFigures(state, slot) {
  if (!slot) return null;
  state.rateDraft = null;
  slot = ensureSlotHasProductBaseline(state, slot) || slot;
  state.inputs = inputsWithRateSet(state.inputs, slot.inputs || {});
  if (Array.isArray(slot.products) && slot.products.length) {
    state.products = productsWithRateSet(state.products, slot.products);
  }
  return slot;
}
