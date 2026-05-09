class MockVideoProvider {
  constructor(options = {}) {
    this.id = "mock";
    this.label = "Local Mock Renderer";
    this.createdAt = options.createdAt || Date.now();
  }

  validateInputs() {
    return {
      ok: true,
      warnings: ["Mock provider uses local ffmpeg clips and does not call an external AI video API."]
    };
  }

  estimateCost(shots) {
    return {
      provider: this.id,
      currency: "USD",
      estimatedCents: 0,
      display: "$0.00",
      notes: "Local mock render only."
    };
  }

  createVideoJob({ generationId, shot, now = Date.now() }) {
    return {
      id: `mock_${generationId}_${shot.id}`,
      provider: this.id,
      shotId: shot.id,
      status: "queued",
      progress: 0,
      createdAt: now,
      updatedAt: now
    };
  }

  getJobStatus(job, now = Date.now()) {
    const elapsed = now - job.createdAt;
    if (elapsed < 1000) return { ...job, status: "queued", progress: 15, updatedAt: now };
    if (elapsed < 2500) return { ...job, status: "running", progress: 65, updatedAt: now };
    return { ...job, status: "completed", progress: 100, updatedAt: now };
  }

  downloadResult(job) {
    return {
      jobId: job.id,
      status: job.status,
      videoUrl: job.videoUrl || null
    };
  }
}

module.exports = { MockVideoProvider };
