const fs = require("node:fs");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-5000)}`));
    });
  });
}

function colorForShot(shot) {
  const colors = {
    hook: "0x2f5f73",
    question: "0x764c9e",
    answer: "0x3f7d5c",
    reaction: "0xb85c38",
    cutaway: "0x6c6c52",
    outro: "0x2d2b35"
  };
  return colors[shot.id] || "0x333333";
}

async function createMockClip({ shot, outputPath }) {
  const duration = Math.max(1, shot.durationSec);
  const color = colorForShot(shot);
  const videoFilter = [
    "drawbox=x=0:y=0:w=iw:h=ih:color=black@0.08:t=fill",
    "drawbox=x=36:y=44:w=468:h=872:color=white@0.10:t=3",
    "drawbox=x=96:y=250:w=170:h=310:color=white@0.44:t=fill",
    "drawbox=x=294:y=230:w=150:h=330:color=white@0.34:t=fill",
    "drawbox=x=210:y=450:w=145:h=34:color=black@0.78:t=fill",
    "drawbox=x=285:y=402:w=82:h=58:color=black@0.86:t=fill",
    "drawbox=x=40:y=760:w=460:h=92:color=black@0.25:t=fill"
  ].join(",");

  await runFfmpeg([
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=${color}:s=540x960:r=30:d=${duration}`,
    "-f",
    "lavfi",
    "-i",
    `anullsrc=channel_layout=stereo:sample_rate=48000`,
    "-t",
    String(duration),
    "-vf",
    videoFilter,
    "-shortest",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    outputPath
  ]);
}

async function assembleMockVideo({ generation, outputRoot }) {
  const generationDir = path.join(outputRoot, generation.id);
  fs.mkdirSync(generationDir, { recursive: true });
  const clips = [];

  for (const shot of generation.shots) {
    const clipPath = path.join(generationDir, `${shot.order}-${shot.id}.mp4`);
    await createMockClip({ shot, outputPath: clipPath });
    clips.push(clipPath);
  }

  const concatPath = path.join(generationDir, "concat.txt");
  fs.writeFileSync(concatPath, clips.map((clip) => `file '${clip.replace(/'/g, "'\\''")}'`).join("\n"));
  const mergedPath = path.join(generationDir, "merged.mp4");
  await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", concatPath, "-c", "copy", "-movflags", "+faststart", mergedPath]);

  const captionsPath = path.join(generationDir, "captions.srt");
  fs.writeFileSync(captionsPath, buildCaptions(generation.shots));
  const finalPath = path.join(generationDir, "final.mp4");
  await runFfmpeg([
    "-y",
    "-i",
    mergedPath,
    "-i",
    captionsPath,
    "-c:v",
    "copy",
    "-c:a",
    "copy",
    "-c:s",
    "mov_text",
    "-movflags",
    "+faststart",
    finalPath
  ]);

  return {
    finalPath,
    clips,
    durationSec: generation.shots.reduce((sum, shot) => sum + shot.durationSec, 0),
    width: 540,
    height: 960
  };
}

async function downloadUrlToFile(url, outputPath, options = {}) {
  const response = await fetch(url, { headers: options.headers || {} });
  if (!response.ok) {
    throw new Error(`Download failed with ${response.status} for ${url}`);
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const file = fs.createWriteStream(outputPath);
  await new Promise((resolve, reject) => {
    response.body.pipeTo
      ? response.body
          .pipeTo(
            new WritableStream({
              write(chunk) {
                file.write(Buffer.from(chunk));
              },
              close() {
                file.end(resolve);
              },
              abort(error) {
                file.destroy(error);
                reject(error);
              }
            })
          )
          .catch(reject)
      : response.body.pipe(file).on("finish", resolve).on("error", reject);
  });
  return outputPath;
}

function hasAudioStream(filePath) {
  const result = spawnSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a",
    "-show_entries",
    "stream=codec_type",
    "-of",
    "csv=p=0",
    filePath
  ], { encoding: "utf8" });
  return result.status === 0 && /audio/.test(result.stdout || "");
}

async function renderVerticalSegment({
  inputPath,
  outputPath,
  durationSec,
  startSec = 0,
  width = 720,
  height = 1280,
  preserveAudio = true
}) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const hasAudio = preserveAudio && hasAudioStream(inputPath);
  const args = ["-y", "-ss", String(Math.max(0, startSec)), "-i", inputPath];
  if (!hasAudio) {
    args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
  }
  args.push(
    "-t",
    String(durationSec),
    "-map",
    "0:v:0",
    "-map",
    hasAudio ? "0:a:0" : "1:a:0",
    "-vf",
    `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`,
    "-r",
    "24",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-shortest",
    "-movflags",
    "+faststart",
    outputPath
  );
  await runFfmpeg(args);
  return outputPath;
}

async function concatRenderedSegments({ clipPaths, outputPath }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const concatPath = path.join(path.dirname(outputPath), "concat.txt");
  fs.writeFileSync(concatPath, clipPaths.map((clip) => `file '${clip.replace(/'/g, "'\\''")}'`).join("\n"));
  await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", concatPath, "-c", "copy", "-movflags", "+faststart", outputPath]);
  return outputPath;
}

async function assembleMvpBrollEdit({
  firstInterviewPath,
  secondInterviewPath,
  brollPath,
  outputPath,
  firstDurationSec = 10,
  secondDurationSec = 10,
  brollDurationSec = 2.5,
  brollStartSec = 0,
  width = 720,
  height = 1280
}) {
  const missing = [firstInterviewPath, secondInterviewPath, brollPath].filter((file) => !file || !fs.existsSync(file));
  if (missing.length) {
    const error = new Error(`Missing input media for final edit: ${missing.join(", ")}`);
    error.statusCode = 422;
    throw error;
  }
  const workDir = path.join(path.dirname(outputPath), "segments");
  fs.mkdirSync(workDir, { recursive: true });
  const firstPath = path.join(workDir, "01-interview-a.mp4");
  const brollOutPath = path.join(workDir, "02-broll.mp4");
  const secondPath = path.join(workDir, "03-interview-b.mp4");
  await renderVerticalSegment({
    inputPath: firstInterviewPath,
    outputPath: firstPath,
    durationSec: firstDurationSec,
    width,
    height,
    preserveAudio: true
  });
  await renderVerticalSegment({
    inputPath: brollPath,
    outputPath: brollOutPath,
    durationSec: brollDurationSec,
    startSec: brollStartSec,
    width,
    height,
    preserveAudio: false
  });
  await renderVerticalSegment({
    inputPath: secondInterviewPath,
    outputPath: secondPath,
    durationSec: secondDurationSec,
    width,
    height,
    preserveAudio: true
  });
  await concatRenderedSegments({ clipPaths: [firstPath, brollOutPath, secondPath], outputPath });
  return {
    finalPath: outputPath,
    clips: [firstPath, brollOutPath, secondPath],
    durationSec: firstDurationSec + brollDurationSec + secondDurationSec,
    width,
    height
  };
}

async function sampleVideoFrames({
  inputPath,
  outputDir,
  fps = 1,
  maxFrames = 12,
  width = 432,
  startSec = 0
}) {
  if (!inputPath || !fs.existsSync(inputPath)) {
    const error = new Error("A local video file is required for frame sampling.");
    error.statusCode = 422;
    throw error;
  }
  fs.mkdirSync(outputDir, { recursive: true });
  const framePattern = path.join(outputDir, "frame-%03d.jpg");
  const args = [
    "-y",
    "-ss",
    String(Math.max(0, startSec)),
    "-i",
    inputPath,
    "-vf",
    `fps=${fps},scale=${width}:-2`,
    "-frames:v",
    String(maxFrames),
    "-q:v",
    "4",
    framePattern
  ];
  await runFfmpeg(args);
  return fs
    .readdirSync(outputDir)
    .filter((name) => /^frame-\d+\.jpg$/.test(name))
    .sort()
    .map((name, index) => ({
      index,
      timeSec: startSec + index / fps,
      localPath: path.join(outputDir, name)
    }));
}

function formatSrtTime(seconds) {
  const whole = Math.floor(seconds);
  const ms = Math.round((seconds - whole) * 1000);
  const h = String(Math.floor(whole / 3600)).padStart(2, "0");
  const m = String(Math.floor((whole % 3600) / 60)).padStart(2, "0");
  const s = String(whole % 60).padStart(2, "0");
  return `${h}:${m}:${s},${String(ms).padStart(3, "0")}`;
}

function buildCaptions(shots) {
  let cursor = 0;
  return shots
    .map((shot, index) => {
      const start = cursor;
      const end = cursor + shot.durationSec;
      cursor = end;
      const text = `${shot.title}: ${shot.vibeDirection}`.replace(/\s+/g, " ").slice(0, 120);
      return `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${text}\n`;
    })
    .join("\n");
}

module.exports = {
  assembleMockVideo,
  createMockClip,
  runFfmpeg,
  buildCaptions,
  downloadUrlToFile,
  sampleVideoFrames,
  hasAudioStream,
  renderVerticalSegment,
  concatRenderedSegments,
  assembleMvpBrollEdit
};
