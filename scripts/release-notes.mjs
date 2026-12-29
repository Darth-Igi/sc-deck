#!/usr/bin/env node
// Text of the GitHub release for a tag, used by .github/workflows/release.yml.
//
//   node scripts/release-notes.mjs --check <tag>    only checks tag, version and changelog
//   node scripts/release-notes.mjs <tag> <folder>   prints the text, with the checksums of all .exe files
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { changelogEntry, releaseNotes, tagProblem } from "./releaseInfo.mjs";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf-8");
const args = process.argv.slice(2);
const isCheck = args[0] === "--check";
const [tag, folder] = isCheck ? args.slice(1) : args;

const { version } = JSON.parse(read("package.json"));
const changes = changelogEntry(read("CHANGELOG.md"), version);
const problem = tagProblem(tag, version) ?? (changes ? null : `CHANGELOG.md has no entry for ${version}.`);
if (problem) {
  console.error(problem);
  process.exit(1);
}
if (!isCheck) {
  const names = fs.readdirSync(folder).filter((name) => name.endsWith(".exe")).sort();
  if (!names.length) throw new Error(`No .exe in ${folder}`);
  const files = names.map((name) => ({
    name,
    sha256: createHash("sha256").update(fs.readFileSync(path.join(folder, name))).digest("hex"),
  }));
  console.log(releaseNotes({ changes, files }));
}
