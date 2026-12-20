# Demo video, 3 minutes

Their rule: the video must show Tirion building it, the agents running, and the pull-the-plug test. Keep it under three minutes.

| Time | Shot | What is said |
|------|------|--------------|
| 0:00-0:20 | Terminal, Tirion open in the empty `nightsweep` folder, the starter prompt being pasted | The chore: every repo has issues nobody has time to triage. This one runs the triage while the maintainer sleeps. |
| 0:20-1:00 | Tirion writing `crew.mjs` and `shift.mjs`, the diff scrolling, `/diff` shown | Built with Tirion. The agent, the three tools, the checkpointing. |
| 1:00-1:30 | SonarQube Cloud project page, quality gate passing on main | The gate the event asks for, on main, unchanged. |
| 1:30-2:15 | The shift running: `tail -f runs/night-shift.log`, sweep lines and triage lines with timestamps | It sweeps every ten minutes, triages what is new, checkpoints after every issue. |
| 2:15-2:45 | `kill -9` on the running shift, then `node src/shift.mjs` again; the log reads `shift resumed from_step=N` | Pull the plug. It picks up at the first untriaged issue and does not redo finished work. |
| 2:45-3:00 | `reports/morning-report.md` and `proposals/labels.json` | The morning report: what it did, what needs a human, and the labels to apply. |

Recording notes:
- Record the terminal at a readable size; the log lines are the evidence.
- Do not cut the kill and the restart into separate takes without showing both timestamps.
- Say plainly that the run is read-only and proposes rather than applies.
