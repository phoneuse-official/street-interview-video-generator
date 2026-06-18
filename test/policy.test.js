const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief, assertRealPersonConsent } = require("../src/domain/briefSchema");

test("real-person generation is blocked without consent", () => {
  const brief = normalizeBrief({ usesRealPeople: true, consent: { confirmed: false } });
  assert.throws(() => assertRealPersonConsent(brief), /requires explicit confirmation/);
});

test("synthetic or authorized flows can pass policy gate", () => {
  const authorized = normalizeBrief({ usesRealPeople: true, consent: { confirmed: true } });
  const synthetic = normalizeBrief({ usesRealPeople: false });
  assert.doesNotThrow(() => assertRealPersonConsent(authorized));
  assert.doesNotThrow(() => assertRealPersonConsent(synthetic));
});
