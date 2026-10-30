import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTheme, readTheme, saveTheme } from "../src/features/platform/appearance.mjs";
test("light and dark selections persist separately for each account", () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  assert.equal(readTheme(storage, "one"), "light");
  assert.equal(saveTheme(storage, "one", "dark"), "dark");
  assert.equal(readTheme(storage, "one"), "dark");
  assert.equal(readTheme(storage, "two"), "light");
  saveTheme(storage, "one", "light");
  assert.equal(readTheme(storage, "one"), "light");
});
test("invalid values and unavailable storage never prevent appearance changes", () => {
  assert.equal(normalizeTheme("invalid"), "light");
  const storage = { getItem() { throw new Error("Disabled"); }, setItem() { throw new Error("Disabled"); } };
  assert.equal(readTheme(storage, "one"), "light");
  assert.equal(saveTheme(storage, "one", "dark"), "dark");
});
