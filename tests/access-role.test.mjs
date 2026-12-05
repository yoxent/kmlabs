import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACCESS_ROLE,
  gateAfterValidSession,
  matchAccessRole,
  canAccessCalculatorKind,
} from "../lib/access-role.mjs";

test("matchAccessRole: empty kmlabs code never matches", () => {
  assert.equal(matchAccessRole("x", "", "eddyb"), null);
  assert.equal(matchAccessRole("eddyb", "", "eddyb"), null);
  assert.equal(matchAccessRole("admintest", "", "eddyb", "admintest"), null);
});

test("matchAccessRole: kmlabs code", () => {
  assert.equal(matchAccessRole("shop", "shop", "eddyb"), "kmlabs");
});

test("matchAccessRole: eddyb code", () => {
  assert.equal(matchAccessRole("eddyb", "shop", "eddyb"), "eddyb");
});

test("matchAccessRole: admin code unlocks eddyb role", () => {
  assert.equal(matchAccessRole("admintest", "shop", "eddyb", "admintest"), "eddyb");
  assert.equal(matchAccessRole("admintest", "shop", "", "admintest"), "eddyb");
});

test("matchAccessRole: identical codes unlock as eddyb", () => {
  assert.equal(matchAccessRole("same", "same", "same"), "eddyb");
});

test("matchAccessRole: wrong code", () => {
  assert.equal(matchAccessRole("nope", "shop", "eddyb", "admintest"), null);
});

test("gateAfterValidSession: kmlabs session + eddyb code remints", () => {
  assert.deepEqual(gateAfterValidSession("kmlabs", "eddyb", "shop", "eddyb"), {
    usedCode: true,
    role: "eddyb",
  });
});

test("gateAfterValidSession: kmlabs session + admin code remints as eddyb", () => {
  assert.deepEqual(gateAfterValidSession("kmlabs", "admintest", "shop", "eddyb", "admintest"), {
    usedCode: true,
    role: "eddyb",
  });
});

test("gateAfterValidSession: session without upgrade code keeps session role", () => {
  assert.deepEqual(gateAfterValidSession("kmlabs", "", "shop", "eddyb", "admintest"), {
    usedCode: false,
    role: "kmlabs",
  });
  assert.deepEqual(gateAfterValidSession("eddyb", "eddyb", "shop", "eddyb", "admintest"), {
    usedCode: false,
    role: "eddyb",
  });
});

test("canAccessCalculatorKind", () => {
  assert.equal(canAccessCalculatorKind("kmlabs", "3d"), true);
  assert.equal(canAccessCalculatorKind("kmlabs", "cricut"), false);
  assert.equal(canAccessCalculatorKind("kmlabs", "laser"), false);
  assert.equal(canAccessCalculatorKind("eddyb", "cricut"), true);
  assert.equal(canAccessCalculatorKind("eddyb", "laser"), true);
  assert.equal(canAccessCalculatorKind(DEFAULT_ACCESS_ROLE, "laser"), false);
});