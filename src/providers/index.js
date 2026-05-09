const { MockVideoProvider } = require("./mockProvider");
const { FalKlingProvider } = require("./falKlingProvider");
const { GoogleVeoProvider } = require("./googleVeoProvider");
const { PlaceholderProvider } = require("./placeholderProvider");

function createProvider(providerId) {
  if (providerId === "fal_kling") return new FalKlingProvider();
  if (providerId === "google_veo") return new GoogleVeoProvider();
  if (providerId === "runway") return new PlaceholderProvider("runway", "Runway");
  if (providerId === "luma") return new PlaceholderProvider("luma", "Luma");
  if (providerId === "openai_sora") return new PlaceholderProvider("openai_sora", "OpenAI Sora");
  return new MockVideoProvider();
}

function listProviders() {
  return [
    {
      id: "mock",
      label: "Local Mock Renderer",
      live: true,
      configured: true,
      notes: "Creates a real 9:16 MP4 locally with ffmpeg for end-to-end MVP testing."
    },
    {
      id: "fal_kling",
      label: "fal Kling v3 Image-to-Video",
      live: true,
      configured: Boolean(process.env.FAL_KEY),
      notes: "Requires FAL_KEY and public keyframe image URLs."
    },
    {
      id: "google_veo",
      label: "Google Veo 3.1 Native Audio",
      live: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
      notes: "Preferred Luel 30s provider. Uses native dialogue audio, 9:16 output, and Veo extension."
    },
    {
      id: "runway",
      label: "Runway",
      live: false,
      configured: false,
      notes: "Scaffolded provider slot."
    },
    {
      id: "luma",
      label: "Luma",
      live: false,
      configured: false,
      notes: "Scaffolded provider slot."
    },
    {
      id: "openai_sora",
      label: "OpenAI Sora",
      live: false,
      configured: false,
      notes: "Scaffolded provider slot; real-person policy review required before live use."
    }
  ];
}

module.exports = { createProvider, listProviders };
