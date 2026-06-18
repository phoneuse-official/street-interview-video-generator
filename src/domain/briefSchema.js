const QUALITY_MODES = new Set(["sharp_clean", "raw_gritty"]);
const PROVIDERS = new Set(["mock", "fal_kling", "google_veo", "runway", "luma", "openai_sora"]);

const DEFAULT_BRIEF = {
  interviewee:
    "East Asian woman in her early 20s, average build, fair skin, shoulder-length black hair, natural makeup, cream sweater and relaxed denim, mid-answer with one hand gesturing, eyes on the interviewer",
  interviewer:
    "Visible male interviewer in his late 20s, medium build, casual jacket, friendly expression, holding a black handheld microphone with a square mic flag",
  location:
    "NYC SoHo sidewalk outside brick storefronts, pedestrians and cyclists blurred in the background",
  lighting:
    "warm golden-hour sunlight with long sidewalk shadows and flattering face exposure",
  outfitAction:
    "interviewee is mid-conversation, casual and candid, not posing for the camera",
  vibe:
    "friendly, quick, slightly funny street interview energy, like a viral TikTok or Instagram Reel",
  qualityMode: "sharp_clean",
  platform: "TikTok / Instagram Reel",
  brand: "STREETBEAT",
  subjectCount: 2,
  usesRealPeople: true,
  referenceMode: "authorized_real",
  consent: {
    confirmed: false,
    rightsHolderName: "",
    usage: "short-form social video generation"
  }
};

function nonEmpty(value, fallback) {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function normalizeBrief(input = {}) {
  const qualityMode = QUALITY_MODES.has(input.qualityMode) ? input.qualityMode : DEFAULT_BRIEF.qualityMode;
  const subjectCount = Number.isInteger(input.subjectCount)
    ? input.subjectCount
    : Number.parseInt(input.subjectCount || DEFAULT_BRIEF.subjectCount, 10);

  return {
    id: input.id,
    interviewee: nonEmpty(input.interviewee, DEFAULT_BRIEF.interviewee),
    interviewer: nonEmpty(input.interviewer, DEFAULT_BRIEF.interviewer),
    location: nonEmpty(input.location, DEFAULT_BRIEF.location),
    lighting: nonEmpty(input.lighting, DEFAULT_BRIEF.lighting),
    outfitAction: nonEmpty(input.outfitAction, DEFAULT_BRIEF.outfitAction),
    vibe: nonEmpty(input.vibe, DEFAULT_BRIEF.vibe),
    customFramePrompt: nonEmpty(input.customFramePrompt, ""),
    qualityMode,
    platform: nonEmpty(input.platform, DEFAULT_BRIEF.platform),
    brand: nonEmpty(input.brand, DEFAULT_BRIEF.brand).toUpperCase(),
    subjectCount: Number.isFinite(subjectCount) && subjectCount > 0 ? subjectCount : DEFAULT_BRIEF.subjectCount,
    usesRealPeople: input.usesRealPeople !== false,
    referenceMode: nonEmpty(input.referenceMode, DEFAULT_BRIEF.referenceMode),
    consent: {
      confirmed: Boolean(input.consent?.confirmed),
      rightsHolderName: nonEmpty(input.consent?.rightsHolderName, DEFAULT_BRIEF.consent.rightsHolderName),
      usage: nonEmpty(input.consent?.usage, DEFAULT_BRIEF.consent.usage)
    },
    createdAt: input.createdAt || new Date().toISOString()
  };
}

function validateBrief(brief) {
  const errors = [];
  const warnings = [];
  for (const field of ["interviewee", "interviewer", "location", "lighting", "outfitAction", "vibe"]) {
    if (!brief[field]) errors.push(`${field} is required.`);
  }
  if (!QUALITY_MODES.has(brief.qualityMode)) errors.push("qualityMode must be sharp_clean or raw_gritty.");
  if (!Number.isInteger(brief.subjectCount) || brief.subjectCount < 1) {
    errors.push("subjectCount must be a positive integer.");
  }
  if (brief.usesRealPeople && !brief.consent.confirmed) {
    warnings.push("Real-person generation is locked until consent is confirmed.");
  }
  return { valid: errors.length === 0, errors, warnings };
}

function assertRealPersonConsent(brief) {
  if (brief.usesRealPeople && !brief.consent.confirmed) {
    const error = new Error(
      "Real-person generation requires explicit confirmation that you have rights and consent for the uploaded or referenced people."
    );
    error.statusCode = 403;
    error.code = "CONSENT_REQUIRED";
    throw error;
  }
}

function normalizeProvider(provider) {
  return PROVIDERS.has(provider) ? provider : "mock";
}

module.exports = {
  DEFAULT_BRIEF,
  QUALITY_MODES,
  PROVIDERS,
  normalizeBrief,
  validateBrief,
  assertRealPersonConsent,
  normalizeProvider
};
