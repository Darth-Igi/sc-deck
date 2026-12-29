// Writes the active config.json for the editor window (docs/adr/0025): checks
// the revision, applies single changes, keeps a backup and the undo steps.
// Free of Electron, used by configStore.js (test/configStoreEditor.test.js).
"use strict";

const fs = require("fs");
const path = require("path");
const { applyEdits, editorView, stringifyLike } = require("../configEdit");
const { validateConfig } = require("../configValidation");
const { SCANCODE_KEY_NAMES } = require("../scancodeSender");
const { configHash } = require("../settings");
const { MAX_TEXT_BYTES, readTextFile, writeFileAtomic } = require("./files");

const MAX_UNDO = 50; // every click on "Move up" is a step

const failed = (...errors) => ({ ok: false, errors });
const conflict = () => ({
  ok: false,
  conflict: true,
  errors: ["config.json was changed outside the editor. Nothing was saved."],
});

/** Free name next to the file, an existing backup is never overwritten. */
function backupPath(file) {
  const base = `${file}.backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;
  let name = base;
  for (let n = 2; fs.existsSync(name); n++) name = `${base}-${n}`;
  return name;
}

/**
 * @param {object} o
 * @param {string} o.file                 active config.json
 * @param {string} o.bundledConfigPath    default of this app version
 * @param {boolean} o.isPackaged          false: file and default are the same
 * @param {(text: string) => void} o.onBeforeReset  gets the text that is replaced
 * @param {(bundled: string) => void} o.onReset     file is the default again
 */
function createConfigEditor({ file, bundledConfigPath, isPackaged, onBeforeReset, onReset }) {
  // Raw texts, so undo restores the file byte by byte. `after` is the hash the
  // file had once the step was written: only then can it be taken back.
  let steps = []; // { before: string, after: hash }
  let hasBackup = false; // one per editor session is enough

  /** Current file: { text, revision, config, errors }, config null = broken. */
  function read() {
    let text;
    try {
      text = readTextFile(file);
    } catch (err) {
      return { text: null, revision: null, config: null, errors: [`File not readable: ${err.message}`] };
    }
    const revision = configHash(text);
    let config;
    try {
      config = JSON.parse(text);
    } catch (err) {
      return { text, revision, config: null, errors: [`JSON error: ${err.message}`] };
    }
    // the raw file: personal settings are never mixed in here
    const { errors } = validateConfig(config, SCANCODE_KEY_NAMES);
    return { text, revision, config: errors.length ? null : config, errors };
  }

  const canUndo = (revision) => revision !== null && steps.at(-1)?.after === revision;

  function backup(text) {
    const target = backupPath(file);
    writeFileAtomic(target, text);
    hasBackup = true;
    return path.basename(target);
  }

  function addStep(before, after) {
    // Older steps would jump over a change made outside the editor
    if (steps.at(-1)?.after !== configHash(before)) steps = [];
    steps = [...steps, { before, after }].slice(-MAX_UNDO);
  }

  /** Runs fn, a failed file access becomes an error the window can show. */
  function guarded(fn) {
    try {
      return fn();
    } catch (err) {
      return failed(`Could not save: ${err.message}`);
    }
  }

  function editorState() {
    const { revision, config, errors } = read();
    return {
      ok: config !== null,
      path: file,
      revision,
      pages: config ? editorView(config) : [],
      errors,
      canReset: isPackaged,
      canUndo: canUndo(revision),
      isDev: !isPackaged,
    };
  }

  function applyConfigEdits(input) {
    const { revision, ops } = input ?? {};
    const current = read();
    if (revision !== current.revision) return conflict();
    if (!current.config) return failed(...current.errors);
    const result = applyEdits(current.config, ops);
    if (!result.ok) return result;
    // compared without formatting: no change must not reformat the file
    if (JSON.stringify(result.config) === JSON.stringify(current.config)) return { ok: true, revision };
    const created = result.created ? { created: result.created } : {};
    // Checked as it will be read again: JSON turns gaps in lists into null
    const text = stringifyLike(result.config, current.text);
    if (Buffer.byteLength(text) > MAX_TEXT_BYTES) return failed("The config would be too large to be read again.");
    const { errors } = validateConfig(JSON.parse(text), SCANCODE_KEY_NAMES);
    if (errors.length) return failed(...errors);
    return guarded(() => {
      if (!hasBackup) backup(current.text);
      writeFileAtomic(file, text);
      const next = configHash(text);
      addStep(current.text, next);
      return { ok: true, revision: next, ...created };
    });
  }

  function undoConfigEdit(input) {
    const current = read();
    if ((input ?? {}).revision !== current.revision) return conflict();
    if (!canUndo(current.revision)) return failed("There is nothing to undo.");
    return guarded(() => {
      const { before } = steps.at(-1);
      writeFileAtomic(file, before);
      steps = steps.slice(0, -1);
      return { ok: true, revision: configHash(before) };
    });
  }

  function resetConfig(input) {
    if (!isPackaged) return failed("In development config.json is the default itself. Use git to restore it.");
    const current = read();
    if ((input ?? {}).revision !== current.revision) return conflict();
    // locked or far too large: there would be no backup of it
    if (current.text === null && fs.existsSync(file)) return failed(...current.errors);
    return guarded(() => {
      const bundled = readTextFile(bundledConfigPath);
      const name = current.text === null ? null : backup(current.text);
      if (current.text !== null) onBeforeReset(current.text);
      writeFileAtomic(file, bundled);
      onReset(bundled);
      const revision = configHash(bundled);
      if (!current.config) steps = [];
      else if (current.text !== bundled) addStep(current.text, revision);
      return { ok: true, revision, backup: name };
    });
  }

  function endEditSession() {
    steps = [];
    hasBackup = false;
  }

  return { editorState, applyConfigEdits, undoConfigEdit, resetConfig, endEditSession };
}

module.exports = { createConfigEditor };
