# Tirion build pass

The event requires Tirion to be the main tool the project is built with, and the demo video has to show Tirion building it. So this is the build pass to run once a model key exists. It is written so Tirion writes the code and I only review it.

## 0. Install and point it at a model

```bash
curl -fsSL https://raw.githubusercontent.com/tirioncode/tirion/main/install.sh | sh
```

Tirion uses your own provider: set the key for whichever free tier we have (Groq, OpenRouter or Google AI Studio), or point it at a local model with Ollama if it runs on your machine. Record the install and the first session, because the demo needs it.

## 1. Start clean

```bash
mkdir nightsweep && cd nightsweep && git init
tirion
```

Do not paste the existing code in. Use it as the design reference only: the crew, the tools, the JSON contract and the acceptance checks below are the spec. The point is that the code in the repository is Tirion's output, reviewed and corrected by us, not mine.

## 2. The starter prompt (from the event page, adapted)

Paste this first:

> Create a new Node.js 22 project for an Omega agent team. Install `@future-agi/omega-core`. Build an issue-triage crew that reads open issues from a public GitHub repository, triages each one with an agent, and writes a morning report. Save state to disk so a restarted process picks up from its last saved step, and write a timestamped log of every step to a `runs/` folder. Add a README with setup steps and a `.env.example` file. Plan first, then build, and keep the code small enough to read in one sitting.

## 3. Then, in this order, one prompt at a time

1. **Config and log.** Read `NIGHTSWEEP_REPO`, `NIGHTSWEEP_MODEL`, `GEMINI_API_KEY`, `GITHUB_TOKEN`, `SHIFT_SECONDS`, `SWEEP_SECONDS`, `CHUNK_SECONDS`, `MAX_PER_SWEEP` from the environment. Write `src/lib/log.mjs` that appends `<ISO timestamp with +05:30 offset> <event> key=value ...` to `runs/night-shift.log` and to stdout.
2. **State.** `src/lib/state.mjs`: one JSON file at `state/state.json`, atomic write (temp file then rename), holding `startedAt`, `sweep`, `cursorUpdatedAt`, `triaged` keyed by issue number, `completedSteps`, `status`. Loading a missing or corrupt file must not crash the shift.
3. **GitHub reader.** `src/lib/github.mjs`: `listOpenIssues(repo, {since, token})` and `repoLabels(repo, {token})`, read-only, pull requests excluded, `x-ratelimit-remaining` surfaced in the error. No write calls anywhere.
4. **The crew.** `src/crew.mjs`: one agent with three tools, `similar_issues`, `repro_signals`, `repo_labels`. The agent must return one JSON object with `labels`, `severity`, `area`, `duplicate_of`, `needs_repro`, `reply_draft`, `confidence`, `reason`. Parse leniently (JSON may arrive inside prose), validate strictly, drop any label the repository does not have, normalise an unknown severity to `medium`, and fall back to `needs-triage` with confidence 0 when the reply is not JSON. It must never invent a fact about the codebase.
5. **The shift.** `src/shift.mjs`: on start, load state, log `shift started` or `shift resumed from_step=N`, build the duplicate index and label list, then sweep every `SWEEP_SECONDS` for issues updated since the cursor, triage at most `MAX_PER_SWEEP` untriaged issues per sweep, save state after every single issue, and stop at the earlier of `SHIFT_SECONDS` and `CHUNK_SECONDS`. Handle SIGINT and SIGTERM by saving state and exiting 143.
6. **The report.** `src/report.mjs`: `reports/morning-report.md`, `proposals/labels.json`, `replies/<number>.md`. The report says what happened, what needs a human, and the exact `gh issue edit` command to apply each proposal.
7. **Tests.** `tests/triage.test.mjs` with `node:test`, driving the crew through Omega's `functionModel` so no key and no network are needed: valid JSON parses, JSON inside prose parses, invalid JSON falls back, an invented label is dropped, an out-of-range severity is normalised.

## 4. Acceptance checks, after each prompt

```bash
npm test
NIGHTSWEEP_DRY_RUN=1 SHIFT_SECONDS=20 SWEEP_SECONDS=5 node src/shift.mjs
NIGHTSWEEP_DRY_RUN=1 NIGHTSWEEP_FETCH=1 NIGHTSWEEP_REPO=<public repo> SHIFT_SECONDS=12 SWEEP_SECONDS=4 node src/shift.mjs
```

The last one is the honest dry run: real issues from a real repository, a stub model. It must produce a log, a state file and a report.

## 5. What the demo video needs from this pass

- Tirion in an empty folder, the starter prompt, the files appearing.
- `/diff` on one of the real changes.
- The SonarQube Cloud project imported and the gate passing on main.
- Then the real run, the pull-the-plug test, and the morning report.

## 6. What to keep

Tirion's session transcript and the git history. The rule against recycled projects is enforced by history, so the commits have to line up with the event window.
