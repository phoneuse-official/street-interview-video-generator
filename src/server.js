const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { loadDotEnv } = require("./env");
const { createId } = require("./id");
const { createStorage } = require("./storage");
const { normalizeBrief, validateBrief, assertRealPersonConsent, normalizeProvider } = require("./domain/briefSchema");
const { planShots, estimateDuration } = require("./domain/shotPlanner");
const { planContinuity } = require("./domain/continuityPlan");
const { profileForReference, applyReferenceProfile } = require("./domain/referenceProfiles");
const { applyCampaignPreset, planLuel30sCampaign, LUEL_30S_CAMPAIGN } = require("./domain/campaignPresets");
const { createProvider, listProviders } = require("./providers");
const {
  assembleMockVideo,
  downloadUrlToFile,
  extractLastFrame,
  assembleVideoFiles,
  assembleLuelCampaignVideo
} = require("./video/assembler");

loadDotEnv();

const PORT = Number.parseInt(process.env.PORT || "4317", 10);
const HOST = process.env.HOST || "127.0.0.1";
const ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const storage = createStorage();
const GENERATED_DIR = path.join(storage.dataDir, "generated");

const REFERENCE_IMAGES = [
  {
    id: "luxury-day",
    label: "Luxury daytime sidewalk",
    path: "/Users/akil/Downloads/ChatGPT Image May 4, 2026, 05_01_16 PM.png"
  },
  {
    id: "club-night",
    label: "Club interior nightlife",
    path: "/Users/akil/Downloads/ChatGPT Image May 4, 2026, 05_01_26 PM.png"
  },
  {
    id: "soho-golden",
    label: "SoHo golden hour",
    path: "/Users/akil/Downloads/ChatGPT Image May 4, 2026, 05_01_30 PM.png"
  }
];

function findReferenceImage(id) {
  return REFERENCE_IMAGES.find((item) => item.id === id) || null;
}

function normalizeGenerationMode(mode) {
  if (mode === "luel_30s") return "luel_30s";
  if (mode === "continuity_60") return "continuity_60";
  return "single_test_shot";
}

function isSequentialMode(generation) {
  return generation.mode === "continuity_60" || generation.mode === "luel_30s";
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload, null, 2));
}

function sendError(res, error) {
  sendJson(res, error.statusCode || 500, {
    error: error.code || "SERVER_ERROR",
    message: error.message
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error("Request body too large."));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        error.statusCode = 400;
        reject(error);
      }
    });
  });
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html";
  if (filePath.endsWith(".css")) return "text/css";
  if (filePath.endsWith(".js")) return "application/javascript";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".mp4")) return "video/mp4";
  return "application/octet-stream";
}

function serveFile(res, filePath) {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendJson(res, 404, { error: "NOT_FOUND" });
    return;
  }
  res.writeHead(200, { "Content-Type": contentType(filePath) });
  fs.createReadStream(filePath).pipe(res);
}

function keyframeSvg(generation, shot) {
  const palette = {
    hook: ["#2f5f73", "#f6cf7a"],
    question: ["#764c9e", "#f4a6c9"],
    answer: ["#3f7d5c", "#f5e6bd"],
    reaction: ["#b85c38", "#f7c46c"],
    cutaway: ["#6c6c52", "#b7d0a8"],
    outro: ["#2d2b35", "#c8b6ff"]
  }[shot.id] || ["#333", "#eee"];
  const safe = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960">
  <defs>
    <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
      <stop offset="0%" stop-color="${palette[0]}"/>
      <stop offset="100%" stop-color="${palette[1]}"/>
    </linearGradient>
  </defs>
  <rect width="540" height="960" fill="url(#g)"/>
  <rect x="28" y="36" width="484" height="888" fill="rgba(0,0,0,0.16)" rx="8"/>
  <circle cx="190" cy="358" r="76" fill="rgba(255,255,255,0.78)"/>
  <circle cx="355" cy="350" r="68" fill="rgba(255,255,255,0.66)"/>
  <rect x="196" y="438" width="150" height="34" rx="17" fill="#101010"/>
  <rect x="276" y="404" width="84" height="52" rx="4" fill="#111"/>
  <text x="318" y="437" text-anchor="middle" fill="white" font-size="18" font-family="Arial, sans-serif" font-weight="700">${safe(generation.brief.brand)}</text>
  <text x="48" y="92" fill="white" font-size="24" font-family="Arial, sans-serif" font-weight="700">${safe(shot.order)}. ${safe(shot.title)}</text>
  <text x="48" y="820" fill="white" font-size="21" font-family="Arial, sans-serif">${safe(shot.type)} / ${safe(generation.provider)}</text>
  <text x="48" y="856" fill="white" font-size="18" font-family="Arial, sans-serif">SOP keyframe preview, approve before video spend</text>
</svg>`;
}

function makeKeyframes(generationId, shots, referenceImage = null) {
  return shots.map((shot) => ({
    shotId: shot.id,
    status: "ready_for_approval",
    previewUrl: referenceImage
      ? `/api/reference-images/${referenceImage.id}`
      : `/api/generations/${generationId}/keyframes/${shot.id}.svg`,
    imageUrl: null,
    localPath: referenceImage?.path || null,
    referenceImageId: referenceImage?.id || null
  }));
}

function makeContinuityKeyframes(generationId, shots, referenceImage = null) {
  return shots.map((shot, index) => ({
    shotId: shot.id,
    status: index === 0 ? "ready_for_approval" : "waiting_previous_frame",
    previewUrl: index === 0 && referenceImage
      ? `/api/reference-images/${referenceImage.id}`
      : `/api/generations/${generationId}/keyframes/${shot.id}.svg`,
    imageUrl: null,
    localPath: index === 0 ? referenceImage?.path || null : null,
    referenceImageId: referenceImage?.id || null,
    elements: referenceImage
      ? [
          {
            id: "interview-setup",
            label: "Interview setup continuity reference",
            localPath: referenceImage.path,
            referenceLocalPaths: [referenceImage.path]
          }
        ]
      : []
  }));
}

function generationDir(generation) {
  return path.join(GENERATED_DIR, generation.id);
}

function findShot(generation, shotId) {
  return generation.shots.find((shot) => shot.id === shotId) || null;
}

function orderOfShot(generation, shotId) {
  const shot = findShot(generation, shotId);
  return shot ? shot.order : 0;
}

function activeJobs(generation) {
  return (generation.videoJobs || []).filter((job) => job.status === "queued" || job.status === "running");
}

function completedRemoteForShot(generation, shotId) {
  return (generation.remoteVideos || []).find((video) => video.shotId === shotId && video.url) || null;
}

function buildContinuityStartKeyframe(generation, shot) {
  const keyframe = generation.keyframes.find((item) => item.shotId === shot.id) || {};
  if (shot.order === 1) return keyframe;

  const previousShot = generation.shots.find((item) => item.order === shot.order - 1);
  const previousVideo = previousShot ? completedRemoteForShot(generation, previousShot.id) : null;
  if (!previousVideo?.lastFramePath) {
    const error = new Error(`Previous segment ${previousShot?.id || shot.order - 1} has no extracted last frame yet.`);
    error.statusCode = 409;
    throw error;
  }

  return {
    ...keyframe,
    localPath: generation.provider === "google_veo" ? null : previousVideo.lastFramePath,
    extensionVideoPath: generation.provider === "google_veo" ? previousVideo.localPath : null,
    previewUrl: `/generated/${generation.id}/frames/${path.basename(previousVideo.lastFramePath)}`,
    status: "ready_from_previous_frame",
    elements: generation.continuityElements || keyframe.elements || []
  };
}

async function materializeRemoteVideo(generation, job, provider) {
  if (completedRemoteForShot(generation, job.shotId)) return generation;
  const result = await provider.downloadResult(job);
  if (!result.videoUrl) {
    throw new Error(`Provider completed ${job.shotId}, but no video URL was returned.`);
  }

  const shot = findShot(generation, job.shotId);
  const dir = generationDir(generation);
  const clipPath = path.join(dir, "segments", `${String(shot?.order || 0).padStart(2, "0")}-${job.shotId}.mp4`);
  const lastFramePath = path.join(dir, "frames", `${String(shot?.order || 0).padStart(2, "0")}-${job.shotId}-last.png`);
  await downloadUrlToFile(result.videoUrl, clipPath, { headers: result.downloadHeaders || {} });
  await extractLastFrame({ inputPath: clipPath, outputPath: lastFramePath });

  generation.remoteVideos = [
    ...(generation.remoteVideos || []),
    {
      shotId: job.shotId,
      provider: job.provider,
      url: result.videoUrl,
      downloadHeaders: result.downloadHeaders || {},
      raw: result.raw,
      localPath: clipPath,
      lastFramePath
    }
  ];
  generation.keyframes = generation.keyframes.map((keyframe) =>
    keyframe.shotId === job.shotId
      ? {
          ...keyframe,
          status: "completed",
          outputVideoUrl: result.videoUrl,
          outputLocalPath: clipPath,
          lastFramePath
        }
      : keyframe
  );
  return generation;
}

async function startNextContinuityJob(generation, provider) {
  if (activeJobs(generation).length) return generation;
  const nextShot = generation.shots.find((shot) => !completedRemoteForShot(generation, shot.id));
  if (!nextShot) {
    generation.status = "segments_completed";
    return generation;
  }

  const keyframe = buildContinuityStartKeyframe(generation, nextShot);
  const validation = provider.validateInputs({ shots: [nextShot], keyframes: [keyframe] });
  if (!validation.ok) {
    const error = new Error(validation.errors.join(" "));
    error.statusCode = 422;
    throw error;
  }
  const job = await provider.createVideoJob({ generationId: generation.id, shot: nextShot, keyframe });
  generation.videoJobs = [...(generation.videoJobs || []), job];
  generation.keyframes = generation.keyframes.map((item) =>
    item.shotId === nextShot.id
      ? {
          ...item,
          ...keyframe,
          status: "submitted",
          startedAt: new Date().toISOString()
        }
      : item
  );
  generation.status = "rendering";
  return generation;
}

async function createBrief(req, res) {
  const body = await readBody(req);
  const brief = normalizeBrief({ ...body, id: createId("brief") });
  const validation = validateBrief(brief);
  if (!validation.valid) {
    sendJson(res, 422, validation);
    return;
  }
  storage.saveBrief(brief);
  sendJson(res, 201, { brief, warnings: validation.warnings });
}

async function createGeneration(req, res) {
  const body = await readBody(req);
  let brief = storage.getBrief(body.briefId);
  if (!brief) {
    sendJson(res, 404, { error: "BRIEF_NOT_FOUND" });
    return;
  }
  const providerId = normalizeProvider(body.provider || "mock");
  const mode = normalizeGenerationMode(body.mode);
  const defaultReferenceId = mode === "luel_30s" ? "soho-golden" : REFERENCE_IMAGES[0]?.id;
  const referenceImage = findReferenceImage(body.referenceImageId) || findReferenceImage(defaultReferenceId) || REFERENCE_IMAGES[0];
  brief = mode === "luel_30s" ? applyCampaignPreset(brief, LUEL_30S_CAMPAIGN.id) : applyReferenceProfile(brief, referenceImage.id);
  assertRealPersonConsent(brief);
  const continuityPlan = mode === "continuity_60" ? planContinuity(brief, { segmentCount: body.segmentCount || 8 }) : null;
  const luelPlan = mode === "luel_30s" ? planLuel30sCampaign(brief) : null;
  if (luelPlan?.scriptValidation && !luelPlan.scriptValidation.ok) {
    sendJson(res, 422, { error: "CAMPAIGN_SCRIPT_UNSAFE", validation: luelPlan.scriptValidation });
    return;
  }
  const shots = luelPlan
    ? luelPlan.segments
    : continuityPlan
    ? continuityPlan.segments
    : planShots(brief, {
        shotCount: body.shotCount || (providerId === "fal_kling" ? 1 : 6),
        minShotCount: providerId === "fal_kling" ? 1 : 4
      });
  const provider = createProvider(providerId);
  const targetDurationSec = luelPlan?.targetDurationSec || continuityPlan?.targetDurationSec || estimateDuration(shots);
  const generation = {
    id: createId("gen"),
    briefId: brief.id,
    brief,
    provider: providerId,
    mode,
    status: "awaiting_keyframe_approval",
    shots,
    keyframes: [],
    videoJobs: [],
    costEstimate: provider.estimateCost(shots, { mode, campaign: luelPlan?.campaign, targetDurationSec }),
    durationSec: targetDurationSec,
    continuityPlan,
    luelPlan,
    campaign: luelPlan
      ? {
          id: LUEL_30S_CAMPAIGN.id,
          client: LUEL_30S_CAMPAIGN.client,
          title: LUEL_30S_CAMPAIGN.title,
          audience: LUEL_30S_CAMPAIGN.audience,
          topic: LUEL_30S_CAMPAIGN.topic,
          tone: LUEL_30S_CAMPAIGN.tone,
          disclosure: LUEL_30S_CAMPAIGN.disclosure,
          script: luelPlan.script,
          scriptText: luelPlan.scriptText,
          scriptValidation: luelPlan.scriptValidation,
          finalCardSec: luelPlan.finalCardSec,
          audioStrategy: luelPlan.audioStrategy,
          videoChainMode: luelPlan.videoChainMode
        }
      : null,
    continuityElements: referenceImage
      ? [
          {
            id: "interview-setup",
            label: "Interview setup continuity reference",
            localPath: referenceImage.path,
            referenceLocalPaths: [referenceImage.path]
          }
        ]
      : [],
    finalVideoUrl: null,
    remoteVideos: [],
    referenceImageId: referenceImage?.id || null,
    errors: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  generation.keyframes = continuityPlan || luelPlan
    ? makeContinuityKeyframes(generation.id, shots, referenceImage)
    : makeKeyframes(generation.id, shots, referenceImage);
  storage.saveGeneration(generation);
  sendJson(res, 201, { generation });
}

async function refreshGeneration(generation) {
  if (!generation || generation.status !== "rendering" || generation.provider === "mock") return generation;
  const provider = createProvider(generation.provider);
  const updatedJobs = [];

  for (const job of generation.videoJobs) {
    if (job.status === "completed" || job.status === "failed") {
      updatedJobs.push(job);
      continue;
    }
    try {
      updatedJobs.push(await provider.getJobStatus(job));
    } catch (error) {
      updatedJobs.push({
        ...job,
        status: "failed",
        progress: job.progress || 0,
        error: error.message,
        updatedAt: Date.now()
      });
    }
  }

  generation.videoJobs = updatedJobs;
  const failed = updatedJobs.filter((job) => job.status === "failed");
  if (failed.length) {
    generation.status = "failed";
    generation.errors = failed.map((job) => job.error || `Shot ${job.shotId} failed.`);
  }

  if (generation.status !== "failed") {
    for (const job of updatedJobs.filter((item) => item.status === "completed")) {
      try {
        generation = await materializeRemoteVideo(generation, job, provider);
      } catch (error) {
        generation.status = "failed";
        generation.errors = [...(generation.errors || []), error.message];
      }
    }
  }

  if (generation.status !== "failed") {
    const completedCount = (generation.remoteVideos || []).length;
    if (isSequentialMode(generation)) {
      if (completedCount >= generation.shots.length) {
        generation.status = "segments_completed";
      } else {
        try {
          generation = await startNextContinuityJob(generation, provider);
        } catch (error) {
          generation.status = "failed";
          generation.errors = [...(generation.errors || []), error.message];
        }
      }
    } else if (updatedJobs.length > 0 && updatedJobs.every((job) => job.status === "completed")) {
      generation.finalVideoUrl = generation.remoteVideos?.[0]?.url || null;
      generation.status = generation.finalVideoUrl ? "completed" : "failed";
      if (!generation.finalVideoUrl) {
        generation.errors = [...(generation.errors || []), "Provider completed, but no downloadable video was found."];
      }
    }
  }

  generation.updatedAt = new Date().toISOString();
  storage.saveGeneration(generation);
  return generation;
}

async function approveKeyframes(req, res, id) {
  const body = await readBody(req);
  const generation = storage.getGeneration(id);
  if (!generation) {
    sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
    return;
  }
  assertRealPersonConsent(generation.brief);
  const selected = new Set(body.selectedShotIds || generation.shots.map((shot) => shot.id));
  generation.shots = generation.shots.filter((shot) => selected.has(shot.id));
  generation.keyframes = generation.keyframes
    .filter((keyframe) => selected.has(keyframe.shotId))
    .map((keyframe) => ({
      ...keyframe,
      imageUrl: body.keyframeOverrides?.[keyframe.shotId] || keyframe.imageUrl,
      status: "approved"
    }));

  const provider = createProvider(generation.provider);
  const validation =
    isSequentialMode(generation) && generation.provider !== "mock"
      ? provider.validateInputs({ shots: [generation.shots[0]], keyframes: [generation.keyframes[0]] })
      : provider.validateInputs({ shots: generation.shots, keyframes: generation.keyframes });
  if (!validation.ok && generation.provider !== "mock") {
    sendJson(res, 422, { error: "PROVIDER_INPUT_INVALID", validation });
    return;
  }

  generation.status = "rendering";
  generation.updatedAt = new Date().toISOString();
  generation.videoJobs = [];
  if (generation.provider !== "mock" && isSequentialMode(generation)) {
    await startNextContinuityJob(generation, provider);
  } else {
    generation.videoJobs = await Promise.all(
      generation.shots.map((shot) => {
        const keyframe = generation.keyframes.find((item) => item.shotId === shot.id);
        return provider.createVideoJob({ generationId: generation.id, shot, keyframe });
      })
    );
  }
  storage.saveGeneration(generation);

  if (generation.provider === "mock") {
    const result = await assembleMockVideo({ generation, outputRoot: GENERATED_DIR });
    let finalResult = result;
    if (generation.mode === "luel_30s") {
      const luelPath = path.join(generationDir(generation), "final-luel.mp4");
      finalResult = await assembleLuelCampaignVideo({
        inputPaths: result.clips,
        outputPath: luelPath,
        script: generation.campaign?.script,
        targetDurationSec: generation.durationSec,
        finalCardSec: generation.campaign?.finalCardSec || 1,
        useLastClipOnly: false
      });
    }
    generation.status = "completed";
    generation.finalVideoUrl = generation.mode === "luel_30s" ? `/generated/${generation.id}/final-luel.mp4` : `/generated/${generation.id}/final.mp4`;
    generation.assembly = {
      ...finalResult,
      sourceMock: result.finalPath,
      clips: result.clips
    };
    generation.videoJobs = generation.videoJobs.map((job) => ({
      ...job,
      status: "completed",
      progress: 100,
      videoUrl: generation.finalVideoUrl,
      updatedAt: Date.now()
    }));
  }

  generation.updatedAt = new Date().toISOString();
  storage.saveGeneration(generation);
  sendJson(res, 200, { generation, validation });
}

async function assembleFinalCut(req, res, id) {
  let generation = storage.getGeneration(id);
  if (!generation) {
    sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
    return;
  }
  generation = await refreshGeneration(generation);
  const remoteVideos = generation.remoteVideos || [];
  if (remoteVideos.length < generation.shots.length) {
    sendJson(res, 409, {
      error: "SEGMENTS_NOT_READY",
      message: `Need ${generation.shots.length} completed segments, found ${remoteVideos.length}.`
    });
    return;
  }

  const sortedVideos = [...remoteVideos].sort((a, b) => orderOfShot(generation, a.shotId) - orderOfShot(generation, b.shotId));
  const clipPaths = [];
  for (const video of sortedVideos) {
    if (video.localPath && fs.existsSync(video.localPath)) {
      clipPaths.push(video.localPath);
      continue;
    }
    const shot = findShot(generation, video.shotId);
    const clipPath = path.join(generationDir(generation), "segments", `${String(shot?.order || 0).padStart(2, "0")}-${video.shotId}.mp4`);
    await downloadUrlToFile(video.url, clipPath, { headers: video.downloadHeaders || {} });
    video.localPath = clipPath;
    clipPaths.push(clipPath);
  }

  const finalPath = path.join(generationDir(generation), generation.mode === "luel_30s" ? "final-luel.mp4" : "final-continuity.mp4");
  if (generation.mode === "luel_30s") {
    await assembleLuelCampaignVideo({
      inputPaths: clipPaths,
      outputPath: finalPath,
      script: generation.campaign?.script,
      targetDurationSec: generation.durationSec,
      finalCardSec: generation.campaign?.finalCardSec || 1,
      useLastClipOnly: generation.provider === "google_veo"
    });
  } else {
    await assembleVideoFiles({ clipPaths, outputPath: finalPath });
  }
  generation.remoteVideos = sortedVideos;
  generation.status = "completed";
  generation.finalVideoUrl = generation.mode === "luel_30s"
    ? `/generated/${generation.id}/final-luel.mp4`
    : `/generated/${generation.id}/final-continuity.mp4`;
  generation.assembly = {
    finalPath,
    clips: clipPaths,
    durationSec: generation.durationSec
  };
  generation.updatedAt = new Date().toISOString();
  storage.saveGeneration(generation);
  sendJson(res, 200, { generation });
}

async function regenerateSegment(req, res, id) {
  const body = await readBody(req);
  let generation = storage.getGeneration(id);
  if (!generation) {
    sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
    return;
  }
  if (generation.provider === "mock") {
    sendJson(res, 409, { error: "MOCK_REGEN_NOT_SUPPORTED", message: "Use Create generation again for local mock output." });
    return;
  }
  if (activeJobs(generation).length) {
    sendJson(res, 409, { error: "GENERATION_ACTIVE", message: "Wait for the current segment to finish before regenerating." });
    return;
  }

  const shotId = body.shotId || generation.errors?.[0]?.shotId || generation.shots[generation.shots.length - 1]?.id;
  const targetShot = findShot(generation, shotId);
  if (!targetShot) {
    sendJson(res, 404, { error: "SHOT_NOT_FOUND" });
    return;
  }

  const targetOrder = targetShot.order;
  generation.errors = [];
  generation.finalVideoUrl = null;
  generation.assembly = null;
  generation.remoteVideos = (generation.remoteVideos || []).filter((video) => orderOfShot(generation, video.shotId) < targetOrder);
  generation.videoJobs = (generation.videoJobs || []).filter((job) => orderOfShot(generation, job.shotId) < targetOrder);
  generation.keyframes = generation.keyframes.map((keyframe) => {
    const order = orderOfShot(generation, keyframe.shotId);
    if (order < targetOrder) return keyframe;
    if (order === 1) {
      const referenceImage = findReferenceImage(generation.referenceImageId) || REFERENCE_IMAGES[0];
      return {
        ...keyframe,
        status: "ready_for_approval",
        localPath: referenceImage.path,
        previewUrl: `/api/reference-images/${referenceImage.id}`,
        outputVideoUrl: null,
        outputLocalPath: null,
        lastFramePath: null
      };
    }
    return {
      ...keyframe,
      status: order === targetOrder ? "ready_from_previous_frame" : "waiting_previous_frame",
      localPath: null,
      outputVideoUrl: null,
      outputLocalPath: null,
      lastFramePath: null
    };
  });

  const provider = createProvider(generation.provider);
  generation.status = "rendering";
  try {
    await startNextContinuityJob(generation, provider);
  } catch (error) {
    generation.status = "failed";
    generation.errors = [error.message];
  }
  generation.updatedAt = new Date().toISOString();
  storage.saveGeneration(generation);
  sendJson(res, 200, { generation });
}

async function handleApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, {
      ok: true,
      providers: listProviders(),
      referenceImages: REFERENCE_IMAGES.map(({ id, label }) => ({ id, label })),
      campaigns: [
        {
          id: LUEL_30S_CAMPAIGN.id,
          client: LUEL_30S_CAMPAIGN.client,
          title: LUEL_30S_CAMPAIGN.title,
          targetDurationSec: LUEL_30S_CAMPAIGN.targetDurationSec,
          disclosure: LUEL_30S_CAMPAIGN.disclosure
        }
      ]
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/reference-images") {
    sendJson(res, 200, {
      images: REFERENCE_IMAGES.map(({ id, label }) => ({
        id,
        label,
        url: `/api/reference-images/${id}`,
        defaults: profileForReference(id)
      }))
    });
    return;
  }
  if (req.method === "GET" && url.pathname.startsWith("/api/reference-images/")) {
    const id = decodeURIComponent(url.pathname.split("/").pop());
    const image = REFERENCE_IMAGES.find((item) => item.id === id);
    if (!image) return sendJson(res, 404, { error: "REFERENCE_IMAGE_NOT_FOUND" });
    serveFile(res, image.path);
    return;
  }
  if (req.method === "POST" && (url.pathname === "/briefs" || url.pathname === "/api/briefs")) {
    await createBrief(req, res);
    return;
  }
  if (req.method === "POST" && (url.pathname === "/generations" || url.pathname === "/api/generations")) {
    await createGeneration(req, res);
    return;
  }
  const generationMatch = url.pathname.match(/^\/(?:api\/)?generations\/([^/]+)$/);
  if (req.method === "GET" && generationMatch) {
    let generation = storage.getGeneration(generationMatch[1]);
    if (!generation) return sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
    generation = await refreshGeneration(generation);
    sendJson(res, 200, { generation });
    return;
  }
  const approveMatch = url.pathname.match(/^\/(?:api\/)?generations\/([^/]+)\/approve-keyframes$/);
  if (req.method === "POST" && approveMatch) {
    await approveKeyframes(req, res, approveMatch[1]);
    return;
  }
  const regenerateMatch = url.pathname.match(/^\/(?:api\/)?generations\/([^/]+)\/regenerate-segment$/);
  if (req.method === "POST" && regenerateMatch) {
    await regenerateSegment(req, res, regenerateMatch[1]);
    return;
  }
  const assembleMatch = url.pathname.match(/^\/(?:api\/)?generations\/([^/]+)\/assemble-final$/);
  if (req.method === "POST" && assembleMatch) {
    await assembleFinalCut(req, res, assembleMatch[1]);
    return;
  }
  const downloadMatch = url.pathname.match(/^\/(?:api\/)?generations\/([^/]+)\/download$/);
  if (req.method === "GET" && downloadMatch) {
    const generation = storage.getGeneration(downloadMatch[1]);
    if (generation?.finalVideoUrl?.startsWith("http")) {
      res.writeHead(302, { Location: generation.finalVideoUrl });
      res.end();
      return;
    }
    if (!generation?.assembly?.finalPath) return sendJson(res, 404, { error: "FINAL_VIDEO_NOT_READY" });
    serveFile(res, generation.assembly.finalPath);
    return;
  }
  const keyframeMatch = url.pathname.match(/^\/api\/generations\/([^/]+)\/keyframes\/([^/]+)\.svg$/);
  if (req.method === "GET" && keyframeMatch) {
    const generation = storage.getGeneration(keyframeMatch[1]);
    if (!generation) return sendJson(res, 404, { error: "GENERATION_NOT_FOUND" });
    const shot = generation.shots.find((item) => item.id === keyframeMatch[2]);
    if (!shot) return sendJson(res, 404, { error: "SHOT_NOT_FOUND" });
    res.writeHead(200, { "Content-Type": "image/svg+xml" });
    res.end(keyframeSvg(generation, shot));
    return;
  }
  sendJson(res, 404, { error: "NOT_FOUND" });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname === "/briefs" ||
      url.pathname === "/generations" ||
      url.pathname.startsWith("/generations/")
    ) {
      await handleApi(req, res, url);
      return;
    }
    if (url.pathname.startsWith("/generated/")) {
      const generatedPath = path.normalize(path.join(GENERATED_DIR, url.pathname.replace("/generated/", "")));
      if (!generatedPath.startsWith(GENERATED_DIR)) {
        sendJson(res, 403, { error: "FORBIDDEN" });
        return;
      }
      serveFile(res, generatedPath);
      return;
    }
    const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const filePath = path.normalize(path.join(PUBLIC_DIR, requestedPath));
    if (!filePath.startsWith(PUBLIC_DIR)) {
      sendJson(res, 403, { error: "FORBIDDEN" });
      return;
    }
    serveFile(res, filePath);
  } catch (error) {
    sendError(res, error);
  }
});

if (require.main === module) {
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  server.listen(PORT, HOST, () => {
    console.log(`Street Interview Video Generator running at http://${HOST}:${PORT}`);
  });
}

module.exports = { server, REFERENCE_IMAGES };
