import test from "node:test";
import assert from "node:assert/strict";
import {
  parseMemberCSV,
  platformAccess,
  MAIN_NAVIGATION,
  COMMUNITY_TABS,
} from "../src/features/platform/model.mjs";
test("community navigation preserves required main and community sections", () => {
  assert.deepEqual(MAIN_NAVIGATION, [
    "Dashboard",
    "Communities",
    "Messages",
    "Activities",
  ]);
  assert.deepEqual(COMMUNITY_TABS, [
    "Overview",
    "Members",
    "Groups",
    "Messages",
    "Activities",
    "Settings",
  ]);
});
test("owner and administrator capabilities never extend outside the selected community", () => {
  for (const role of ["owner", "administrator"]) {
    const a = platformAccess({ id: "one", role });
    assert.equal(a.canManageRecords, true);
    assert.equal(a.canManageCommunity("one"), true);
    assert.equal(a.canManageCommunity("two"), false);
    assert.equal(a.owner, role === "owner");
  }
  assert.equal(
    platformAccess({ id: "one", role: "member" }).canManageRecords,
    false,
  );
  assert.equal(platformAccess(null).canManageRecords, false);
});
test("CSV import supports quoted commas, escaped quotes, BOM and CRLF", () => {
  const rows = parseMemberCSV(
    '\uFEFFfull_name,email,phone,date_joined\r\n"Alice, Example",alice@example.test,+233123456789,2026-10-01\r\n"Bob ""B""",bob@example.test,,\r\n',
  );
  assert.equal(rows[0].full_name, "Alice, Example");
  assert.equal(rows[1].full_name, 'Bob "B"');
  assert.equal(rows.length, 2);
});
test("invalid imports fail before any database operation", () => {
  for (const csv of [
    "name,email\nA,a@example.test",
    "full_name,email\nA,invalid",
    "full_name,date_joined\nA,2026-02-30",
    'full_name\n"Unclosed',
    "full_name,email\nA,a@example.test,extra",
    "full_name,full_name\nA,B",
  ])
    assert.throws(() => parseMemberCSV(csv));
  assert.throws(
    () =>
      parseMemberCSV(
        "full_name\n" + Array.from({ length: 501 }, () => "Member").join("\n"),
      ),
    /500/,
  );
  assert.deepEqual(parseMemberCSV("full_name\nName only"), [
    { full_name: "Name only" },
  ]);
});

import { requestInvitationEmail } from "../src/features/platform/invitationEmail.mjs";
test("email invitations preserve the opaque token and normalize only the address", async () => {
  const token = "a".repeat(64);
  const result = await requestInvitationEmail(
    {
      async signInWithOtp(input) {
        assert.equal(input.email, "admin@example.test");
        assert.equal(
          new URL(input.options.emailRedirectTo).searchParams.get(
            "admin_invite",
          ),
          token,
        );
        assert.equal(input.options.shouldCreateUser, true);
        return { error: null };
      },
    },
    {
      email: " Admin@Example.Test ",
      token,
      kind: "admin_invite",
      origin: "https://example.invalid",
    },
  );
  assert.equal(result.requested, true);
});
test("an Auth email failure preserves the independently created invitation for manual sharing", async () => {
  const result = await requestInvitationEmail(
    {
      async signInWithOtp() {
        return { error: { message: "Rate limited" } };
      },
    },
    {
      email: "admin@example.test",
      token: "b".repeat(64),
      kind: "admin_invite",
      origin: "https://example.invalid",
    },
  );
  assert.deepEqual(result, { requested: false, error: "Rate limited" });
});
