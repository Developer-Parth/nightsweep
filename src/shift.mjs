import { loadState, saveState } from "./lib/state.mjs";
import { log, istStamp } from "./lib/log.mjs";
import { listOpenIssues, repoLabels } from "./lib/github.mjs";
import { buildCrew } from "./crew.mjs";
import { writeMorningReport } from "./report.mjs";

const REPO = process.env.NIGHTSWEEP_REPO || "";
const SHIFT_SECONDS = Number(process.env.SHIFT_SECONDS || 6 * 3600);
const SWEEP_SECONDS = Number(process.env.SWEEP_SECONDS || 600);
const MAX_PER_SWEEP = Number(process.env.MAX_PER_SWEEP || 20);
// How deep to page into the open-issue list. 100 issues per page, so 25 pages
// is ~2500 open issues: enough supply that a six-hour shift never runs dry.
const MAX_PAGES = Number(process.env.MAX_PAGES || 25);
const MODEL = process.env.NIGHTSWEEP_MODEL || "gemini:gemini-2.5-flash";
const TOKEN = process.env.GITHUB_TOKEN || "";
const DRY = process.env.NIGHTSWEEP_DRY_RUN === "1";
const FETCH_LIVE = process.env.NIGHTSWEEP_FETCH === "1";
// A chunk is a bounded slice of one long shift. GitHub-hosted runners cap a job
// at 6 hours, so a shift longer than that is run as consecutive chunks that
// resume from the same state file.
const CHUNK_SECONDS = Number(process.env.CHUNK_SECONDS || 0);

const FIXTURE = [
  { number: 901, title: "CLI crashes on empty config", body: "Running `nightsweep init` with an empty config file throws a TypeError. Steps to reproduce: 1. create config.json with {}. 2. run init. Expected: a clear error. Actual: stack trace. Version 0.1.0.", author: "dry-user", labels: [], comments: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), url: "https://example.invalid/901" },
  { number: 902, title: "Docs: quickstart misses the token step", body: "The quickstart never says where to put the API key.", author: "dry-user", labels: [], comments: 1, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), url: "https://example.invalid/902" },
  { number: 903, title: "CLI crashes when config is empty", body: "Same as the other one, init blows up on an empty config.", author: "dry-user", labels: [], comments: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), url: "https://example.invalid/903" }
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function tokenise(text) {
  return (text || "").toLowerCase().match(/[a-z0-9]{3,}/g) || [];
}

function findSimilar(issue, issues) {
  const mine = new Set(tokenise(`${issue.title} ${issue.body}`));
  return issues
    .filter((o) => o.number !== issue.number)
    .map((o) => {
      const other = new Set(tokenise(`${o.title} ${o.body}`));
      let shared = 0;
      for (const t of mine) if (other.has(t)) shared++;
      return { number: o.number, title: o.title, shared };
    })
    .filter((o) => o.shared >= 3)
    .sort((a, b) => b.shared - a.shared)
    .slice(0, 5);
}

async function main() {
  if (!DRY && !REPO) throw new Error("NIGHTSWEEP_REPO is required (owner/name)");

  let state = loadState();
  const resumed = Boolean(state.startedAt) && state.completedSteps > 0;
  if (!state.startedAt) {
    state.startedAt = new Date().toISOString();
    state.status = "running";
    state.repo = REPO;
    saveState(state);
    log("shift started", { repo: REPO || "fixture", model: DRY ? "dry" : MODEL, shift_hours: (SHIFT_SECONDS / 3600).toFixed(2), sweep_minutes: (SWEEP_SECONDS / 60).toFixed(2) });
  } else {
    state.status = "running";
    saveState(state);
    log("shift resumed", { from_step: state.completedSteps, sweep: state.sweep, triaged_so_far: Object.keys(state.triaged).length });
  }

  let labels = ["bug", "docs", "enhancement", "question", "needs-triage", "duplicate", "good first issue"];
  let index = DRY && !FETCH_LIVE ? FIXTURE : [];
  if (!DRY || FETCH_LIVE) {
    try {
      labels = await repoLabels(REPO, { token: TOKEN });
      index = await listOpenIssues(REPO, { token: TOKEN, maxPages: MAX_PAGES });
      log("index loaded", { open_issues: index.length, labels: labels.length, untriaged: index.filter((i) => !state.triaged[i.number]).length });
    } catch (err) {
      log("index failed", { error: String(err.message).slice(0, 120) });
    }
  }

  const crew = buildCrew({ modelSpec: MODEL, dryRun: DRY });
  const shiftDeadline = Date.parse(state.startedAt) + SHIFT_SECONDS * 1000;
  const chunkDeadline = CHUNK_SECONDS ? Date.now() + CHUNK_SECONDS * 1000 : shiftDeadline;
  const deadline = Math.min(shiftDeadline, chunkDeadline);

  const stop = (sig) => {
    state.status = `interrupted:${sig}`;
    saveState(state);
    log("shift interrupted", { signal: sig, step: state.completedSteps });
    process.exit(143);
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));

  while (Date.now() < deadline) {
    state.sweep += 1;
    saveState(state);
    // Work the queue in memory instead of re-listing with a `since` cursor.
    // A cursor that moves to the newest updated_at starves the backlog: after
    // the first sweep it only ever returns issues updated since the last one.
    // The queue is refreshed only when it runs low, so the log keeps moving
    // even when the freshest issues are all done.
    let issues = DRY && !FETCH_LIVE ? FIXTURE : [];
    if (!DRY || FETCH_LIVE) {
      try {
        const untriaged = index.filter((i) => !state.triaged[i.number]);
        if (untriaged.length < 50) {
          index = await listOpenIssues(REPO, { token: TOKEN, maxPages: MAX_PAGES });
          log("queue refreshed", {
            sweep: state.sweep,
            open_issues: index.length,
            untriaged: index.filter((i) => !state.triaged[i.number]).length
          });
        }
        issues = index.filter((i) => !state.triaged[i.number]);
      } catch (err) {
        log("sweep fetch failed", { sweep: state.sweep, error: String(err.message).slice(0, 120) });
        issues = [];
      }
    }
    log("sweep start", { sweep: state.sweep, candidates: issues.length });

    let done = 0;
    for (const issue of issues) {
      if (done >= MAX_PER_SWEEP) break;
      // Stop inside the sweep too, so a chunk ends near its deadline instead of
      // running until the current sweep happens to finish.
      if (Date.now() >= deadline) break;
      if (state.triaged[issue.number]) continue;
      const started = Date.now();
      let result;
      try {
        result = await crew.triage(issue, {
          repo: REPO || "fixture",
          labels,
          findSimilar: (q) => {
            const words = new Set(tokenise(q));
            return index
              .filter((o) => o.number !== issue.number)
              .map((o) => {
                const other = new Set(tokenise(`${o.title} ${o.body}`));
                let shared = 0;
                for (const w of words) if (other.has(w)) shared++;
                return { number: o.number, title: o.title, shared };
              })
              .filter((o) => o.shared >= 2)
              .sort((a, b) => b.shared - a.shared)
              .slice(0, 5);
          }
        });
      } catch (err) {
        log("triage failed", { number: issue.number, error: String(err.message).slice(0, 140) });
        continue;
      }
      const v = result.verdict;
      if (result.droppedLabels && result.droppedLabels.length) {
        log("dropped unknown labels", { number: issue.number, labels: result.droppedLabels.join(",") });
      }
      state.triaged[issue.number] = {
        number: issue.number,
        title: issue.title,
        url: issue.url,
        author: issue.author,
        ...v,
        parsed: result.parsed,
        tools: result.toolCalls,
        at: new Date().toISOString(),
        ms: Date.now() - started
      };
      state.completedSteps += 1;
      saveState(state);
      done += 1;
      log("triaged", {
        sweep: state.sweep,
        step: state.completedSteps,
        number: issue.number,
        severity: v.severity,
        labels: v.labels.join(",") || "none",
        dup: v.duplicate_of ?? "null",
        needs_repro: v.needs_repro,
        conf: v.confidence,
        tools: result.toolCalls.join(",") || "none",
        ms: Date.now() - started
      });
      if (!result.parsed) log("verdict unparsed", { number: issue.number });
    }

    const newest = issues.reduce((acc, i) => (i.updatedAt > acc ? i.updatedAt : acc), state.cursorUpdatedAt || "");
    if (newest) state.cursorUpdatedAt = newest;
    saveState(state);
    log("sweep done", { sweep: state.sweep, triaged_this_sweep: done, total_steps: state.completedSteps });

    const remaining = deadline - Date.now();
    if (remaining <= SWEEP_SECONDS * 1000) break;
    await sleep(SWEEP_SECONDS * 1000);
  }

  // The loop also stops when the next sweep would not fit inside the shift, so
  // that counts as the shift ending too.
  const finished = Date.now() >= shiftDeadline || shiftDeadline - Date.now() < SWEEP_SECONDS * 1000;
  state.status = finished ? "completed" : "chunk-complete";
  saveState(state);
  if (finished) {
    const reportPath = writeMorningReport(state, { repo: REPO || "fixture" });
    log("shift complete", { steps: state.completedSteps, issues: Object.keys(state.triaged).length, report: reportPath });
  } else {
    log("chunk complete", { steps: state.completedSteps, issues: Object.keys(state.triaged).length, next: "resume in the next chunk" });
  }
}

main().catch((err) => {
  log("shift crashed", { error: String(err.message).slice(0, 200) });
  process.exit(1);
});
