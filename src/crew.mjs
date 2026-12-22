import { runAgent, tool } from "@future-agi/omega-core";
import { functionModel } from "@future-agi/omega-core/testing";

const SEVERITIES = new Set(["low", "medium", "high", "critical"]);

// One stalled model call must not freeze the whole shift. In the second block a
// single triage never returned, the shift sat inside it for over an hour, and
// the job was killed by its own timeout with the work uncommitted. A call that
// runs longer than this is treated as a failed triage and the sweep moves on.
const TRIAGE_TIMEOUT_MS = Number(process.env.NIGHTSWEEP_TRIAGE_TIMEOUT_MS || 180000);

function withTimeout(promise, ms, label) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timeout after ${ms}ms: ${label}`)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

const INSTRUCTIONS = `You triage GitHub issues for a maintainer who is asleep.

You get one issue: number, title, body, author, current labels, comment count.

Use your tools before deciding:
- similar_issues: pass 3-8 distinctive words from the title/body to find open issues that may be duplicates.
- repro_signals: pass the body to see whether it contains steps to reproduce, version, expected and actual behaviour.
- repo_labels: the only labels that exist in this repository.

Reply with ONE JSON object and nothing else, in this shape:
{
  "labels": ["<existing label>", "..."],
  "severity": "low" | "medium" | "high" | "critical",
  "area": "<one short lowercase area such as cli, api, docs, build>",
  "duplicate_of": <issue number or null>,
  "needs_repro": true | false,
  "reply_draft": "<2-4 sentences to the reporter, plain text, no greeting boilerplate>",
  "confidence": <0..1>,
  "reason": "<one sentence on why you chose these labels>"
}

Rules:
- Only use labels returned by repo_labels. Never invent a label.
- duplicate_of only when the other issue is clearly the same problem; say null when unsure.
- needs_repro is true when the body lacks the steps, version or expected/actual detail needed to act.
- reply_draft must not promise a fix or a timeline.
- If the issue is unreadable or empty, still return the object with labels ["needs-triage"], confidence 0.2 and a reply_draft asking for the missing detail.
- Never invent facts about the codebase that are not in the issue or the tool results.`;

function parseVerdict(text) {
  if (typeof text !== "string") return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const raw = JSON.parse(text.slice(start, end + 1));
    const labels = Array.isArray(raw.labels) ? raw.labels.filter((l) => typeof l === "string") : [];
    const severity = SEVERITIES.has(raw.severity) ? raw.severity : "medium";
    return {
      labels,
      severity,
      area: typeof raw.area === "string" ? raw.area.slice(0, 24).toLowerCase() : "unknown",
      duplicate_of: Number.isInteger(raw.duplicate_of) ? raw.duplicate_of : null,
      needs_repro: Boolean(raw.needs_repro),
      reply_draft: typeof raw.reply_draft === "string" ? raw.reply_draft : "",
      confidence: typeof raw.confidence === "number" ? Math.max(0, Math.min(1, raw.confidence)) : 0,
      reason: typeof raw.reason === "string" ? raw.reason : ""
    };
  } catch {
    return null;
  }
}

// A deterministic stand-in used only when NIGHTSWEEP_DRY_RUN=1, so the loop,
// the checkpointing and the report can be exercised with no key and no network.
function dryModel() {
  return functionModel({
    id: "dry",
    respond: (req, ctx) => {
      if (ctx.call === 1) {
        return { content: "", toolCalls: [{ id: "t1", name: "repro_signals", arguments: { body: "" } }] };
      }
      return {
        content: JSON.stringify({
          labels: ["needs-triage"],
          severity: "medium",
          area: "unknown",
          duplicate_of: null,
          needs_repro: true,
          reply_draft: "Thanks for the report. Could you add the steps you took, the version you are on, and what you expected to see?",
          confidence: 0.3,
          reason: "dry run"
        })
      };
    }
  });
}

export function buildCrew({ modelSpec, dryRun = false, provider: injected = null }) {
  const provider = injected || (dryRun ? dryModel() : null);
  const model = provider ? provider.id : modelSpec;
  const providers = provider ? [provider] : undefined;

  return {
    async triage(issue, ctx) {
      const similar = tool({
        name: "similar_issues",
        description: "Find open issues that may describe the same problem. Pass distinctive words from the title or body.",
        inputSchema: { query: "string" },
        execute: ({ query }) => ctx.findSimilar(query)
      });

      const repro = tool({
        name: "repro_signals",
        description: "Check an issue body for steps to reproduce, version, and expected/actual behaviour.",
        inputSchema: { body: "string" },
        execute: ({ body }) => reproSignals(body)
      });

      const labels = tool({
        name: "repo_labels",
        description: "List the labels that exist in this repository.",
        inputSchema: {},
        execute: () => ctx.labels
      });

      const input = [
        `Repo: ${ctx.repo}`,
        `Labels that exist in this repo (use only these): ${(ctx.labels || []).join(", ")}`,
        `Issue #${issue.number}`,
        `Title: ${issue.title}`,
        `Author: ${issue.author}`,
        `Current labels: ${issue.labels.join(", ") || "none"}`,
        `Comments: ${issue.comments}`,
        `Body:`,
        (issue.body || "(empty)").slice(0, 6000)
      ].join("\n");

      const res = await withTimeout(
        runAgent(
          {
            name: "Issue triager",
            instructions: INSTRUCTIONS,
            model,
            tools: [similar, repro, labels]
          },
          input,
          providers ? { providers } : undefined
        ),
        TRIAGE_TIMEOUT_MS,
        `triage #${issue.number}`
      );

      const verdict = parseVerdict(res.content);
      // A label the repository does not have would fail the gh command in the
      // morning, so unknown labels are dropped here and reported in the log.
      let droppedLabels = [];
      if (verdict) {
        const allowed = new Set(ctx.labels || []);
        droppedLabels = verdict.labels.filter((l) => !allowed.has(l));
        verdict.labels = verdict.labels.filter((l) => allowed.has(l));
      }
      return {
        droppedLabels,
        verdict: verdict || {
          labels: ["needs-triage"],
          severity: "medium",
          area: "unknown",
          duplicate_of: null,
          needs_repro: true,
          reply_draft: "",
          confidence: 0,
          reason: "model reply was not valid JSON"
        },
        parsed: Boolean(verdict),
        raw: typeof res.content === "string" ? res.content.slice(0, 2000) : "",
        toolCalls: (res.toolResults || []).map((t) => t.name)
      };
    }
  };
}

export function reproSignals(body) {
  const text = (body || "").toLowerCase();
  const has = (re) => re.test(text);
  return {
    length: text.length,
    steps: has(/step(s)? to reproduce|reproduc(e|tion) steps|how to reproduce|1\.\s/),
    version: has(/version|v\d+\.\d+|node \d|python 3|os:|browser:/),
    expected_actual: has(/expected|actual|instead of|but it/),
    stack_trace: has(/error|traceback|exception|stack/),
    logs: has(/```|log:|output:/)
  };
}
