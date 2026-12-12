const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {
  categoryFromFilename,
  loadKledBrollLibrary,
  fallbackScoreAsset,
  normalizeBrollChoiceJson,
  chooseKledBrollForMvp
} = require("../src/domain/kledBrollLibrary");

test("Kled B-roll library is empty without a configured source", async () => {
  const library = await loadKledBrollLibrary({ workDir: process.cwd() });
  assert.equal(library.sourceDir, null);
  assert.deepEqual(library.assets, []);
});

test("Kled B-roll filenames map to useful categories", () => {
  assert.equal(categoryFromFilename("kled-ig-wallet-proof.mp4"), "cashout");
  assert.equal(categoryFromFilename("kled-ig-hand-camera-roll.mp4"), "album_image_selection");
  assert.equal(categoryFromFilename("kled-ig-google-drive-proof.mp4"), "proof_storage");
  assert.equal(categoryFromFilename("kled-ig-product-screens.mp4"), "product_ui");
});

test("Kled B-roll fallback scoring follows script context", async () => {
  const assets = [
    { id: "wallet", file: path.join(process.cwd(), "wallet.mp4"), previewFrame: "wallet.jpg", category: "cashout" },
    { id: "gallery", file: path.join(process.cwd(), "gallery.mp4"), previewFrame: "gallery.jpg", category: "album_image_selection" }
  ];
  const choice = await chooseKledBrollForMvp({
    assets,
    script: "The interviewer says you can earn money and cash out later.",
    visionProvider: null
  });

  assert.equal(choice.selectedAsset.id, "wallet");
  assert.equal(fallbackScoreAsset(assets[1], "upload photos from your camera roll"), 0.86);
});

test("Kled B-roll choice JSON is clamped for MVP timing", () => {
  assert.deepEqual(
    normalizeBrollChoiceJson({
      score: 2,
      offset_sec: -5,
      use_start_sec: -1,
      category: "cashout",
      reason: "payout context"
    }),
    {
      score: 1,
      offsetSec: -1,
      useStartSec: 0,
      reason: "payout context",
      category: "cashout"
    }
  );
});
