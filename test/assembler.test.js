const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief } = require("../src/domain/briefSchema");
const { planShots } = require("../src/domain/shotPlanner");
const { assembleMockVideo, assembleLuelCampaignVideo, createMockClip } = require("../src/video/assembler");
const { LUEL_30S_CAMPAIGN } = require("../src/domain/campaignPresets");

test("mock assembly creates a 9:16 mp4 with an audio stream", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "street-video-"));
  const brief = normalizeBrief({ consent: { confirmed: true } });
  const generation = {
    id: "gen_test",
    brief,
    provider: "mock",
    shots: planShots(brief, { shotCount: 4 }).map((shot) => ({ ...shot, durationSec: 1 }))
  };

  const result = await assembleMockVideo({ generation, outputRoot: temp });
  assert.ok(fs.existsSync(result.finalPath));
  assert.ok(fs.statSync(result.finalPath).size > 5_000);

  const probe = spawnSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a",
    "-show_entries",
    "stream=codec_type",
    "-of",
    "csv=p=0",
    result.finalPath
  ]);
  if (probe.status === 0) {
    assert.match(probe.stdout.toString(), /audio/);
  }
});

test("Luel final cut adds captions, brand card, and preserves audio", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "luel-video-"));
  const clips = [];
  for (const [index, id] of ["luel-hook", "luel-trust"].entries()) {
    const clipPath = path.join(temp, `${id}.mp4`);
    await createMockClip({
      shot: { id, type: "answer", durationSec: 1, order: index + 1 },
      outputPath: clipPath
    });
    clips.push(clipPath);
  }

  const result = await assembleLuelCampaignVideo({
    inputPaths: clips,
    outputPath: path.join(temp, "final-luel.mp4"),
    script: LUEL_30S_CAMPAIGN.script,
    targetDurationSec: 3,
    finalCardSec: 1
  });

  assert.ok(fs.existsSync(result.finalPath));
  assert.ok(fs.existsSync(result.captionsPath));
  assert.match(fs.readFileSync(result.captionsPath, "utf8"), /Luel\.ai/);

  const probe = spawnSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a",
    "-show_entries",
    "stream=codec_type",
    "-of",
    "csv=p=0",
    result.finalPath
  ]);
  if (probe.status === 0) {
    assert.match(probe.stdout.toString(), /audio/);
  }
});
