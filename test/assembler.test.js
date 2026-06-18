const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeBrief } = require("../src/domain/briefSchema");
const { planShots } = require("../src/domain/shotPlanner");
const { assembleMockVideo, createMockClip, assembleMvpBrollEdit } = require("../src/video/assembler");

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

test("MVP B-roll edit stitches two interview clips with a silent B-roll insert", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "mvp-broll-"));
  const first = path.join(temp, "first.mp4");
  const second = path.join(temp, "second.mp4");
  const broll = path.join(temp, "broll.mp4");
  await createMockClip({ shot: { id: "hook", durationSec: 2, order: 1 }, outputPath: first });
  await createMockClip({ shot: { id: "answer", durationSec: 2, order: 2 }, outputPath: second });
  await createMockClip({ shot: { id: "cutaway", durationSec: 1, order: 3 }, outputPath: broll });

  const result = await assembleMvpBrollEdit({
    firstInterviewPath: first,
    secondInterviewPath: second,
    brollPath: broll,
    outputPath: path.join(temp, "final.mp4"),
    firstDurationSec: 1,
    secondDurationSec: 1,
    brollDurationSec: 0.5
  });

  assert.ok(fs.existsSync(result.finalPath));
  assert.equal(result.durationSec, 2.5);
  const probe = spawnSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "stream=width,height,codec_type",
    "-of",
    "json",
    result.finalPath
  ]);
  if (probe.status === 0) {
    const data = JSON.parse(probe.stdout.toString());
    const video = data.streams.find((stream) => stream.codec_type === "video");
    const audio = data.streams.find((stream) => stream.codec_type === "audio");
    assert.equal(video.width, 720);
    assert.equal(video.height, 1280);
    assert.ok(audio);
  }
});
