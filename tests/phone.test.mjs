import test from "node:test";
import assert from "node:assert/strict";
import { isValidPhone, isPhoneInput } from "../src/features/platform/phone.mjs";
import { parseMemberCSV } from "../src/features/platform/model.mjs";
test("phone numbers preserve zeroes and permit only digits and an optional leading plus", () => {
  for (const phone of ["0201234567", "+233201234567", "123456789012345", "", null]) assert.equal(isValidPhone(phone), true);
  for (const phone of ["form", "020abc1234", "123 456", "123-456", "++233", "12+34", "+", "1234567890123456"]) assert.equal(isValidPhone(phone), false);
});
test("phone entry permits partial values while rejecting typed or pasted letters", () => {
  assert.equal(isPhoneInput("+"), true);
  assert.equal(isPhoneInput("020123"), true);
  assert.equal(isPhoneInput("form"), false);
  assert.equal(isPhoneInput("+233abc"), false);
});
test("CSV validation rejects alphabetic phone numbers before importing", () => {
  assert.throws(() => parseMemberCSV("full_name,phone\nTest,form"), /phone must contain digits only/);
  assert.equal(parseMemberCSV("full_name,phone\nTest,0201234567")[0].phone, "0201234567");
});
