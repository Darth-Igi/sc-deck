// Pure: license texts of everything that ships with the app, as one text file.

const LINE = "-".repeat(78);
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** @param {{ name: string, version: string, license?: string, text: string | null }[]} packages */
export function licenseList(packages) {
  const unique = new Map(packages.map((p) => [`${p.name}@${p.version}`, p]));
  const sorted = [...unique.values()].sort((a, b) => byText(a.name, b.name) || byText(a.version, b.version));
  const unknown = sorted.filter((p) => !p.license && !p.text).map((p) => `${p.name}@${p.version}`);
  if (unknown.length) throw new Error(`No license found for: ${unknown.join(", ")}`);
  return [
    "SC Deck contains the following third-party software and fonts.",
    "Electron and Chromium: see LICENSE.electron.txt and LICENSES.chromium.html.",
    "",
    ...sorted.flatMap(({ name, version, license, text }) => [
      LINE,
      `${name} ${version}${license ? ` (${license})` : ""}`,
      LINE,
      "",
      text ? text.replace(/\r\n?/g, "\n").trim() : `The package has no license text of its own. License: ${license}`,
      "",
    ]),
  ].join("\n");
}
