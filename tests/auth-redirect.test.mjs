import test from "node:test";
import assert from "node:assert/strict";
import { authRedirect } from "../src/features/access/authRedirect.mjs";

test("email and recovery redirects preserve each supported invitation context", () => {
  const token = "a".repeat(64);
  for (const kind of ["join", "invite", "admin_invite"]) {
    const verification = new URL(authRedirect("https://example.test", "/", { kind, token }));
    assert.equal(verification.searchParams.get(kind), token);
    assert.equal(verification.searchParams.has("recovery"), false);
    const recovery = new URL(authRedirect("https://example.test", "/", { kind, token, recovery: true }));
    assert.equal(recovery.searchParams.get(kind), token);
    assert.equal(recovery.searchParams.get("recovery"), "1");
    assert.equal(new URL(authRedirect(recovery.origin, recovery.pathname, { kind, token })).searchParams.has("recovery"), false);
  }
});
test("ordinary password recovery works without an invitation and invalid context is omitted", () => {
  assert.equal(authRedirect("https://example.test", "/", { recovery: true }), "https://example.test/?recovery=1");
  assert.equal(authRedirect("https://example.test", "/", { kind: "join", token: "invalid" }), "https://example.test/");
  assert.equal(authRedirect("https://example.test", "/", { kind: "other", token: "a".repeat(64) }), "https://example.test/");
});
