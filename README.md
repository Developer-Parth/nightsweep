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
cp .env.example .env      # set NIGHTSWEEP_REPO, GEMINI_API_KEY
set -a; . ./.env; set +a
node src/shift.mjs
```

No key, no network, just to watch the loop, the checkpointing and the report:

```bash
NIGHTSWEEP_DRY_RUN=1 SHIFT_SECONDS=20 SWEEP_SECONDS=5 node src/shift.mjs
```

## What a shift does, hour by hour

1. Loads open issues once to build the duplicate index, and the repository's label list.
2. Sweeps every `SWEEP_SECONDS` (default 10 minutes) for issues updated since the cursor.
3. Triages up to `MAX_PER_SWEEP` untriaged issues per sweep, checkpointing after each one.
4. Stops at `SHIFT_SECONDS` (default 6 hours), writes `reports/morning-report.md`, and exits.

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
| `NIGHTSWEEP_MODEL` | `gemini:gemini-2.5-flash` | Omega model spec |
| `GEMINI_API_KEY` | | key for the model above |
| `GITHUB_TOKEN` | optional | raises the GitHub API limit from 60/h to 5000/h; read-only |
| `SHIFT_SECONDS` | `21600` | shift length |
| `SWEEP_SECONDS` | `600` | how often the crew wakes |
| `MAX_PER_SWEEP` | `20` | issues triaged per sweep |

## Licence

MIT
