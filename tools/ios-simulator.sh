#!/bin/bash
# Run from the repo root after cap sync. No user simulator is reset or removed.
set -euo pipefail
family=${1:-iPhone}
out="$PWD/build/$(echo "$family" | tr A-Z a-z)-check"
mkdir -p "$out"
id=""
cleanup() {
  if [[ -n "$id" ]]; then
    xcrun simctl shutdown "$id" >/dev/null 2>&1 || true
    xcrun simctl delete "$id" || true
  fi
}
trap cleanup EXIT
# Prefer a Pro Max across runtimes. Device-specific runtimes may only offer Duo.
read -r type runtime < <(xcrun simctl list -j | python3 -c '
import sys,json
d=json.load(sys.stdin)
family=sys.argv[1]
versions=sorted((r for r in d["runtimes"] if ".iOS-" in r["identifier"] and r["isAvailable"]),key=lambda r:tuple(map(int,r["version"].split("."))),reverse=True)
for runtime in sorted(versions,key=lambda r:not any("Pro Max" in m["name"] for m in r.get("supportedDeviceTypes",[]))):
    models=[m for m in runtime.get("supportedDeviceTypes",[]) if m["name"].startswith(family)]
    if models:
        pick=max(models,key=lambda m: ("Pro Max" in m["name"] or "13-inch" in m["name"],m["name"]))
        print(pick["identifier"],runtime["identifier"])
        break
else:
    for r in versions:
        for device in d["devices"].get(r["identifier"],[]):
            if device["name"].startswith(family) and device["isAvailable"]:
                print(device["deviceTypeIdentifier"],r["identifier"])
                sys.exit()
    sys.exit("No available iOS simulator runtime")
' "$family")
echo "$type $runtime $(git rev-parse HEAD)" | tee "$out/build.txt"
id=$(xcrun simctl create ShipheadQA "$type" "$runtime")
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b
capture_screen() {
  # The Duo exposes two displays. Resolve the primary from simctl's own list.
  local diagnostic primary
  if diagnostic=$(xcrun simctl io "$id" screenshot "$1" 2>&1); then return 0; fi
  printf '%s\n' "$diagnostic" >&2
  primary=$(printf '%s\n' "$diagnostic" | sed -nE 's/.*--display=([0-9]+).*\(primary\).*/\1/p')
  [[ "$primary" =~ ^[0-9]+$ ]] || return 1
  xcrun simctl io "$id" screenshot --display="$primary" "$1"
}
derived="$PWD/build/qa-derived"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "platform=iOS Simulator,id=$id" -derivedDataPath "$derived" \
  CODE_SIGNING_ALLOWED=NO -quiet build
app="$derived/Build/Products/Debug-iphonesimulator/App.app"
cmp dist/index.html "$app/public/index.html"
xcrun simctl install "$id" "$app"
bundle=com.playshiphead.app
data=$(xcrun simctl get_app_container "$id" "$bundle" data)
file="$data/Documents/layout-check.txt"
SIMCTL_CHILD_SHIPHEAD_LAYOUT_CHECK="$(cat tools/ios-layout-check.js)" xcrun simctl launch "$id" "$bundle"
last=""
for ((i=0;i<240;i++)); do
  sleep 1
  [[ -s "$file" ]] || continue
  result=$(cat "$file")
  [[ "$result" != "$last" ]] || continue
  last="$result"
  echo "$result" | tee -a "$out/build.txt"
  case "$result" in
    PASS) exit 0 ;;
    FAIL*) break ;;
    nickname\ *|offer\ *|home\ *|login\ *|password\ *|history\ *|account\ *|signin\ *|guide\ *|daily\ *|lesson\ *|setup\ *|swap\ *|play\ *) capture_screen "$out/${result%% *}.png" ;;
  esac
done
capture_screen "$out/failed.png" || true
echo "Simulator check failed or timed out" >&2
exit 1
