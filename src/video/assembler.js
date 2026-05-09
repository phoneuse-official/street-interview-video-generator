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

function safeDrawText(value) {
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

function hasAudioStream(filePath) {
  const probe = spawnSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "a",
    "-show_entries",
    "stream=codec_type",
    "-of",
    "csv=p=0",
    filePath
  ]);
  return probe.status === 0 && /audio/.test(probe.stdout.toString());
}

function maxAudioVolumeDb(filePath) {
  const probe = spawnSync("ffmpeg", ["-v", "info", "-i", filePath, "-af", "volumedetect", "-f", "null", "-"], {
    encoding: "utf8"
  });
  const output = `${probe.stdout || ""}\n${probe.stderr || ""}`;
  const match = output.match(/max_volume:\s*(-?inf|-?\d+(?:\.\d+)?) dB/i);
  if (!match) return null;
  return match[1].toLowerCase() === "-inf" ? -Infinity : Number.parseFloat(match[1]);
}

function luelAudioFilter(inputPath, inputHasAudio) {
  if (!inputHasAudio) return "aresample=48000,volume=1";
  const maxVolume = maxAudioVolumeDb(inputPath);
  if (!Number.isFinite(maxVolume) || maxVolume < -80) return "aresample=48000,volume=1";
  return "loudnorm=I=-16:TP=-1.5:LRA=11";
}

function ffmpegSupportsFilter(filterName) {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-filters"]);
  return result.status === 0 && new RegExp(`\\b${filterName}\\b`).test(result.stdout.toString());
}

const SUPPORTS_DRAWTEXT = ffmpegSupportsFilter("drawtext");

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

async function extractLastFrame({ inputPath, outputPath }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await runFfmpeg(["-y", "-sseof", "-0.08", "-i", inputPath, "-frames:v", "1", "-update", "1", outputPath]);
  return outputPath;
}

async function assembleVideoFiles({ clipPaths, outputPath }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const concatPath = path.join(path.dirname(outputPath), "final-concat.txt");
  fs.writeFileSync(concatPath, clipPaths.map((clip) => `file '${clip.replace(/'/g, "'\\''")}'`).join("\n"));
  await runFfmpeg([
    "-y",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    concatPath,
    "-map",
    "0:v:0",
    "-map",
    "0:a?",
    "-vf",
    "scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2",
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
    "-movflags",
    "+faststart",
    outputPath
  ]);
  return outputPath;
}

async function concatClips({ clipPaths, outputPath }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  if (clipPaths.length === 1) {
    await runFfmpeg(["-y", "-i", clipPaths[0], "-c", "copy", "-movflags", "+faststart", outputPath]);
    return outputPath;
  }
  const concatPath = path.join(path.dirname(outputPath), `${path.basename(outputPath, ".mp4")}-concat.txt`);
  fs.writeFileSync(concatPath, clipPaths.map((clip) => `file '${clip.replace(/'/g, "'\\''")}'`).join("\n"));
  await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", concatPath, "-c", "copy", "-movflags", "+faststart", outputPath]);
  return outputPath;
}

async function createLuelBrandCard({ outputPath, duration = 1 }) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const videoFilter = SUPPORTS_DRAWTEXT
    ? [
        "scale=720:1280",
        `drawtext=text='${safeDrawText("luel.ai")}':x=(w-tw)/2:y=500:fontsize=60:fontcolor=white:box=1:boxcolor=black@0.32:boxborderw=18`,
        `drawtext=text='${safeDrawText("Your camera roll has a job now.")}':x=(w-tw)/2:y=594:fontsize=28:fontcolor=white`
      ].join(",")
    : "scale=720:1280";
  await runFfmpeg([
    "-y",
    "-f",
    "lavfi",
    "-i",
    `color=c=0x101716:s=720x1280:r=24:d=${duration}`,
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
  return outputPath;
}

async function renderLuelMainClip({ inputPath, outputPath, duration }) {
  const videoFilter = SUPPORTS_DRAWTEXT
    ? [
        "scale=720:1280:force_original_aspect_ratio=increase",
        "crop=720:1280",
        `drawtext=text='${safeDrawText("AI-generated concept")}':x=26:y=30:fontsize=19:fontcolor=white:box=1:boxcolor=black@0.36:boxborderw=10`,
        `drawtext=text='${safeDrawText("luel.ai")}':x=w-tw-26:y=30:fontsize=24:fontcolor=white:box=1:boxcolor=black@0.36:boxborderw=10`
      ].join(",")
    : "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280";
  const inputHasAudio = hasAudioStream(inputPath);
  const args = inputHasAudio
    ? ["-y", "-i", inputPath]
    : ["-y", "-i", inputPath, "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000"];
  args.push(
    "-t",
    String(duration),
    "-map",
    "0:v:0",
    "-map",
    inputHasAudio ? "0:a:0" : "1:a:0",
    "-vf",
    videoFilter,
    "-af",
    luelAudioFilter(inputPath, inputHasAudio),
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
    "-shortest",
    "-movflags",
    "+faststart",
    outputPath
  );
  await runFfmpeg(args);
  return outputPath;
}

async function assembleLuelCampaignVideo({
  inputPaths,
  outputPath,
  script = [],
  targetDurationSec = 30,
  finalCardSec = 1,
  useLastClipOnly = false
}) {
  if (!inputPaths.length) {
    throw new Error("No input clips were provided for the Luel final cut.");
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const workingDir = path.dirname(outputPath);
  const selectedInputs = useLastClipOnly ? [inputPaths[inputPaths.length - 1]] : inputPaths;
  const sourcePath = path.join(workingDir, "luel-source.mp4");
  const mainPath = path.join(workingDir, "luel-main.mp4");
  const cardPath = path.join(workingDir, "luel-card.mp4");
  const mergedPath = path.join(workingDir, "luel-merged.mp4");
  const captionsPath = path.join(workingDir, "luel-captions.srt");
  const mainDuration = Math.max(1, targetDurationSec - finalCardSec);

  await concatClips({ clipPaths: selectedInputs, outputPath: sourcePath });
  await renderLuelMainClip({ inputPath: sourcePath, outputPath: mainPath, duration: mainDuration });
  await createLuelBrandCard({ outputPath: cardPath, duration: finalCardSec });

  const concatPath = path.join(workingDir, "luel-final-concat.txt");
  fs.writeFileSync(concatPath, [mainPath, cardPath].map((clip) => `file '${clip.replace(/'/g, "'\\''")}'`).join("\n"));
  await runFfmpeg(["-y", "-f", "concat", "-safe", "0", "-i", concatPath, "-c", "copy", "-movflags", "+faststart", mergedPath]);

  fs.writeFileSync(captionsPath, buildScriptCaptions(script.length ? script : defaultLuelCaptions()));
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
    outputPath
  ]);

  return {
    finalPath: outputPath,
    clips: selectedInputs,
    captionsPath,
    durationSec: targetDurationSec,
    width: 720,
    height: 1280,
    audio: "normalized",
    disclosure: "AI-generated concept",
    brandOverlay: SUPPORTS_DRAWTEXT ? "burned-in" : "drawtext-unavailable"
  };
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

function defaultLuelCaptions() {
  return [
    { startSec: 0, endSec: 4, speaker: "Interviewer", text: "Quick question: if your phone videos could help train AI, should you get paid?" },
    { startSec: 4, endSec: 9, speaker: "Interviewee", text: "Honestly, yeah. We create so much data already." },
    { startSec: 9, endSec: 15, speaker: "Interviewer", text: "What would make you trust it?" },
    { startSec: 15, endSec: 22, speaker: "Interviewee", text: "Clear tasks, consent, and knowing what videos or voice clips I'm submitting before I do it." },
    { startSec: 22, endSec: 28, speaker: "Interviewer", text: "That's Luel.ai. Pick AI data tasks, record or upload, get reviewed, and get paid when approved." },
    { startSec: 28, endSec: 30, speaker: "Interviewee", text: "Wait, my camera roll finally has a job?" }
  ];
}

function buildScriptCaptions(script) {
  return script
    .map((line, index) => {
      const text = `${line.speaker}: ${line.text}`.replace(/\s+/g, " ");
      return `${index + 1}\n${formatSrtTime(line.startSec)} --> ${formatSrtTime(line.endSec)}\n${text}\n`;
    })
    .join("\n");
}

module.exports = {
  assembleMockVideo,
  createMockClip,
  runFfmpeg,
  buildCaptions,
  buildScriptCaptions,
  downloadUrlToFile,
  extractLastFrame,
  assembleVideoFiles,
  assembleLuelCampaignVideo
};
