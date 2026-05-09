const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief, assertRealPersonConsent } = require("../src/domain/briefSchema");
const { validateLuelCampaignScript, LUEL_30S_CAMPAIGN } = require("../src/domain/campaignPresets");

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

test("Luel policy gate rejects guaranteed payout language", () => {
  const script = LUEL_30S_CAMPAIGN.script.map((line, index) =>
    index === 4 ? { ...line, text: "Luel.ai guarantees full-time income after one upload." } : line
  );
  assert.equal(validateLuelCampaignScript(script).ok, false);
});
