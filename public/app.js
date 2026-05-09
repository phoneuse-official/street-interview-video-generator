const defaults = {
  interviewee:
    "East Asian woman in her early 20s, average build, fair skin, shoulder-length black hair, natural makeup, cream sweater and relaxed denim, mid-answer with one hand gesturing, eyes on the interviewer",
  interviewer:
    "Visible male interviewer in his late 20s, medium build, curly hair, tan work jacket, friendly expression, holding a black handheld microphone with a square mic flag",
  location:
    "NYC SoHo sidewalk outside brick storefronts, boutique windows, cyclists and pedestrians blurred behind the subjects",
  lighting: "warm golden-hour sunlight with long sidewalk shadows and flattering face exposure",
  outfitAction: "interviewee is mid-conversation, casual and candid, not posing for the camera",
  vibe: "friendly, quick, slightly funny street interview energy, like a viral TikTok or Instagram Reel"
};

const luelDefaults = {
  interviewee:
    "Young adult creator in their early 20s, casual city style, holding a smartphone, curious but skeptical at first, then warmer and amused as they understand the idea",
  interviewer:
    "Friendly young street interviewer in casual neutral clothing, holding a plain black handheld microphone with a square black mic flag",
  location:
    "Golden-hour downtown sidewalk near a coffee shop and campus-adjacent storefronts, soft pedestrians in the background, realistic city ambience",
  lighting: "warm late-afternoon natural light, clean smartphone exposure, natural skin tones",
  outfitAction: "interviewee glances at their phone, listens, answers naturally, gestures once, and ends with a small surprised laugh",
  vibe: "honest street interview energy about getting paid for approved AI data tasks, consent-first and lightly funny",
  brand: "LUEL.AI",
  subjectCount: "2"
};

let activeGeneration = null;
let selectedReferenceId = null;
let pollTimer = null;
let referenceImages = [];

const form = document.querySelector("#briefForm");
const renderButton = document.querySelector("#renderButton");
const assembleButton = document.querySelector("#assembleButton");
const shotGrid = document.querySelector("#shotGrid");
const warningBox = document.querySelector("#warningBox");
const generationTitle = document.querySelector("#generationTitle");
const downloadLink = document.querySelector("#downloadLink");
const finalVideo = document.querySelector("#finalVideo");
const videoPreview = document.querySelector(".video-preview");
const campaignPanel = document.querySelector("#campaignPanel");

for (const [name, value] of Object.entries(defaults)) {
  form.elements[name].value = value;
}

function applyReferenceDefaults(image) {
  if (!image?.defaults) return;
  for (const field of ["interviewee", "interviewer", "location", "lighting", "outfitAction", "vibe", "brand"]) {
    if (image.defaults[field] && form.elements[field]) {
      form.elements[field].value = image.defaults[field];
    }
  }
}

function selectReference(referenceId) {
  selectedReferenceId = referenceId;
  document.querySelectorAll("#referenceStrip figure").forEach((item) => {
    item.classList.toggle("selected", item.dataset.referenceId === referenceId);
  });
}

function htmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isLuelMode() {
  return form.elements.generationMode.value === "luel_30s";
}

function applyLuelDefaults() {
  for (const [name, value] of Object.entries(luelDefaults)) {
    if (form.elements[name]) form.elements[name].value = value;
  }
  form.elements.provider.value = "google_veo";
  form.elements.usesRealPeople.checked = false;
  form.elements.consentConfirmed.checked = true;
  form.elements.rightsHolderName.value = "Synthetic luel.ai campaign concept; no real-person likeness.";
  const soho = referenceImages.find((image) => image.id === "soho-golden");
  if (soho) {
    selectReference(soho.id);
  }
}

function showWarning(message) {
  warningBox.textContent = message;
  warningBox.classList.toggle("hidden", !message);
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || data.error || `Request failed with ${response.status}`);
  }
  return data;
}

function briefFromForm() {
  return {
    interviewee: form.elements.interviewee.value,
    interviewer: form.elements.interviewer.value,
    location: form.elements.location.value,
    lighting: form.elements.lighting.value,
    outfitAction: form.elements.outfitAction.value,
    vibe: form.elements.vibe.value,
    qualityMode: form.elements.qualityMode.value,
    brand: form.elements.brand.value,
    subjectCount: Number.parseInt(form.elements.subjectCount.value, 10),
    usesRealPeople: form.elements.usesRealPeople.checked,
    consent: {
      confirmed: form.elements.consentConfirmed.checked,
      rightsHolderName: form.elements.rightsHolderName.value,
      usage: "short-form social video generation"
    }
  };
}

function renderGeneration(generation) {
  activeGeneration = generation;
  generationTitle.textContent = `${generation.status.replaceAll("_", " ")} / ${generation.durationSec}s / ${generation.provider} / ${generation.mode || "single"}`;
  renderButton.disabled = generation.status !== "awaiting_keyframe_approval";
  assembleButton.disabled = generation.status !== "segments_completed";
  shotGrid.innerHTML = "";
  renderCampaignPanel(generation);

  for (const shot of generation.shots) {
    const keyframe = generation.keyframes.find((item) => item.shotId === shot.id);
    const job = (generation.videoJobs || []).find((item) => item.shotId === shot.id);
    const remote = (generation.remoteVideos || []).find((item) => item.shotId === shot.id);
    const canRegenerate =
      generation.provider !== "mock" &&
      (generation.mode === "continuity_60" || generation.mode === "luel_30s") &&
      ["failed", "segments_completed", "completed"].includes(generation.status);
    const article = document.createElement("article");
    article.className = "shot-card";
    article.innerHTML = `
      <img alt="${shot.title} keyframe" src="${keyframe.previewUrl}" />
      <div class="shot-body">
        <h3>${shot.order}. ${shot.title}</h3>
        <p class="shot-meta">${shot.durationSec}s · ${shot.type} · ${shot.emotionState || "street interview"} · ${keyframe.status}</p>
        <p class="shot-meta">job: ${job ? `${job.status} ${job.progress || 0}%` : "not submitted"} · video: ${remote ? "ready" : "pending"}</p>
        <div class="shot-actions">
          ${remote?.url ? `<a href="${remote.url}" target="_blank" rel="noreferrer">clip</a>` : ""}
          <button type="button" data-regenerate="${shot.id}" ${canRegenerate ? "" : "disabled"}>Regenerate</button>
        </div>
        <div class="prompt-box">${shot.prompt}</div>
      </div>
    `;
    shotGrid.appendChild(article);
  }

  if (generation.finalVideoUrl) {
    const url = `${generation.finalVideoUrl}${generation.finalVideoUrl.includes("?") ? "&" : "?"}t=${Date.now()}`;
    finalVideo.src = url;
    downloadLink.href = generation.finalVideoUrl.startsWith("http")
      ? generation.finalVideoUrl
      : `/api/generations/${generation.id}/download`;
    downloadLink.classList.remove("hidden");
    videoPreview.classList.add("has-video");
  } else {
    finalVideo.removeAttribute("src");
    downloadLink.classList.add("hidden");
    videoPreview.classList.remove("has-video");
  }

  if (generation.status === "rendering") {
    startPolling(generation.id);
  } else {
    stopPolling();
  }

  if (generation.status === "failed") {
    showWarning((generation.errors || ["Generation failed."]).join(" "));
  } else if (generation.status === "segments_completed") {
    showWarning(
      generation.mode === "luel_30s"
        ? "All Luel segments are ready. Assemble final cut to add captions, luel.ai brand bug, disclosure, and normalized audio."
        : "All continuity segments are ready. Assemble the final cut to create one MP4."
    );
  }
}

function renderCampaignPanel(generation) {
  if (!generation?.campaign) {
    campaignPanel.classList.add("hidden");
    campaignPanel.innerHTML = "";
    return;
  }
  const scriptLines = generation.campaign.script
    .map((line) => `<p><strong>${htmlEscape(line.startSec)}-${htmlEscape(line.endSec)}s ${htmlEscape(line.speaker)}:</strong> ${htmlEscape(line.text)}</p>`)
    .join("");
  campaignPanel.innerHTML = `
    <div class="campaign-head">
      <div>
        <p class="eyebrow">${htmlEscape(generation.campaign.client)} campaign</p>
        <h3>${htmlEscape(generation.campaign.title)}</h3>
      </div>
      <span>${htmlEscape(generation.campaign.disclosure)}</span>
    </div>
    <p class="campaign-note">${htmlEscape(generation.costEstimate?.display || "Cost pending")} · ${htmlEscape(generation.campaign.audioStrategy || "native audio")}</p>
    <div class="script-box">${scriptLines}</div>
    <p class="campaign-note">Approval gate: review this English script before any paid Veo render. Claims stay limited to approved tasks and approved payment.</p>
  `;
  campaignPanel.classList.remove("hidden");
}

function startPolling(generationId) {
  stopPolling();
  pollTimer = window.setInterval(async () => {
    try {
      const response = await request(`/api/generations/${generationId}`);
      renderGeneration(response.generation);
      const jobs = response.generation.videoJobs || [];
      if (response.generation.status === "rendering" && jobs.length) {
        const done = response.generation.remoteVideos?.length || 0;
        const total = response.generation.shots?.length || 0;
        const summary = jobs.slice(-2).map((job) => `${job.shotId}: ${job.status} ${job.progress || 0}%`).join(" · ");
        showWarning(`${response.generation.provider} chain is rendering. ${done}/${total} segments ready. ${summary}`);
      }
    } catch (error) {
      showWarning(error.message);
      stopPolling();
    }
  }, 5000);
}

function stopPolling() {
  if (pollTimer) window.clearInterval(pollTimer);
  pollTimer = null;
}

async function loadHealth() {
  const data = await request("/api/health");
  document.querySelector("#healthStatus").textContent = "Ready";
  const strip = document.querySelector("#referenceStrip");
  strip.innerHTML = "";
  const refs = await request("/api/reference-images");
  referenceImages = refs.images;
  selectedReferenceId = refs.images[0]?.id || null;
  for (const [index, image] of refs.images.entries()) {
    const figure = document.createElement("figure");
    figure.className = index === 0 ? "selected" : "";
    figure.dataset.referenceId = image.id;
    figure.innerHTML = `<img src="${image.url}" alt="${image.label}" /><figcaption>${image.label}</figcaption>`;
    figure.addEventListener("click", () => {
      selectReference(image.id);
      applyReferenceDefaults(image);
    });
    strip.appendChild(figure);
  }
  applyReferenceDefaults(refs.images[0]);
  const fal = data.providers.find((provider) => provider.id === "fal_kling");
  const veo = data.providers.find((provider) => provider.id === "google_veo");
  if (!veo?.configured) {
    showWarning("Local mock rendering is ready. Luel 30s native-audio renders need GEMINI_API_KEY. fal/Kling tests still need FAL_KEY.");
  } else if (!fal?.configured) {
    showWarning("Google Veo is configured for Luel native audio. fal/Kling tests still need FAL_KEY.");
  }
}

form.elements.generationMode.addEventListener("change", () => {
  if (isLuelMode()) {
    applyLuelDefaults();
    showWarning("Luel 30s mode selected: Google Veo native audio, SoHo street reference, synthetic people, and AI-generated disclosure.");
  } else {
    showWarning("");
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showWarning("");
  renderButton.disabled = true;
  try {
    const briefResponse = await request("/api/briefs", {
      method: "POST",
      body: JSON.stringify(briefFromForm())
    });
    if (briefResponse.warnings?.length) showWarning(briefResponse.warnings.join(" "));
    const generationResponse = await request("/api/generations", {
      method: "POST",
      body: JSON.stringify({
        briefId: briefResponse.brief.id,
        provider: form.elements.provider.value,
        referenceImageId: selectedReferenceId,
        mode: form.elements.generationMode.value,
        shotCount: form.elements.provider.value === "fal_kling" && !["continuity_60", "luel_30s"].includes(form.elements.generationMode.value) ? 1 : 6,
        segmentCount: form.elements.generationMode.value === "luel_30s" ? 4 : 8
      })
    });
    renderGeneration(generationResponse.generation);
  } catch (error) {
    showWarning(error.message);
  }
});

renderButton.addEventListener("click", async () => {
  if (!activeGeneration) return;
  renderButton.disabled = true;
  showWarning(
    activeGeneration.provider === "google_veo" && activeGeneration.mode === "luel_30s"
      ? `Submitting paid Veo native-audio chain after script approval. Estimated cost: ${activeGeneration.costEstimate?.display || "see provider"}.`
      : activeGeneration.provider === "fal_kling" && activeGeneration.mode === "continuity_60"
      ? "Submitting a paid fal/Kling continuity chain. Segments render one at a time; keep this page open."
      : activeGeneration.provider === "fal_kling"
        ? "Submitting 1 paid fal/Kling video job. Keep this page open while it renders."
      : "Rendering local 9:16 MP4. This can take a few seconds."
  );
  try {
    const response = await request(`/api/generations/${activeGeneration.id}/approve-keyframes`, {
      method: "POST",
      body: JSON.stringify({})
    });
    showWarning("");
    renderGeneration(response.generation);
  } catch (error) {
    showWarning(error.message);
    renderButton.disabled = false;
  }
});

assembleButton.addEventListener("click", async () => {
  if (!activeGeneration) return;
  assembleButton.disabled = true;
  showWarning("Assembling final continuity MP4 locally.");
  try {
    const response = await request(`/api/generations/${activeGeneration.id}/assemble-final`, {
      method: "POST",
      body: JSON.stringify({})
    });
    showWarning("");
    renderGeneration(response.generation);
  } catch (error) {
    showWarning(error.message);
    assembleButton.disabled = false;
  }
});

shotGrid.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-regenerate]");
  if (!button || !activeGeneration) return;
  const shotId = button.dataset.regenerate;
  button.disabled = true;
  showWarning(`Regenerating ${shotId} and invalidating later continuity segments.`);
  try {
    const response = await request(`/api/generations/${activeGeneration.id}/regenerate-segment`, {
      method: "POST",
      body: JSON.stringify({ shotId })
    });
    renderGeneration(response.generation);
  } catch (error) {
    showWarning(error.message);
    button.disabled = false;
  }
});

loadHealth().catch((error) => {
  document.querySelector("#healthStatus").textContent = "Needs attention";
  showWarning(error.message);
});
