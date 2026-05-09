const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief } = require("../src/domain/briefSchema");
const { applyReferenceProfile } = require("../src/domain/referenceProfiles");
const { planContinuity } = require("../src/domain/continuityPlan");
const { compactPromptForFal, MAX_PROMPT_CHARS } = require("../src/providers/falKlingProvider");

test("luxury reference profile overrides conflicting defaults", () => {
  const brief = normalizeBrief({
    interviewer: "Visible male interviewer in a tan work jacket",
    interviewee: "East Asian woman in a cream sweater",
    location: "NYC SoHo sidewalk",
    consent: { confirmed: true }
  });

  const locked = applyReferenceProfile(brief, "luxury-day");

  assert.equal(locked.brand, "RICHCHECK");
  assert.match(locked.interviewer, /white short-sleeve button-up shirt/);
  assert.match(locked.interviewer, /never wears a jacket/i);
  assert.match(locked.interviewee, /Blonde white woman/);
  assert.match(locked.location, /Range Rover/);
});

test("continuity prompt carries wardrobe and background locks into fal prompt", () => {
  const brief = applyReferenceProfile(normalizeBrief({ consent: { confirmed: true } }), "luxury-day");
  const segment = planContinuity(brief, { segmentCount: 3 }).segments[0];
  const compact = compactPromptForFal(segment);

  assert.ok(compact.length <= MAX_PROMPT_CHARS);
  assert.match(compact, /HARD CONTINUITY LOCK/);
  assert.match(compact, /white RICHCHECK/);
  assert.match(compact, /BACKGROUND LOCK/);
  assert.match(compact, /Range Rover/);
});
