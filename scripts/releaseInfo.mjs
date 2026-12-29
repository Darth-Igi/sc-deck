// Pure helpers of the release workflow (.github/workflows/release.yml).

/** Why this tag does not belong to the version in package.json, null if it does. */
export function tagProblem(tag, version) {
  const wanted = `v${version}`;
  return tag === wanted ? null : `Tag "${tag ?? ""}" does not match the version in package.json, expected "${wanted}".`;
}

/** What CHANGELOG.md says about a version, null if there is no entry. */
export function changelogEntry(markdown, version) {
  for (const line of markdown.split(/\r?\n/)) {
    const [, name, , ...rest] = line.split("|");
    if (name?.trim() !== version) continue;
    return rest.slice(0, -1).join("|").trim() || null;
  }
  return null;
}

/** Text of the release page. files: [{ name, sha256 }] */
export const releaseNotes = ({ changes, files }) => `## Download

- **portable**: runs without installation
- **setup**: installer with shortcuts and uninstaller

The app is not signed, so Windows SmartScreen warns at the first start: choose "More info", then "Run anyway".
How to connect it to the game: see the README.

## Changes (German)

${changes}

## Checksums (SHA-256)

| File | SHA-256 |
| --- | --- |
${files.map(({ name, sha256 }) => `| ${name} | \`${sha256}\` |`).join("\n")}
`;
