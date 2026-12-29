// Small file helpers of the main process.
"use strict";

const fs = require("fs");
const path = require("path");

// Reads a small text file. The limit keeps a wrong or broken file from
// stalling the main process, which also sends the keys.
const MAX_TEXT_BYTES = 5 * 1024 * 1024;
function readTextFile(file) {
  const { size } = fs.statSync(file);
  if (size > MAX_TEXT_BYTES) throw new Error(`File too large (${size} bytes)`);
  return fs.readFileSync(file, "utf-8");
}

// write + rename: a crash mid-write must not leave a truncated file
function writeFileAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

module.exports = { MAX_TEXT_BYTES, readTextFile, writeFileAtomic };
