#!/usr/bin/env bash
set -euo pipefail

# The ERP fixture creates a random password and isolated database for this run.
qa_dir="$(mktemp -d)"
export FUELME_QA_PASSWORD_FILE="$qa_dir/password"
cleanup() {
  if [[ -n "${erp_pid:-}" ]]; then kill "$erp_pid" 2>/dev/null || true; wait "$erp_pid" 2>/dev/null || true; fi
  rm -rf "$qa_dir"
}
trap cleanup EXIT
(cd erp && exec bash tests/mobile-demo.sh) >"$qa_dir/erp.log" 2>&1 &
erp_pid=$!
for _ in $(seq 1 180); do
  if curl --silent --output /dev/null --max-time 1 http://127.0.0.1:3000/erp-picklist-test/api/mobile/stock; then break; fi
  if ! kill -0 "$erp_pid" 2>/dev/null; then cat "$qa_dir/erp.log"; exit 1; fi
  sleep 1
done
if ! curl --silent --output /dev/null --max-time 2 http://127.0.0.1:3000/erp-picklist-test/api/mobile/stock; then
  cat "$qa_dir/erp.log"
  exit 1
fi
adb shell settings put secure show_ime_with_hard_keyboard 0
adb shell wm size 1080x2340
adb shell wm density 360
adb reverse tcp:3000 tcp:3000
adb install -r apk/app-debug.apk
python3 .github/scripts/android-smoke.py "$FUELME_QA_PASSWORD_FILE"
