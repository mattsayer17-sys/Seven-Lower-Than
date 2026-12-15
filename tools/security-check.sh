#!/usr/bin/env bash
# Release check. Never print matched values or upload game files to a scanner.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64) target=darwin_arm64; digest=d942f3ad147250c9edbaab3fed9e482f98d3b59ba10ae97b8d75647e3ade492c ;;
  Darwin-x86_64) target=darwin_x64; digest=edf5a507008b0d2ef4959575772772770586409c1f6f74dabf19cbe7ec341ced ;;
  Linux-x86_64) target=linux_x64; digest=a65b5253807a68ac0cafa4414031fd740aeb55f54fb7e55f386acb52e6a840eb ;;
  Linux-aarch64) target=linux_arm64; digest=eff65261156100e5d94a6b3dec313d532fddfe19ae1590bf7a2b4f2699128356 ;;
  *) echo 'Unsupported scanner platform'; exit 1 ;;
esac
curl --fail --silent --show-error --location --retry 2 --max-time 90 \
  "https://github.com/gitleaks/gitleaks/releases/download/v8.28.0/gitleaks_8.28.0_${target}.tar.gz" -o "$tmp/scanner.tgz"
echo "$digest  $tmp/scanner.tgz" | shasum -a 256 -c -
tar -xzf "$tmp/scanner.tgz" -C "$tmp" gitleaks
"$tmp/gitleaks" git -c .gitleaks.toml --redact --log-opts=--all
for dir in dist dist-ios .release ios/App/App; do
  test -d "$dir"
  "$tmp/gitleaks" dir -c .gitleaks.toml --redact "$dir"
done
npm audit --audit-level=high
