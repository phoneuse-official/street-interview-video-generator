const { buildNegativePrompt } = require("./promptBuilder");

const CONTINUITY_SEGMENTS = [
  {
    id: "opening-listen",
    title: "Opening listen",
    type: "two_shot",
    durationSec: 7,
    emotionState: "neutral listening",
    actionStart: "interviewer raises the microphone into the existing frame",
    actionEnd: "interviewee shifts from listening into a small amused smile",
    microphonePosition: "microphone starts near the interviewer and settles just below the interviewee's chin",
    eyeline: "interviewee watches the interviewer, interviewer watches the interviewee",
    cameraContinuity: "same handheld phone angle, tiny natural sway only",
    environmentContinuity: "same sidewalk or venue background, same lighting direction, same crowd blur",
    transitionCover: "none, this establishes the master shot",
    bridgeRisk: "low"
  },
  {
    id: "question-amused",
    title: "Question lands",
    type: "question",
    durationSec: 7,
    emotionState: "amused curiosity",
    actionStart: "interviewer finishes the question while holding the mic steady",
    actionEnd: "interviewee reacts with eyebrows lifting and a half laugh",
    microphonePosition: "mic stays between both subjects, slightly closer to interviewee",
    eyeline: "interviewee keeps eyes on interviewer or mic, never the camera",
    cameraContinuity: "same handheld height and lens, very slight push-in",
    environmentContinuity: "same pedestrians and storefront/crowd energy continue softly behind them",
    transitionCover: "audio J-cut can begin the answer before the visual cut",
    bridgeRisk: "medium"
  },
  {
    id: "answer-start",
    title: "Answer starts",
    type: "answer",
    durationSec: 8,
    emotionState: "confident answer",
    actionStart: "interviewee begins answering, shoulders relaxed",
    actionEnd: "interviewee gestures once with the free hand while the interviewer nods",
    microphonePosition: "mic remains steady near the interviewee's mouth",
    eyeline: "interviewee alternates between interviewer and mic, not camera",
    cameraContinuity: "same composition but slightly tighter on the interviewee",
    environmentContinuity: "same color temperature and background depth, no sudden location change",
    transitionCover: "use a tiny overlap from the previous answer audio",
    bridgeRisk: "medium"
  },
  {
    id: "answer-build",
    title: "Answer builds",
    type: "answer",
    durationSec: 8,
    emotionState: "more animated and playful",
    actionStart: "interviewee continues from the previous hand gesture",
    actionEnd: "both subjects lean slightly closer as the answer gets funnier",
    microphonePosition: "mic tracks the interviewee smoothly without jumping",
    eyeline: "interviewer looks at interviewee, interviewee looks back while speaking",
    cameraContinuity: "continuous handheld sway, no sudden cut inside the generated segment",
    environmentContinuity: "background stays blurred and incidental, lighting stays locked",
    transitionCover: "cut on the interviewee's hand motion if needed",
    bridgeRisk: "medium"
  },
  {
    id: "reaction-laugh",
    title: "Reaction laugh",
    type: "reaction",
    durationSec: 7,
    emotionState: "shared laugh",
    actionStart: "interviewee finishes a funny point",
    actionEnd: "interviewer and interviewee laugh naturally, then settle",
    microphonePosition: "mic dips slightly during laughter, still visible",
    eyeline: "both people look at each other, never at camera",
    cameraContinuity: "looser two-shot, small handheld correction during the laugh",
    environmentContinuity: "same scene, no new focal people enter",
    transitionCover: "laughter can cover a small visual mismatch",
    bridgeRisk: "low"
  },
  {
    id: "cutaway-bridge",
    title: "Cutaway bridge",
    type: "cutaway",
    durationSec: 5,
    emotionState: "ambient pause",
    actionStart: "camera glances briefly toward the nearby street or venue texture",
    actionEnd: "camera returns toward the interview space",
    microphonePosition: "mic may be partially visible at edge or absent for this bridge",
    eyeline: "no clear focal subject looks at camera",
    cameraContinuity: "quick phone pan that preserves the same location",
    environmentContinuity: "same block, club, sidewalk, lighting, crowd density, and color cast",
    transitionCover: "hide any face or pose mismatch between answer beats",
    bridgeRisk: "intentional cover"
  },
  {
    id: "reflective-close",
    title: "Reflective close",
    type: "answer",
    durationSec: 10,
    emotionState: "reflective but warm",
    actionStart: "interviewee returns from laughter into a more thoughtful answer",
    actionEnd: "interviewee nods and gives a concise final point",
    microphonePosition: "mic returns to the same speaking distance as earlier",
    eyeline: "interviewee thinks for a beat, then looks back to interviewer",
    cameraContinuity: "same handheld phone frame, a calm slight push-in",
    environmentContinuity: "same time of day and atmosphere, no wardrobe or face drift",
    transitionCover: "use the cutaway audio tail under the first second",
    bridgeRisk: "high"
  },
  {
    id: "outro-smile",
    title: "Outro smile",
    type: "outro",
    durationSec: 8,
    emotionState: "relaxed close",
    actionStart: "interviewer smiles and pulls the mic back slightly",
    actionEnd: "both subjects smile or say thanks while still facing each other",
    microphonePosition: "mic flag remains visible for brand continuity",
    eyeline: "both subjects maintain conversational eye-lines away from camera",
    cameraContinuity: "same frame settles with a natural phone-camera finish",
    environmentContinuity: "same background and lighting to close the video cleanly",
    transitionCover: "final beat can fade out after assembly",
    bridgeRisk: "low"
  }
];

function buildContinuityPrompt(brief, segment, index, totalSegments) {
  const elementLine = "Use @Element1 as the continuity reference for the interview setup: same people, wardrobe, mic, brand placement, lighting, color, and location.";
  return [
    `Vertical 9:16 realistic smartphone street interview continuation, segment ${index + 1} of ${totalSegments}.`,
    elementLine,
    brief.visualLock || "",
    brief.backgroundLock || "",
    `Shot type: ${segment.type}. Emotional state: ${segment.emotionState}.`,
    `Continuity: ${segment.environmentContinuity}. ${segment.cameraContinuity}.`,
    `Action starts with: ${segment.actionStart}.`,
    `Action ends with: ${segment.actionEnd}.`,
    `Microphone continuity: ${segment.microphonePosition}.`,
    `Eye-line continuity: ${segment.eyeline}.`,
    `Camera and edit: continuous seamless shot inside this segment; ${segment.transitionCover}.`,
    `Interviewee identity and wardrobe: ${brief.interviewee}.`,
    `Interviewer identity and mic branding: ${brief.interviewer}. The mic flag or shirt brand reads ${brief.brand}.`,
    `Location and lighting: ${brief.location}. ${brief.lighting}.`,
    `Background extras rule: background people stay blurred, incidental, and continuous; no new sharp background person walks through the interview, faces the camera, blocks the subjects, or changes the scene.`,
    `Overall vibe: ${brief.vibe}. Keep it candid, real, social-video style, not staged.`
  ].join("\n");
}

function planContinuity(brief, options = {}) {
  const targetSegments = Math.min(Math.max(Number.parseInt(options.segmentCount || 8, 10), 3), 8);
  const segments = CONTINUITY_SEGMENTS.slice(0, targetSegments).map((segment, index) => ({
    ...segment,
    order: index + 1,
    prompt: buildContinuityPrompt(brief, segment, index, targetSegments),
    negativePrompt: buildNegativePrompt()
  }));

  return {
    targetDurationSec: segments.reduce((sum, segment) => sum + segment.durationSec, 0),
    continuityStrategy: "sequential_start_frame_chain",
    emotionCurve: segments.map((segment) => segment.emotionState),
    segments
  };
}

module.exports = {
  CONTINUITY_SEGMENTS,
  planContinuity,
  buildContinuityPrompt
};
