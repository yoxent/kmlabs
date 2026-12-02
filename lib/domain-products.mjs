export function productNameKey(name) {
  return String(name || "").trim().toLowerCase();
}

export function copyProductName(products, sourceName) {
  const stem = String(sourceName || "").trim() || "Untitled product";
  const taken = {};
  const list = Array.isArray(products) ? products : [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p) taken[productNameKey(p.name)] = true;
  }
  let name = stem + "_copy";
  while (taken[productNameKey(name)]) name += "_copy";
  return name;
}

export function duplicateProductIds(products) {
  const counts = {};
  const list = Array.isArray(products) ? products : [];
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p) continue;
    const key = productNameKey(p.name);
    counts[key] = (counts[key] || 0) + 1;
  }
  const ids = {};
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p || !p.id) continue;
    if (counts[productNameKey(p.name)] > 1) ids[p.id] = true;
  }
  return ids;
}

export function findCatalogProduct(products, id) {
  if (!Array.isArray(products) || !id) return null;
  for (let i = 0; i < products.length; i++) {
    if (products[i] && products[i].id === id) return products[i];
  }
  return null;
}

export function addProduct(products, product) {
  if (!Array.isArray(products)) return { ok: false, reason: "missing-products" };
  if (!product || typeof product !== "object" || typeof product.id !== "string" || !product.id) {
    return { ok: false, reason: "missing-product" };
  }
  products.unshift(product);
  return { ok: true, product: product };
}

export function insertDuplicate(products, sourceId, copy) {
  if (!Array.isArray(products)) return { ok: false, reason: "missing-products" };
  if (!sourceId) return { ok: false, reason: "missing" };
  if (!copy || typeof copy !== "object" || typeof copy.id !== "string" || !copy.id) {
    return { ok: false, reason: "missing-product" };
  }
  let at = -1;
  for (let i = 0; i < products.length; i++) {
    if (products[i] && products[i].id === sourceId) {
      at = i;
      break;
    }
  }
  if (at < 0) return { ok: false, reason: "missing" };
  products.splice(at + 1, 0, copy);
  return { ok: true, product: copy };
}

export function removeProduct(products, id) {
  if (!Array.isArray(products)) return { ok: false, reason: "missing-products" };
  if (!id) return { ok: false, reason: "missing-id" };
  let at = -1;
  for (let i = 0; i < products.length; i++) {
    if (products[i] && products[i].id === id) {
      at = i;
      break;
    }
  }
  if (at < 0) return { ok: false, reason: "missing" };
  products.splice(at, 1);
  return { ok: true, deletedId: id };
}