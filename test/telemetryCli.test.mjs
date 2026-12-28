// Passphrase prompt of the telemetry scripts (scripts/telemetry-cli.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { readPassphrase } from "../scripts/telemetry-cli.mjs";

const PASS = "abcdefgh12345678";

function fakeTty() {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => input;
  const output = new PassThrough();
  output.resume();
  return { input, output };
}

test("the passphrase from the environment wins, no prompt", async () => {
  const io = fakeTty();
  assert.equal(await readPassphrase({ env: { SC_TELEMETRY_PASSPHRASE: ` ${PASS} ` }, ...io }), PASS);
});

test("the typed passphrase is returned", async () => {
  const io = fakeTty();
  const answer = readPassphrase({ env: {}, ...io });
  io.input.write(`${PASS}\r`);
  assert.equal(await answer, PASS);
});

test("an empty answer means no passphrase", async () => {
  const io = fakeTty();
  const answer = readPassphrase({ env: {}, ...io });
  io.input.write("\r");
  assert.equal(await answer, null);
});

test("the end of the input aborts instead of leaving the await open", async (t) => {
  const exit = t.mock.method(process, "exit", () => {
    throw new Error("exit");
  });
  t.mock.method(console, "error", () => {});
  const io = fakeTty();
  const answer = readPassphrase({ env: {}, ...io });
  io.input.end();
  await assert.rejects(answer, /exit/);
  assert.deepEqual(exit.mock.calls[0].arguments, [1]);
});

test("Ctrl+C aborts as well", async (t) => {
  const exit = t.mock.method(process, "exit", () => {
    throw new Error("exit");
  });
  t.mock.method(console, "error", () => {});
  const io = fakeTty();
  const answer = readPassphrase({ env: {}, ...io });
  io.input.write("\x03");
  await assert.rejects(answer, /exit/);
  assert.deepEqual(exit.mock.calls[0].arguments, [1]);
});
