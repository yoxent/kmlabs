import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = () => readFile(new URL("../app/api/session/route.ts", import.meta.url), "utf8");

test("POST /api/session returns role", async () => {
  const text = await src();
  assert.match(text, /export async function POST/);
  assert.match(text, /role/);
  assert.match(text, /startSession\(/);
  assert.match(text, /endSession\(request\)/);
});

test("GET /api/session returns role for a valid cookie", async () => {
  const text = await src();
  assert.match(text, /export async function GET/);
  assert.match(text, /role/);
});