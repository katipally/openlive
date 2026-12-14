#!/usr/bin/env bash
# Signs the DMG with a secure timestamp, has Apple notarize it, staples the ticket, verifies it,
# then rewrites its latest-mac.yml entry and blockmap to match. electron-builder only notarizes
# the .app inside, and its own dmg.sign signs without a timestamp, which the notary rejects.
# Needs CSC_LINK (the forms electron-builder takes: base64 .p12, data: URI, https URL or file
# path), CSC_KEY_PASSWORD, APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID, RUNNER_TEMP.
#
# Fail-safe: the untouched DMG, blockmap and feed are copied to $RUNNER_TEMP/dmg-original before
# anything changes. After a non-zero exit the workflow copies them back, so a signing problem
# ships the same unsigned DMG as before instead of blocking the release.
set -euo pipefail
dmg="$1"
dir=$(dirname "$dmg")
keychain="$RUNNER_TEMP/dmg-signing.keychain-db"
p12="$RUNNER_TEMP/dmg-signing.p12"
notary="$RUNNER_TEMP/notary.json"
original="$RUNNER_TEMP/dmg-original"
password=$(uuidgen)
trap 'rm -f "$p12"; security delete-keychain "$keychain" 2>/dev/null || true' EXIT

# Staged then renamed, so a restore never copies back a half-written backup.
rm -rf "$original" "$original.tmp"
mkdir "$original.tmp"
cp -p "$dmg" "$dmg.blockmap" "$dir/latest-mac.yml" "$original.tmp"
mv "$original.tmp" "$original"

[ -n "${CSC_LINK:-}" ] || { echo "MAC_CSC_LINK is not set" >&2; exit 1; }
compact=$(printf %s "$CSC_LINK" | tr -d '[:space:]')
case "$compact" in
  https://*) curl -fsSL --retry 3 -o "$p12" "$compact" ;;
  data:*\;base64,*) printf %s "${compact#*;base64,}" | base64 --decode > "$p12" ;;
  *)
    # electron-builder's rule: long or "="-terminated is base64, anything else is a path.
    if [ "${#compact}" -gt 2048 ] || [[ $compact == *= ]]; then
      printf %s "$compact" | base64 --decode > "$p12"
    else
      file=${CSC_LINK#file://}
      file=${file/#\~\//$HOME/}
      [ -f "$file" ] || { echo "MAC_CSC_LINK is not base64, an https URL or an existing file" >&2; exit 1; }
      cp "$file" "$p12"
    fi ;;
esac

security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$p12" -P "$CSC_KEY_PASSWORD" -A -t cert -f pkcs12 -k "$keychain"
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" > /dev/null
# shellcheck disable=SC2046
security list-keychains -d user -s "$keychain" $(security list-keychains -d user | tr -d '"')

identity=$(security find-identity -v -p codesigning "$keychain" | awk '/Developer ID Application/ && !id {id = $2} END {print id}')
[ -n "$identity" ] || { echo "No Developer ID Application identity in the signing certificate" >&2; exit 1; }
codesign --force --sign "$identity" --timestamp --keychain "$keychain" "$dmg"

# Apple's notary service is intermittently flaky, so retry like the app build does. The timeout
# keeps one stuck submission from eating the whole job.
notarize() {
  xcrun notarytool submit "$dmg" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
    --password "$APPLE_APP_SPECIFIC_PASSWORD" --wait --timeout 10m --output-format json > "$notary" \
    && jq -e '.status == "Accepted"' "$notary" > /dev/null
}
accepted=false
for attempt in 1 2 3; do
  if notarize; then accepted=true; break; fi
  cat "$notary" >&2 || true
  echo "DMG notarization attempt $attempt failed" >&2
  if [ "$attempt" -lt 3 ]; then sleep 30; fi
done
$accepted || { echo "Apple did not accept the DMG" >&2; exit 1; }

xcrun stapler staple "$dmg"
codesign --verify --strict --verbose=2 "$dmg"
xcrun stapler validate "$dmg"
spctl -a -t open --context context:primary-signature -v "$dmg"

node "$(dirname "$0")/sync-update-feed.cjs" write "$dir"
