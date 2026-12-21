# Morning report

Repository: fixture
Shift: 2026-12-21T23:24:03+05:30 to 2026-12-21T23:24:43+05:30
Status: completed
Issues triaged: 3 across 3 sweeps, 3 recorded steps

## What happened while you were asleep

- 3 issues triaged
- 0 flagged as possible duplicates
- 3 need more information from the reporter
- 3 triaged with low confidence and worth a human look
- Severity split: medium 3

## What needs you

- No duplicate candidates
- Low confidence, check by hand: #901, #902, #903
- Label proposals are in `proposals/labels.json`, drafted replies in `replies/`

## Every issue

| # | Issue | Severity | Labels | Dup of | Needs repro | Confidence |
|---|-------|----------|--------|--------|-------------|------------|
| 901 | [CLI crashes on empty config](https://example.invalid/901) | medium | needs-triage | - | yes | 30% |
| 902 | [Docs: quickstart misses the token step](https://example.invalid/902) | medium | needs-triage | - | yes | 30% |
| 903 | [CLI crashes when config is empty](https://example.invalid/903) | medium | needs-triage | - | yes | 30% |

## How to apply this

The shift never writes to the repository. To apply a proposal:

```bash
gh issue edit <number> --add-label "bug,area:cli"
```

Drafted replies are plain text in `replies/<number>.md`.
