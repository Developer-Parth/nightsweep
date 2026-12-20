import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { paths } from "./log.mjs";

const EMPTY = {
  version: 1,
  repo: null,
  status: "new",
  startedAt: null,
  updatedAt: null,
  sweep: 0,
  cursorUpdatedAt: null,
  triaged: {},
  completedSteps: 0
};

export function loadState() {
  if (!existsSync(paths.state)) return { ...EMPTY, triaged: {} };
  try {
    const raw = JSON.parse(readFileSync(paths.state, "utf8"));
    return { ...EMPTY, ...raw, triaged: raw.triaged || {} };
  } catch {
    return { ...EMPTY, triaged: {}, status: "state-unreadable" };
  }
}

// Atomic write: a crash mid-write leaves the previous good state in place,
// which is what makes a kill -9 safe to resume from.
export function saveState(state) {
  mkdirSync(dirname(paths.state), { recursive: true });
  const next = { ...state, updatedAt: new Date().toISOString() };
  const tmp = `${paths.state}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2));
  renameSync(tmp, paths.state);
  return next;
}
