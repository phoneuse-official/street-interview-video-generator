const fs = require("node:fs");
const path = require("node:path");
const { createId } = require("../id");
const { sampleVideoFrames } = require("../video/assembler");

function buildBrollPlannerPrompt({ script = "", targetDurationSec = 20, brollOptions = [] }) {
  return [
    "You are an editor for short-form street interview videos.",
    "Analyze the storyboard frames and script context. Pick one or two safe full-screen B-roll insertion slots.",
    "The final edit should preserve the interview audio underneath the B-roll unless the slot explicitly says otherwise.",
    "Prefer slots at the 10s join point, after a question, during product explanation, or during a reaction pause.",
    "Avoid cutting on the exact moment someone starts speaking, a punchline, a dollar amount, or a visible microphone handoff.",
    "",
    `Target interview length: ${targetDurationSec} seconds.`,
    script ? `Script or transcript:\n${script}` : "Script or transcript: not provided.",
    brollOptions.length
      ? `Available B-roll types:\n${brollOptions.map((item) => `- ${item}`).join("\n")}`
      : "Available B-roll types: phone upload, dashcam, product UI, city texture, creator earnings.",
    "",
    "Return strict JSON only:",
    JSON.stringify(
      {
        summary: "one sentence about the interview flow",
        recommended_slots: [
          {
            start_sec: 9.5,
            end_sec: 12.0,
            confidence: 0.82,
            broll_type: "phone upload",
            keep_interview_audio: true,
            reason: "why this is a good insertion point",
            risk: "what could go wrong"
          }
        ],
        rejected_slots: [
          {
            time_sec: 4.2,
            reason: "speaker is mid-answer"
          }
        ]
      },
      null,
      2
    )
  ].join("\n");
}

function normalizePlannerJson(value) {
  const source = value && typeof value === "object" ? value : {};
  const recommended = Array.isArray(source.recommended_slots) ? source.recommended_slots : [];
  return {
    summary: String(source.summary || "").trim(),
    recommended_slots: recommended
      .map((slot) => ({
        start_sec: Number(slot.start_sec),
        end_sec: Number(slot.end_sec),
        confidence: Number(slot.confidence),
        broll_type: String(slot.broll_type || "").trim(),
        keep_interview_audio: slot.keep_interview_audio !== false,
        reason: String(slot.reason || "").trim(),
        risk: String(slot.risk || "").trim()
      }))
      .filter((slot) => Number.isFinite(slot.start_sec) && Number.isFinite(slot.end_sec) && slot.end_sec > slot.start_sec),
    rejected_slots: Array.isArray(source.rejected_slots) ? source.rejected_slots : []
  };
}

async function planBrollInsertions({
  videoPath,
  outputRoot,
  visionProvider,
  script = "",
  targetDurationSec = 20,
  fps = 1,
  maxFrames = 12,
  brollOptions = []
}) {
  if (!visionProvider?.analyzeImage) {
    throw new Error("A Gemini vision provider is required to plan B-roll insertions.");
  }
  const runId = createId("broll");
  const runDir = path.join(outputRoot, runId);
  const framesDir = path.join(runDir, "frames");
  const frames = await sampleVideoFrames({
    inputPath: videoPath,
    outputDir: framesDir,
    fps,
    maxFrames
  });
  if (!frames.length) {
    throw new Error("No frames were sampled from the interview video.");
  }

  const prompt = buildBrollPlannerPrompt({ script, targetDurationSec, brollOptions });
  const analyses = [];
  for (const frame of frames) {
    const result = await visionProvider.analyzeImage({
      imagePath: frame.localPath,
      prompt: [
        prompt,
        "",
        `This storyboard frame is approximately at ${frame.timeSec.toFixed(2)} seconds.`,
        "Base your JSON decision on this frame's visual state and the provided script context."
      ].join("\n"),
      maxTokens: 700,
      json: true,
      outputDir: path.join(runDir, "vision-cache")
    });
    analyses.push({
      frame,
      model: result.model,
      analysis: result.analysis,
      json: normalizePlannerJson(result.json),
      usage: result.usage
    });
  }

  const candidateSlots = analyses.flatMap((item) =>
    item.json.recommended_slots.map((slot) => ({
      ...slot,
      frame_time_sec: item.frame.timeSec,
      frame_path: item.frame.localPath
    }))
  );
  const selectedSlots = candidateSlots
    .sort((a, b) => (b.confidence || 0) - (a.confidence || 0))
    .slice(0, 2)
    .sort((a, b) => a.start_sec - b.start_sec);

  const result = {
    id: runId,
    videoPath,
    frames,
    prompt,
    analyses,
    selected_slots: selectedSlots,
    createdAt: new Date().toISOString()
  };
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, "broll-plan.json"), JSON.stringify(result, null, 2));
  return result;
}

module.exports = {
  buildBrollPlannerPrompt,
  normalizePlannerJson,
  planBrollInsertions
};
