const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { loadDotEnv } = require("../src/env");

test("loadDotEnv reads local keys without overriding existing env", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "street-env-"));
  const envPath = path.join(dir, ".env");
  fs.writeFileSync(envPath, "FAL_KEY='abc123'\nEXISTING=from-file\n");

  const previousFal = process.env.FAL_KEY;
  const previousExisting = process.env.EXISTING;
  delete process.env.FAL_KEY;
  process.env.EXISTING = "already-set";

  loadDotEnv(envPath);
  assert.equal(process.env.FAL_KEY, "abc123");
  assert.equal(process.env.EXISTING, "already-set");

  if (previousFal === undefined) delete process.env.FAL_KEY;
  else process.env.FAL_KEY = previousFal;
  if (previousExisting === undefined) delete process.env.EXISTING;
  else process.env.EXISTING = previousExisting;
});
