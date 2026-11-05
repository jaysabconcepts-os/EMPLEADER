import test from "node:test";
import assert from "node:assert/strict";
import {
  birthdayDistance,
  followupEligible,
  preview,
  summarize,
} from "../src/features/activities/model.mjs";
import { parseMemberCSV } from "../src/features/platform/model.mjs";
test("birthday month/day imports validate dates and require explicit consent", () => {
  assert.equal(
    parseMemberCSV(
      "full_name,birthday_month,birthday_day,birthday_opted_in\nAlex,2,29,true",
    )[0].birthday_day,
    "29",
  );
  assert.throws(
    () => parseMemberCSV("full_name,birthday_month,birthday_day\nAlex,2,30"),
    /invalid birthday/,
  );
  assert.throws(
    () => parseMemberCSV("full_name,birthday_opted_in\nAlex,yes"),
    /true or false/,
  );
});
test("upcoming birthdays cross years and follow leap policy", () => {
  assert.equal(birthdayDistance({ month: 1, day: 1 }, "2026-12-30"), 2);
  assert.equal(
    birthdayDistance({ month: 2, day: 29 }, "2027-02-28", "feb28"),
    0,
  );
  assert.equal(
    birthdayDistance({ month: 2, day: 29 }, "2027-02-28", "mar1"),
    1,
  );
  assert.equal(
    birthdayDistance({ month: 2, day: 29 }, "2027-02-28", "leap_only"),
    366,
  );
});
test("participation excludes untracked members and avoids fabricated zero percent", () => {
  assert.equal(summarize([{ classification: "untracked" }]).rate, null);
  assert.equal(
    summarize([
      { classification: "untracked" },
      { classification: "active" },
      { classification: "inactive" },
    ]).rate,
    50,
  );
  assert.equal(summarize([]).rate, null);
});
test("follow-up requires coverage and elapsed inactivity", () => {
  const now = new Date("2026-11-04T00:00:00Z");
  assert.equal(
    followupEligible(
      { classification: "untracked", tracked_since: "2020-01-01" },
      7,
      now,
    ),
    false,
  );
  assert.equal(
    followupEligible(
      {
        classification: "inactive",
        tracked_since: "2026-10-01",
        last_activity: null,
      },
      30,
      now,
    ),
    true,
  );
  assert.equal(
    followupEligible(
      {
        classification: "active",
        tracked_since: "2026-10-01",
        last_activity: "2026-11-01",
      },
      7,
      now,
    ),
    false,
  );
});
test("greeting substitutes supported variables literally", () => {
  assert.equal(
    preview(
      "{first_name} / {full_name} / {community_name}",
      "Alex Member",
      "Community",
    ),
    "Alex / Alex Member / Community",
  );
});

test("greeting preview preserves literal replacement metacharacters", () => {
  assert.equal(preview("{full_name} / {community_name}", "$& Member", "$& Community"), "$& Member / $& Community");
});
