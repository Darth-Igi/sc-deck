// Security audit of everything that ships: fails on known vulnerabilities of
// severity high or critical in runtime dependencies or Electron.
//
//   node scripts/audit.mjs
//
// Electron is a dev dependency (electron-builder packs it), so a plain
// `npm audit --omit=dev` would miss it. Other dev packages are not checked.
import { execSync } from "node:child_process";

function audit(args) {
  let out;
  try {
    out = execSync(`npm audit --json ${args}`, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  } catch (err) {
    out = err.stdout; // npm exits with 1 when it finds something
  }
  const report = JSON.parse(out);
  if (!report.vulnerabilities) throw new Error(`npm audit failed: ${report.message ?? "no report"}`);
  return report.vulnerabilities;
}

const serious = (v) => v && ["high", "critical"].includes(v.severity);
const found = Object.values(audit("--omit=dev")).filter(serious);
const { electron } = audit("");
if (serious(electron)) found.push(electron);

for (const v of found) console.error(`${v.name} ${v.range}: ${v.severity}`);
console.log(found.length ? `${found.length} package(s) affected` : "Runtime dependencies and Electron: no high or critical findings");
process.exitCode = found.length ? 1 : 0;
