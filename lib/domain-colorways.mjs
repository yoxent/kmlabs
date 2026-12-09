import {
  num,
  clampColorwayQty,
  absorbRemainderIntoLastWay,
  colorwayTotalQty,
} from "./shop-model.mjs";

export const COLORWAY_DRAFT_ID = "cw-draft";

export function lineColorways(l) {
  return l && Array.isArray(l.colorways) ? l.colorways : [];
}

export function findColorwayColor(way, partKey) {
  const list = way && Array.isArray(way.colors) ? way.colors : [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].part === partKey) return list[i];
  }
  return null;
}

export function lineColorFor(l, partKey) {
  const list = Array.isArray(l && l.colors) ? l.colors : [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].part === partKey) return list[i];
  }
  return null;
}

export function colorwaySetsFor(l, parts) {
  const partList = Array.isArray(parts) ? parts : [];
  const stored = lineColorways(l);
  if (stored.length) return { sets: stored, synthetic: false };
  if (l && l.colorsCleared === true) return { sets: [], synthetic: false };
  if (partList.length < 2) return { sets: [], synthetic: false };
  const colors = partList.map(function (part) {
    const single = lineColorFor(l, part.key);
    return {
      part: part.key,
      materialId: part.materialId,
      colorId: single ? single.colorId : "",
      name: single ? single.name : "",
      hex: single ? single.hex : "",
    };
  });
  return {
    sets: [
      {
        id: COLORWAY_DRAFT_ID,
        qty: Math.max(1, Math.round(num(l && l.qty, 1))),
        colors: colors,
      },
    ],
    synthetic: true,
  };
}

/* Adopts shown sets onto the line. Caller supplies newWayId to rename the draft. */
export function materializeColorways(l, shown, newWayId) {
  if (!l) return [];
  if (Array.isArray(l.colorways) && l.colorways.length) return l.colorways;
  const sets =
    shown && shown.sets
      ? shown.sets
      : colorwaySetsFor(l, []).sets;
  sets.forEach(function (w) {
    if (w && w.id === COLORWAY_DRAFT_ID) {
      w.id = newWayId || COLORWAY_DRAFT_ID;
    }
  });
  l.colorways = sets;
  return l.colorways;
}

export function resolveColorway(line, wayId, parts) {
  if (!line || !wayId) return null;
  const partList = Array.isArray(parts) ? parts : [];
  const stored = lineColorways(line);
  const shown = stored.length
    ? { sets: stored, synthetic: false }
    : colorwaySetsFor(line, partList);
  for (let i = 0; i < shown.sets.length; i++) {
    if (shown.sets[i] && shown.sets[i].id === wayId) {
      return {
        line: line,
        way: shown.sets[i],
        parts: partList,
        shown: shown,
        synthetic: shown.synthetic,
      };
    }
  }
  return null;
}

export function clearQtyOverflow(line, wayId) {
  if (!line || !line.qtyOverflow) return;
  if (!wayId || line.qtyOverflow.wayId === wayId) delete line.qtyOverflow;
}

export function trimColorwaysToLineQty(line) {
  const ways = lineColorways(line);
  if (!ways.length) return;
  const total = Math.max(0, Math.round(num(line && line.qty, 0)));
  for (let i = ways.length - 1; i >= 0 && colorwayTotalQty(ways) > total; i--) {
    const over = colorwayTotalQty(ways) - total;
    const held = Math.max(0, Math.round(num(ways[i].qty, 0)));
    ways[i].qty = Math.max(0, held - over);
  }
}

export function addColorway(line, parts, opts) {
  if (!line) return { ok: false, reason: "missing-line" };
  const partList = Array.isArray(parts) ? parts : [];
  if (partList.length < 2) return { ok: false, reason: "too-few-parts" };
  const newWayId = opts && opts.newWayId;
  if (!newWayId) return { ok: false, reason: "missing-id" };

  delete line.colorsCleared;
  const existing = lineColorways(line);
  materializeColorways(line, colorwaySetsFor(line, partList), newWayId);
  if (!existing.length) {
    absorbRemainderIntoLastWay(Math.max(1, Math.round(num(line.qty, 1))), line.colorways);
    return { ok: true };
  }
  const previous = line.colorways[line.colorways.length - 1];
  const seeded = partList.map(function (part) {
    const prior = findColorwayColor(previous, part.key);
    return {
      part: part.key,
      materialId: part.materialId,
      colorId: prior ? prior.colorId : "",
      name: prior ? prior.name : "",
      hex: prior ? prior.hex : "",
    };
  });
  line.colorways.push({ id: newWayId, qty: 0, colors: seeded });
  absorbRemainderIntoLastWay(Math.max(1, Math.round(num(line.qty, 1))), line.colorways);
  return { ok: true };
}

export function removeColorway(line, wayId, parts, opts) {
  if (!line || !wayId) return { ok: false, reason: "missing" };
  const newWayId = opts && opts.newWayId;
  const found = resolveColorway(line, wayId, parts);
  if (!found) return { ok: false, reason: "missing" };
  const target = found.way;
  materializeColorways(found.line, found.shown, newWayId);
  clearQtyOverflow(found.line, target.id);
  found.line.colorways = found.line.colorways.filter(function (w) {
    return w !== target;
  });
  if (found.line.colorways.length < 2) {
    const kept = found.line.colorways[0];
    found.line.colors = kept
      ? (Array.isArray(kept.colors) ? kept.colors : [])
          .filter(function (c) {
            return c && c.hex;
          })
          .map(function (c) {
            return {
              part: c.part,
              materialId: c.materialId,
              colorId: c.colorId,
              name: c.name,
              hex: c.hex,
            };
          })
      : [];
    delete found.line.colorways;
    if (!kept) found.line.colorsCleared = true;
  }
  return { ok: true };
}

export function setColorwayQty(line, wayId, value, parts, opts) {
  if (!line || !wayId) return { ok: false, reason: "missing" };
  const found = resolveColorway(line, wayId, parts);
  if (!found) return { ok: false, reason: "missing" };
  if (found.synthetic) {
    materializeColorways(found.line, found.shown, opts && opts.newWayId);
  }
  const ownId = found.way.id;
  const total = Math.max(1, Math.round(num(found.line.qty, 1)));
  const wanted = Math.max(0, Math.round(num(value, 0)));
  const allowed = clampColorwayQty(total, found.line.colorways, ownId, wanted);
  found.way.qty = allowed;
  if (wanted > allowed) {
    found.line.qtyOverflow = {
      wayId: ownId,
      wanted: wanted,
      allowed: allowed,
      total: total,
    };
  } else {
    delete found.line.qtyOverflow;
  }
  return { ok: true, wanted: wanted, allowed: allowed };
}

/* `color` is already resolved ({ materialId, colorId, name, hex }) or null. */
export function setColorwayColor(line, wayId, partKey, color, parts, opts) {
  if (!line || !wayId || !partKey) return { ok: false, reason: "missing" };
  const found = resolveColorway(line, wayId, parts);
  if (!found) return { ok: false, reason: "missing" };
  if (found.synthetic) {
    materializeColorways(found.line, found.shown, opts && opts.newWayId);
  }
  const way = found.way;
  if (!Array.isArray(way.colors)) way.colors = [];
  way.colors = way.colors.filter(function (c) {
    return c && c.part !== partKey;
  });
  way.colors.push({
    part: partKey,
    materialId: color ? color.materialId : "",
    colorId: color ? color.colorId : "",
    name: color ? color.name : "",
    hex: color ? color.hex : "",
  });
  return { ok: true };
}

export function setLineColor(line, partKey, color) {
  if (!line || !partKey) return { ok: false, reason: "missing" };
  if (!Array.isArray(line.colors)) line.colors = [];
  line.colors = line.colors.filter(function (c) {
    return c && c.part !== partKey;
  });
  if (color) {
    line.colors.push({
      part: partKey,
      materialId: color.materialId,
      colorId: color.colorId,
      name: color.name,
      hex: color.hex,
    });
  }
  return { ok: true };
}

/* The one-part picker's write. A line on a product with one colorable part is
   edited through the plain picker, which writes `line.colors`. A line from the
   public order form also carries that color as one stored set, and Production
   and the save guard read the set, so a pick that touched only `line.colors`
   never reached either. This is the plain write plus, for exactly that shape,
   the same pick on the set.

   Anything else is the plain write: no stored set (none is made), several parts
   (a set is edited through its own picker), or two or more sets (which one a pick
   means is not knowable, and the UI cannot make them for one part).
   Spec: docs/superpowers/specs/2026-12-07-one-part-color-sync-design.md */
export function setOnlyPartColor(line, partKey, color, parts) {
  const done = setLineColor(line, partKey, color);
  if (!done.ok) return done;
  const partList = Array.isArray(parts) ? parts : [];
  const sets = lineColorways(line);
  if (partList.length === 1 && sets.length === 1) {
    /* Its own copy: the set must not share an object with `line.colors`. */
    setColorwayColor(line, sets[0].id, partKey, color ? Object.assign({}, color) : null, partList);
  }
  return done;
}
