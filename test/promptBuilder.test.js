const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief } = require("../src/domain/briefSchema");
const { planShots } = require("../src/domain/shotPlanner");

test("SOP prompt includes street interview constraints", () => {
  const brief = normalizeBrief({
    location: "Miami club interior with magenta LED panels and smoke haze",
    lighting: "warm magenta/pink ambient light, NOT blue or teal",
    vibe: "hot, electric Miami nightlife chemistry",
    brand: "AFTERHRS",
    consent: { confirmed: true },
    subjectCount: 2
  });
  const [shot] = planShots(brief, { shotCount: 4 });

  assert.match(shot.prompt, /Vertical 9:16 smartphone video frame grab/);
  assert.match(shot.prompt, /NOBODY looks directly at the camera/);
  assert.match(shot.prompt, /warm magenta\/pink ambient light, NOT blue or teal/);
  assert.match(shot.prompt, /ONLY 2 people in clear focus/);
  assert.match(shot.prompt, /NO on-screen text, captions, subtitles, UI overlays/);
  assert.match(shot.prompt, /AFTERHRS/);
});
