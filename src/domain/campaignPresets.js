const { buildNegativePrompt } = require("./promptBuilder");

const LUEL_SCRIPT = [
  {
    startSec: 0,
    endSec: 4,
    speaker: "Interviewer",
    text: "Quick question: if your phone videos could help train AI, should you get paid?"
  },
  {
    startSec: 4,
    endSec: 9,
    speaker: "Interviewee",
    text: "Honestly, yeah. We create so much data already."
  },
  {
    startSec: 9,
    endSec: 15,
    speaker: "Interviewer",
    text: "What would make you trust it?"
  },
  {
    startSec: 15,
    endSec: 22,
    speaker: "Interviewee",
    text: "Clear tasks, consent, and knowing what videos or voice clips I'm submitting before I do it."
  },
  {
    startSec: 22,
    endSec: 28,
    speaker: "Interviewer",
    text: "That's Luel.ai. Pick AI data tasks, record or upload, get reviewed, and get paid when approved."
  },
  {
    startSec: 28,
    endSec: 30,
    speaker: "Interviewee",
    text: "Wait, my camera roll finally has a job?"
  }
];

const LUEL_30S_CAMPAIGN = {
  id: "luel_30s",
  client: "luel.ai",
  title: "Your camera roll has a job now.",
  audience: "contributors",
  targetDurationSec: 30,
  finalCardSec: 1,
  topic: "paid rights-cleared AI training data",
  tone: "real earning opportunity, consent-first, not hype",
  disclosure: "AI-generated",
  draftModel: "veo-3.1-fast-generate-preview",
  finalModel: "veo-3.1-generate-preview",
  expectedDraftCostCents: 300,
  expectedFinalCostCents: 1200,
  script: LUEL_SCRIPT,
  briefDefaults: {
    interviewee:
      "Young adult creator in their early 20s, casual city style, holding a smartphone, curious but skeptical at first, then warmer and amused as they understand the idea. Keep the same face, hair, phone, outfit, and body type throughout.",
    interviewer:
      "Friendly young street interviewer in casual neutral clothing, holding a plain black handheld microphone with a square black mic flag. The mic is visible, but do not generate readable brand text on the microphone.",
    location:
      "Golden-hour downtown sidewalk near a coffee shop and campus-adjacent storefronts, soft pedestrians in the background, realistic city ambience, not luxury shopping and not nightlife.",
    lighting:
      "warm late-afternoon natural light, clean smartphone exposure, natural skin tones, readable faces, no cinematic studio lighting",
    outfitAction:
      "interviewee glances at their phone, listens, answers naturally, gestures once with the phone hand, and ends with a small surprised laugh",
    vibe:
      "honest street interview energy about getting paid for approved AI data tasks, consent-first and lightly funny, never a hard-sell ad",
    brand: "LUEL.AI",
    subjectCount: 2,
    usesRealPeople: false,
    visualLock:
      "HARD CONTINUITY LOCK: keep the same interviewer, same interviewee, same phone, same plain black microphone, same clothing, same hairstyle, same street corner, and same lighting across the full 30 seconds.",
    backgroundLock:
      "BACKGROUND LOCK: keep the same downtown sidewalk, coffee shop storefront, campus-adjacent street texture, pedestrians, and golden-hour color. Background people stay blurred and incidental; no background stranger becomes a focal subject."
  },
  bannedClaimPatterns: [
    /\bguaranteed\b/i,
    /\bguarantee\b/i,
    /\bfull[-\s]?time income\b/i,
    /\bquit your job\b/i,
    /\$\s?\d+/,
    /\b\d+\s?(dollars|bucks|usd)\b/i
  ]
};

const LUEL_SEGMENTS = [
  {
    id: "luel-hook",
    title: "Hook question",
    type: "hook",
    durationSec: 8,
    emotionState: "curious skeptical listen",
    actionStart: "interviewer steps the mic into the existing frame while the interviewee glances up from their phone",
    actionEnd: "interviewee gives a small thoughtful nod before answering",
    dialogueIndexes: [0, 1],
    audioDirection: "clean native dialogue with light sidewalk ambience, no music, natural mic proximity"
  },
  {
    id: "luel-trust",
    title: "Trust test",
    type: "question_answer",
    durationSec: 7,
    emotionState: "practical trust check",
    actionStart: "interviewer follows up without changing position",
    actionEnd: "interviewee gestures lightly with the phone while explaining consent",
    dialogueIndexes: [2, 3],
    audioDirection: "dialogue stays conversational; keep the interviewee voice identical to the previous segment"
  },
  {
    id: "luel-product",
    title: "Luel explanation",
    type: "product_mention",
    durationSec: 7,
    emotionState: "clear product explanation",
    actionStart: "interviewer nods and moves the mic slightly closer",
    actionEnd: "interviewee looks interested, still watching the interviewer or mic",
    dialogueIndexes: [4],
    audioDirection: "the Luel.ai mention is spoken clearly; city ambience remains subtle"
  },
  {
    id: "luel-payoff",
    title: "Camera roll payoff",
    type: "reaction_close",
    durationSec: 7,
    emotionState: "amused close",
    actionStart: "interviewee processes the idea and smiles",
    actionEnd: "interviewee laughs lightly while the interviewer smiles and pulls the mic back",
    dialogueIndexes: [5],
    audioDirection: "natural laugh at the end; no jingle, no announcer voice"
  }
];

function scriptToText(script = LUEL_SCRIPT) {
  return script.map((line) => `${line.speaker}: ${line.text}`).join("\n");
}

function validateLuelCampaignScript(script = LUEL_SCRIPT) {
  const text = scriptToText(script);
  const errors = [];
  const warnings = [];

  for (const pattern of LUEL_30S_CAMPAIGN.bannedClaimPatterns) {
    if (pattern.test(text)) {
      errors.push("Luel campaign script contains an unsafe earning claim.");
      break;
    }
  }
  if (!/phone videos/i.test(text)) errors.push("Script must mention phone videos.");
  if (!/(voice clips|audio)/i.test(text)) errors.push("Script must mention audio or voice clips.");
  if (!/(consent|control)/i.test(text)) errors.push("Script must mention consent or control.");
  if (!/(reviewed|approved|when approved)/i.test(text)) errors.push("Script must mention review or approval before payment.");
  if (!/luel\.ai/i.test(text)) errors.push("Script must mention Luel.ai.");
  if (!/AI-generated/i.test(LUEL_30S_CAMPAIGN.disclosure)) {
    warnings.push("Campaign disclosure should remain AI-generated.");
  }

  return { ok: errors.length === 0, errors, warnings };
}

function applyCampaignPreset(brief, campaignId) {
  if (campaignId !== LUEL_30S_CAMPAIGN.id) return brief;
  return {
    ...brief,
    ...LUEL_30S_CAMPAIGN.briefDefaults,
    campaignId,
    platform: "TikTok / Instagram Reel",
    referenceMode: "synthetic_campaign"
  };
}

function dialogueForSegment(segment, script = LUEL_SCRIPT) {
  return segment.dialogueIndexes.map((index) => script[index]).filter(Boolean);
}

function buildLuelSegmentPrompt(brief, segment, index, totalSegments, campaign = LUEL_30S_CAMPAIGN) {
  const dialogue = dialogueForSegment(segment, campaign.script)
    .map((line) => `${line.speaker}: "${line.text}"`)
    .join("\n");
  return [
    `Vertical 9:16 realistic smartphone street interview for luel.ai, segment ${index + 1} of ${totalSegments}.`,
    `This is an AI-generated concept video, not a real testimonial. Make all people synthetic adults.`,
    `Campaign topic: ${campaign.topic}. Tone: ${campaign.tone}.`,
    brief.visualLock || campaign.briefDefaults.visualLock,
    brief.backgroundLock || campaign.briefDefaults.backgroundLock,
    `Interview setup: ${brief.interviewee}`,
    `Interviewer setup: ${brief.interviewer}`,
    `Location and lighting: ${brief.location}. ${brief.lighting}`,
    `Shot type: ${segment.type}. Emotional state: ${segment.emotionState}.`,
    `Action starts with: ${segment.actionStart}.`,
    `Action ends with: ${segment.actionEnd}.`,
    `Native audio direction: ${segment.audioDirection}. Use synchronized English dialogue, real mic-room distance, and light city ambience.`,
    `Exact dialogue for this segment:\n${dialogue}`,
    `Continuity: same people, wardrobe, phone, microphone, sidewalk, voice, and lighting from the previous segment. Nobody looks directly at the camera.`,
    `Branding rule: do not generate readable logos, captions, UI, or on-screen text in the video image. The luel.ai brand bug and subtitles will be added in post-production.`,
    `Claim safety: do not promise guaranteed money, fixed dollar amounts, or full-time income. Say get paid only when approved.`
  ].join("\n");
}

function planLuel30sCampaign(brief, options = {}) {
  const campaign = options.campaign || LUEL_30S_CAMPAIGN;
  const validation = validateLuelCampaignScript(campaign.script);
  const segments = LUEL_SEGMENTS.map((segment, index) => ({
    ...segment,
    order: index + 1,
    dialogue: dialogueForSegment(segment, campaign.script),
    prompt: buildLuelSegmentPrompt(brief, segment, index, LUEL_SEGMENTS.length, campaign),
    negativePrompt: buildNegativePrompt()
  }));

  return {
    campaign,
    targetDurationSec: campaign.targetDurationSec,
    generationDurationSec: segments.reduce((sum, segment) => sum + segment.durationSec, 0),
    finalCardSec: campaign.finalCardSec,
    continuityStrategy: "veo_8s_then_7s_extensions",
    videoChainMode: "veo_extension_combined",
    audioStrategy: "veo_native_dialogue_then_loudness_normalize",
    disclosure: campaign.disclosure,
    script: campaign.script,
    scriptText: scriptToText(campaign.script),
    scriptValidation: validation,
    emotionCurve: segments.map((segment) => segment.emotionState),
    segments
  };
}

module.exports = {
  LUEL_30S_CAMPAIGN,
  LUEL_SCRIPT,
  LUEL_SEGMENTS,
  applyCampaignPreset,
  planLuel30sCampaign,
  validateLuelCampaignScript,
  scriptToText
};
