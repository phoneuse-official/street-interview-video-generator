const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief } = require("../src/domain/briefSchema");
const {
  applyCampaignPreset,
  planLuel30sCampaign,
  validateLuelCampaignScript,
  LUEL_30S_CAMPAIGN
} = require("../src/domain/campaignPresets");

test("Luel 30s campaign creates a contributor-focused continuity plan", () => {
  const brief = applyCampaignPreset(normalizeBrief({ consent: { confirmed: true } }), "luel_30s");
  const plan = planLuel30sCampaign(brief);

  assert.equal(plan.targetDurationSec, 30);
  assert.equal(plan.generationDurationSec, 29);
  assert.equal(plan.finalCardSec, 1);
  assert.equal(plan.segments.length, 4);
  assert.equal(plan.continuityStrategy, "veo_8s_then_7s_extensions");
  assert.equal(plan.audioStrategy, "veo_native_dialogue_then_loudness_normalize");
  assert.match(plan.scriptText, /phone videos/i);
  assert.match(plan.scriptText, /voice clips/i);
  assert.match(plan.scriptText, /consent/i);
  assert.match(plan.scriptText, /when approved/i);
  assert.match(plan.scriptText, /Luel\.ai/i);
  assert.match(plan.segments[0].prompt, /native audio/i);
  assert.match(plan.segments[0].prompt, /AI-generated concept/i);
  assert.match(plan.segments[2].prompt, /get paid when approved/i);
});

test("Luel campaign blocks unsafe earning claims", () => {
  const unsafe = LUEL_30S_CAMPAIGN.script.map((line) =>
    line.speaker === "Interviewer" && /Luel\.ai/i.test(line.text)
      ? { ...line, text: "That's Luel.ai. You are guaranteed $500 and can quit your job." }
      : line
  );
  const validation = validateLuelCampaignScript(unsafe);

  assert.equal(validation.ok, false);
  assert.ok(validation.errors.some((error) => /unsafe earning claim/i.test(error)));
});
