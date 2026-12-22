// Fill the writeup's placeholders from the shift's own state file and log, so
// the numbers in the writeup are the numbers the run produced and nothing is
// typed in by hand.
//
//   NIGHTSWEEP_STATE=state/night-shift-v2.json \
//   NIGHTSWEEP_LOG=runs/night-shift-v2.log \
//   node scripts/fill-writeup.mjs
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const STATE = process.env.NIGHTSWEEP_STATE || "state/state.json";
const LOG = process.env.NIGHTSWEEP_LOG || "runs/night-shift.log";
const DOC = process.env.NIGHTSWEEP_WRITEUP || "docs/devpost-writeup.md";

function stamp(line) {
  const m = line.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/);
  return m ? m[1].replace("T", " ") : null;
}

const state = JSON.parse(readFileSync(STATE, "utf8"));
const entries = Object.values(state.triaged || {});
const lines = existsSync(LOG) ? readFileSync(LOG, "utf8").trimEnd().split("\n") : [];

const triagedLines = lines.filter((l) => l.includes(" triaged "));
const runStart = stamp(lines[0] || "") || "unknown";
const runEnd = stamp(lines[lines.length - 1] || "") || "unknown";
const lastTriage = triagedLines.length ? stamp(triagedLines[triagedLines.length - 1]) : "unknown";

const values = {
  SWEEP_COUNT: String(state.sweep ?? 0),
  ISSUES_TRIAGED: String(entries.length),
  DUPLICATES: String(entries.filter((e) => e.duplicate_of !== null && e.duplicate_of !== undefined).length),
  NEEDS_REPRO: String(entries.filter((e) => e.needs_repro === true).length),
  LOW_CONFIDENCE: String(entries.filter((e) => Number(e.confidence) < 0.5).length),
  RUN_START: `${runStart} IST`,
  RUN_END: `${runEnd} IST`,
  LAST_TRIAGE: `${lastTriage} IST`,
  OTHER_HONEST_GAP:
    "The model is qwen2.5:3b on a shared 4-CPU runner, chosen because the shift has to run free and " +
    "unattended. It sorts a queue; it does not replace a maintainer's judgement. And this is the third " +
    "block: the two before it failed, one starved by its own since-cursor and one hung inside a model " +
    "call, and both logs are still in the repository, because a run that hides its own failures is not " +
    "worth trusting."
};

let doc = readFileSync(DOC, "utf8");
for (const [k, v] of Object.entries(values)) {
  doc = doc.split(`{{${k}}}`).join(v);
}
writeFileSync(DOC, doc);
console.log(`writeup filled: ${entries.length} issues, ${state.sweep} sweeps, ${runStart} -> ${runEnd}, last triage ${lastTriage}`);
