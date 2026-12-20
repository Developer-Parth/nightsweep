import { writeFileSync, mkdirSync, existsSync } from "node:fs";
import { loadState } from "./lib/state.mjs";
import { istStamp } from "./lib/log.mjs";

function table(rows) {
  const head = "| # | Issue | Severity | Labels | Dup of | Needs repro | Confidence |\n|---|-------|----------|--------|--------|-------------|------------|";
  const body = rows
    .map((r) => `| ${r.number} | [${r.title.replace(/\|/g, "/")}](${r.url}) | ${r.severity} | ${r.labels.join(", ") || "-"} | ${r.duplicate_of ?? "-"} | ${r.needs_repro ? "yes" : "no"} | ${Math.round(r.confidence * 100)}% |`)
    .join("\n");
  return `${head}\n${body}`;
}

export function writeMorningReport(state, { repo }) {
  const rows = Object.values(state.triaged).sort((a, b) => a.number - b.number);
  const bySeverity = rows.reduce((acc, r) => ((acc[r.severity] = (acc[r.severity] || 0) + 1), acc), {});
  const dupes = rows.filter((r) => r.duplicate_of);
  const needRepro = rows.filter((r) => r.needs_repro);
  const lowConf = rows.filter((r) => r.confidence < 0.5);

  const started = state.startedAt ? istStamp(new Date(state.startedAt)) : "unknown";
  const ended = istStamp(new Date());

  const md = `# Morning report

Repository: ${repo}
Shift: ${started} to ${ended}
Status: ${state.status}
Issues triaged: ${rows.length} across ${state.sweep} sweeps, ${state.completedSteps} recorded steps

## What happened while you were asleep

- ${rows.length} issues triaged
- ${dupes.length} flagged as possible duplicates
- ${needRepro.length} need more information from the reporter
- ${lowConf.length} triaged with low confidence and worth a human look
- Severity split: ${Object.entries(bySeverity).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}

## What needs you

${dupes.length ? `- Duplicates to confirm: ${dupes.map((d) => `#${d.number} of #${d.duplicate_of}`).join(", ")}` : "- No duplicate candidates"}
${lowConf.length ? `- Low confidence, check by hand: ${lowConf.map((r) => `#${r.number}`).join(", ")}` : "- Nothing below 50% confidence"}
- Label proposals are in \`proposals/labels.json\`, drafted replies in \`replies/\`

## Every issue

${rows.length ? table(rows) : "_No issues were triaged in this shift._"}

## How to apply this

The shift never writes to the repository. To apply a proposal:

\`\`\`bash
gh issue edit <number> --add-label "bug,area:cli"
\`\`\`

Drafted replies are plain text in \`replies/<number>.md\`.
`;

  mkdirSync("reports", { recursive: true });
  mkdirSync("proposals", { recursive: true });
  mkdirSync("replies", { recursive: true });
  writeFileSync("reports/morning-report.md", md);

  const proposals = rows.map((r) => ({ number: r.number, title: r.title, add_labels: r.labels, severity: r.severity, area: r.area, duplicate_of: r.duplicate_of, needs_repro: r.needs_repro, confidence: r.confidence }));
  writeFileSync("proposals/labels.json", JSON.stringify(proposals, null, 2));

  for (const r of rows) {
    if (r.reply_draft) writeFileSync(`replies/${r.number}.md`, r.reply_draft.trim() + "\n");
  }
  return "reports/morning-report.md";
}

// Allow `npm run report` to rebuild the report from the last state.
if (process.argv[1] && process.argv[1].endsWith("report.mjs")) {
  const state = loadState();
  const out = writeMorningReport(state, { repo: state.repo || "unknown" });
  console.log(`wrote ${out}`);
}
