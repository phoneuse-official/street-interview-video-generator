const fs = require("node:fs");
const path = require("node:path");
const { createId } = require("../id");
const { runFfmpeg } = require("../video/assembler");

const DEFAULT_KLED_BROLL_DIR = "/Users/abdullaababakre/Documents/kled ad broll";
const BROLL_CATEGORIES = new Set([
  "album_image_selection",
  "upload_process",
  "cashout",
  "proof_storage",
  "app_value_prop",
  "product_ui",
  "conditional_other"
]);

function categoryFromFilename(filePath) {
  const name = path.basename(filePath).toLowerCase();
  if (/wallet|cash|payout|money|withdraw/.test(name)) return "cashout";
  if (/camera-roll|gallery|photo|hand/.test(name)) return "album_image_selection";
  if (/upload|sync|transfer/.test(name)) return "upload_process";
  if (/google|drive|proof|storage/.test(name)) return "proof_storage";
  if (/product|screen|app/.test(name)) return "product_ui";
  return "conditional_other";
}

function labelFromId(id) {
  return id.replace(/^kled-ig-/, "").replace(/-/g, " ");
}

function describeCategory(category) {
  const descriptions = {
    album_image_selection: "camera roll/photo selection",
    upload_process: "upload or sync process",
    cashout: "wallet, payout, or cashout proof",
    proof_storage: "cloud storage or Google Drive proof",
    app_value_prop: "general Kled value proposition",
    product_ui: "general Kled product UI",
    conditional_other: "conditional supporting visual"
  };
  return descriptions[category] || descriptions.conditional_other;
}

function listKledBrollFiles(sourceDir = DEFAULT_KLED_BROLL_DIR) {
  if (!fs.existsSync(sourceDir)) return [];
  return fs
    .readdirSync(sourceDir)
    .filter((name) => /\.(mp4|mov|m4v|webm)$/i.test(name))
    .map((name) => path.join(sourceDir, name))
    .sort();
}

async function ensureBrollPreview({ file, outputDir }) {
  const id = path.basename(file).replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-");
  const previewFrame = path.join(outputDir, `${id}.jpg`);
  if (!fs.existsSync(previewFrame)) {
    fs.mkdirSync(outputDir, { recursive: true });
    await runFfmpeg([
      "-y",
      "-ss",
      "1",
      "-i",
      file,
      "-frames:v",
      "1",
      "-vf",
      "scale=432:-2",
      "-q:v",
      "4",
      previewFrame
    ]);
  }
  return previewFrame;
}

async function loadKledBrollLibrary({ sourceDir = DEFAULT_KLED_BROLL_DIR, workDir }) {
  const previewDir = path.join(workDir, "preview-frames");
  const assets = [];
  for (const file of listKledBrollFiles(sourceDir)) {
    const id = path.basename(file).replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-");
    const category = categoryFromFilename(file);
    assets.push({
      id,
      label: labelFromId(id),
      file,
      previewFrame: await ensureBrollPreview({ file, outputDir: previewDir }),
      category,
      quality: "B",
      useCase: describeCategory(category),
      bestInsertContext: describeCategory(category),
      tags: [category]
    });
  }
  return {
    id: "kled-official-broll",
    sourceDir,
    assets
  };
}

function fallbackScoreAsset(asset, script) {
  const text = String(script || "").toLowerCase();
  const category = asset.category;
  let score = 0.45;
  if (category === "cashout" && /cash|cashout|payout|pay|earn|money|wallet|income/.test(text)) score = 0.9;
  else if (category === "album_image_selection" && /photo|camera roll|gallery|phone|image|video/.test(text)) score = 0.86;
  else if (category === "proof_storage" && /drive|cloud|backup|storage|upload/.test(text)) score = 0.82;
  else if (category === "upload_process" && /upload|submit|send|sync/.test(text)) score = 0.84;
  else if (category === "product_ui" && /app|kled|platform|called|introduce/.test(text)) score = 0.72;
  return score;
}

function normalizeBrollChoiceJson(value) {
  const source = value && typeof value === "object" ? value : {};
  return {
    score: Number.isFinite(Number(source.score)) ? Math.max(0, Math.min(1, Number(source.score))) : 0,
    offsetSec: Number.isFinite(Number(source.offset_sec)) ? Math.max(-1, Math.min(1, Number(source.offset_sec))) : 0,
    useStartSec: Number.isFinite(Number(source.use_start_sec)) ? Math.max(0, Number(source.use_start_sec)) : 0,
    reason: String(source.reason || "").trim(),
    category: BROLL_CATEGORIES.has(source.category) ? source.category : ""
  };
}

async function chooseKledBrollForMvp({
  assets,
  script = "",
  visionProvider = null,
  baseInsertSec = 10,
  brollDurationSec = 2.5
}) {
  if (!assets.length) {
    const error = new Error("No Kled B-roll assets are available.");
    error.statusCode = 422;
    throw error;
  }

  const scored = [];
  for (const asset of assets) {
    if (!visionProvider?.analyzeImage) {
      scored.push({
        asset,
        decision: {
          score: fallbackScoreAsset(asset, script),
          offsetSec: 0,
          useStartSec: 0,
          reason: `Filename/category fallback matched ${asset.category}.`,
          category: asset.category
        }
      });
      continue;
    }

    const result = await visionProvider.analyzeImage({
      imagePath: asset.previewFrame,
      json: true,
      maxTokens: 360,
      prompt: [
        "You are selecting one Kled B-roll clip for a street-interview ad MVP.",
        "The edit is: interview part A, then 2.5s full-screen B-roll, then interview part B.",
        `Base insertion time is ${baseInsertSec}s. You may shift by -1.0 to +1.0 seconds.`,
        `B-roll duration is ${brollDurationSec}s.`,
        `Script/context:\n${script || "(not provided)"}`,
        `Candidate category from filename: ${asset.category}.`,
        `Candidate file: ${path.basename(asset.file)}.`,
        "Return strict JSON only with fields: score (0-1), offset_sec (-1 to 1), use_start_sec, category, reason.",
        "Prefer camera roll/photos for photo upload context, wallet/cashout for payout context, Google Drive/storage for cloud proof, product UI for general Kled explanation."
      ].join("\n"),
      outputDir: path.join(path.dirname(asset.previewFrame), ".vision-cache")
    });
    scored.push({
      asset,
      decision: {
        ...normalizeBrollChoiceJson(result.json),
        reason: normalizeBrollChoiceJson(result.json).reason || result.analysis
      },
      model: result.model
    });
  }

  scored.sort((a, b) => (b.decision.score || 0) - (a.decision.score || 0));
  const selected = scored[0];
  return {
    id: createId("broll_choice"),
    selectedAsset: selected.asset,
    insertAtSec: baseInsertSec + selected.decision.offsetSec,
    brollDurationSec,
    decision: selected.decision,
    candidates: scored.map((item) => ({
      assetId: item.asset.id,
      category: item.asset.category,
      score: item.decision.score,
      offsetSec: item.decision.offsetSec,
      reason: item.decision.reason
    }))
  };
}

module.exports = {
  DEFAULT_KLED_BROLL_DIR,
  categoryFromFilename,
  listKledBrollFiles,
  loadKledBrollLibrary,
  chooseKledBrollForMvp,
  normalizeBrollChoiceJson,
  fallbackScoreAsset
};
