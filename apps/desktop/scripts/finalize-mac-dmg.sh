#!/usr/bin/env bash
# Signs the DMG with a secure timestamp, has Apple notarize it, and staples the ticket.
# electron-builder only notarizes the .app inside, and its own dmg.sign signs without a
# timestamp, which the notary rejects. Needs CSC_LINK (base64 .p12), CSC_KEY_PASSWORD,
# APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID, and RUNNER_TEMP.
set -euo pipefail
dmg="$1"
keychain="$RUNNER_TEMP/dmg-signing.keychain-db"
p12="$RUNNER_TEMP/dmg-signing.p12"
password=$(uuidgen)
trap 'rm -f "$p12"; security delete-keychain "$keychain" 2>/dev/null || true' EXIT

printf %s "$CSC_LINK" | base64 --decode > "$p12"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 3600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$p12" -P "$CSC_KEY_PASSWORD" -A -t cert -f pkcs12 -k "$keychain"
security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" > /dev/null
# shellcheck disable=SC2046
security list-keychains -d user -s "$keychain" $(security list-keychains -d user | tr -d '"')

identity=$(security find-identity -v -p codesigning "$keychain" | awk '/Developer ID Application/ {print $2; exit}')
[ -n "$identity" ] || { echo "::error::No Developer ID Application identity in the signing certificate"; exit 1; }
codesign --force --sign "$identity" --timestamp --keychain "$keychain" "$dmg"

# Apple's notary service is intermittently flaky; retry like the app build does.
for i in 1 2 3; do
  if xcrun notarytool submit "$dmg" --apple-id "$APPLE_ID" --team-id "$APPLE_TEAM_ID" \
      --password "$APPLE_APP_SPECIFIC_PASSWORD" --wait --output-format json | tee "$RUNNER_TEMP/notary.json" \
      && jq -e '.status == "Accepted"' "$RUNNER_TEMP/notary.json" > /dev/null; then
    xcrun stapler staple "$dmg"
    exit 0
  fi
  echo "::warning::DMG notarization attempt $i failed; retrying in 30s..."
  sleep 30
done
exit 1
