import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACCESS_ROLE,
  matchAccessRole,
  canAccessCalculatorKind,
} from "../lib/access-role.mjs";

test("matchAccessRole: empty kmlabs code never matches", () => {
  assert.equal(matchAccessRole("x", "", "eddyb"), null);
  assert.equal(matchAccessRole("eddyb", "", "eddyb"), null);
});

test("matchAccessRole: kmlabs code", () => {
  assert.equal(matchAccessRole("shop", "shop", "eddyb"), "kmlabs");
});

test("matchAccessRole: eddyb code", () => {
  assert.equal(matchAccessRole("eddyb", "shop", "eddyb"), "eddyb");
});

test("matchAccessRole: identical codes unlock as eddyb", () => {
  assert.equal(matchAccessRole("same", "same", "same"), "eddyb");
});

test("matchAccessRole: wrong code", () => {
  assert.equal(matchAccessRole("nope", "shop", "eddyb"), null);
});

test("canAccessCalculatorKind", () => {
  assert.equal(canAccessCalculatorKind("kmlabs", "3d"), true);
  assert.equal(canAccessCalculatorKind("kmlabs", "cricut"), false);
  assert.equal(canAccessCalculatorKind("kmlabs", "laser"), false);
  assert.equal(canAccessCalculatorKind("eddyb", "cricut"), true);
  assert.equal(canAccessCalculatorKind("eddyb", "laser"), true);
  assert.equal(canAccessCalculatorKind(DEFAULT_ACCESS_ROLE, "laser"), false);
});