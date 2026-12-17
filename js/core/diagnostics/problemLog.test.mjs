import assert from "node:assert/strict";
import test from "node:test";

const data = new Map();
globalThis.localStorage = {
  getItem: (key) => (data.has(key) ? data.get(key) : null),
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: (key) => data.delete(key)
};
const log = await import("./problemLog.js");

test("B209: links and keys never reach the log", () => {
  assert.equal(
    log.cleanDetail("failed https://user:pw@cdn.example/dl/abc?token=s3cret now"),
    "failed cdn.example now"
  );
  assert.equal(log.cleanDetail("key 0123456789abcdef0123456789abcdef!"), "key …!");
  assert.doesNotMatch(log.cleanDetail("magnet:?xt=urn:btih:abcd"), /btih/);
});

test("B209: newest first, repeats are counted, the list is capped", () => {
  data.clear();
  log.setProblemTitle("Duna");
  log.logProblem("A dublagem não carregou", "timeout", 1000);
  log.logProblem("A dublagem não carregou", "timeout", 2000);
  log.logProblem("O vídeo deu erro", "código 4", 3000);
  const list = log.readProblems();
  assert.equal(list.length, 2);
  assert.equal(list[0].what, "O vídeo deu erro");
  assert.equal(list[1].times, 2);
  assert.match(log.formatProblems(list), /Duna · A dublagem não carregou \(2x\) · timeout/);
  for (let i = 0; i < 400; i++) log.logProblem("x" + i, "", 10000 + i);
  assert.equal(log.readProblems().length, 300);
});
