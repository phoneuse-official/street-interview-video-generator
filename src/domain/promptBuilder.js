const QUALITY_BLOCKS = {
  sharp_clean: [
    "Tack-sharp focus on every clear subject's face.",
    "Modern iPhone 15/16 Pro or Samsung S24 Ultra smartphone video quality.",
    "Clean, low-noise image with minimal grain.",
    "Bright, well-exposed faces with crisp detail on hair, jewelry, fabric, and the microphone."
  ],
  raw_gritty: [
    "Looks like a frame pulled from active phone video.",
    "Slight motion blur from handheld movement and real conversation.",
    "Visible low-light digital noise and high-ISO texture where appropriate.",
    "Imperfect but believable focus, never glossy studio polish."
  ]
};

function buildPrompt(brief, shot) {
  const qualityLines = QUALITY_BLOCKS[brief.qualityMode].map((line) => `- ${line}`).join("\n");
  const modeLabel = brief.qualityMode === "sharp_clean" ? "Sharp and clean" : "Raw and candid";
  const clearPeopleConstraint =
    shot.type === "cutaway"
      ? "ONLY incidental background people, no clear face becomes the focal subject"
      : `ONLY ${brief.subjectCount} people in clear focus: the interviewee and interviewer`;

  return [
    `NO on-screen text, captions, subtitles, UI overlays, buttons, progress bars, timestamps, or app chrome. The only allowed readable text is the requested mic-flag brand if visible.`,
    `Vertical 9:16 smartphone video frame grab. ${modeLabel} street interview scene -- looks like a ${brief.platform} screenshot, captured on a real phone.`,
    "",
    `Subject 1 -- Person being interviewed:`,
    `${brief.interviewee}. Outfit/action context: ${brief.outfitAction}. Expression and pose for this shot: ${shot.subjectDirection}. Eye-line goes toward the interviewer or microphone, NOT the camera.`,
    "",
    `Subject 2 -- Interviewer:`,
    `${brief.interviewer}. Branding: clear, legible bold sans-serif text reading "${brief.brand}" on the mic flag where visible; do not put brand text on clothing, signs, walls, or overlays. Interviewer is focused on the conversation, NOT posing.`,
    "",
    `Environment -- ${brief.location}:`,
    `- ${shot.environmentDirection}`,
    `- Background people are blurred and incidental, never the focal point.`,
    `- Atmosphere feels like a real public street or venue, not a studio set.`,
    brief.customFramePrompt
      ? [
          "",
          "Custom first-frame SOP:",
          brief.customFramePrompt
        ].join("\n")
      : "",
    "",
    `Image quality:`,
    qualityLines,
    "",
    `Lighting:`,
    `- ${brief.lighting}`,
    `- Keep faces readable and natural; avoid cinematic movie-poster lighting.`,
    `- Preserve the stated color direction; do not let random blue/teal grading take over unless requested.`,
    "",
    `Camera & framing:`,
    `- Smartphone rear camera, about 24mm equivalent.`,
    `- Vertical 9:16 frame, handheld ${shot.cameraMotion}.`,
    `- ${shot.composition}`,
    `- Slight natural tilt of 1-3 degrees for realism.`,
    "",
    `Vibe:`,
    `${brief.vibe}. ${shot.vibeDirection}`,
    "",
    `Hard constraints:`,
    `- NOBODY looks directly at the camera.`,
    `- ${clearPeopleConstraint}.`,
    `- NO artificial smoothing, beauty filters, fake bokeh, heavy color grading, or studio fashion photography style.`,
    `- Required branding text "${brief.brand}" may appear only on the microphone flag; keep every other background sign or logo unreadable.`,
    `- Must look like a real smartphone video frame, not a posed photoshoot.`
  ].join("\n");
}

function buildNegativePrompt() {
  return [
    "on-screen text",
    "subtitles",
    "captions",
    "UI overlay",
    "play button",
    "progress bar",
    "timestamp",
    "camera eye contact",
    "movie poster lighting",
    "studio fashion photography",
    "beauty filter",
    "fake bokeh",
    "heavy color grading",
    "distorted hands",
    "garbled logo text",
    "low quality"
  ].join(", ");
}

module.exports = { buildPrompt, buildNegativePrompt, QUALITY_BLOCKS };
