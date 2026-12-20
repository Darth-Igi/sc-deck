// Unit tests: node --test .claude/hooks/git-guard.test.mjs
import { test } from "node:test";
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { findBlocked } from "./git-guard.mjs";

const BLOCKED_BASH = [
  "git push", "git push origin main --force", "git -C ../x push", "git -c a.b=c push", "cd x && git push 2>&1 | tail -1",
  "FOO=1 git push", "git.exe push", "timeout 60 git push", "if true; then git push; fi", "git \\\n  push",
  "git reset --hard", "git reset --hard HEAD~1", "git clean -f", "git clean -fdx", "git clean -d --force",
  "git branch -D x", "git branch --delete --force x", "git branch -d -f x",
  "rm -rf x", "rm -fr x", "rm -r -f x", "rm -Rf x", "rm --recursive --force x", "sudo rm -rf x", "/bin/rm -rf x",
  'bash -c "git push"', 'echo "$(git push)"', "echo $(rm -rf x)", "echo `git push`", "find . -name x -exec rm -rf {} \\;",
  "ls | xargs rm -rf", "(git push)", "cat <<'EOF' > a\ntext\nEOF\ngit push", 'powershell -NoProfile -Command "git push"',
];
const ALLOWED_BASH = [
  "git status", "git commit -m 'block git push'", 'git commit -m "no rm -rf; git push"', "git stash push", "git log --grep push",
  "git commit -m \"$(cat <<'EOF'\ndocs: git push\n\ngit push is blocked\nEOF\n)\"", "git reset HEAD x", "git reset --soft HEAD~1",
  "git clean -n", "git branch -d x", "git branch", "rm x", "rm -f x", "rm -r x", "grep -rf patterns .", "echo git push", "# git push",
  "npm run test:ui",
];
const BLOCKED_PS = [
  "git push", "git status; git push", "git reset --hard", "Remove-Item -Recurse -Force x", "Remove-Item C:\\a\\b -Force -Recurse",
  "rm -r -fo x", "ri x -rec -force", "if ($?) { git push }", "& git push", "Get-ChildItem | Remove-Item -Recurse -Force",
  "Remove-Item `\n -Recurse `\n -Force x",
];
const ALLOWED_PS = [
  "git status", "Remove-Item x", "Remove-Item -Recurse x", "Remove-Item -Force x",
  "git commit -m @'\nfeat: x\n\ngit push is blocked\n'@", "Write-Output 'git push'",
];

for (const [label, list, powershell, blocked] of [
  ["Bash blocked", BLOCKED_BASH, false, true], ["Bash allowed", ALLOWED_BASH, false, false],
  ["PowerShell blocked", BLOCKED_PS, true, true], ["PowerShell allowed", ALLOWED_PS, true, false],
]) {
  test(label, () => {
    const wrong = list.filter((c) => Boolean(findBlocked(c, powershell)) !== blocked);
    assert.deepStrictEqual(wrong, []);
  });
}

test("hook process: exit 2 with a reason when blocked, else 0", () => {
  const run = (tool_name, command) =>
    spawnSync(process.execPath, [fileURLToPath(new URL("./git-guard.mjs", import.meta.url))], {
      input: JSON.stringify({ tool_name, tool_input: { command } }), encoding: "utf8",
    });
  const hit = run("PowerShell", "Remove-Item -Recurse -Force x");
  assert.strictEqual(hit.status, 2);
  assert.match(hit.stderr, /BLOCKED/);
  assert.strictEqual(run("Bash", "git push").status, 2);
  assert.strictEqual(run("Bash", "git status").status, 0);
});
