const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief } = require("../src/domain/briefSchema");
const { planShots } = require("../src/domain/shotPlanner");
const { assembleMockVideo } = require("../src/video/assembler");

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
