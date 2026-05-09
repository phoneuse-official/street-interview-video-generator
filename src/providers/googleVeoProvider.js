const fs = require("node:fs");
const path = require("node:path");

const GOOGLE_GENAI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const VEO_DRAFT_MODEL = "veo-3.1-fast-generate-preview";
const VEO_FINAL_MODEL = "veo-3.1-generate-preview";
const VEO_FAST_CENTS_PER_SECOND = 10;
const VEO_STANDARD_CENTS_PER_SECOND = 40;

function contentTypeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".mp4") return "video/mp4";
  return "image/png";
}

function inlineDataForFile(filePath) {
  if (!filePath) return null;
  const buffer = fs.readFileSync(filePath);
  return {
    inlineData: {
      mimeType: contentTypeForFile(filePath),
      data: buffer.toString("base64")
    }
  };
}

function parseGoogleError(data, fallback) {
  if (!data) return fallback;
  if (data.error?.message) return data.error.message;
  if (typeof data.message === "string") return data.message;
  return fallback;
}

function statusFromOperation(operation) {
  if (!operation.done) return "running";
  if (operation.error) return "failed";
  return "completed";
}

function videoUriFromOperation(operation) {
  return (
    operation?.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
    operation?.response?.generatedVideos?.[0]?.video?.uri ||
    operation?.response?.generatedVideos?.[0]?.video?.url ||
    null
  );
}

function modelCostCentsPerSecond(model) {
  return model === VEO_FINAL_MODEL ? VEO_STANDARD_CENTS_PER_SECOND : VEO_FAST_CENTS_PER_SECOND;
}

function buildGoogleVeoPayload({ shot, keyframe, model = VEO_DRAFT_MODEL }) {
  const instance = {
    prompt: shot.prompt
  };

  if (keyframe?.extensionVideoPath) {
    instance.video = inlineDataForFile(keyframe.extensionVideoPath);
  } else if (keyframe?.localPath) {
    instance.image = inlineDataForFile(keyframe.localPath);
  }

  const references = (keyframe?.elements || [])
    .flatMap((element) => [element.localPath, ...(element.referenceLocalPaths || [])])
    .filter(Boolean)
    .slice(0, 3)
    .map((filePath) => ({
      image: inlineDataForFile(filePath),
      referenceType: "asset"
    }));
  if (references.length && !keyframe?.extensionVideoPath) {
    instance.referenceImages = references;
  }

  const parameters = {
    aspectRatio: "9:16",
    numberOfVideos: 1,
    personGeneration: "allow_adult",
    resolution: "720p"
  };
  if (!keyframe?.extensionVideoPath) {
    parameters.durationSeconds = String(Math.min(Math.max(shot.durationSec || 8, 4), 8));
  }
  if (model === VEO_FINAL_MODEL && !keyframe?.extensionVideoPath) {
    parameters.resolution = "720p";
  }

  return {
    instances: [instance],
    parameters
  };
}

class GoogleVeoProvider {
  constructor(options = {}) {
    this.id = "google_veo";
    this.label = "Google Veo 3.1";
    this.apiKey = options.apiKey || process.env.GEMINI_API_KEY || "";
    this.model = options.model || process.env.GOOGLE_VEO_MODEL || VEO_DRAFT_MODEL;
    this.baseUrl = options.baseUrl || GOOGLE_GENAI_BASE;
  }

  validateInputs({ shots = [], keyframes = [] } = {}) {
    const errors = [];
    if (!this.apiKey) errors.push("GEMINI_API_KEY is not configured on the server.");
    for (const shot of shots) {
      const keyframe = keyframes.find((item) => item.shotId === shot.id) || keyframes[0] || {};
      if (!keyframe.localPath && !keyframe.extensionVideoPath) {
        errors.push(`Shot ${shot.id} needs a local reference image or previous Veo video for Google Veo.`);
      }
      for (const filePath of [keyframe.localPath, keyframe.extensionVideoPath].filter(Boolean)) {
        if (!fs.existsSync(filePath)) errors.push(`Shot ${shot.id} file does not exist: ${filePath}`);
      }
      if (!shot.prompt || !/dialogue/i.test(shot.prompt)) {
        errors.push(`Shot ${shot.id} needs a dialogue-aware prompt for native audio generation.`);
      }
    }
    return {
      ok: errors.length === 0,
      errors,
      warnings: [
        "Veo 3.1 generates native audio; publish with an AI-generated disclosure for realistic street interview ads.",
        "Use synthetic adults or authorized references only."
      ]
    };
  }

  estimateCost(shots, options = {}) {
    const targetSeconds = options.targetDurationSec || shots.reduce((sum, shot) => sum + shot.durationSec, 0);
    const draftCents = Math.round(targetSeconds * VEO_FAST_CENTS_PER_SECOND);
    const finalCents = Math.round(targetSeconds * VEO_STANDARD_CENTS_PER_SECOND);
    return {
      provider: this.id,
      currency: "USD",
      estimatedCents: draftCents,
      display: `$${(draftCents / 100).toFixed(2)} draft / $${(finalCents / 100).toFixed(2)} final`,
      seconds: targetSeconds,
      model: this.model,
      notes: "Veo 3.1 Fast is used for draft cost; Standard final estimate is shown for approval before paid final runs."
    };
  }

  async createVideoJob({ generationId, shot, keyframe }) {
    const payload = buildGoogleVeoPayload({ shot, keyframe, model: this.model });
    const response = await fetch(`${this.baseUrl}/models/${this.model}:predictLongRunning`, {
      method: "POST",
      headers: {
        "x-goog-api-key": this.apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(parseGoogleError(data, `Google Veo request failed with ${response.status}`));
      error.statusCode = response.status;
      throw error;
    }
    return {
      id: data.name || `google_veo_${generationId}_${shot.id}`,
      provider: this.id,
      shotId: shot.id,
      status: "queued",
      progress: 10,
      external: {
        operationName: data.name,
        model: this.model,
        payloadSummary: {
          hasImage: Boolean(payload.instances[0].image),
          hasVideoExtension: Boolean(payload.instances[0].video),
          aspectRatio: payload.parameters.aspectRatio,
          resolution: payload.parameters.resolution
        }
      },
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  async getJobStatus(job) {
    const operationName = job.external?.operationName || job.id;
    const response = await fetch(`${this.baseUrl}/${operationName}`, {
      headers: { "x-goog-api-key": this.apiKey }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(parseGoogleError(data, `Google Veo status failed with ${response.status}`));
      error.statusCode = response.status;
      throw error;
    }
    const status = statusFromOperation(data);
    return {
      ...job,
      status,
      progress: status === "running" ? 65 : status === "completed" ? 100 : 0,
      error: data.error?.message || job.error,
      external: { ...job.external, status: data },
      updatedAt: Date.now()
    };
  }

  async downloadResult(job) {
    const operation = job.external?.status || {};
    const videoUrl = videoUriFromOperation(operation);
    return {
      jobId: job.id,
      provider: this.id,
      videoUrl,
      downloadHeaders: { "x-goog-api-key": this.apiKey },
      raw: operation
    };
  }
}

module.exports = {
  GoogleVeoProvider,
  GOOGLE_GENAI_BASE,
  VEO_DRAFT_MODEL,
  VEO_FINAL_MODEL,
  VEO_FAST_CENTS_PER_SECOND,
  VEO_STANDARD_CENTS_PER_SECOND,
  buildGoogleVeoPayload,
  statusFromOperation,
  videoUriFromOperation,
  parseGoogleError
};
