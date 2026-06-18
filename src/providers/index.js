const { MockVideoProvider } = require("./mockProvider");
const { GeminiVisionProvider } = require("./geminiVisionProvider");

class OmniApimartProvider {
  constructor() {
    this.id = "omni_apimart";
    this.label = "APIMart Omni-Flash-Ext";
  }

  configured() {
    return Boolean(process.env.OMNI_API_KEY || process.env.APIMART_API_KEY);
  }

  validateInputs() {
    return { ok: true, errors: [], warnings: [] };
  }

  estimateCost(shots) {
    const seconds = shots.reduce((sum, shot) => sum + (shot.durationSec || 0), 0);
    return {
      provider: this.id,
      currency: "credits",
      estimatedCents: null,
      display: "APIMart-priced",
      seconds,
      notes: "Omni cost is returned by APIMart after task completion."
    };
  }

  createVideoJob() {
    throw new Error("Use /api/generations/:id/omni-video for Omni video generation.");
  }
}

function createProvider(providerId) {
  if (providerId === "omni_apimart") return new OmniApimartProvider();
  return new MockVideoProvider();
}

function listProviders() {
  return [
    {
      id: "openai_image",
      label: "GPT Image first-frame generator",
      live: true,
      configured: Boolean(process.env.OPENAI_API_KEY || process.env.VECTORENGINE_API_KEY),
      notes: "Creates reusable 9:16 first frames through the VectorEngine/OpenAI-compatible image gateway."
    },
    {
      id: "omni_apimart",
      label: "APIMart Omni-Flash-Ext",
      live: true,
      configured: Boolean(process.env.OMNI_API_KEY || process.env.APIMART_API_KEY),
      notes: "Current production image-to-video path. Uses the approved first frame and final script."
    },
    {
      id: "gemini_vision",
      label: "Gemini vision analyzer",
      live: true,
      configured: new GeminiVisionProvider().configured(),
      notes: "Analyzes generated frames and B-roll through a separate VectorEngine/OpenAI-compatible Gemini vision key."
    },
    {
      id: "mock",
      label: "Local Mock Renderer",
      live: false,
      configured: true,
      notes: "Local ffmpeg-only test renderer for backend smoke tests."
    }
  ];
}

module.exports = { createProvider, listProviders, OmniApimartProvider, GeminiVisionProvider };
