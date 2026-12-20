#!/usr/bin/env bash
# Start a real shift locally. Usage:
#   ./scripts-start-shift.sh <owner/repo> <api-key> [hours]
set -euo pipefail
REPO="${1:?owner/repo}"
KEY="${2:?model api key}"
HOURS="${3:-6.5}"
export NIGHTSWEEP_REPO="$REPO"
export GEMINI_API_KEY="$KEY"
export NIGHTSWEEP_MODEL="${NIGHTSWEEP_MODEL:-gemini:gemini-2.5-flash}"
export SHIFT_SECONDS="${SHIFT_SECONDS:-$(python3 -c "print(int(float('$HOURS')*3600))")}"
export SWEEP_SECONDS="${SWEEP_SECONDS:-600}"
mkdir -p runs
echo "starting shift: repo=$REPO hours=$HOURS sweep=${SWEEP_SECONDS}s log=runs/night-shift.log"
nohup node src/shift.mjs >> runs/shift.stdout 2>&1 &
echo "pid $!"
sleep 5
tail -5 runs/night-shift.log
