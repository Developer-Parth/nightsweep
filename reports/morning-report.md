# Morning report

Repository: ollama/ollama
Shift: 2026-12-21T14:29:40+05:30 to 2026-12-21T14:37:43+05:30
Status: completed
Issues triaged: 6 across 1 sweeps, 6 recorded steps

## What happened while you were asleep

- 6 issues triaged
- 1 flagged as possible duplicates
- 4 need more information from the reporter
- 1 triaged with low confidence and worth a human look
- Severity split: medium 2, low 4

## What needs you

- Duplicates to confirm: #20655 of #17596
- Low confidence, check by hand: #20721
- Label proposals are in `proposals/labels.json`, drafted replies in `replies/`

## Every issue

| # | Issue | Severity | Labels | Dup of | Needs repro | Confidence |
|---|-------|----------|--------|--------|-------------|------------|
| 20655 | [Intermittent CUDA crash in `fattn-mma-f16.cuh` on RTX 5060 Laptop; `OLLAMA_FLASH_ATTENTION=0` does not reliably disable flash attention](https://github.com/ollama/ollama/issues/20655) | medium | bug | 17596 | no | 70% |
| 20719 | [Embedding normalization silently returns zeros when finite values overflow the float32 sum](https://github.com/ollama/ollama/issues/20719) | low | - | - | yes | 80% |
| 20721 | [Audio transcription adds a space before punctuation at clip boundaries](https://github.com/ollama/ollama/issues/20721) | low | - | - | yes | 20% |
| 20738 | [Support Strands Decider v2 (Gemma 4 token readout) on the MLX engine](https://github.com/ollama/ollama/issues/20738) | low | api | - | yes | 75% |
| 20740 | [App: renaming a chat erases the contents of its attached files and images](https://github.com/ollama/ollama/issues/20740) | medium | bug | - | yes | 80% |
| 20743 | [harmony: parser keeps an unused copy of the whole streamed output](https://github.com/ollama/ollama/issues/20743) | low | api | - | no | 70% |

## How to apply this

The shift never writes to the repository. To apply a proposal:

```bash
gh issue edit <number> --add-label "bug,area:cli"
```

Drafted replies are plain text in `replies/<number>.md`.
