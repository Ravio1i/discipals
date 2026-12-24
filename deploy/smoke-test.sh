#!/usr/bin/env bash
# Prüft nach einem Deploy, ob wirklich diese Version läuft: Startseite, /version.json und die Datenbank hinter /api/health.
#   deploy/smoke-test.sh https://dev.discipals.app 0.3.0-dev+43dbb1b
# Wiederholt eine Weile, weil eine neue Domain und der Cache am Rand etwas brauchen.
set -euo pipefail
base=${1:?Aufruf: smoke-test.sh <Adresse> <Version>}; base=${base%/}
version=${2:?Aufruf: smoke-test.sh <Adresse> <Version>}
tries=${SMOKE_TRIES:-12} wait=${SMOKE_WAIT:-10}

hole() { curl -fsS --max-time 20 "$base$1?smoke=$(date +%s)-$$"; }
start() { grep -q '<title>Discipals' <<<"$(hole /)"; }
stand() { [ "$(hole /version.json | jq -r .version)" = "$version" ]; }
daten() { [ "$(hole /api/health | jq -r '.ok and .db')" = true ]; }

for check in start stand daten; do
  for try in $(seq 1 "$tries"); do
    if "$check" 2>/dev/null; then echo "ok   $check"; continue 2; fi
    [ "$try" -eq "$tries" ] || sleep "$wait"
  done
  echo "::error::$base: Prüfung \"$check\" ist gescheitert (erwartet: Version $version)"; exit 1
done
