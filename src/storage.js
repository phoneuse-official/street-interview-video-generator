const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_DATA_DIR = path.join(process.cwd(), ".data");

function createStorage(dataDir = process.env.DATA_DIR || DEFAULT_DATA_DIR) {
  const dbPath = path.join(dataDir, "db.json");

  function ensure() {
    fs.mkdirSync(dataDir, { recursive: true });
    if (!fs.existsSync(dbPath)) {
      fs.writeFileSync(dbPath, JSON.stringify({ briefs: {}, generations: {} }, null, 2));
    }
  }

  function read() {
    ensure();
    return JSON.parse(fs.readFileSync(dbPath, "utf8"));
  }

  function write(db) {
    ensure();
    fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
  }

  function saveBrief(brief) {
    const db = read();
    db.briefs[brief.id] = brief;
    write(db);
    return brief;
  }

  function getBrief(id) {
    return read().briefs[id] || null;
  }

  function saveGeneration(generation) {
    const db = read();
    db.generations[generation.id] = generation;
    write(db);
    return generation;
  }

  function getGeneration(id) {
    return read().generations[id] || null;
  }

  return {
    dataDir,
    dbPath,
    read,
    write,
    saveBrief,
    getBrief,
    saveGeneration,
    getGeneration
  };
}

module.exports = { createStorage, DEFAULT_DATA_DIR };
