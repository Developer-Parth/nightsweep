# Nightsweep

An overnight issue-triage crew. You go to sleep, it triages every new GitHub issue on a repository, and you wake up to a morning report: labels proposed, duplicates found, issues that need more information, and a drafted reply for each.

Built on [Omega](https://github.com/future-agi/omega), Future AGI's agent framework. The Tirion build pass is recorded in `docs/build-log.md`.

## Why this is not a wrapper

The hard part of an unattended shift is not calling a model. It is trusting what happened while nobody was watching:

- **It survives a crash.** State is checkpointed to disk after every single issue, with an atomic write. Kill the process mid-shift and restart it: it picks up at the first untriaged issue and never redoes finished work.
- **It shows its work.** Every step is appended to `runs/night-shift.log` with an IST timestamp, the issue number, the tools the agent called, the verdict and how long it took.
- **It does not guess.** The agent must call `repo_labels` and may only use labels that exist in the repository. A reply that is not valid JSON is recorded as `needs-triage` with confidence 0 instead of being silently accepted.
- **It does not act behind your back.** The shift never writes to the repository. It produces `proposals/labels.json` and `replies/<number>.md`; a human applies them in the morning with one `gh` command per issue.

## The crew

One agent per issue, with three tools:

| Tool | What it gives the agent |
|------|-------------------------|
| `similar_issues` | Open issues that share distinctive words, so duplicates can be named by number |
| `repro_signals` | Whether the body has steps to reproduce, a version, expected/actual, a stack trace |
| `repo_labels` | The only labels that exist in this repository |

It returns one JSON object: `labels`, `severity`, `area`, `duplicate_of`, `needs_repro`, `reply_draft`, `confidence`, `reason`.

## Run it

```bash
npm install
cp .env.example .env      # set NIGHTSWEEP_REPO
set -a; . ./.env; set +a
node src/shift.mjs
```

The shift needs a model. The nightly run in this repository serves one on the
machine itself with Ollama, so nothing is paid and no key is involved:

```bash
ollama serve &
ollama pull qwen2.5:3b
NIGHTSWEEP_MODEL=ollama:qwen2.5:3b node src/shift.mjs
```

That is a 3B model on four shared CPU cores. It triages roughly 23 seconds per
issue, and the verdicts are good enough to sort a queue, not to replace a
maintainer's judgement. This is built for a small model on a cheap box.

No key, no network, just to watch the loop, the checkpointing and the report:

```bash
NIGHTSWEEP_DRY_RUN=1 SHIFT_SECONDS=20 SWEEP_SECONDS=5 node src/shift.mjs
```

## What a shift does, hour by hour

1. Loads the open issue list once (`MAX_PAGES` pages of 100) and the repository's label list.
2. Keeps that queue in memory and triages every untriaged issue in it, in order, `MAX_PER_SWEEP` per sweep.
3. Refreshes the list only when fewer than 50 untriaged issues remain, so a long shift never runs dry and never re-walks work it has done.
4. Logs a sweep line every `SWEEP_SECONDS` (default 10 minutes, 5 in the nightly workflow) even when a sweep finds nothing new, so the log shows the shift was alive the whole time.
5. Stops at `SHIFT_SECONDS` (default 6 hours), writes `reports/morning-report.md`, and exits.

## The pull-the-plug test

```bash
node src/shift.mjs &            # start the shift
sleep 2; kill -9 %1             # pull the plug mid-shift
node src/shift.mjs              # start it again
```

The log then shows `shift resumed from_step=N`, and the issues finished before the kill are not triaged twice.

## Configuration

| Variable | Default | Meaning |
|----------|---------|---------|
| `NIGHTSWEEP_REPO` | required | `owner/name` of the repository to triage |
| `NIGHTSWEEP_MODEL` | `gemini:gemini-2.5-flash` | Omega model spec; the nightly run uses `ollama:qwen2.5:3b` |
| `GEMINI_API_KEY` | | key for a hosted model, if you use one |
| `GITHUB_TOKEN` | optional | raises the GitHub API limit from 60/h to 5000/h; read-only |
| `SHIFT_SECONDS` | `21600` | shift length |
| `SWEEP_SECONDS` | `600` | how often the crew wakes |
| `MAX_PER_SWEEP` | `20` | issues triaged per sweep |
| `MAX_PAGES` | `25` | pages of 100 open issues loaded into the queue |
| `CHUNK_SECONDS` | `0` | length of one chunk of a chained shift; `0` means one job |

## The demo

The demo video is built from the run's own artefacts rather than screen-recorded:
`python3 scripts/make-demo-video.py` renders every frame from `runs/night-shift-v3.log`,
`state/night-shift-v3.json` and `reports/morning-report.md`, so what is on screen is
what the run produced, including the lines where a call failed. It is captioned, so
it works muted.

## The six-hour run

A GitHub-hosted runner stops a job at six hours, and the Night Shift event asks
for at least six hours of unattended running. `.github/workflows/night-shift-v2.yml`
runs the shift as four chained 95-minute jobs. Each one resumes from the
committed state file, which is the same resume path the pull-the-plug test uses,
so the chunk boundaries are also a live test of crash safety. The job appends a
heartbeat line to the same log every 15 minutes, and a failed commit or push
fails the job instead of disappearing.

You can track your heartbeats

## Licence

MIT
