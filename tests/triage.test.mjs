import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCrew, reproSignals } from "../src/crew.mjs";
import { functionModel } from "@future-agi/omega-core/testing";

const ISSUE = { number: 7, title: "CLI crashes on empty config", body: "Steps: 1. empty config 2. run init. Expected a clear error, actual a stack trace. Version 0.1.0", author: "x", labels: [], comments: 0, url: "u" };
const CTX = { repo: "o/r", labels: ["bug", "docs", "needs-triage", "duplicate"], findSimilar: () => [{ number: 3, title: "same crash", shared: 4 }] };

const reply = (text) =>
  functionModel({
    id: "fn",
    respond: (req, ctx) =>
      ctx.call === 1
        ? { content: "", toolCalls: [{ id: "t", name: "repo_labels", arguments: {} }] }
        : { content: text }
  });

const GOOD = JSON.stringify({ labels: ["bug"], severity: "high", area: "cli", duplicate_of: null, needs_repro: false, reply_draft: "Thanks, reproduced.", confidence: 0.8, reason: "stack trace present" });

test("repro signals read a good report", () => {
  const s = reproSignals(ISSUE.body);
  assert.equal(s.steps, true);
  assert.equal(s.version, true);
  assert.equal(s.expected_actual, true);
});

test("repro signals notice a thin report", () => {
  const s = reproSignals("it does not work");
  assert.equal(s.steps, false);
  assert.equal(s.version, false);
});

test("valid JSON is parsed", async () => {
  const crew = buildCrew({ modelSpec: "unused", provider: reply(GOOD) });
  const out = await crew.triage(ISSUE, CTX);
  assert.equal(out.parsed, true);
  assert.deepEqual(out.verdict.labels, ["bug"]);
  assert.equal(out.verdict.severity, "high");
  assert.equal(out.verdict.confidence, 0.8);
});

test("a label the repository does not have is dropped and reported", async () => {
  const bad = GOOD.replace('"labels":["bug"]', '"labels":["bug","invented-label"]');
  const crew = buildCrew({ modelSpec: "unused", provider: reply(bad) });
  const out = await crew.triage(ISSUE, CTX);
  assert.deepEqual(out.verdict.labels, ["bug"]);
  assert.deepEqual(out.droppedLabels, ["invented-label"]);
});

test("JSON wrapped in prose is still parsed", async () => {
  const crew = buildCrew({ modelSpec: "unused", provider: reply("Here is the verdict:\n" + GOOD + "\nThanks.") });
  const out = await crew.triage(ISSUE, CTX);
  assert.equal(out.parsed, true);
  assert.deepEqual(out.verdict.labels, ["bug"]);
});

test("invalid JSON falls back to needs-triage with zero confidence", async () => {
  const crew = buildCrew({ modelSpec: "unused", provider: reply("I think it is a bug, probably high severity.") });
  const out = await crew.triage(ISSUE, CTX);
  assert.equal(out.parsed, false);
  assert.deepEqual(out.verdict.labels, ["needs-triage"]);
  assert.equal(out.verdict.confidence, 0);
});

test("an out-of-range severity is normalised, not trusted", async () => {
  const odd = GOOD.replace('"severity":"high"', '"severity":"catastrophic"');
  const crew = buildCrew({ modelSpec: "unused", provider: reply(odd) });
  const out = await crew.triage(ISSUE, CTX);
  assert.equal(out.verdict.severity, "medium");
});
