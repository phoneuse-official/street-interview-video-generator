const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief } = require("../src/domain/briefSchema");
const { planContinuity } = require("../src/domain/continuityPlan");

test("continuity plan creates a 60 second emotional chain", () => {
  const brief = normalizeBrief({ consent: { confirmed: true } });
  const plan = planContinuity(brief);

  assert.equal(plan.targetDurationSec, 60);
  assert.equal(plan.segments.length, 8);
  assert.deepEqual(plan.emotionCurve, [
    "neutral listening",
    "amused curiosity",
    "confident answer",
    "more animated and playful",
    "shared laugh",
    "ambient pause",
    "reflective but warm",
    "relaxed close"
  ]);
  assert.match(plan.segments[0].prompt, /@Element1/);
  assert.match(plan.segments[6].prompt, /Reflective close|reflective/i);
});
