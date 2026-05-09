const { buildPrompt, buildNegativePrompt } = require("./promptBuilder");

const SHOT_BLUEPRINTS = [
  {
    id: "hook",
    type: "two_shot",
    title: "Hook frame",
    durationSec: 4,
    subjectDirection: "caught mid-smile as the mic first enters the frame",
    cameraMotion: "with a tiny push-in",
    composition: "two-shot from waist or chest up, interviewee on the left third, interviewer on the right third, mic between them",
    environmentDirection: "establish the place clearly with storefronts, crowd texture, and a readable sense of time of day",
    vibeDirection: "The first second should instantly read as a candid street interview."
  },
  {
    id: "question",
    type: "question",
    title: "Question beat",
    durationSec: 4,
    subjectDirection: "listening with an amused, curious expression as the interviewer asks the question",
    cameraMotion: "with small natural shake",
    composition: "interviewer slightly closer to camera, microphone angled toward the interviewee's mouth",
    environmentDirection: "background stays active but soft, with pedestrians or venue guests passing behind the subjects",
    vibeDirection: "Feels like the interviewer just asked something funny but not staged."
  },
  {
    id: "answer",
    type: "answer",
    title: "Answer beat",
    durationSec: 5,
    subjectDirection: "mid-sentence with one hand gesturing naturally and eyes locked toward the interviewer",
    cameraMotion: "with a slight handheld sway",
    composition: "closer on the interviewee from mid-torso up, interviewer partially visible, mic held near frame center",
    environmentDirection: "street or venue details remain visible enough to preserve the real location",
    vibeDirection: "This is the main answer moment: candid, expressive, and human."
  },
  {
    id: "reaction",
    type: "reaction",
    title: "Reaction laugh",
    durationSec: 4,
    subjectDirection: "laughing or reacting honestly, shoulders relaxed, not performing for the camera",
    cameraMotion: "with a quick tiny reframing correction",
    composition: "looser two-shot that catches both faces and the microphone during the laugh",
    environmentDirection: "background crowd remains blurred and incidental",
    vibeDirection: "The laugh should feel spontaneous, like a real clip that would get replayed."
  },
  {
    id: "cutaway",
    type: "cutaway",
    title: "Location cutaway",
    durationSec: 3,
    subjectDirection: "no posed focal subject; use blurred passersby and environmental motion only",
    cameraMotion: "with a quick phone-camera pan",
    composition: "street sign, storefront, club LED wall, sidewalk, or crowd texture fills the frame without stealing focus",
    environmentDirection: "lean into the most specific setting details from the brief",
    vibeDirection: "Acts as a natural edit beat while the interview audio can continue underneath."
  },
  {
    id: "outro",
    type: "outro",
    title: "Outro beat",
    durationSec: 3,
    subjectDirection: "both people easing out of the answer, smiling or saying thanks off-mic",
    cameraMotion: "with a relaxed handheld settle",
    composition: "mic flag or shirt branding visible for a brief closing beat, subjects still looking at each other",
    environmentDirection: "keep the same location continuity from the previous shots",
    vibeDirection: "Ends like a clipped social post, casual and finished without looking like an ad."
  }
];

function planShots(brief, options = {}) {
  const minShotCount = Number.isInteger(options.minShotCount) ? options.minShotCount : 4;
  const count = Math.min(Math.max(Number.parseInt(options.shotCount || 6, 10), minShotCount), 6);
  return SHOT_BLUEPRINTS.slice(0, count).map((shot, index) => ({
    ...shot,
    order: index + 1,
    prompt: buildPrompt(brief, shot),
    negativePrompt: buildNegativePrompt()
  }));
}

function estimateDuration(shots) {
  return shots.reduce((total, shot) => total + shot.durationSec, 0);
}

module.exports = { SHOT_BLUEPRINTS, planShots, estimateDuration };
