const REFERENCE_PROFILES = {
  "kled-sidewalk": {
    brand: "KLED",
    interviewee:
      "Young adult street interviewee holding a smartphone, casual city outfit, relaxed and slightly amused while answering a side hustle question. Keep the same face, phone, outfit, and stance across segments.",
    interviewer:
      "Friendly young street interviewer holding a plain black handheld microphone with a blank square mic flag, casual jacket and hoodie, focused on the interviewee and never performing to camera.",
    location:
      "Warm late-afternoon sidewalk near a fruit stand or food truck, palm trees, scooters, parked cars, soft pedestrians in the background, imperfect pavement and real street clutter",
    lighting: "golden-hour phone HDR exposure, natural skin tones, realistic shadows, same sharpness and compression texture across segments",
    outfitAction:
      "interviewer moves the microphone toward whoever is speaking; interviewee holds the phone and answers naturally with small gestures",
    vibe: "chill candid side-hustle street interview, believable phone video, not a polished ad",
    visualLock:
      "Keep the same two ordinary synthetic adults, same clothing, same phone, same microphone, same stance, and same casual street interview relationship. Nobody looks directly at the camera.",
    backgroundLock:
      "Keep the same sidewalk fruit stand or food truck, palm trees, scooters, parked cars, warm light, and background depth. Background people remain incidental and do not become focal."
  },
  "fruit-world": {
    brand: "KLED",
    interviewee:
      "Original citrus fruit-person interviewee on the left holding a smartphone, amused and mid-conversation, tactile peel texture and simple expressive face",
    interviewer:
      "Original pear fruit-person interviewer on the right holding a plain black handheld microphone, friendly and listening",
    location:
      "Sunny fruit-market city sidewalk with fruit stand, crates of produce, palm trees, scooters, imperfect pavement, and background citizens who are fruit or plant people only",
    lighting: "warm late-afternoon phone HDR lighting with tactile fruit texture and grounded street shadows",
    outfitAction:
      "pear interviewer moves the microphone between speakers; citrus interviewee holds the phone and reacts with small natural motions",
    vibe: "surreal fruit-world street interview, funny but grounded, original and non-IP",
    visualLock:
      "Keep the same citrus interviewee and pear interviewer, same fruit textures, same phone, same microphone, and same positions. Do not turn them into humans, animals, toys, or different fruit characters.",
    backgroundLock:
      "No humans anywhere. Every visible pedestrian, vendor, driver, and passerby is a fruit-person or plant-person, including far background figures."
  },
  "tiny-ceo": {
    brand: "KLED",
    interviewee:
      "Anonymous tiny adult CEO interviewee on the left holding a smartphone, mature adult face and adult proportions scaled down, generic non-famous features",
    interviewer:
      "Anonymous tiny adult CEO interviewer on the right holding a plain black handheld microphone, mature adult face and adult proportions scaled down",
    location:
      "Palm-lined corporate sidewalk beside a fruit stand or coffee truck, tiny briefcases, scooters, small office props, imperfect pavement, and background tiny adult CEOs",
    lighting: "warm late-afternoon phone HDR with grounded street texture, not glossy animation",
    outfitAction:
      "interviewer holds the microphone near whoever speaks; interviewee answers while holding the phone with small adult gestures",
    vibe: "surreal tiny adult CEO street interview with funny high-pitched voices, still understandable and candid",
    visualLock:
      "All main characters are miniaturized adult executives with mature adult faces and adult body proportions. No babies, no children, no minors, no infant features, no celebrity likenesses.",
    backgroundLock:
      "Background figures should also be anonymous tiny adult CEOs. Avoid normal-sized people, children, babies, famous faces, or recognizable public figures."
  },
  "luxury-day": {
    brand: "RICHCHECK",
    interviewee:
      "Blonde white woman in her late 50s to early 60s, slim build, fair skin, shoulder-length blonde hair, sunglasses resting on her head, pearl stud earrings, cream knit sweater, high-waisted beige wide-leg trousers, gold watch and bracelet, brown leather handbag on her arm, holding a green iced drink in a clear plastic cup. Her outfit, drink, jewelry, handbag, hair, and sunglasses must remain exactly the same for every segment.",
    interviewer:
      "Young Asian male interviewer in his late 20s, average build, short textured black hair, clean-shaven, wearing the same crisp white short-sleeve button-up shirt with a small black RICHCHECK logo on the chest, black pleated trousers, thin chain necklace, black smartwatch, holding a black handheld microphone with a square black RICHCHECK mic flag. He never wears a jacket, coat, hoodie, tie, or different shirt.",
    location:
      "Luxury daytime sidewalk in a Beverly Hills or Miami Design District style shopping street, white BVLGARI storefront behind them, palm trees, a white Range Rover parked at the curb, pale concrete sidewalk, bright upscale street atmosphere. The road, curb, parked SUV, palm trees, storefront, and sidewalk geometry must stay consistent across segments.",
    lighting:
      "bright natural daytime sun with soft palm-tree shadows, clean phone-camera exposure, warm neutral skin tones, no night lighting and no club lighting",
    outfitAction:
      "interviewee stays in the cream sweater and beige trousers holding the green drink while talking; interviewer stays in the white RICHCHECK shirt and black trousers holding the mic",
    vibe:
      "upscale daytime street interview energy, candid rich-person sidewalk conversation, friendly and polished but still phone-shot real",
    visualLock:
      "HARD CONTINUITY LOCK: the young male interviewer always wears the exact same white RICHCHECK short-sleeve shirt and black trousers; the blonde woman always wears the exact same cream sweater, beige trousers, sunglasses on head, jewelry, brown handbag, and green drink. Do not add jackets, change shirt color, change logos, change hairstyles, change accessories, or change body type.",
    backgroundLock:
      "BACKGROUND LOCK: keep the same luxury sidewalk, BVLGARI-style white storefront, palm trees, white Range Rover, curb, and pale concrete sidewalk. The road cannot turn into a different street, crosswalk, alley, indoor venue, or new neighborhood. Background pedestrians remain soft, incidental, and never become focal or interact with the interview."
  },
  "club-night": {
    brand: "AFTERHRS",
    interviewee:
      "Two women in their 20s in a crowded club interior, one tan brunette in a black mini dress holding a clear drink and one Black woman with long straight black hair wearing a metallic silver halter top and black leather mini skirt. Their outfits, hair, jewelry, drink, and club styling remain consistent across segments.",
    interviewer:
      "Off-camera interviewer arm holding a black handheld microphone with a square black AFTERHRS mic flag from the lower right side of frame. Keep the interviewer mostly off-camera; do not invent a new visible host unless requested.",
    location:
      "Crowded club interior with magenta and pink LED wall, smoke haze, bar shelves, dense blurred nightlife crowd, warm flash-lit faces, dark club floor",
    lighting:
      "warm magenta and pink club lighting with on-camera flash fill, smoke haze, vivid nightlife color, NOT blue or teal dominant",
    outfitAction:
      "women laugh and answer while holding drinks and leaning toward the microphone, candid nightlife energy",
    vibe:
      "hot, loud, funny club-interview energy with genuine laughter and no posed camera eye contact",
    visualLock:
      "HARD CONTINUITY LOCK: keep the same two women, same black mini dress, same metallic silver halter top, same black leather mini skirt, same hairstyles, same jewelry, same drinks, same skin tones, and same AFTERHRS microphone flag. Do not replace either woman or change outfits.",
    backgroundLock:
      "BACKGROUND LOCK: keep the same crowded club, magenta LED wall, smoke haze, bar/crowd density, and flash-lit nightlife atmosphere. Background clubgoers stay blurred and incidental; no new focal strangers enter the interview."
  },
  "soho-golden": {
    brand: "STREETBEAT",
    interviewee:
      "East Asian woman in her early 20s, average build, fair skin, shoulder-length black hair, natural makeup, cream textured sweater, relaxed blue jeans, black shoes, small brown shoulder bag, speaking mid-conversation and gesturing naturally. Her outfit, bag, hair, and proportions remain consistent across segments.",
    interviewer:
      "Male interviewer in his late 20s, medium build, curly dark hair, tan work jacket over a dark graphic shirt, black pants, white sneakers, holding a black handheld microphone with a square black STREETBEAT mic flag. Keep the same jacket, shirt, pants, shoes, hair, and mic.",
    location:
      "NYC SoHo golden-hour sidewalk outside brick storefronts, black fire escapes, boutique windows, cyclists and pedestrians blurred behind them, long warm shadows on the sidewalk",
    lighting:
      "warm golden-hour sunlight with long sidewalk shadows, natural phone-camera exposure, crisp but candid",
    outfitAction:
      "interviewee talks and gestures while interviewer holds the mic at a steady distance",
    vibe:
      "friendly, casual, funny SoHo street interview energy, like a viral TikTok or Instagram Reel",
    visualLock:
      "HARD CONTINUITY LOCK: keep the East Asian woman in the cream textured sweater, blue jeans, black shoes, and brown shoulder bag; keep the interviewer in the tan jacket, dark graphic shirt, black pants, and white sneakers. Do not change clothing, hair, bag, mic, or body type.",
    backgroundLock:
      "BACKGROUND LOCK: keep the same SoHo sidewalk, brick storefronts, fire escapes, boutique windows, cyclists, warm shadows, and golden-hour color. Background people stay blurred and incidental; no road, building, or neighborhood jump."
  }
};

function profileForReference(referenceId) {
  return REFERENCE_PROFILES[referenceId] || null;
}

function applyReferenceProfile(brief, referenceId) {
  const profile = profileForReference(referenceId);
  if (!profile) return brief;
  return {
    ...brief,
    interviewee: profile.interviewee,
    interviewer: profile.interviewer,
    location: profile.location,
    lighting: profile.lighting,
    outfitAction: profile.outfitAction,
    vibe: profile.vibe,
    brand: profile.brand,
    visualLock: profile.visualLock,
    backgroundLock: profile.backgroundLock,
    referenceProfileId: referenceId
  };
}

module.exports = {
  REFERENCE_PROFILES,
  profileForReference,
  applyReferenceProfile
};
