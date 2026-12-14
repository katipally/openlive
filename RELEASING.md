# Releasing (maintainers)

Maintainer notes — not linked from the README on purpose.

CI typechecks every push and PR. A release is one tag, no manual version bump:

```bash
git tag v0.2.0 && git push origin v0.2.0
```

The tag drives the version. CI builds the macOS (universal, signed and notarized),
Windows, and Linux (unsigned AppImage) installers on their native runners, uploads
them, and publishes the release with all three downloads.

Mac signing runs when these repo secrets are set:
`MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`,
`APPLE_TEAM_ID`. Details in [`apps/desktop/README.md`](apps/desktop/README.md).

Known limitation: the Windows installer is unsigned (the repo has no code-signing
certificate), so users see a SmartScreen warning.

The mac `.dmg` is signed, notarized and stapled after electron-builder uploads it, on top
of the app inside it being signed and notarized. That changes the DMG's bytes, so the same step rewrites its entry in
`latest-mac.yml` and its blockmap, then re-uploads all three to the draft. The publish job refuses to go live if any
`latest*.yml` disagrees with the uploaded files (`apps/desktop/scripts/sync-update-feed.cjs`),
because electron-updater rejects an update whose size or sha512 does not match.

```
 electron-builder ─▶ draft has DMG + blockmap + latest-mac.yml
        │
        ▼
 sign + notarize + staple + verify the DMG ──ok──▶ rewrite blockmap + yml ─▶ re-upload
        │ any failure
        ▼
 original DMG, blockmap and yml restored ─▶ warning, release ships the unsigned DMG
```

A DMG signing problem never blocks a release. The log then shows the annotation "DMG not
signed/notarized; shipped unsigned DMG as before" on the mac job, and the draft keeps
electron-builder's own files, which still match each other. Only the feed check in the
publish job stays a hard stop.

`MAC_CSC_LINK` takes the same forms electron-builder reads: a base64 `.p12`, a `data:` URI,
an `https://` URL or a file path.

## Re-running a release

A second push of a tag whose release is already published stops at the gate job and
rebuilds nothing, so a double tag push is harmless. A release that is still a draft, or
missing, builds as usual, so re-running a failed release works.

To rebuild a published release on purpose, either:

- delete the release (`gh release delete vX.Y.Z`; keep the tag), then re-run the Release
  workflow for that tag, or
- ship the fix under a new patch tag, which is the safer choice once users may have updated.

## Auto-update

Only builds that `release.yml` marks run the updater. The step "Mark as a release
build" runs `pack:release-marker` with `OPENLIVE_RELEASE_BUILD=1`, which writes the
git-ignored `apps/desktop/release-build.json` into the app. A local or CI build has no
mark, so it never downloads a release into the installed app's caches. Setting
`OPENLIVE_NO_UPDATES=1` turns the updater off in any build, and Check for Updates then
says updates are off for this build.

## Usage telemetry

A release reports anonymous usage only when three repository variables are set. If
any of them is unset, the release is silent: nothing is stamped and the app sends
nothing.

```
 repo variables ─▶ release.yml: Stamp telemetry settings ─▶ pack:telemetry ─▶ telemetry-config.json ─▶ packaged app
                                                                              (git-ignored)             no file, no telemetry
```

Set them as repository **variables**, not secrets, under Settings > Secrets and
variables > Actions > Variables (or `gh variable set NAME`). They are public values:
the app ships them.

| Variable | What it holds | Where you find it |
|---|---|---|
| `OPENLIVE_TELEMETRY_ENDPOINT` | The public root of the ingest host: `https`, no path. The app adds `/api/track` itself. | The address the analytics server answers on from the internet. |
| `OPENLIVE_TELEMETRY_CLIENT_ID` | The ingest project's public client ID. | The analytics dashboard, Settings > Clients. |
| `OPENLIVE_TELEMETRY_ORIGIN` | The origin the ingest project allows. The app sends it as the `Origin` header. | The same client's allowed origins (CORS) in the dashboard. |

- **All three or none.** With one missing or empty, `pack:telemetry` writes no
  `apps/desktop/telemetry-config.json` and the step log says the build sends no
  telemetry. With all three set but unusable (an endpoint that is not `https` or
  loopback `http`, an origin that is not a URL, a client ID that is not a UUID) the
  step fails and the release stops. The script never prints the values; they are public, and the release log shows them in the step env.
- **Local builds never report.** A local build has none of the variables, so it stamps
  nothing (and removes a stale file from an earlier stamp). `pnpm desktop:dev` never
  reports either: only a packaged app with a stamped file does. Do not export the
  three variables on a machine that builds test installers.
- **CI builds are silent.** `ci.yml` builds installers without the variables.
- **Check a release.** In a downloaded build, Settings > Privacy shows the switch only
  when the build can send. Otherwise it says the build does not send usage data.

What the app sends is listed in [`docs/TELEMETRY.md`](docs/TELEMETRY.md), and the privacy policy is [`docs/PRIVACY.md`](docs/PRIVACY.md).
