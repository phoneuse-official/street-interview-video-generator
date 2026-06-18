const imageBase = "/generated";

const presets = [
  {
    id: "kled-sidewalk",
    label: "Kled sidewalk",
    thumb: `${imageBase}/kled-i2v-safe-frame-1781736508693/keyframes/01-kled-sidehustle-safe-hook.png`,
    interviewer: "Friendly young street interviewer holding a plain black handheld microphone",
    interviewee: "Relaxed young adult holding a smartphone, amused and mid-conversation",
    location: "Warm late-afternoon sidewalk near a fruit stand or food truck, palm trees, scooters, parked cars"
  },
  {
    id: "soho-campus",
    label: "SoHo campus",
    thumb: `${imageBase}/manual-random-1781730893689/keyframes/01-hook.png`,
    interviewer: "Male interviewer in a tan jacket holding a black handheld microphone",
    interviewee: "Young woman in a cream sweater holding a smartphone",
    location: "NYC SoHo golden-hour sidewalk outside brick storefronts and boutique windows"
  },
  {
    id: "fruit-world",
    label: "Fruit world",
    thumb: `${imageBase}/fruit-world-kled-frame-1781751272/keyframes/01-fruit-world-street-interview.png`,
    interviewer: "Original pear fruit-person interviewer holding a black microphone",
    interviewee: "Original citrus fruit-person holding a smartphone",
    location: "Sunny fruit-market city sidewalk where every visible person is fruit or plant themed"
  },
  {
    id: "tiny-ceo",
    label: "Tiny CEO",
    thumb: `${imageBase}/tiny-ceo-safe-kled-frame-1781752827/keyframes/01-safe-tiny-ceo-street-interview.png`,
    interviewer: "Anonymous tiny adult CEO interviewer holding a black microphone",
    interviewee: "Anonymous tiny adult CEO interviewee holding a smartphone",
    location: "Palm-lined corporate sidewalk with tiny executive pedestrians and a coffee truck"
  },
  {
    id: "animal-city",
    label: "Animal city",
    thumb: `${imageBase}/realistic-animal-kled-frame-1781750728/keyframes/01-realistic-animal-street-interview.png`,
    interviewer: "Realistic small mammal interviewer holding a plain black microphone",
    interviewee: "Realistic rabbit-like interviewee holding a smartphone",
    location: "Grounded animal-scale fruit stand sidewalk with palm trees, scooters, and realistic street lighting"
  }
];

let selectedPreset = presets[0];
let currentPage = "frame";
let activeGeneration = null;
let videoPollTimer = null;
let recentFrames = [];

const form = document.querySelector("#workflowForm");
const presetGrid = document.querySelector("#presetGrid");
const recentFramesSection = document.querySelector("#recentFramesSection");
const recentFrameGrid = document.querySelector("#recentFrameGrid");
const generateScriptButton = document.querySelector("#generateScriptButton");
const expandSetupButton = document.querySelector("#expandSetupButton");
const generateFrameButton = document.querySelector("#generateFrameButton");
const generateVideoButton = document.querySelector("#generateVideoButton");
const toScriptButton = document.querySelector("#toScriptButton");
const toVideoButton = document.querySelector("#toVideoButton");
const backToFrameButton = document.querySelector("#backToFrameButton");
const backToScriptButton = document.querySelector("#backToScriptButton");
const shotGrid = document.querySelector("#shotGrid");
const warningBox = document.querySelector("#warningBox");
const generationTitle = document.querySelector("#generationTitle");
const downloadLink = document.querySelector("#downloadLink");
const finalVideo = document.querySelector("#finalVideo");
const videoPreview = document.querySelector(".video-preview");
const workflowStrip = document.querySelector("#workflowStrip");
const taskSummary = document.querySelector("#taskSummary");
const jobList = document.querySelector("#jobList");
const taskDiagnostics = document.querySelector("#taskDiagnostics");
const ideaField = document.querySelector("#ideaField");
const scriptField = document.querySelector("#scriptField");
const selectedPresetTitle = document.querySelector("#selectedPresetTitle");
const scriptFramePreview = document.querySelector("#scriptFramePreview");

function htmlEscape(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
    const error = new Error(data.message || data.error || `Request failed with ${response.status}`);
    error.payload = data;
    error.status = response.status;
    throw error;
  }
  return data;
}

function goToPage(page) {
  currentPage = page;
  document.querySelectorAll(".wizard-page").forEach((item) => {
    item.classList.toggle("active", item.dataset.page === page);
  });
  renderWorkflow(page);
  if (page === "script") renderScriptFramePreview();
}

function renderWorkflow(page = currentPage) {
  const steps = [
    ["frame", "First frame"],
    ["script", "Script"],
    ["video", "Result"]
  ];
  const order = steps.findIndex(([id]) => id === page);
  workflowStrip.innerHTML = steps
    .map(([id, label], index) => {
      const current = steps.findIndex(([item]) => item === id);
      const failed = id === "video" && activeGeneration?.status === "failed";
      const state = failed ? "blocked" : current < order ? "done" : current === order ? "active" : "waiting";
      return `
        <article class="workflow-step ${state}" data-nav-page="${id}">
          <span>${index + 1}</span>
          <div>
            <strong>${label}</strong>
            <p>${state === "done" ? "Done" : state === "active" ? "Current" : "Waiting"}</p>
          </div>
        </article>
      `;
    })
    .join("");
}

function shortJson(value) {
  if (!value) return "";
  try {
    return JSON.stringify(value, null, 2).slice(0, 4000);
  } catch {
    return String(value).slice(0, 4000);
  }
}

function renderTaskDiagnostics(generation = null, submitError = null) {
  const omniJob = generation?.omniJob || generation?.videoJobs?.find((job) => job.provider === "omni_apimart");
  const errorPayload = submitError?.payload || null;
  const errors = [
    ...(generation?.errors || []),
    omniJob?.error,
    submitError?.message
  ].filter(Boolean);
  if (!omniJob && !errorPayload && !errors.length) {
    taskDiagnostics.classList.add("hidden");
    taskDiagnostics.innerHTML = "";
    return;
  }
  const raw = omniJob?.rawStatus || omniJob?.rawSubmit || errorPayload?.raw || errorPayload;
  const taskUrl = omniJob?.id ? "https://apimart.ai/tasks" : "";
  taskDiagnostics.classList.remove("hidden");
  taskDiagnostics.innerHTML = `
    <div class="diagnostic-head">
      <strong>Omni diagnostics</strong>
      ${taskUrl ? `<a href="${taskUrl}" target="_blank" rel="noreferrer">Open APIMart tasks</a>` : ""}
    </div>
    <dl>
      ${omniJob?.id ? `<div><dt>Task ID</dt><dd><code>${htmlEscape(omniJob.id)}</code></dd></div>` : ""}
      ${omniJob?.model ? `<div><dt>Model</dt><dd>${htmlEscape(omniJob.model)}</dd></div>` : ""}
      ${omniJob?.status ? `<div><dt>Status</dt><dd>${htmlEscape(omniJob.status)}</dd></div>` : ""}
      ${omniJob?.updatedAt ? `<div><dt>Last checked</dt><dd>${htmlEscape(new Date(omniJob.updatedAt).toLocaleTimeString())}</dd></div>` : ""}
    </dl>
    ${errors.length ? `<div class="diagnostic-error">${errors.map(htmlEscape).join("<br>")}</div>` : ""}
    ${raw ? `
      <details>
        <summary>Raw provider response</summary>
        <pre>${htmlEscape(shortJson(raw))}</pre>
      </details>
    ` : ""}
  `;
}

function renderTask(generation = null) {
  if (!generation) {
    taskSummary.innerHTML = `
      <div class="progress-meter"><span style="width: 0%"></span></div>
      <p>Pick a visual setup, then generate the first frame.</p>
    `;
    jobList.innerHTML = `<p class="muted-note">Progress appears here after generation starts.</p>`;
    renderTaskDiagnostics(null);
    return;
  }
  const keyframes = generation.keyframes || [];
  const ready = keyframes.filter((item) => item.status === "ready_for_approval").length;
  const omniJob = generation.omniJob || generation.videoJobs?.find((job) => job.provider === "omni_apimart");
  const percent = omniJob ? omniJob.progress || 0 : keyframes.length ? Math.round((ready / keyframes.length) * 100) : 0;
  const targetDuration = omniJob ? generation.durationSec : form.elements.durationSec.value;
  taskSummary.innerHTML = `
    <div class="progress-meter"><span style="width: ${percent}%"></span></div>
    <div class="metric-grid">
      <div><strong>${htmlEscape(targetDuration)}s</strong><span>target</span></div>
      <div><strong>${ready}/${keyframes.length}</strong><span>keyframes</span></div>
      <div><strong>${percent}%</strong><span>ready</span></div>
      <div><strong>KLED</strong><span>brand</span></div>
    </div>
  `;
  const omniRow = omniJob
    ? `
      <article class="job-row ${omniJob.status === "failed" ? "failed" : omniJob.status === "completed" ? "completed" : "running"}">
        <div>
          <strong>Omni video</strong>
          <p>${htmlEscape(omniJob.status || generation.status)}${omniJob.error ? ` · ${htmlEscape(omniJob.error)}` : ""}</p>
        </div>
        <span>${htmlEscape(omniJob.progress || 0)}%</span>
      </article>
    `
    : `
      <article class="job-row">
        <div>
          <strong>Omni video</strong>
          <p>Waiting for submit</p>
        </div>
        <span>0%</span>
      </article>
    `;
  jobList.innerHTML = `
    <article class="job-row completed">
      <div>
        <strong>GPT Image first frame</strong>
        <p>${htmlEscape(generation.keyframeGeneration?.status || "ready")}</p>
      </div>
      <span>100%</span>
    </article>
    ${omniRow}
  `;
  renderTaskDiagnostics(generation);
}

function applyPreset(preset) {
  selectedPreset = preset;
  form.elements.interviewer.value = preset.interviewer;
  form.elements.interviewee.value = preset.interviewee;
  form.elements.location.value = preset.location;
  form.elements.setupIdea.value = `${preset.label}: ${preset.location}. ${preset.interviewer}. ${preset.interviewee}.`;
  form.elements.frameIdea.value = `${preset.location}. ${preset.interviewer}. ${preset.interviewee}.`;
  form.elements.customFramePrompt.value = "";
  selectedPresetTitle.textContent = preset.label;
  document.querySelectorAll("[data-preset-id]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.presetId === preset.id);
  });
  renderScriptFramePreview();
}

function renderPresets() {
  presetGrid.innerHTML = presets
    .map(
      (preset) => `
        <button type="button" data-preset-id="${htmlEscape(preset.id)}">
          <img src="${htmlEscape(preset.thumb)}" alt="${htmlEscape(preset.label)} visual reference" />
          <strong>${htmlEscape(preset.label)}</strong>
        </button>
      `
    )
    .join("");
}

function renderRecentFrames() {
  recentFramesSection.classList.toggle("hidden", recentFrames.length === 0);
  recentFrameGrid.innerHTML = recentFrames
    .map(
      (frame) => `
        <button type="button" data-generation-id="${htmlEscape(frame.generationId)}">
          <img src="${htmlEscape(frame.previewUrl)}" alt="${htmlEscape(frame.label)}" />
          <strong>${htmlEscape(frame.label)}</strong>
          <span>${htmlEscape(frame.createdLabel)}</span>
        </button>
      `
    )
    .join("");
}

function setScriptMode(mode) {
  document.querySelectorAll("[data-script-mode]").forEach((button) => {
    button.classList.toggle("selected", button.dataset.scriptMode === mode);
  });
  ideaField.classList.toggle("hidden", mode !== "idea");
  scriptField.classList.toggle("hidden", mode !== "script");
}

function activeKeyframe() {
  if (!activeGeneration) return null;
  const shot = activeGeneration.shots[0];
  return activeGeneration.keyframes.find((item) => item.shotId === shot.id) || activeGeneration.keyframes[0] || null;
}

function renderScriptFramePreview() {
  const keyframe = activeKeyframe();
  const imageUrl = keyframe?.previewUrl || selectedPreset.thumb;
  scriptFramePreview.innerHTML = `<img src="${htmlEscape(imageUrl)}" alt="Selected first frame preview" />`;
}

function applyGenerationBrief(generation) {
  const brief = generation.brief || {};
  if (brief.interviewer) form.elements.interviewer.value = brief.interviewer;
  if (brief.interviewee) form.elements.interviewee.value = brief.interviewee;
  if (brief.location) form.elements.location.value = brief.location;
  if (brief.customFramePrompt) form.elements.customFramePrompt.value = brief.customFramePrompt;
  if (brief.qualityMode) form.elements.qualityMode.value = brief.qualityMode;
  if (brief.brand) form.elements.brand.value = brief.brand;
  form.elements.frameIdea.value = [brief.location, brief.interviewer, brief.interviewee].filter(Boolean).join(". ");
  selectedPresetTitle.textContent = "Saved first frame";
}

function renderFinalVideo(generation = activeGeneration) {
  if (!generation?.finalVideoUrl) {
    finalVideo.removeAttribute("src");
    videoPreview.classList.remove("has-video");
    downloadLink.classList.add("hidden");
    return;
  }
  finalVideo.src = generation.finalVideoUrl;
  finalVideo.load();
  videoPreview.classList.add("has-video");
  downloadLink.href = `/api/generations/${encodeURIComponent(generation.id)}/download`;
  downloadLink.classList.remove("hidden");
}

function updateActiveGeneration(generation) {
  activeGeneration = generation;
  renderTask(generation);
  renderWorkflow(currentPage);
  renderScriptFramePreview();
  renderFinalVideo(generation);
  generateVideoButton.disabled = !(activeKeyframe()?.previewUrl && form.elements.script.value.trim());
}

function briefPayload() {
  const script = form.elements.script.value.trim();
  const idea = form.elements.idea.value.trim();
  return {
    interviewee: form.elements.interviewee.value,
    interviewer: form.elements.interviewer.value,
    location: form.elements.location.value,
    lighting: "Natural phone HDR lighting, realistic tones, same sharpness and exposure across the shot",
    customFramePrompt: form.elements.customFramePrompt.value,
    outfitAction: [
      "First frame idea:",
      form.elements.frameIdea.value.trim(),
      "Script/dialogue:",
      script || idea,
      "The microphone should clearly point to whoever is speaking."
    ].join("\n"),
    vibe: "Candid street interview, chill and natural, not a polished ad. Script should drive the dialogue.",
    qualityMode: form.elements.qualityMode.value,
    brand: form.elements.brand.value,
    subjectCount: 2,
    usesRealPeople: false,
    consent: {
      confirmed: true,
      rightsHolderName: "Synthetic generated concept",
      usage: "short-form social video generation"
    }
  };
}

function renderGeneration(generation) {
  activeGeneration = generation;
  applyGenerationBrief(generation);
  generationTitle.textContent = "First frame ready";
  renderTask(generation);
  shotGrid.innerHTML = "";

  const shot = generation.shots[0];
  const keyframe = activeKeyframe();
  if (keyframe?.previewUrl) {
    shotGrid.innerHTML = `
      <article class="shot-card primary-shot">
        <img alt="Generated first frame" src="${htmlEscape(keyframe.previewUrl)}" />
        <div class="shot-body">
          <div class="shot-head">
            <h3>${htmlEscape(shot.title || "Generated first frame")}</h3>
            <span class="shot-status ready">ready</span>
          </div>
          <p class="shot-meta">Review this image. If it works, continue to script.</p>
        </div>
      </article>
    `;
  }
  toScriptButton.disabled = !keyframe?.previewUrl;
  generateVideoButton.disabled = !(keyframe?.previewUrl && form.elements.script.value.trim());
  renderScriptFramePreview();
  renderFinalVideo(generation);
  showWarning("First frame generated. Continue to script when the visual direction looks right.");
}

async function loadRecentFrames() {
  const data = await request("/api/first-frames");
  recentFrames = data.frames || [];
  renderRecentFrames();
}

async function pollVideoGeneration() {
  if (!activeGeneration?.id) return;
  try {
    const data = await request(`/api/generations/${encodeURIComponent(activeGeneration.id)}`);
    updateActiveGeneration(data.generation);
    const status = data.generation.status;
    if (status === "completed" || status === "failed") {
      clearInterval(videoPollTimer);
      videoPollTimer = null;
      generateVideoButton.disabled = false;
      generateVideoButton.textContent = "Generate video with Omni";
      showWarning(status === "completed" ? "Omni video completed." : (data.generation.errors || []).join(" ") || "Omni video failed.");
    }
  } catch (error) {
    showWarning(error.message);
  }
}

async function loadHealth() {
  const data = await request("/api/health");
  document.querySelector("#healthStatus").textContent = data.keyframeProvider?.configured ? "Ready" : "Needs key";
  renderWorkflow("frame");
  renderTask(null);
  if (!data.keyframeProvider?.configured) {
    showWarning("GPT Image keyframes need OPENAI_API_KEY or VectorEngine image gateway credentials.");
  }
}

presetGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-preset-id]");
  if (!button) return;
  const preset = presets.find((item) => item.id === button.dataset.presetId);
  if (preset) applyPreset(preset);
});

recentFrameGrid.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-generation-id]");
  if (!button) return;
  showWarning("");
  try {
    const data = await request(`/api/generations/${encodeURIComponent(button.dataset.generationId)}`);
    renderGeneration(data.generation);
    showWarning("Loaded saved first frame. Continue to script without regenerating.");
  } catch (error) {
    showWarning(error.message);
  }
});

workflowStrip.addEventListener("click", (event) => {
  const step = event.target.closest("[data-nav-page]");
  if (!step) return;
  if (step.dataset.navPage === "script" && !activeKeyframe()) return;
  if (step.dataset.navPage === "video" && !form.elements.script.value.trim()) return;
  goToPage(step.dataset.navPage);
});

document.querySelectorAll("[data-script-mode]").forEach((button) => {
  button.addEventListener("click", () => setScriptMode(button.dataset.scriptMode));
});

expandSetupButton.addEventListener("click", async () => {
  showWarning("");
  expandSetupButton.disabled = true;
  expandSetupButton.textContent = "Improving...";
  try {
    const data = await request("/api/setups/expand", {
      method: "POST",
      body: JSON.stringify({
        idea: form.elements.setupIdea.value,
        preset: selectedPreset
      })
    });
    const setup = data.setup || {};
    form.elements.frameIdea.value = setup.frameIdea || form.elements.frameIdea.value;
    form.elements.interviewer.value = setup.interviewer || form.elements.interviewer.value;
    form.elements.interviewee.value = setup.interviewee || form.elements.interviewee.value;
    form.elements.location.value = setup.location || form.elements.location.value;
    form.elements.customFramePrompt.value = setup.customFramePrompt || "";
    showWarning(`Claude applied the first-frame SOP with ${data.model}. Generate the first frame when it looks right.`);
  } catch (error) {
    showWarning(error.message);
  } finally {
    expandSetupButton.disabled = false;
    expandSetupButton.textContent = "Apply first-frame SOP";
  }
});

toScriptButton.addEventListener("click", () => goToPage("script"));
backToFrameButton.addEventListener("click", () => goToPage("frame"));
backToScriptButton.addEventListener("click", () => goToPage("script"));
toVideoButton.addEventListener("click", () => {
  if (!form.elements.script.value.trim()) {
    showWarning("Generate or paste a script before continuing.");
    return;
  }
  generateVideoButton.disabled = !activeKeyframe();
  goToPage("video");
});

generateScriptButton.addEventListener("click", async () => {
  showWarning("");
  generateScriptButton.disabled = true;
  generateScriptButton.textContent = "Writing...";
  try {
    const data = await request("/api/scripts/generate", {
      method: "POST",
      body: JSON.stringify({
        idea: form.elements.idea.value,
        script: form.elements.script.value,
        scene: form.elements.frameIdea.value || form.elements.location.value,
        interviewer: form.elements.interviewer.value,
        interviewee: form.elements.interviewee.value,
        durationSec: form.elements.durationSec.value
      })
    });
    form.elements.script.value = data.script;
    setScriptMode("script");
    generateVideoButton.disabled = !activeKeyframe();
    showWarning("Claude generated the script. Review it, then continue to video.");
  } catch (error) {
    showWarning(error.message);
  } finally {
    generateScriptButton.disabled = false;
    generateScriptButton.textContent = "Generate script with Claude";
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  showWarning("");
  generateFrameButton.disabled = true;
  generateFrameButton.textContent = "Generating...";
  try {
    const briefResponse = await request("/api/briefs", {
      method: "POST",
      body: JSON.stringify(briefPayload())
    });
    const generationResponse = await request("/api/generations", {
      method: "POST",
      body: JSON.stringify({
        briefId: briefResponse.brief.id,
        provider: "omni_apimart",
        referenceImageId: "kled-sidewalk",
        applyReferenceProfile: false,
        mode: "single_test_shot",
        shotCount: 1,
        segmentCount: 1
      })
    });
    renderGeneration(generationResponse.generation);
    await loadRecentFrames();
  } catch (error) {
    showWarning(error.message);
  } finally {
    generateFrameButton.disabled = false;
    generateFrameButton.textContent = "Generate first frame";
  }
});

generateVideoButton.addEventListener("click", async () => {
  showWarning("");
  if (!activeGeneration?.id) {
    showWarning("Generate a first frame before submitting to Omni.");
    return;
  }
  if (!form.elements.script.value.trim()) {
    showWarning("Generate or paste a script before submitting to Omni.");
    return;
  }
  generateVideoButton.disabled = true;
  generateVideoButton.textContent = "Submitting to Omni...";
  try {
    const data = await request(`/api/generations/${encodeURIComponent(activeGeneration.id)}/omni-video`, {
      method: "POST",
      body: JSON.stringify({
        script: form.elements.script.value.trim(),
        durationSec: form.elements.durationSec.value
      })
    });
    updateActiveGeneration(data.generation);
    showWarning("Omni job submitted. Progress will update here.");
    if (videoPollTimer) clearInterval(videoPollTimer);
    videoPollTimer = setInterval(pollVideoGeneration, 4000);
    await pollVideoGeneration();
  } catch (error) {
    generateVideoButton.disabled = false;
    generateVideoButton.textContent = "Generate video with Omni";
    renderTaskDiagnostics(activeGeneration, error);
    showWarning(error.message);
  }
});

renderPresets();
applyPreset(selectedPreset);
setScriptMode("idea");
goToPage("frame");
loadHealth().catch((error) => {
  document.querySelector("#healthStatus").textContent = "Needs attention";
  showWarning(error.message);
});
loadRecentFrames().catch(() => {});
