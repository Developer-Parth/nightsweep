import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const LOG_PATH = process.env.NIGHTSWEEP_LOG || "runs/night-shift.log";
mkdirSync(dirname(LOG_PATH), { recursive: true });

// Timestamps are written in IST with an explicit offset so the log is readable
// and unambiguous on its own, without a separate timezone note.
export function istStamp(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const iso = ist.toISOString().slice(0, 19);
  return `${iso}+05:30`;
}

export function log(line, fields = {}) {
  const extra = Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${k}=${typeof v === "string" ? v.replace(/\s+/g, "_") : v}`)
    .join(" ");
  const row = `${istStamp()} ${line}${extra ? " " + extra : ""}`;
  appendFileSync(LOG_PATH, row + "\n");
  console.log(row);
  return row;
}

export const paths = {
  log: LOG_PATH,
  state: process.env.NIGHTSWEEP_STATE || "state/state.json"
};
