#!/usr/bin/env node
// PreToolUse hook for Bash and PowerShell: blocks commands that publish or
// destroy work. Exit code 2 = blocked, stderr goes back to the agent.
//
// This catches accidents, it is not a sandbox: a script file that pushes is
// not seen. Commands are parsed instead of grepped, so that a commit message
// mentioning "git push" passes.
// Tests: node --test .claude/hooks/git-guard.test.mjs

import { pathToFileURL } from "node:url";

// Text that is data, not commands: heredocs and PowerShell here-strings.
function stripHereDocs(text, powershell) {
  return powershell
    ? text.replace(/@(['"])\r?\n[\s\S]*?\r?\n\1@/g, "''")
    : text.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n[ \t]*\2(?=\r?\n|$|\))/g, "$3");
}

// Splits into simple commands (word lists). Command substitutions, also
// inside double quotes, are collected as separate scripts in `nested`.
function parse(text, powershell) {
  const escape = powershell ? "`" : "\\";
  const commands = [];
  const nested = [];
  let words = [];
  let word = null;
  const endWord = () => { if (word !== null) words.push(word); word = null; };
  const endCommand = () => { endWord(); if (words.length) commands.push(words); words = []; };
  // text between "(" at index `open` and its closing ")"
  const group = (open) => {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")" && --depth === 0) return i;
    }
    return text.length;
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === escape) {
      i++;
      if (text[i] === "\r") i++;
      if (text[i] !== "\n") word = (word ?? "") + (text[i] ?? "");
    } else if (c === "'") {
      const end = text.indexOf("'", i + 1);
      word = (word ?? "") + text.slice(i + 1, end < 0 ? undefined : end);
      i = end < 0 ? text.length : end;
    } else if (c === '"') {
      word ??= "";
      for (i++; i < text.length && text[i] !== '"'; i++) {
        if (text[i] === escape) word += text[++i] ?? "";
        else if (text[i] === "$" && text[i + 1] === "(") {
          const end = group(i + 1);
          nested.push(text.slice(i + 2, end));
          i = end;
        } else word += text[i];
      }
    } else if (c === "#" && word === null) {
      while (i + 1 < text.length && text[i + 1] !== "\n") i++;
    } else if (/[;&|\n(){}]/.test(c) || (c === "`" && !powershell)) {
      endCommand();
    } else if (/\s/.test(c)) {
      endWord();
    } else word = (word ?? "") + c;
  }
  endCommand();
  return { commands, nested };
}

const baseName = (w) => w.toLowerCase().replace(/^.*[\\/]/, "").replace(/\.(exe|cmd)$/, "");
const WRAPPERS = new Set(["sudo", "env", "command", "exec", "nohup", "time", "timeout", "xargs", "then", "do", "else", "if", "while", "!"]);
const SHELLS = new Set(["bash", "sh", "zsh", "powershell", "pwsh", "cmd"]);
const REMOVE_ITEM = new Set(["remove-item", "ri", "rm", "del", "erase", "rd", "rmdir"]);
const GIT_OPTIONS_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);

const hasShort = (args, letter) => args.some((a) => new RegExp(`^-[a-zA-Z]*${letter}`).test(a));

function checkGit(args) {
  let i = 0;
  while (args[i]?.startsWith("-")) i += GIT_OPTIONS_WITH_VALUE.has(args[i]) ? 2 : 1;
  const sub = args[i];
  const rest = args.slice(i + 1);
  const force = rest.includes("--force") || hasShort(rest, "f");
  if (sub === "push") return "git push";
  if (sub === "reset" && rest.includes("--hard")) return "git reset --hard";
  if (sub === "clean" && force) return "git clean -f";
  if (sub === "branch" && (hasShort(rest, "D") || (force && (rest.includes("--delete") || hasShort(rest, "d"))))) {
    return "git branch -D";
  }
  return null;
}

function checkCommand(words, powershell) {
  let i = 0;
  // VAR=x, wrappers and their options/durations in front of the command
  while (i < words.length && (/^\w+=/.test(words[i]) || WRAPPERS.has(words[i]) || (i > 0 && /^(-.*|\d+[smh]?)$/.test(words[i])))) i++;
  if (i >= words.length) return null;
  const name = baseName(words[i]);
  const args = words.slice(i + 1);

  if (name === "git") return checkGit(args);
  if (name === "eval" || name === "invoke-expression" || name === "iex") return findBlocked(args.join(" "), powershell);
  if (SHELLS.has(name)) {
    const at = args.findIndex((a) => /^(-\w*c|-command|\/c)$/i.test(a));
    return at < 0 ? null : findBlocked(args.slice(at + 1).join(" "), name === "powershell" || name === "pwsh");
  }
  if (name === "find") {
    const at = args.findIndex((a) => /^-(exec|execdir|ok)$/.test(a));
    return at < 0 ? null : checkCommand(args.slice(at + 1), powershell);
  }
  if (powershell && REMOVE_ITEM.has(name)) {
    const recurse = args.some((a) => /^-r(e(c(u(r(s(e)?)?)?)?)?)?(:|$)/i.test(a));
    const force = args.some((a) => /^-fo(r(c(e)?)?)?(:|$)/i.test(a));
    if (recurse && force) return "Remove-Item -Recurse -Force";
  }
  if (name === "rm") {
    const recurse = args.includes("--recursive") || hasShort(args, "[rR]");
    const force = args.includes("--force") || hasShort(args, "f");
    if (recurse && force) return "rm -rf";
  }
  return null;
}

// Returns the blocked operation in a command line, or null.
export function findBlocked(text, powershell = false) {
  const { commands, nested } = parse(stripHereDocs(text, powershell), powershell);
  for (const words of commands) {
    const hit = checkCommand(words, powershell);
    if (hit) return hit;
  }
  for (const script of nested) {
    const hit = findBlocked(script, powershell);
    if (hit) return hit;
  }
  return null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;
  const { tool_name: tool, tool_input: input } = JSON.parse(raw);
  const hit = findBlocked(String(input?.command ?? ""), tool === "PowerShell");
  if (hit) {
    console.error(
      `BLOCKED by .claude/hooks/git-guard.mjs: "${hit}". Do not work around this. ` +
        "If the step is needed, ask the user to run it themselves (in the prompt: ! <command>)."
    );
    process.exit(2);
  }
}
