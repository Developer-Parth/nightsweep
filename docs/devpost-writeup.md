# Nightsweep

**An overnight issue-triage crew: Omega agents that triage new GitHub issues while you sleep, and leave a morning report you can act on.**

Track: Night Shift, WeMakeDevs. Built with Tirion, run on Omega.

## The problem

Every repository has a queue of issues nobody has time to read. Triage is the boring part: work out what each issue is, whether it is a duplicate, whether it has enough information to act on, and what to say to the reporter. It is exactly the kind of work that should happen while nobody is awake, and exactly the kind of work people do not trust an agent to do unattended.

## What Nightsweep does

Point it at a public repository before you sleep. It sweeps every five minutes, triages every new issue, and by morning writes:

- `reports/morning-report.md`: what happened, what needs a human, and every issue in a table
- `proposals/labels.json`: the labels it would apply, with severity, area, duplicate and confidence
- `replies/<number>.md`: a drafted reply for each issue

It never writes to the repository. A human applies the proposals in the morning.

## The crew

One agent per issue, with three tools:

| Tool | What it gives the agent |
|------|-------------------------|
| `similar_issues` | Open issues sharing distinctive words, so a duplicate can be named by number |
| `repro_signals` | Whether the body has steps, a version, expected/actual, a stack trace |
| `repo_labels` | The only labels that exist in this repository |

It returns one JSON object: `labels`, `severity`, `area`, `duplicate_of`, `needs_repro`, `reply_draft`, `confidence`, `reason`.

## What makes it trustworthy

- **Crash-safe.** State is checkpointed to disk after every issue with an atomic write. Kill the process mid-shift and restart it: it resumes at the first untriaged issue and never redoes finished work. The demo shows the kill and the restart.
- **Auditable.** Every step is a line in `runs/night-shift.log`: IST timestamp, issue number, tools called, verdict, duration.
- **Constrained.** The agent may only use labels that exist in the repository; invented labels are dropped and logged. A reply that is not valid JSON becomes `needs-triage` with confidence 0 rather than being accepted.
- **Read-only.** No write credential is needed during the shift, so nothing can be changed while nobody is watching.

## How the six hours are spent

{{SWEEP_COUNT}} sweeps, {{ISSUES_TRIAGED}} issues triaged, {{DUPLICATES}} duplicate candidates, {{NEEDS_REPRO}} issues that need more information, {{LOW_CONFIDENCE}} below 50% confidence. The log covers {{RUN_START}} to {{RUN_END}}; the last issue was triaged at {{LAST_TRIAGE}}. After that the crew keeps sweeping every five minutes, which is the sweep line you can see in the log, and picks up anything new that arrives.

## The blocks before this one

This is the third block. The first triaged 200 issues in 92 minutes and then went quiet, because it walked the issue list with a `since` cursor that starved the backlog after the opening sweep. The second triaged 225 issues over three and a half hours and then hung inside a single model call that never returned; the chunk holding it was killed by its own job timeout, so the last chunk and the morning report never ran. Both logs are still in the repository, `runs/night-shift-clean.log` and `runs/night-shift-v2.log`, because a run that hides its own failures is not worth trusting. Every model call now has a hard timeout, the shift process itself runs under `timeout`, and a failed commit or push fails the job. The numbers above are from the block that ran after all three fixes.

## The demo

The video is generated from the run's own artefacts: every frame is rendered from the log, the state file and the morning report by `scripts/make-demo-video.py`, so nothing in it is staged and the failed calls appear on screen like everything else.

## Stack

- Omega (`@future-agi/omega-core`) for the agent runtime and the tool contract
- Node 22, no framework
- The model runs on the runner itself (Ollama, qwen2.5:3b, CPU only): no key, no account, no card
- GitHub REST API, read-only
- SonarQube Cloud quality gate on `main`
- Built with Tirion

## What is not finished

- It proposes labels and replies rather than applying them. Writing back needs a token with write scope, which the overnight run deliberately does not have.
- Severity is the agent's judgement, not a rule learned from the repository's history.
- Duplicate detection is lexical plus the model's reading, not embedding-based, so a paraphrase can be missed.
- {{OTHER_HONEST_GAP}}
