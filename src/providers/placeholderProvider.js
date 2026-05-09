class PlaceholderProvider {
  constructor(id, label) {
    this.id = id;
    this.label = label;
  }

  validateInputs() {
    return {
      ok: false,
      errors: [`${this.label} adapter is scaffolded but not configured for live requests in this MVP.`],
      warnings: ["Use mock for local end-to-end rendering, or fal_kling for the first live adapter."]
    };
  }

  estimateCost(shots) {
    return {
      provider: this.id,
      currency: "USD",
      estimatedCents: null,
      display: "Not configured",
      seconds: shots.reduce((sum, shot) => sum + shot.durationSec, 0),
      notes: "Adapter boundary is present; live API mapping still needs provider credentials and request details."
    };
  }

  createVideoJob() {
    const error = new Error(`${this.label} is not implemented as a live adapter yet.`);
    error.statusCode = 501;
    throw error;
  }
}

module.exports = { PlaceholderProvider };
