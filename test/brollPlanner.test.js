const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { createMockClip } = require("../src/video/assembler");
const {
  buildBrollPlannerPrompt,
  normalizePlannerJson,
  planBrollInsertions
} = require("../src/domain/brollPlanner");

test("B-roll prompt asks Gemini for structured insertion decisions", () => {
  const prompt = buildBrollPlannerPrompt({
    script: "Interviewer: Do you have a side hustle?",
    targetDurationSec: 20,
    brollOptions: ["phone upload", "dashcam"]
  });

  assert.match(prompt, /Return strict JSON only/);
  assert.match(prompt, /recommended_slots/);
  assert.match(prompt, /phone upload/);
  assert.match(prompt, /preserve the interview audio/i);
});

test("B-roll planner normalizes usable slots and drops invalid ones", () => {
  const plan = normalizePlannerJson({
    summary: "Simple flow.",
    recommended_slots: [
      { start_sec: 9.5, end_sec: 12, confidence: 0.8, broll_type: "dashcam", keep_interview_audio: true },
      { start_sec: 5, end_sec: 4, confidence: 1, broll_type: "bad" }
    ],
    rejected_slots: [{ time_sec: 3, reason: "mid-answer" }]
  });

  assert.equal(plan.summary, "Simple flow.");
  assert.equal(plan.recommended_slots.length, 1);
  assert.equal(plan.recommended_slots[0].broll_type, "dashcam");
  assert.equal(plan.rejected_slots.length, 1);
});

test("B-roll planner samples video frames and selects highest-confidence slots", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "broll-plan-"));
  const videoPath = path.join(temp, "interview.mp4");
  await createMockClip({
    shot: { id: "hook", durationSec: 2, order: 1 },
    outputPath: videoPath
  });

  const calls = [];
  const visionProvider = {
    async analyzeImage({ imagePath, prompt, json }) {
      calls.push({ imagePath, prompt, json });
      return {
        model: "gemini-test",
        analysis: "{}",
        json: {
          summary: "Mock interview.",
          recommended_slots: [
            {
              start_sec: calls.length === 1 ? 9.7 : 14.2,
              end_sec: calls.length === 1 ? 12.2 : 16.0,
              confidence: calls.length === 1 ? 0.9 : 0.6,
              broll_type: calls.length === 1 ? "phone upload" : "city texture",
              keep_interview_audio: true,
              reason: "clean beat",
              risk: "minor motion mismatch"
            }
          ]
        },
        usage: null
      };
    }
  };

  const result = await planBrollInsertions({
    videoPath,
    outputRoot: temp,
    visionProvider,
    script: "Interviewer: What do you do?",
    fps: 1,
    maxFrames: 2
  });

  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.json === true));
  assert.equal(result.selected_slots.length, 2);
  assert.equal(result.selected_slots[0].broll_type, "phone upload");
  assert.ok(fs.existsSync(path.join(temp, result.id, "broll-plan.json")));
});
