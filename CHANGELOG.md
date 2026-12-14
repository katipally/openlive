# Changelog

All notable changes to OpenLive are recorded here. The newest version is on top.
Releases before 0.1.9 predate this file — see the
[GitHub releases](https://github.com/katipally/openlive/releases) for those.

## [Unreleased]

## [0.5.1] - 2026-12-14

### Added
- **Daily voice setup telemetry.** The first time each day you use Chat, Flow or Dictate, OpenLive sends one `voice_stack` event for that feature, only while usage sharing is on and nothing is fetched while it is off. It carries the speech engine family, the voice activity model, the turn-taking engine, your language, whether WebGPU is available, whether the native engine runs on CPU or a GPU backend, and which provider or coding agent and model family the feature thinks with. Dictate does not speak or think, so it sends no voice or brain. It never carries a model, variant, voice or model id. The fields are listed in `docs/TELEMETRY.md` and `docs/PRIVACY.md`.
- **Dictate sessions report their speech engine family.** The existing `dictate_session` event gains `stt_family`, the same fixed label as above.

### Changed
- **The macOS DMG is signed and notarized.** The release signs the DMG with a secure timestamp, has Apple notarize it, staples the ticket and rewrites its update feed entry to match. If signing or notarization fails, the release ships the same unsigned DMG as before instead of failing.
- **Release update feeds are checked before publishing.** The release compares each `latest*.yml` size and sha512 with the uploaded files while still a draft, and stops if any entry does not match. A tag pushed twice no longer rebuilds an already published release.
- **CI action pins are kept in sync** between the workflows and the shared setup action, and Dependabot now watches the setup action too.

### Fixed
- **A flaky Windows test.** The 20,000-session History test now writes its fixtures in parallel and checks how many files are opened instead of how long it takes, so a slow runner no longer fails it.

## [0.5.0] - 2026-12-13

### Added
- **Phonon 31M is the English default for everyone.** Gradium's small speech model streams
  from the first 80 ms, with 12 voices (Harper is the default). In the desktop app it runs on
  your CPU, or on a GPU where it measures faster (Core ML is left out), and its speed is fixed,
  so the Speaking speed slider is off for it. It is a separate download of about 108 MB, asked
  for with the other voice models; until it is there, Kokoro speaks. English users on Kokoro
  move to Phonon once, with a one-click way back ("Switch back to Kokoro" restores the voice you
  had); machines that can't run Phonon keep Kokoro.
- **MOSS-TTS-Nano, a native voice that clones a reference clip.** Pick it in Settings >
  Speech engine for English or Chinese, with 7 voices: Ava, Bella, Adam and Nathan in English,
  Junhao, Zhiming and Lingyu in Chinese. It runs on this computer's CPU, uses about 1 GB of
  memory while speaking, streams as it generates, and downloads about 760 MB from Hugging Face
  on request. It is Apache 2.0. Languages it has no voice for, Arabic and Russian among them,
  keep their other engines.
- **Arabic speech.** Pick Arabic in Settings > Voice and OpenLive hears you with
  Nemotron 3.5 or Whisper, and the reply comes back in Arabic. Arabic text reads right to left
  in the transcript, Flow, history titles, dictate and the message box, and the Arabic
  question mark and comma now pace and split spoken sentences. Replies are spoken by
  Supertonic 3 (10 voices). (#66)

### Changed
- **Electron 45** (Chromium 156) replaces Electron 44, with electron-builder 26.18 and electron-updater 6.8.11. Screen sharing is now allowed under Electron's new `display-capture` permission, which 45 reports apart from the microphone and camera.
- **Speech runtime updated.** transformers.js 4.3.2 and onnxruntime 1.31.1 for both the browser and the agent. The two copies of onnxruntime-web the install used to carry are one now, and onnxruntime-web and onnxruntime-node stay on the same version.
- **Agent Client Protocol SDK 2.15 and MCP SDK 2.5.** Next.js 16.5, React 19.3.1, Tailwind 4.3.5 and Vitest 5.1 come along.
- **In-browser voice models are pinned to a Hugging Face commit** (Whisper, Kokoro, Supertonic and Smart-Turn), so an upstream re-upload can no longer change what ships. Models already downloaded are fetched again once, under their pinned address, with the usual ask first.
- **Other coding agents' sessions in History are now opt in.** A new install starts with
  Settings > Chat > **Other coding agents** off: OpenLive opens none of their session files
  or databases and starts none of their programs to list sessions, and History shows only
  your OpenLive conversations, with a quiet link to turn it on. An install that already had
  History keeps it on and shows one notice in the drawer, **Keep** or **Turn off**, answered
  once. Off also refuses deleting one of their sessions. What is read, and when, is in
  [docs/PRIVACY.md](docs/PRIVACY.md#history-and-other-coding-agents).

### Fixed
- **A hidden agent's sessions are never read.** Hiding an agent in Settings > Agents already
  hid it from History, but its session files were still scanned; now they are not opened.
- **Settings > Chat no longer scans other agents just to count your chats.**
- **Kokoro holds its voice steadier through a reply in the browser.** Every spoken piece now uses one style; very short pieces render a little slower. The desktop app's CPU Kokoro is unchanged. (#67)
- **A Stop button, and Esc, cut a reply short.**
- **Voice cloning no longer crashes on a mostly silent recording.** A reference clip is trimmed and checked first, and one with too little speech is refused.
- **Closing the window during a call asks first**, instead of ending the call.
- **A shorter chat retention, "Keep nothing" included, asks before it deletes** the chats you already have.
- **Connection and missing-command errors read plainly.** A local server defaults to a model it has, keyless providers ask for a server address instead of a key, and a connector whose command is not installed says so.
- **Download sizes match everywhere.** Engine cards, the consent dialog and the home chip quote the same total.

## [0.4.2] - 2026-11-21

### Added
- **UI scale and zoom shortcuts.** Ctrl or Cmd with `=` (or `+`), `-` and `0` zoom the
  window in, out and back to 100%, from 75% up to 300%, and Settings > General > UI scale
  picks a size too. It is remembered, and the orb stays at its own size. (#60)
- **Russian speech recognition and voice replies.** Pick Russian in Settings > Voice
  and OpenLive hears you with Parakeet v3, Whisper or Nemotron 3.5 and answers with
  Supertonic or Piper (Denis or Dmitri). Numbers, dates, times, percentages, "№" and
  rubles (₽) are read aloud in Russian too, and the interface font now covers Cyrillic.
  The interface stays in English. (#61)

### Fixed
- **Ctrl+= now zooms in.** Only Ctrl+- worked before, because the menu's zoom in needed Shift.
- **An older Ctrl+- zoom carries over.** A zoom level set before UI scale existed becomes the nearest step on first launch.
- **The window fits small and scaled screens.** A first launch opens at most as large as the
  screen's usable area, centered, and the window can always be resized down to fit the screen
  it is on, such as a 1080p laptop at 150% scaling.
- **Layouts hold up at large zoom.** The call's orb shrinks to the room it has instead of
  overlapping the hints and controls, the top bar folds its chips to icons in a narrow window,
  the home page's version no longer sits over the buttons, and text sizes follow the root
  size. (#60)

## [0.4.1] - 2026-11-11

### Changed
- **Updates download only what changed.** Windows and macOS updates now fetch just the
  changed parts of the app instead of the whole installer, so updates are much smaller.

### Fixed
- **Agents see OpenLive's real version.** OpenLive now reports its own version to
  agents when it connects, instead of "0".

## [0.4.0] - 2026-11-11

### Added
- **Ukrainian speech recognition and voice replies.** Pick Ukrainian in Settings > Voice
  and OpenLive hears you with Parakeet v3, Whisper or Nemotron 3.5 and answers with
  Supertonic or Piper (Lada). Numbers, dates and "№" are read aloud in Ukrainian too.
  The interface stays in English. (#53)
- **Slow machines move to the speech engines they can run.** With no usable WebGPU
  adapter and no engine picked yet, OpenLive switches to the native speech engines once
  you have them installed, instead of the slower browser ones, and leaves every other
  voice setting at its default. An engine that is too slow for your machine gets a
  badge in the engine list. Nothing changes if you picked an engine, or if WebGPU
  works. (#18)
- **Windows can run agents installed inside WSL2.** Turn it on in Settings > Agents
  and pick a distro: an agent that is not on the Windows PATH but is in that distro is
  detected, found through your own shell (so nvm, fnm and volta installs count) and
  started there. It shows as Installed in WSL, with no Windows-side sign in, update or
  uninstall (do those from the distro), and History does not read its sessions.
  OpenLive's own tools reach a WSL2 agent only with mirrored networking
  (`networkingMode=mirrored` under `[wsl2]` in `.wslconfig`); on the default NAT mode
  the agent still runs, without them. Project folders must be on a Windows drive or in
  the chosen distro. (#28)
- **Linux: trigger Dictate and Flow from a desktop shortcut.** `openlive --toggle-dictate`
  and `openlive --toggle-flow` do what the key's double tap does, so they work without
  access to `/dev/input`. Bind them in Sway, Hyprland, GNOME or KDE; the steps are in
  docs/DICTATE.md. (#52)

### Fixed
- **Pointing a chat at another agent no longer hides its first session.** The chat's
  original session stays in History, and the new agent starts fresh instead of trying
  to resume the old agent's session. (#20)
- **Big network chunks no longer break a streamed reply.** The size limit on a streamed
  (SSE) response now applies to each line, not to each chunk the network delivers, so
  a large chunk no longer fails with a size-limit error. (#54)
- **Strict OpenAI-compatible servers accept Responses requests.** Every input item now
  carries its explicit type, so servers such as Lemonade no longer reject the request. (#27)

## [0.3.2] - 2026-11-06

### Added
- **Dictate's first run is easier to leave and to come back to, and telemetry says where
  people stop.** Both cards have a Later button that puts setup off with no question
  asked and leaves Dictate as it is. Closing the window mid-way resumes on the same
  card. `onboarding_step` gains `dictate_onboarding_step_2`, and `tour_step` on
  `dictate_onboarding_done` and `dictate_onboarding_skipped` is the furthest card.
- **Telemetry measures Dictate's speed and its empty and cancelled dictations.**
  `dictate_session` gains `empty`, `cancelled`, and `latency_ms_p50` and `latency_ms_p90`
  (speech end to the first character in, to 50 ms). `dictate_failure` gains
  `secure_field` and `mic_silent`. Counts and times only, never text.
- **Dictate says when to speak.** In push to talk the orb stays on Getting ready until the
  microphone really gives sound, then plays a soft tone, and a lower one when you let go.
  A mic that stays silent (300 ms built-in, 2.5 s Bluetooth, 1 s otherwise) ends the hold with
  a note. Nothing said before the tone is lost. Turn the tones off in Settings > Dictate > Sounds.
- **Flow and Dictate each have their own microphone, and Flow its own speaker.**
  Settings > Flow has Microphone and Speaker, and Settings > Dictate has Microphone.
  Each starts on the system default, follows devices plugged in or out, and goes back
  to the default when its device is gone. A new pick applies the next time the
  microphone opens, and a new speaker applies at once.
- **AI polish and edit by voice know where the words land.** The rewrite is given, as
  reference only, the text before the cursor and the last few dictations typed in the
  same window (never copied ones), so it keeps the casing and does not repeat what is
  already there. Speech engine hints for the dictionary were checked per engine and none
  can take them yet; docs/DICTATE.md says why.
- **Dictate stays out of password fields and spaces its words by what is before the cursor.** In a password field it types nothing, copies nothing, sends nothing to AI polish and keeps no history, and says so on the orb. Elsewhere it adds a space only where one belongs: not at the start of a field or line, after a space, or after an opening bracket or quote. AI polish is also told what comes before the cursor.
- **Telemetry says why an update check or a model request failed.** `update_result`
  gains `http_status` and a coarse `reason`, and a new `update_check_ok` counts the
  checks that worked. `brain_error` gains `http_status` and a `reason` for a refused
  request. No error text is sent.
- **Telemetry says where Welcome and Flow sessions stop.** `onboarding_step` gains
  `welcome_step_2`, `welcome_step_3` and `welcome_step_4`, the first time each Welcome
  step is reached. `flow_session` gains `speech_starts` (how often the microphone heard
  you begin to speak) and a `models_missing` value for `ready`, so a Flow open that
  could not listen for want of the voice models is no longer blank.
- **Flow and Dictate can hear with their own speech engine, and Flow can speak with
  its own voice.** Settings > Flow has Hearing and voice, and Settings > Dictate has
  Hearing, each set to Same as Chat or Its own, with the same engine, model and Whisper
  size pickers as Speech engine and a voice list for Flow. A model that is not on
  disk shows as not downloaded, and Flow or Dictate asks before it downloads it.
  `setting_changed` gains `flow_own_stt`, `flow_stt_family`, `flow_own_voice`,
  `flow_tts_family`, `dictate_own_stt` and `dictate_stt_family`, never a model,
  size or voice.
- **Usage counts for each surface and for capabilities.** Two new anonymous events:
  `surface_active` (the first use each day of Chat, Flow or Dictate) and
  `capability_changed` (adding, switching, removing or signing in to a memory note,
  skill, connector or tool group, as a kind and an action, never a name or text).
  Both are listed in `docs/TELEMETRY.md` and the privacy policy.
- **Which model family answered.** Flow and call summaries carry `brain_model`, a
  fixed family (`haiku`, `sonnet`, `opus`, `fable`, `gpt` and a few more, else
  `other`), never a model id or version.
- **Flow offers its voice models during setup.** Flow's first run and its home now show
  what the voice models are, how big, and where they are kept, with a Download button
  and progress that carries on if you leave the screen. The home chip reads Needs voice
  models until they are in. Flow's own speech engine is what is checked, and nothing
  is offered when a native engine needs no browser weights. The card on the orb stays
  as the fallback.
- **One step out of "nothing is set to answer".** Flow's orb card and home now offer
  Use <coding agent> when one is installed and signed in, Add an API key (opens the key
  field), and Pick a brain. Switching to the agent re-checks at once, so Flow can be
  summoned straight away.

### Changed
- **Agent Client Protocol SDK 2.x.** Coding agents are driven through
  `@agentclientprotocol/sdk` 2.4.0 (was 1.5.0). Behavior is unchanged.
- **Allowing Accessibility from the orb asks the system.** The card's button now makes the
  permission request and re-checks, instead of only restarting the key listener.
- **The current Claude lineup.** Claude Opus 5.5, Sonnet 5.5, Haiku 5.5 and Fable 5.1
  are the built-in Anthropic models, with Opus 5.5 as the default. Haiku 5.5 replaces
  Haiku 4.5 as the recommended model for calls, and now gets the effort setting, which
  Haiku 4.5 could not take.
- **Newer Claude Code and Codex adapters.** Claude Code runs on claude-agent-acp
  0.100.0 (was 0.81.2) and Codex on codex-acp 2.5.0 (was 1.13.1), which builds on
  Codex 0.165.0.

### Fixed
- **A coding agent that will not start says why.** Gemini CLI, OpenCode, Hermes and the rest now check their binary before launching and report a missing install, a sign-in or setup that is needed (with the agent's own command), an out-of-date CLI, a start that timed out, or a Gemini personal Google account that Google no longer lets in (with the `GEMINI_API_KEY` fix). `brain_error` gains `start_reason`, one of those kinds, never the text.
- **A model that cannot use tools still answers.** When an OpenAI-compatible or Ollama
  server refuses a request that carried tools with a 400, the turn is retried once
  without them, and later turns for that model skip tools for the session.
- **Chat's voice chip follows the speech engine.** Changing the engine, model or language
  in Settings now updates "Download voice models" or "Ready" on Chat's home at once, not
  after a reload.
- **An unclean last exit leaves a line in the log.** A start after a crash, a force quit
  or a restart notes `previous exit:` with how it ended, and nothing else.
- **A local build no longer updates itself.** It downloaded the latest release into the
  installed app's update caches, failed the signature check, and showed "OpenLive x is
  ready" on every launch. Only builds the release workflow marks run the updater now, and
  `OPENLIVE_NO_UPDATES=1` turns it off for any build. Check for Updates says updates are
  off for this build.
- **The lobby fixes what blocks Start right where it blocks.** With no project folder,
  or one that no longer exists, a Pick a folder button opens the folder picker in place.
  With no API key, the key field is in the lobby, and a coding agent that is already
  signed in is offered instead.
- **Installing Cursor on Windows works.** The script it ran was the bash one, which
  PowerShell cannot run; it now fetches Cursor's Windows installer. A failed install
  names a missing administrator right (Kiro) or a missing npm (Codex), and after two
  failures in a row the card hands over the command to run in a terminal.
- **A restart, logoff or shutdown of the computer is no longer counted as a crash.**
  The next launch took any leftover server pid for a crash, which flagged 35% of
  installs, mostly Windows. It now tells a restart of the computer (`os_restart`) from
  a force quit (`killed`) and a run that left no trace (`unknown`), a logoff mid-start
  ends the session cleanly, and pids from before a restart are never killed.
  `app_launch` gains `prev_exit`; `prev_exit_clean` stays and counts a restart as clean.
- **Windows graphics driver crashes no longer repeat.** OpenLive overrode Chromium's GPU
  blocklist on every launch, which forced drivers it distrusts. After a GPU process crash
  on Windows it keeps the blocklist for that version, and voice models run on the CPU
  there. `app_launch` gains `gpu_blocklist_kept`.
- **A crashing local server no longer leaves a dead app.** The restart budget was five
  tries in three seconds. It now backs off over about 30 seconds, starts over once a
  server has run for a minute, and when it does give up it asks Retry or Quit.
- **Permission prompts now report whether they were granted.** `os_permission_request`
  read the status the moment the system prompt appeared, so `granted_now` was almost
  always false (no microphone prompt on macOS ever recorded true). It now waits for the
  outcome, up to two minutes. Permission data from earlier releases under-reports grants.
- **Flow's key listener on Linux says exactly why it cannot start, and how to fix it.**
  Before arming, OpenLive now checks whether it can open `/dev/input` and tells
  apart a user outside the `input` group, a group added but not yet signed back in,
  no keyboard devices, and a Flatpak or Snap sandbox. Flow's setup, Flow's home and
  Dictate's home show the one fix (with a copy button for
  `sudo usermod -aG input $USER`) and a Check again that starts the listener on
  success. `onboarding_step` gains `hook_reason` on `flow_hook_failed`: `not_in_group`,
  `needs_relogin`, `no_devices`, `sandboxed` or `other`.
- **Start Flow in the menu bar no longer does nothing when the key listener is down.**
  Flow said it was ready when its key listener had never started, so Start Flow
  failed without a word. The listener is now started on the click when the grant is
  there, and otherwise the window opens on Flow's home, which names what is missing.
  Start Flow is always clickable. `flow_failure_card` gains the origin `tray`.
- **A coding agent's saved model that was renamed still applies.** The newer adapters
  list models under new ids (`opus` where an older one said `opus[1m]`), so a model
  saved earlier was refused and the agent quietly kept its default. A saved id is now
  matched to the agent's current list (the same id without a suffix like `[1m]`, then
  the model of the same family), in Chat, Flow and Dictate. Settings show the match, or
  Agent default with a note when the agent no longer offers that model.
- **The voice models card in Chat no longer asks for a download it does not need.** It
  checked for a browser voice before the agent had said it runs that voice itself, so it
  offered the download anyway. It now waits for the agent's answer. On a cold launch
  the Chat home also flashed "Download voice models" and "Who answers: Your API key"
  for a moment before settling on the real answer; both now stay blank until they are
  known, and Settings > Speech engine does the same. If settings or the model check
  never answer, they stop waiting and show what they have.
- **A new Chat call starts on the default model you saved.** Settings > Models > Who
  answers > Advanced said new chats start with it, but the call setup opened on the
  agent's own pick. A model you choose in a chat now belongs to that chat, and every
  other new chat starts on the default.
- **Flow and Dictate show over a full-screen app on macOS.** The orb only appeared on
  the desktop's own Space while OpenLive had a Dock icon (its window open or
  minimized), because macOS lets only an app without one put a window over another
  app's full-screen Space. The icon now steps aside while the orb is up and comes back
  when it goes, unless OpenLive's own window is the one in front.
- **A Dictate that cannot start says why.** When the voice models are not downloaded,
  Dictate asks for them instead of opening and now sends `dictate_failure` with
  `models_missing`, where it sent only an empty session.
- **A changed model in Settings is counted.** Picking a coding agent's model under
  Advanced in Settings > Models, Flow or Dictate sends `setting_changed`
  `agent_model`, like the call setup already did.
- **A clean quit sends its last events.** The usage counts and `app_quit` were left
  in the queue until the next launch, so they were lost for anyone who did not come
  back. Quitting now tries to send them for up to 1.5 seconds and never waits longer;
  anything not taken stays queued.
- **Dictate sessions and failures reach the usage data.** `dictate_session` and
  `dictate_failure` were sent by the app but dropped before they were stored. A
  test now fails if any event the window sends is not allowed through.
- **A day of only Dictate counts as an active day.** `app_active_day` now has a
  `dictate` surface, and Dictate sets it like Flow and calls do.
- **A restart or shutdown on macOS and Linux is no longer read as a crash** on the
  next launch.

## [0.3.1] - 2026-10-03

### Changed
- **Apache-2.0.** OpenLive is now licensed under Apache-2.0 instead of MIT. Copies
  and forks keep the `NOTICE` file, and every installer now carries `LICENSE`,
  `NOTICE` and `THIRD_PARTY_NOTICES` in its resources. 0.3.0 and earlier stay MIT
  for anyone who already has them.
- **Installers list the libraries inside them.** The build now writes
  `THIRD_PARTY_LICENSES.txt`: every library bundled in the web server, the agent
  and the native code, with its version, SPDX license, license text and NOTICE
  text, shipped in the app's resources. The build fails on a missing license
  text or a license outside an allowlist of permissive ones.
- **THIRD_PARTY_NOTICES credits Orb.** The Wave Orb is ported from
  LerSent001/orb (MIT); its notice is now reproduced as that license requires.
- **Flow and Dictate show how to use them as three steps.** Open, Talk and Close
  (Start, Talk and Stop in Dictate) are tiles with your keys, instead of one
  sentence that wrapped mid-phrase. They stack in a narrow window. How long
  before it closes on silence is in Settings, and so is editing a selection by
  voice.
- **Dictate's Settings sits by its status,** like Flow's, instead of under the
  history.
- **Content scrolls behind the mode switch.** On the Chat, Flow and Dictate
  homes, and in Settings, what scrolls up goes behind the switch or title bar and
  fades there, instead of being cut at an edge.

## [0.3.0] - 2026-10-03

### Added
- **Capabilities: tools, skills and connectors.** Settings > Capabilities turns
  each built-in tool group on or off, holds your skills (write one, or import
  them from Claude Code, Codex, Gemini CLI and `~/.agents`), and adds MCP
  connectors by URL or JSON, with sign-in where a server needs it, or imports
  them from Claude Desktop, Claude Code, Codex, Cursor, Gemini CLI and VS Code.
  Your API key's model and coding agents get the same set. With many
  connectors, their tools load on demand, so the prompt stays small.
- **Memory.** Settings > Memory lists the facts OpenLive keeps about you,
  carried into every conversation whoever answers. Add, edit or forget any of
  them, or clear all.
- **OpenLive Computer Use on macOS.** Flow operates app windows through a
  helper app that ships inside OpenLive, with its own Accessibility and Screen
  Recording grants. It reads each window's controls, presses a button by name
  rather than by aiming at pixels, and fills a field by setting its value.
  Password managers are off limits to it.
- **History, kept as long as you say, in every mode.** Chat and Flow get the
  History choice Dictate had: keep for a day, a week, a month, forever, or not
  past the end of each, plus **Clear all**, in Settings > Chat and Settings >
  Flow. It is applied on the server each time History is read and as a call or
  a Flow session starts. Flow's take their screenshots with them. A
  conversation or session still open is never deleted, and Chat's never
  touches the sessions coding agents keep in their own CLIs.
- **Chat's home says whether a call would start.** Beside who answers, a chip
  reads Ready, or the one thing missing (install or sign in to the agent, add
  an API key, download the voice models with their size, allow the
  microphone) and goes to its fix, as Flow's and Dictate's homes do. Settings
  > Chat opens with the same line.
- **Flow narrates a coding agent's progress.** **Narrate agent progress**
  moved to Settings > Voice and now covers Flow as well as calls: while a
  coding agent works in silence, Flow's orb says a short status line, only
  while it speaks at all.
- **A guide for Chat.** docs/CHAT.md covers Chat's home and readiness chip,
  the call setup and its download consent, the call, How you talk, who
  answers, History and its retention, Settings, tours and troubleshooting, as
  FLOW.md and DICTATE.md do for theirs. The README gives Chat, Flow and
  Dictate a section each, with How you talk, History, the palette and tray,
  the readiness chips and getting started.
- **New call in the tray.** It brings OpenLive up on Chat's call setup, which
  asks about a missing key, agent or download before a call can start.
- **The command palette has the tray's verbs.** New call, Start Flow, Turn
  Flow on or off, Turn Dictate on or off, How you talk, Open Chat, Flow or
  Dictate history, and Show me around again.
- **Dictate reports how it is used, as Flow and calls do.** A
  `dictate_session` event with counts only, a `dictate_failure` code, its
  first-run and first-dictation steps, Welcome's steps, History counters, and
  its settings in `setting_changed`. Never what was said. See docs/TELEMETRY.md.
- **Flow and Dictate have tours, and every tour keeps one rule.** Flow's home
  points at its switch, who answers, the readiness chip and the history;
  Dictate's, once History has a dictation, at changing text by voice, a row's
  Copy and Insert again, History and Settings. A tour has at most four steps,
  never runs over Welcome, the privacy notice, a first run or Settings, and
  leaves out what a first run just showed: Welcome the modes and who answers,
  Flow's setup how Flow opens. The home tour dropped its Settings step to fit.
  **Skip**, the close button and Escape now ask before ending a tour for good;
  a click outside ends it until next time. A tour's card wraps at narrow
  widths and with long words, and stays still under Reduce Motion.
- **Dictate.** Double-tap Option (Alt on Windows and Linux, either side) and
  talk; the cleaned-up words are typed where your cursor is, in any app, with
  no brain and nothing spoken back, and the same double tap closes it. The orb
  shows it in chartreuse with Flow's own motion, a badge above it that says how
  it listens and closes it when clicked, and one line of what it heard, which
  shimmers with a spinner while it is cleaned up or polished. Turn it on on its
  home or from the tray. See [docs/DICTATE.md](docs/DICTATE.md).
- **How you talk, once for Flow, Dictate and calls**, in Settings > General,
  the tray and Welcome: **Hands-free** (the default), where a pause ends what
  you said, or **Push to talk**, where you hold a key (Fn on macOS, Right Ctrl
  on Windows and Linux) while you talk. In push to talk the microphone is open
  only while the key is down: it opens on the press, the hold is recorded from
  its first sound, and every track stops on the release, so the system's
  microphone indicator is off between holds. While the microphone wakes, the
  orb says **Getting ready**, and **Listening** once it hears, so you know when
  to start talking. A call has a **Hold to talk**
  button too, which works where the key listener cannot (the web build, Linux
  without the `input` group).
- **Your own keys.** Open Flow (double-tap Control), Open Dictate (double-tap
  Option or Alt) and Push to talk each have a picker in Settings > General
  with **Reset**, applied at once. No two share a physical key: beside a push
  to talk key on one side, a double tap uses the other side in push to talk,
  and a key that would leave another with none is refused with the reason.
  An F13 to F24 key is OpenLive's alone: it never reaches the app in front.
  With Fn on a Mac, Settings says what a press of 🌐 also does and links to
  the setting that turns it off; on Windows and Linux, Right Alt warns that it
  may be AltGr.
- **Close after silence**, one choice for Flow and Dictate in Settings >
  General: 30 sec (the default), 90 sec, 5 min or Never. In push to talk, a
  stretch with no hold counts as silence. Calls never close on their own. Esc
  never closes Flow or Dictate; it always goes to the app in front.
- **Dictate is a home mode beside Chat and Flow.** Its home turns it on and
  off, shows its keys as this computer names them, puts tone, AI polish,
  language and words one press away, and lists the last few dictations to
  copy. The mode switch, the command palette and the shortcuts sheet know it.
- **A first-run welcome.** Once, for someone new: the three modes, where the
  thinking comes from, what the computer has to allow, and one thing to try in
  each. Every step can be skipped. The home tour now starts after it.
- **On-device cleanup for Dictate**, each rule its own switch: punctuation,
  filler words, backtrack ("actually", "no wait", "scratch that"), spoken lists
  and numbers.
- **A mic button beside Flow's orb** and a `set_dictation` tool, so "turn on
  dictation" works by voice with every brain, coding agents included.
- **Put my clipboard back** in Settings > General > Typing at cursor. On by
  default, as before; off, typed text stays on the clipboard.
- **AI polish for Dictate**, off by default: after cleanup, Dictate's brain (an
  API model or a coding agent, Flow's unless you pick another) rewrites what
  you said in a Natural, Casual or Formal tone, typed as it streams in. If it
  fails or sends nothing for 25 seconds, the cleaned-up words are typed
  instead; if it stops partway, what was typed stays and all of it goes on the
  clipboard.
- **Edit by voice.** Select text, and with Dictate open say what to change
  ("make this formal", "translate to Spanish"); the orb says **Editing
  selection** and the selection is replaced with the result, using Dictate's
  AI. The selection is read through the system's accessibility API only, never
  copied, and read again at the end: no longer selected, what you said is
  typed as dictation. Apps that do not share their selection that way, and
  Wayland, get your words typed. A selection over 20,000 characters says so on
  the orb instead of being sent.
- **Dictionary and snippets** in Settings > Dictate > Words: names and jargon
  spelled your way, and a phrase said alone that types its full text.
- **Spoken commands**, each its own switch: "press enter", "new line", "new
  paragraph", "undo that" and "stop dictating", which closes Dictate.
- **Undo on the orb.** After Dictate types, the orb offers Undo for a few
  seconds; it takes the words back the way "undo that" does.
- **Dictate history** in Settings > Dictate > History: each dictation kept on
  this machine for a day, a week, a month or forever (or not at all), with
  copy, insert again and delete.
- **OpenLive opens where you left it.** The mode, the chat you had open
  (when it still exists) and the Settings tab come back on the next launch,
  already there in the first frame, and the window comes back maximized or
  fullscreen if it was, on a screen that is still connected.
- **Reset local data** in Settings > About erases the OpenLive folder and the
  app's browser storage, after a native confirm, and restarts fresh. Coding
  agents keep their own sessions and logins; a usage-data opt-out and your
  Open at login choice stay.
- **Open at login is on by default** for the installed app, set once on its
  first launch from where it was installed: an Applications folder on macOS,
  the installer on Windows, an AppImage kept outside Downloads on Linux. Run
  from the DMG or a download, it waits for that launch. Settings > General
  turns it off, and it stays off.
- **Four more coding agents: Gemini CLI, GitHub Copilot, Kiro and Pi.** Install,
  sign in, pick them per conversation or for Flow, and talk, like the others.
  Copilot is in public preview. Pi runs through the `pi-acp` adapter, which drops
  OpenLive's tools, so OpenLive hands them to Pi through a small extension of its
  own for each session instead, without touching Pi's settings or your project
  (needs Pi 0.99 or newer). An agent that is not signed in now says so, with the command to
  run, instead of a protocol error.
- **Anonymous usage sharing, with one switch.** The desktop app shares which
  features get used, errors and speed, as numbers and fixed labels. Never what you
  say or type, your files, names, window titles, keys, model ids or error text. A
  card on first run says so, and nothing is sent before it has been shown. Turn it
  off in Settings → Privacy (which also shows the install ID and a random anonymous
  name made from it, and links the full event list), or start the app with `OPENLIVE_TELEMETRY=0` or
  `DO_NOT_TRACK=1`, which sends nothing at all. Turning it off in the app, in Settings
  or on the first-run card, sends one last anonymous event saying so (it asks for no
  named profile), then nothing, and the screen shows the install ID and name gone at
  once. If the choice cannot be saved to disk, a marker file keeps sharing off at the
  next launch. Development builds and builds from source send nothing. Every
  event and field is listed in [docs/TELEMETRY.md](docs/TELEMETRY.md), and a test
  keeps that list in step with the code.
- **A privacy policy.** [docs/PRIVACY.md](docs/PRIVACY.md) says in plain English what
  the anonymous usage data is, why it exists, where it is stored, what is never
  collected and how to turn it off. Settings → Privacy and the
  first-run card link to it.
- **Rare, quiet feedback prompts.** After a Flow session or a call with at least two
  answered turns, a small card in the main window asks "How was that?" with a thumbs
  up or down and, after a thumbs down, one row of fixed reasons to tap. Once the
  install has been used on seven days, it also asks how likely you are to recommend
  OpenLive, 0 to 10, at most every 90 days. Never in the first two days, at most one
  prompt a week, never two on one day, nothing for 30 days after two that were
  ignored, never during a session, never while sharing is off, and every card has a
  "Don't ask again" that sticks (Settings → Privacy → Ask for feedback changes it).
  Answers are fixed choices, never text, and every limit is listed in
  [docs/TELEMETRY.md](docs/TELEMETRY.md).
- **Request deletion.** Settings → Privacy → Your anonymous name has a Copy button, and
  **Request deletion** opens a draft email to privacy@openlive.dev with that name in it.
  Nothing is sent until you send the email. Turning sharing off deletes the name, so
  Settings and the privacy policy say to copy it first if you want past events
  deleted. The privacy policy now names the retention period (24 months, then
  deleted), the contact and your rights.
- **Report a problem.** Settings → Privacy opens a GitHub issue with your version,
  OS, provider and last Flow failure already filled in. Nothing is sent until you
  submit it.
- **A choice for the screen lock.** Locking the screen still closes Flow and ends a
  call by default. Settings → General → Screen lock has a switch to keep them going
  while the screen is locked (macOS and Windows). Sleep always ends them.
- **A coding agent in a call can look, use the clipboard, open links and
  remember.** It gets the call's own `look`, `clipboard_read`,
  `clipboard_write`, `open_url` and `remember` over a local MCP server: the same
  tools the built-in brain runs, shown the same way. Facts either brain
  remembered reach both. Looking, the clipboard and opening a link now show a
  chip with either brain. Claude Code calls OpenLive's tools, in a call and in
  Flow, without asking first; Codex skips the ask for the ones that only read,
  and when it does ask, the ask names the tool ("OpenLive's open url"). A
  resumed session shows those calls the way it did live, not as raw cards.
- **Flow shows a coding agent's own work.** When Claude Code reads, edits or
  runs something, the orb says so ("Reading src/app.ts"), and the session file
  keeps it next to Flow's own tools.
- **Listening sounds (experimental, opt-in, Settings → Voice → Turn-taking).** While you
  talk at length, a quiet "mm-hmm" or "yeah" (in the session language) in the
  reply's voice at a pause the agent is waiting through, with the built-in
  model or a coding agent. Never after a question, never over your voice, never
  in the transcript. Calls only, not Flow.
- **Replies read the way a person says them.** Every voice now reads numbers,
  ordinals, dates, times, prices, percentages, units, ranges, phone numbers,
  emails, web addresses, file names, version numbers, code names, initialisms
  and symbols as words in your session language: "$1,200.50" is "one thousand
  two hundred dollars and fifty cents", "2026-09-25" is "September
  twenty-fifth, twenty twenty-six", "v1.2.3" is "version one point two point
  three". The transcript still shows what the assistant wrote. English is
  covered in full; the other nine languages get numbers, decimals, ordinals,
  dates, times, money, percentages and units.
- **Captions keep time with the voice.** The live caption and the transcript
  now show each word as it is spoken, placed on the voice's own audio and its
  pauses, instead of at an even pace over the sentence. A spelled-out number
  or price takes as long on screen as it does to say, and Chinese and Japanese
  captions reveal character by character.
- **Your words keep their timing.** Each spoken turn, in a call and in Flow,
  is saved with when you said every word: Parakeet and Nemotron's own word
  times, or, from Whisper, Moonshine and Canary, times placed on your audio.
  Nothing on screen changes and no turn waits longer; they are there for
  telling speakers apart later.
- **Pronunciation dictionary.** Settings → Voice → Pronunciation lists names
  and words with how to say them ("Nginx" as "engine x"), for every language
  or one, matching case or not, whole words or inside words, with a button to
  hear each one. It applies from the next reply.
- **Voice regression check.** `pnpm voice:regress` renders 14 replies through
  the app's own sentence chunking, synthesis and trimming, and fails when the
  joins between sentences drift from one render of the whole reply: pitch step,
  pause, loudness step, the pitch a sentence starts on, lead and tail silence,
  length, and NaN, clipped or silent audio. Pull requests that touch the voice
  path run it on Kitten nano and in-browser Kokoro; every CI engine runs nightly.
  Kitten renders the corpus three times and gates on the pooled result, so its
  run-to-run noise never fails a pull request.
  Matcha runs nightly too, and the default Piper voice locally.
- **Voice engine bake-off.** `pnpm voice:bakeoff` weighs a candidate voice
  engine against the shipped ones on your own computer: first audio and
  real-time factor on the execution provider the agent's benchmark picks,
  the regression's join metrics, word error rate through Parakeet, a UTMOS
  quality score, whether tags like `[laugh]` are performed (an AudioSet
  tagger), languages, size and RAM. Its first run weighed Chatterbox-Turbo
  (MIT, the one open expressive engine with an ONNX build) on an M4: it laughs
  on cue and reads as clearly as Kokoro, but its first audio took 5.0 s against
  Supertonic's 0.36 s and it renders slower than real time, so no engine was
  added.
- **Model licenses in Settings → Voice.** Every speech engine's card now names
  its model's license, and Supertonic's links to its OpenRAIL-M terms, which
  forbid some uses. Piper shows each voice's license in its Model menu.
- **Models with a restricted license are opt-in.** Pocket TTS, your cloned
  voices and the Piper voices whose own data is research-only, non-commercial,
  share-alike, AGPL or of unknown license (lessac, amy, ryan, daniela, tom,
  upmc, paola, pratham, priyamvada, rohan, xiao_ya, huayan) are locked in
  Settings → Voice; picking one says what its license limits, links it, and
  asks you to allow them. A Piper voice is judged by its own data, so Thorsten,
  Kerstin, Ramona, Riccardo, Siwis, Davefx, Sharvard, Faber, Cadu, Tugão,
  LibriTTS-R and Chaowen stay open whatever voice they were fine-tuned from, as
  do Nemotron Streaming (NVIDIA Open Model License) and Nemotron 3.5. OpenLive
  never switches to a locked one on its own: not as a default, not on a
  language switch and not as a fallback. An engine you already use keeps
  working, with a note.
- **Native voices pick where they run on your machine.** OpenLive checks your
  device (CPU, cores, memory, GPU, OS) and, after a native speech engine's first
  use, benchmarks it on the CPU and on each accelerator your machine and the
  speech runtime support (CoreML on a Mac). An accelerator is used only when it
  is at least 20% faster there; until then, and on any failure, the engine runs
  on the CPU. Each benchmark runs in a separate process, so an accelerator that
  crashes during one never takes OpenLive down with it. Threads per engine follow your core count instead of a fixed
  number. Settings → Voice shows your device and, per engine, where it runs and
  why, with an Auto / CPU / accelerator choice and "Re-run benchmark". All of it
  stays on your machine.
- **Supertonic runs on your computer's GPU in the desktop app.** Download it
  once under Settings → Voice → Text-to-speech → On this computer, and the
  agent speaks Supertonic replies with the same voice the browser would, on
  whichever of your CPU and GPU it measures faster (WebGPU or CoreML on a Mac,
  DirectML or WebGPU on Windows, CUDA on Linux when installed). If it cannot
  run, the browser's Supertonic takes over for the call in the same voice.
  Every engine card now says where it runs: the browser (WebGPU or WASM) or
  this computer and on what.
- **Voiceprint (experimental, off by default).** Settings → Voice → VAD →
  Voiceprint can learn your voice from about 15 seconds of reading, on the
  desktop app's local agent (CAM++ by 3D-Speaker, Apache-2.0, 28 MB). "Only
  me" then lets only your voice start a turn or cut in while the agent talks:
  other people in the room and the agent's own voice through the speakers are
  ignored, and a reply they paused goes on. Soft speech over the agent that
  used to be taken for its echo now cuts in once it is recognized as you.
  "Label voices" instead marks each turn in the transcript as you or another
  voice. The voiceprint stays on this computer and can be deleted in
  Settings; push-to-talk always goes through (labelled too), and without the
  agent or an enrollment everyone is heard as before. A busy page no longer
  lets another voice through while the agent's answer is on its way, another
  voice no longer raises the level your own must clear, and the enrollment bar
  moves while you read.
- **Side talk (experimental, off by default).** Settings → Voice →
  Turn-taking → Side talk can have the agent skip what you say to someone else
  in the room ("did you feed the dog?"), on the desktop app's local agent
  (Paraphrase Multilingual MPNet, Apache-2.0, 296 MB, all ten languages). A
  sentence it takes for side talk gets no answer, a reply it paused goes on,
  and the transcript shows it with a button to send it anyway. When unsure, it
  answers; push-to-talk, answers to the agent's questions and a sentence naming
  OpenLive always go through, and if the agent can't be reached everything is
  answered as before. It stays off by default because in our tests it caught
  only about one in five English side talk sentences.
  "Judge only" judges every sentence and still answers all of them. Flow shows
  a dropped sentence on the orb with "Send it" too. An opt-in judgment log
  (off by default) keeps each judged sentence's words, the reply before it and
  how it sounded (loudness, pitch, pace and timing, never the audio) on this
  computer only, the newest 5,000; Settings shows its size and deletes it.
  "Send it" and a new "Not for you" under a spoken turn (which also stops the
  reply to it) mark what the check got wrong, and `pnpm addressee:train` turns
  the log into your own head, used only when it beats the shipped one on your
  own sentences without ignoring more of what you say to the app.
- **Experimental tags in Settings → Voice.** Voiceprint, Side talk and
  Listening sounds each carry an "Experimental" tag, read with the control's
  name, and a line on what it does and where it falls short. The transcript
  calls other voices "Other voice 1" and a dropped sentence "Taken as side
  talk", since both are the checks' best guess.
- **Latency in the call.** The top bar of a call shows the median time from the
  end of your speech to the reply's first sound, and its popover the median and
  p95 of each stage: transcription and end of turn, the model, and the voice.
- **Talk to OpenLive in ten languages.** Settings → Voice → Language picks
  English, Spanish, French, German, Italian, Portuguese, Hindi, Chinese,
  Japanese or Korean. Speech recognition, turn-taking and the voice follow it,
  and the assistant replies in it, in calls and in Flow. Engines that cannot
  speak it are greyed out; switching swaps them for ones that can and offers
  any download they need.
- **Every speech engine comes in sizes.** Each engine has a Model menu with its
  sizes, speeds, languages and license: Parakeet from 110M to 0.6B fp16 plus
  the multilingual v3, Moonshine tiny, Nemotron at 80 to 1120 ms, the
  multilingual Nemotron 3.5, Kitten micro and mini, and Pocket fp32. New
  engines: Canary, Piper voices in eight languages, Kokoro on the CPU and
  Matcha.
- **Native speech engines.** The voice service can download and run five
  optional sherpa-onnx models on this machine: Nemotron (streaming), Parakeet
  and Moonshine for speech to text, and Pocket TTS and Kitten TTS for speech,
  streamed as it is generated. Each is its own download and can be deleted
  again. They run off the main thread, so live calls stay responsive.
- **Calls and Flow can use the native speech engines.** Nemotron transcribes
  while you talk, so your words are ready about as soon as you stop; Pocket TTS
  and Kitten TTS start speaking before the sentence is fully synthesized. An
  engine that is missing or unreachable switches the call to Whisper or Kokoro,
  with one notice; a one-off hiccup falls back for that turn only.
- **Pick the native engines in Settings → Voice.** Speech-to-text and
  Text-to-speech list every engine with its size, license and whether it is
  downloaded, with download progress, cancel and remove in place. Pocket TTS
  and Kitten TTS get their own voices and a preview. Settings search finds them
  by name.
- **Ollama server address.** Settings → Models → Provider takes the address of
  the Ollama server (default `http://localhost:11434`), for Ollama on another
  machine or port. Chat, Flow and the model list use it, and an unreachable
  server is named by that address. An address on this computer saves at once;
  any other asks first in a native dialog in the desktop app, since it receives
  screen content, and cannot be set from a plain browser.
- **Screenshots reach models that see, on every provider.** Groq, Gemini,
  OpenRouter, xAI and the other Chat Completions providers now get the pictures
  a tool returns. A model that cannot see gets the vision model's description
  instead, when one is set in Settings → Models, and otherwise a plain note that
  a picture was not sent, so it never claims to see it.

### Removed
- **Mini mode.** The floating always-on-top call bar, its tray item and its
  global talk hotkey (Settings → General → Mini mode) are gone. A call now shows
  on the orb above the dock whenever the OpenLive window is minimised or hidden,
  with mute, open and end. Closing the window ends the call.
- **Flow's "Let me talk over it" switch.** Speaking always stops Flow now.
  Saved settings that still carry it load as before.
- **A call's push-to-talk switch, its Space key and Settings → General's Hold
  to talk or Toggle choice.** A call talks the way you set in How you talk:
  hands-free, or the push to talk key and the call's Hold to talk button. With
  push-to-talk on before, How you talk starts as Push to talk.

### Changed
- **Every mode's History is called History.** Chat's drawer, the hero button,
  the call's top bar and lobby, the shortcuts sheet and the palette said
  Sessions or Resume; Flow's list said Recent. Dictate's search shows from the
  first dictation, as Chat's and Flow's do. Deleting one Flow session no
  longer asks first: it hides behind an Undo toast, as in Chat and Dictate.
- **Settings tabs share one shape.** The nav reads Chat, Flow, Dictate, as the
  switch does, and each tab goes: status, Trigger (How you talk), Who
  answers, Shared settings, what only that mode has, History. Chat gained its
  status, How you talk, Who answers and shared rows; Flow's closing paragraph
  became the Shared settings section.
- **Flow's home asks for the microphone too.** The pills Dictate's home uses
  now show on Flow's for a missing microphone or Accessibility.
- **"Who answers" in Chat.** The home and the call setup said "Talk to".
- **Skip setup asks first everywhere.** Flow's setup and Dictate's first run
  confirm a Skip, as Welcome and the tours do.
- **One voice for errors.** Plain and short, with contractions, in every mode:
  "Couldn't reach the model", "You're offline". The microphone failing reads
  the same in a call, on Flow's orb and on Dictate's. Dictate's orb badge says
  Listening, as Flow's does.
- **Show me around again.** Settings > About's **Replay tours** became **Show
  me around again**, under Getting started: after a confirm, Welcome, Flow's
  setup, Dictate's first run and every tour play again, as for someone new.
  Welcome opens once Settings closes (and waits out a call); a mode's first run
  shows the next time its home does.
- **The app's remembered state lives in the OpenLive folder.** The voice
  pipeline, push-to-talk, per-chat agent and folder, per-agent model picks,
  recent folders, first-run and tour flags, and open sections moved from the
  browser's storage into `state/ui.json`, so a backup of the folder has them
  and clearing Chromium's profile no longer loses them. Each moves over once,
  on the first launch of this version.
- **Settings, regrouped.** General leads, then **Modes** (Flow, Dictate,
  Chat), **Intelligence** (Models, Agents, Capabilities, Memory), **Voice**
  (Voice, Speech engine) and **App** (Privacy, About), each with a line short
  enough to read whole. A narrow window folds the list to icons, each named on
  hover.
- **Typing at cursor moved to General.** Paste or type and the Advanced
  timing now live in Settings > General, shared by Flow and Dictate; Flow
  links there. Saved choices carry over.
- **Pastes hold their modifier 50 ms, down from 100.** A setup still on the
  old 100 ms default moves to 50; any other value you set stays.
- **A shorter tray menu.** It reads: the status in plain words with the Flow
  hotkey (**Flow is ready · Double-tap ⌃**), **Open OpenLive**, **Start Flow**,
  **Settings…** and **Quit OpenLive**. **Flow armed** moved to Settings > Flow
  as **Listen for the Flow hotkey**; **Flow settings…** is gone, and
  **Settings…** opens Settings.
- **Computer use keeps the prompt cache warm.** Only the newest window state
  (element tree and picture) goes to the model, after the conversation and
  never into it, and the app in front no longer rides in the system prompt, so
  every step reuses the cached conversation instead of resending it. Window
  pictures go as JPEG when that is smaller, about half the bytes.
- **Hidden windows stop polling.** Settings' permission checks and refreshing
  lists wait while the OpenLive window is hidden or minimised and catch up the
  moment it is back.
- **Released builds no longer let a page open Flow.** The page trigger that
  opens Flow as a double Ctrl would is registered only in dev builds, where
  tests use it, so no script in the app window can turn the mic on.
- **A cough or a "mm-hmm" no longer cuts the voice off.** In a call and in Flow,
  a sound over a reply pauses it at once, and it goes on from the same word
  when the sound was a cough, a laugh, a bump or a backchannel ("yeah", "okay",
  "right", "uh-huh", and their equivalents in every session language). Any
  other word, or talk that runs on, stops it as before. A cough while the
  agent is still working no longer cancels its work. A laugh of any length
  ("ha", "hahaha", "jajaja", "哈哈", "ㅋㅋㅋ") and a throat sound ("ugh",
  "ahem", "hmm") count as sounds too, in every session language. Only what you
  said in full decides, so a laugh half-heard as words no longer cuts it.
- **Answering an ask by voice is instant.** A spoken "yes" or "no" to a
  permission ask, in a call or in Flow, goes through the moment you stop
  instead of waiting out the pause for more. Once the question has been said,
  the orb shows it is waiting on you rather than still speaking, and Flow's
  question card has a Stop button.
- **A voice that is not downloaded says so.** When the picked speech or voice
  engine is not on this computer yet, its card in Settings → Voice reads "Not
  downloaded, using Kokoro" (or whatever stands in), and the call lobby offers
  the download next to Start. The fallback no longer logs an error.
- **Settings opens on General and goes back where you came from.** The close
  button is now "Back to Chat / Flow / OpenLive / call" at the top of the
  sidebar; Esc and Back still work.
- **API mode answers only from the provider you chose.** When the chosen provider
  had no key, Chat and Flow used to answer from another provider that had one,
  while Flow said it was not set up. Now every screen and every turn resolve the
  choice the same way: no key means not ready, with the fix in Settings.
- **Newer on-device voice runtimes.** Live voice now runs on ONNX Runtime Web
  1.30, Transformers.js 4.3 and voice activity detection 0.0.31, and voice
  cloning on sherpa-onnx 1.13.8. The files the voice detector loads now always
  match the runtime it was built against.
- **Voice detection runs Silero v6.2.** It makes fewer mistakes on noisy
  rooms, soft or unusual voices and phone-quality mics, at the same speed.
  Settings → Voice → VAD can switch back to v5.
- **One "Who answers you" choice, set once.** Your API key or a coding agent
  you already use, picked in Settings > Models (and in Welcome), is the
  default that new chats, Flow and Dictate's AI polish start with. A coding
  agent shows only when it is set up, with its sign-in and version; the rest
  sit on one "Not set up" line that goes to Agents, and its model and effort
  fold under Advanced. Flow can be **Same as default** or have **Its own**,
  and Dictate's AI polish and commands **Same as Flow** or **Its own**, asked
  once, under AI polish. Chat's "Talk to" lists the same two groups, Flow's
  home shows who answers and whether it is ready, and the same words are used
  everywhere. Until you pick otherwise, everything answers as it did.
- Flow's first run is only its access step: who answers is the default now.
- **Each mode's home is where you use it, Settings is where you set it up,
  and nothing is in both.** Dictate's home has the on/off switch, whether it
  is ready (with the fix when something is missing), how to start in your own
  keys, and your whole history: search, copy, insert again, delete, and
  **Show more** for a long one. Settings > Dictate keeps its trigger, cleanup,
  AI polish and its tone, who answers it, words, commands, and how long
  history is kept with **Clear all**, under one line that says whether
  Dictate is on and links to its home. Flow's on/off moved from Settings >
  Flow to Flow's home the same way.
- **One description of each mode, everywhere.** Chat is a voice call with
  your AI; Flow is asking your computer, from any app, which can act for you;
  Dictate is voice typing into any text box, with no AI unless you turn on AI
  polish. The mode switch, Welcome, the homes, the first tour, Settings and the
  command palette all say the same thing, with your own keys.
- **Dictate's first visit** walks you through it on its home: what it is and
  turning it on, then a box right there to try it in. Skippable.
- **The tray turns Dictate on and off**, under a line that says how it stands
  and its key, and the window follows at once.
- **Flow's switch stays as you left it.** Turned off on Flow's home or from
  the tray, Flow stays off when OpenLive restarts; the tray now has **Turn Flow
  on** and **Turn Flow off** next to Dictate's.

### Fixed
- **Deleted means gone from disk.** A deleted or expired dictation stayed in
  `dictations.jsonl` until dropped lines outnumbered kept ones, and a deleted
  conversation's words stayed in the database's free space. Now a delete,
  once its Undo passes, Clear all, and History's keep each remove dictations
  from the file at once, through a temp file and a rename under a lock, and
  the database overwrites what a deleted conversation held.
- **A tour you didn't finish comes back.** A tour counted as seen when its
  screen went away under it, from a mode switch or the app moving on by
  itself. Now only Done or a confirmed Skip does; otherwise it plays again
  the next time its screen shows, as after a click outside.
- **The tray says whose the orb is.** With Dictate's download offer on the
  orb, the tray read **Flow is open**. Now it reads **Dictate is open**, as
  it does while Dictate listens, and Flow's line says Flow is ready.
- **Clear all is off when there's nothing it can delete.** With only the open
  conversation, or only the running Flow session, left, Settings offered
  Clear all and then did nothing. Now the row says that one stays and the
  button is off, the same in Chat, Flow and Dictate.
- **Each mode's download offer names only what it uses.** Dictate's offer
  counted the voice it never speaks with, about 625 MB in all. Now Dictate
  asks for speech recognition and turn-taking, Flow adds the voice only when
  it speaks its replies, and Chat asks for the full set, each with its own
  size.
- **"Using Whisper" only when it is.** A native speech engine that could not
  run said Whisper took over even when Whisper was not downloaded. Now it says
  Whisper can stand in once it is downloaded, and the session asks to download
  it, with the size.
- **Dictate's first-run cards keep your place on the keyboard.** Continue and
  Back move focus to the next card's heading instead of dropping it to the
  page, so a screen reader reads the new card and Tab goes on from there.
- **A deleted dictation can come back.** Delete on Dictate's home used to
  remove it at once with no way back. Now the row hides and a toast offers
  **Undo** for a few seconds first, as a chat and a Flow session do.
- **Nothing else downloads a model without asking either.** A voice or
  language switched mid-call, and Whisper standing in for a native engine,
  used to fetch its weights on the next sentence or utterance. Now the call
  keeps the voice or model it has and asks in place, with the size: in the
  call, on Flow's orb, or at Dictate's next start. A voice preview in Settings
  > Voice and a clip to transcribe for a cloned voice ask in place too,
  instead of failing, and **Download models now** in Settings > Speech engine
  names what it downloads and its size. The model workers refuse any file
  nobody agreed to.
- **Dictate's errors name Dictate.** When the keyboard helper did not load or
  the key listener stopped, Dictate's home and settings said "Flow can't hear
  the keyboard" or "Flow's key listener stopped". Each mode now names itself,
  and How you talk, which both share, says OpenLive. The orb's download offer
  as Dictate starts closes with **Close Dictate**, not Close Flow.
- **The home tour after Welcome skips what Welcome just showed.** Right after
  Welcome's Done, it no longer repeats the three modes and the agent picker.
- **A click outside a spotlight tour does what it was meant to.** It closes the
  tour and reaches the button or field it landed on, instead of only closing.
- **Flow setup says when API mode has no key yet.** Next to **Start using
  Flow**, with a link to Settings > Models; finishing setup still works.
- **The mode switch takes clicks over Flow's setup again.** In the packaged
  app, a click on Chat or Dictate there was taken as a window drag.
- **Dictate's home says to turn it on first** when it is off, before holding
  its key, and the Access rows' Allow buttons line up whether or not a row has
  a ⋯ menu.
- **The voice models never download without asking.** Pressing **Start** in
  Chat with the on-device models missing used to begin a few hundred MB of
  Whisper, Kokoro and Smart-Turn on its own. Start now asks first: which models,
  their size read from the model host's own file list, and where they are kept,
  with **Download and start** or **Cancel**, then the progress, and **Try
  again** when offline or when the download stops. Flow and Dictate ask on the
  orb the same way when they open with the models missing, and nothing else
  (a launch warm-up, a fallback engine) downloads them unasked.
- **The tray names the push-to-talk key the key listener really watches.** It
  said Hold Fn while a QA run listened to F18; it now follows the registered
  key in both modes.
- **A hold on a selection that heard nothing says so at once.** Dictate's orb
  flashed **Editing** for half a second before **No words heard.**; it says
  Editing now only once there are words to edit with.
- **A missing key or agent is named before the voice models download.** Chat's
  pre-call setup used to say so only once the download was done; Flow's home
  now says **no key yet** on its brain chip too, instead of a model name.
- **Dictate in languages other than English.** A capital and a full stop in the
  script's own mark (`。` in Chinese and Japanese, `।` in Hindi) where the speech
  engine left none; word counts that are right in Chinese and Japanese; the
  dictionary finds a name written against them with no spaces; and Settings >
  Dictate marks the cleanup rules and spoken commands that are English only.
- **Clicking Flow's orb no longer brings OpenLive's main window to the front** on
  macOS. Any button on it (Stop, Hands-free, Close, the mic) used to make OpenLive
  the active app, pulling the main window over whatever you were working in.
- **Dictate no longer types into nothing.** With no text box in focus (Finder
  in front, a list, a button), the words go on the clipboard and the orb says
  so. Where the system cannot tell what has focus, Dictate types as before.
- **Closing Dictate goes back to how things were.** Talk right after the
  close no longer opens a Flow turn: with Flow closed the microphone closes,
  with Flow open Flow listens again, and a sentence caught mid-way at the close
  is dropped.
- **Dictate's first hold keeps its first words.** The speech engine takes a
  moment to start, and words said before it was up were lost, most often on
  the first hold after launch. Everything said from the moment the key goes
  down is now kept and written down once the engine is up, with **Getting
  ready** on the orb meanwhile. Words heard that still cannot be written down
  are said so on the orb, never dropped quietly.
- **No Flow card flashes as Dictate's orb leaves.** With Flow closed, a Flow
  problem (no brain set up, say) could show its card for a moment as a
  Dictate-only session ended. Flow's cards now show only while Flow is open.
- **Flow's reply shows on the orb when it is not said out loud.** With Say
  replies out loud off, or a turn gone quiet, the reply is written in the
  caption strip, wrapping and scrolling, until the next turn.
- **Other websites can no longer use OpenLive's local servers.** A page open in
  your browser could send a plain-text request to OpenLive on this computer and
  have it rewrite text with your key or coding agent, or add to your history.
  Every request now has to come from OpenLive itself, or from no browser at all.
- **The voice no longer changes pitch and pace from line to line.** Every voice
  engine sounds a little different on a short piece of text than on a long one,
  and a reply was spoken in many short pieces, so a short line ("Anything
  else?", the line before a tool) could jump in pitch or speed up. After the
  first sentence, which still starts as fast as before, the reply is now spoken
  in fewer, longer pieces: sentences wait while there is audio ahead to play,
  as long as this computer's measured speed allows, and a short last line goes
  with the piece before it. In a call and in Flow, for every voice and brain.
- **A buzz under the voice is gone.** With Kokoro on the agent and Kitten, a
  low buzz could play for a few seconds under the next sentence, and their
  output played louder than other voices from a constant offset in it. Each
  piece now stops exactly at its end, and the offset is filtered out.
- **"You're up to date" no longer pops up on its own.** After Check for Updates
  found a version, a later automatic check that found nothing could still open that
  message. It now appears only for a check you asked for.
- **A model picked in Settings ran as the default one.** Choosing a model
  before ever choosing a provider saved the model alone, so Chat and Flow
  kept running the provider's default while the picker showed your choice.
  The model is now saved with the provider it was picked from.
- **A model already saved alone still ran as the default one.** Settings saved
  that way before the fix above now run the model you picked, on the one
  configured provider that offers it.
- **Flow had no shared memory.** Neither brain in Flow could use OpenLive's
  `remember`, so Claude Code in Flow wrote its own memory files. Flow now offers
  chat's own `remember` to both brains, tells each what it already holds, and
  tells a coding agent to save there and never in its own files.
- **Flow history called a stopped ask a failure.** A tool stopped while its
  permission ask was open read "It did not work"; it now reads "Stopped", for
  either brain.
- **A declined Flow action stayed refused in later turns.** The brain read an
  earlier "no" as a tool that cannot work and refused a new request without
  asking. The refusal now says the tool works and a new request is asked
  afresh, and a request made mid-turn after a no is asked again too.
- **A busy computer switched speech-to-text to a much slower Whisper.** A native
  engine slower than 12 s fell back to an in-browser Whisper that was not even
  loaded, and the turn took about a minute. Until Whisper is loaded, the native
  engine now gets as long as that fallback would take.
- **Nemotron streaming lost short answers and last words.** A lone word like
  "Sure" came back empty, and the 560 ms and 1120 ms variants dropped the last
  word of a sentence ("...ten minutes" for "...ten minutes, please"). The
  silence fed after speech is now sized from each variant's chunk, an empty
  result gets up to 2 s more before it stands, and a word's time never lands
  past the end of what was said. A lone "No" (and "Yeah" on the 80 ms one) the
  English models still never return; Nemotron 3.5 does.
- **Speed checks spent hours on accelerators that never finish.** CoreML ran
  the full two minutes on every Piper voice and on Pocket before giving up. An
  accelerator now gets CPU's own time twice over plus 20 s, and once it fails
  or times out on one variant it is skipped for that model's other variants on
  this device. It is still used only when it is 20% faster than CPU.
- **Deleting a chat left its settings behind.** Its agent, folder, cut and
  session keys now go with it.
- **Settings search stopped short of Voiceprint, Listening sounds and Side
  talk.** It opened their stage and left the row below the fold; it now
  scrolls to the row itself.
- **Settings showed stale model state.** A model installed or removed in
  another window or from Flow now shows when Settings opens or regains focus.
- **The Smart-Turn card claimed ~12 ms.** It runs on the CPU in a WebAssembly
  worker at about 250 ms per check, and now says so.
- **A late tool call from a stopped agent turn ran in the next one.** When
  Claude Code calls an OpenLive tool after its turn was stopped, in a call or
  in Flow, the call is now refused. Other agents send no call id, so theirs
  still run under the current turn.
- **Resuming a Flow session forgot a stopped last request.** The stop is now
  written to the session, so the brain is told again that it was cancelled,
  and history shows "You stopped it".
- **Flow history said an unanswered permission ask "did not work".** It now
  reads "No answer".
- **Calls could claim actions no tool took.** The rule Flow follows, never say
  something is done unless a tool did it, now reaches both brains in calls too.
- **A stopped request came back on the next turn.** Stop, close, hang-up or a
  barge-in mid-turn left the request in the brain's history unanswered, so the
  next unrelated turn carried it out (Claude Code opened Calculator after the
  user stopped it). Both brains are now told the request was cancelled and must
  not be done unless asked again, in chat and Flow and across a hang-up; a
  coding agent is no longer resent it, and a tool call it makes between turns
  is refused.
- **A refused Flow action had the brain nag about settings.** The tool result
  told it to point the user at Flow's settings right after they said no. It now
  says they declined this time and not to retry or ask, and the same turn does
  not ask again.
- **Flow's history said a quiet reply was spoken and a refused tool failed.**
  A reply Flow only showed now reads "Shown, not spoken", and a tool the user
  refused reads "You declined".
- **Claude Code kept what the user asked it to remember to itself.** It wrote
  its own memory files, so the built-in brain never learned it. A coding agent
  in a call is now told to use OpenLive's `remember`, which every brain reads.
- **Flow claimed actions it never took.** Side talk sent on with "Send it"
  ("Hey Sam, can you grab the mail") got "done, mail retrieved". Flow's rules
  now forbid saying something is done unless a tool did it, and a sentence sent
  on from side talk reaches either brain marked as maybe meant for someone else.
- **A slow transcription could send a turn over a playing reply without
  cutting it.** The old reply played through, then the new answer. A turn
  committed while a reply plays now cuts it as a barge-in does, at the word
  being voiced.
- **A soft talker could be dropped by their own first words.** Silero trails a
  soft voice's onset, and those words counted as room noise while the engine was
  idle, lifting the noise gate over the rest of the sentence. The floor now goes
  back to where it stood before each segment's audio began.
- **Words said while another sentence finalized could vanish.** When the
  agent's voice leaked back into the mic at that moment, the waiting words were
  dropped as if they were the echo. Only the echo is dropped now.
- **A coding agent remembered replies the user never heard.** Cutting in on
  Claude Code, Codex or any agent cut the transcript, but the agent kept its whole
  reply in its own session and answered as if it had been heard. Its next turn
  now starts by saying what was heard, in chat and in Flow, and in chat after a
  hang-up and reconnect too, as the built-in brain's history already did.
- **A coding agent without image support could not see the camera.** With a
  vision model set in Settings, the built-in brain saw through it, while an agent
  that takes no images was told to ask the user instead. It now gets the vision
  model's report too.
- **Flow's orb showed nothing while a coding agent used Flow's tools.** It now
  switches to the tool at work, as it does for the built-in brain.
- **Numbers with dots for thousands were read as versions.** German "1.500.000
  Leute" was "eins Punkt fünfhundert Punkt null". In German, Spanish, Italian,
  Portuguese and French a dotted number now reads as the number it is ("eine
  Million fünfhunderttausend"), as do French spaced groups (1 500 000) and Swiss
  apostrophes (1'500'000). Versions (v1.2.3, and 1.2.3 everywhere), addresses
  (192.168.0.1) and dotted dates (26.09.2026) read as before. In English, where
  "." is the decimal mark, 1.500 is still one point five zero zero.
- **Phone numbers were read as ranges.** "555-0123" was "five hundred fifty-five
  to zero one two three". A phone now reads digit by digit, a pause between its
  groups, in every language: 555-0123, (555) 123 4567, 555.123.4567, +49 30
  12345678, and "ext. 89" in English. Ranges such as 10-20, 1990-1995 and
  100-1000 still read as ranges, and ISO dates as dates.
- **Hanging up mid-reply saved the whole reply.** Ending a call while the voice
  was speaking kept everything the model had written, heard or not. The saved
  reply now ends where the voice stopped, and nothing is voiced after hang-up.
- **Interrupting a reply saved the rest of its sentence.** The live transcript
  kept only what was said, but after a reload the chat had the whole sentence
  that was playing. Both now end at the word being said when you cut in.
- **Short captions with a price or a date showed all at once.** "$1,200.50 on
  2026-09-25" is three words on screen and four seconds of speech. The live
  caption now reveals every line word by word, and a new line no longer flashes
  whole before its first word.
- **Tables and bullets were read out.** A table's bars and rule lines, box
  drawing and bullet characters reached the voice. Between words they are now a
  pause, at an edge nothing, in every language. The transcript still shows them.
- **Talking over a reply waited out the mid-thought hold.** A short "stop, just
  say hello" said over the agent sat up to four seconds before it was sent. What
  you say over a reply now goes as soon as you stop.
- **Piper and Matcha sentences joined at the wrong pause.** Depending on the
  voice, sentences ran into each other (17 ms apart) or sat almost 0.2 s apart,
  where one render pauses about 75 ms. Each sentence now keeps a set sliver of
  silence, so every voice joins within about 15 ms of its own pause.
- **A reply's first sentence broke in two.** When it had a comma far enough in,
  the voice spoke up to the comma as a sentence of its own, with a full stop's
  pause and fall, then started the rest over at another pitch. The first chunk
  now always ends at a sentence end, with every voice. A reply whose first
  sentence is long starts speaking a little later.
- **Kokoro paused about 0.8 s between sentences.** Like Supertonic below, each
  sentence came with its own silence, so the voice restarted on every one.
  Sentences now join at Kokoro's own pause, about 0.5 s, and a reply's first
  words start about 0.25 s sooner.
- **Supertonic paused about a second between sentences.** Each sentence came
  with its own silence before and after, so every one started over like a new
  voice. Sentences now join with the model's own pause, about 0.4 s, and the
  first words of a reply start about 0.3 s sooner.
- **Talking over an agent's unseen question did not stop the call's turn.** The
  question kept the turn running and the next sentence waited behind it. Talking
  over it now refuses the question and stops the turn.
- **Flow's Stop did nothing while an approval was up.** The orb went back to
  listening while the turn waited on the question. Stop now refuses the
  question and ends the turn, in Flow and on screen alike.
- **The orb left speaking in a pause inside a line.** A quiet stretch in the
  last sentence of a reply read as the voice being done, so the call went idle
  while it was still talking. It now waits for the line to finish playing.
- **A sentence said just as an agent asked for permission vanished.** Said
  before the ask reached the screen, it was taken as the ask's answer and
  dropped, and the unseen ask held the agent for two minutes. In calls and Flow
  the unseen ask is now refused and the sentence goes through.
- **An agent's leftover question held the next sentence.** A question an agent
  sent after its turn was over is now refused. A sign-in it asks for while
  starting still waits for you.
- **Ending a call mid-sentence started a turn.** Speech still being transcribed
  at hang-up made an empty reply in the transcript. Switching mics while hanging
  up also kept the new mic open.
- **The orb flipped to speaking while you were still talking.** A line spoken
  over your sentence no longer stops the call from hearing the rest of it.
- **Flow kept the mic after it failed to start.** "Try again" opened a second
  one on top. A failed start now lets go of it.
- **Closing Flow or putting the machine to sleep mid-reply.** Closing saved
  the whole reply, heard or not, and sleep with an approval open let the turn
  carry on after wake. Both now end the turn and keep only what was spoken.
- **A call's voice models could reload mid-call.** Turning on the camera or
  plugging in a device during a call after changing voice settings restarted
  the models and failed the sentence being heard.
- **The call heard itself.** On speakers, the reply's own voice leaking into the
  mic could be sent as a turn, cutting the reply short on screen. It is now
  dropped; talking over the reply still stops it.
- **The orb stuck on speaking.** A spoken error or reminder outside a reply, and
  a chat error with no end after it, left the call on speaking or thinking. It
  now settles once the line is said.
- **A held sentence was lost.** A mid-thought pause that ran out while
  something was being said, or a Send now tapped mid-sentence, dropped what
  was held. It is now kept and sent.
- **A chat reply lost to a dropped connection stayed open forever.** Chat now
  ends it and says the connection dropped mid-answer, as Flow does.
- **A cancelled turn's permission ask showed up in the next turn.** Asks now
  belong to their turn, and a late one is refused instead of taking your next
  sentence as its answer.
- **Flow could not answer a coding agent's question by voice.** A spoken yes
  or no now picks the agent's own allow or reject option.
- **A voice engine that hung kept the call silent.** Two sentences in a row
  that never start now switch the call to the browser voice, with a notice.
  The notice for a language with no voice is also given again on each call.
- **The voice changed in the middle of a reply.** In calls and Flow, a sentence
  the voice engine was slow on, or failed once, was read in the browser voice,
  and the reply's first few words were spoken on their own in a different
  pitch. The chosen voice now reads everything: a slow or failed sentence is
  tried again in the same voice, the engine stays loaded for the whole call,
  the first chunk is a whole sentence, and a settings change applies from the
  next reply. Only an engine that is missing or unreachable switches the call
  to the browser voice, once, with a notice. Supertonic also sounds the same
  from sentence to sentence.
- **Cloned voices failed in the desktop app** with "External buffers are not
  allowed". Cloning now hands audio over the way the packed app accepts.
- **Flow with a coding agent kept the wrong conversation.** After a new session
  the agent still remembered the old one, and "Carry on from here" left it
  knowing nothing of the session it resumed. Both now start the agent fresh,
  seeded with the conversation on screen.
- **Long Flow tasks ran out of context.** A single request that took many steps
  was never trimmed, so it grew until the model refused it. Older steps are now
  dropped and the request is kept.
- **Stop left Flow talking.** Speech already queued kept playing after Stop. It
  now goes quiet at once, and only what was heard is kept.
- **A coding agent that would not start said only "That turn failed."** The
  failure card now shows its real reason.
- **In development, any web page could open a live session.** With no agent
  secret set, `/live` now accepts only pages from this machine.
- **Flow in API mode failed with no explanation.** A turn the model refused
  turned the orb red and said nothing. It now shows why (no key, key refused,
  model not available, out of credit, busy, or unreachable, such as Ollama not
  running) and, where settings fix it, a button that opens them.
- **Flow in API mode could not see what it did on OpenAI or Ollama.** The
  screenshot each action returns was dropped before it reached the model.
- **Flow in API mode sent a reasoning setting to models without one**, which
  OpenAI and Ollama refuse, and lost the model's signed thinking between tool
  calls, which Anthropic refuses when thinking is on. It now picks effort the way
  Chat does and keeps the thinking.
- **Red buttons with white text are readable in dark mode**, and red text clears
  4.5:1 contrast on every surface in both themes.
- **Flow opened with no brain and listened anyway.** The "No brain is configured
  yet" card vanished a second after it appeared. It now stays with its fix, and
  Flow does not open the microphone until there is a brain to think with.
- **Flow reopened with the last session's card sinking out of it.** Opening Flow
  now starts clean and shows only a problem that is still true.
- **Flow's settings buttons opened the wrong page.** A missing, refused or
  unknown key or model now opens Settings → Models (Agents or Flow for a coding
  agent), and an unreachable Ollama offers the button to where its address is
  set, instead of only Close Flow.
- **The tray's "New Flow session" did nothing while Flow was open.** It now
  starts a fresh session there, and leaves a turn that is still running alone.
- **Chat's context meter stayed at "0 ctx" on MiniMax.** Its Anthropic-style
  stream reports the input only at the end, which is now read.
- **Saved Chat replies ran two steps together** ("On it.No workspace…"). The
  space between them is kept.
- **The home screen flashed through the call as it started.**
- **Settings → Models' model list ran off the bottom of a short window.** It
  opens upward when there is more room there, and its height follows the window.
- **A reply with file names lost words in the Activity panel and the voice.**
  "alpha.txt, beta.md, and gamma.json" showed as "json." The dot in a file
  name, version, web address, number or "Dr." no longer ends a sentence, the
  transcript shows names as written, and the voice says them ("alpha dot txt")
  instead of "that file". Chat and Flow both.
- **A sentence before a tool was cut in half by it.** Its end was held back
  until the tool finished; it is now spoken before the tool runs.
- **A web lookup's "Still searching for…" was saved as part of the answer.**
  It is spoken while the lookup runs and no longer lands in the reply.
- **Settings → Models showed a 1M context as "1.048576M".**
- **Dictating into OpenLive's own text boxes types there,** on every platform:
  Electron takes the words directly instead of system key events. With no
  text box in focus there, or a disabled or read-only one, the words are
  copied instead with "Copied instead", and **Insert again** from Dictate's
  history does the same, instead of typing into nothing.
- **Dictate shows what it hears, and offers Undo, on every hold.** The orb no
  longer misses being told it is shown when it comes up for Dictate, which hid
  the words and the Undo button. A hold is captioned as soon as the engine has
  words, including what was said while it started.
- **Talk right after letting go of the push to talk key can no longer open a
  Flow turn.**
- **Opening Flow in the middle of a Dictate hold drops the hold**, so its words
  go nowhere and Flow takes the next one.
- **AI polish that stopped partway offers Undo only when its words landed.**
- Agents show a coding agent's version as its number alone, without a stray
  period (GitHub Copilot) or its own name repeated (Claude Code).
- **The menus say OpenLive** (Hide OpenLive, Quit, About) when run from a
  checkout too, instead of the package's name. No settings or data move.
- Settings > Dictate gives AI polish's real wait (25 seconds) before it types
  the cleaned-up words instead.
- **A dictation shows in Dictate's history as it lands**, including one into
  the Try it here box, instead of only after the window loses and regains focus.
- Flow's home says to turn Flow on first while it is off, the way Dictate's does.
- Settings search forgives one typo in a longer word ("memmory", "dicate")
  when nothing matches as typed.
- The command palette names History the way the drawer does.
- The call setup's first tour fits your API key as well as a coding agent, and
  Clear all asks **Delete it** when one dictation is kept.
- **A Dictate hold with no words in it types nothing.** Room sound alone no
  longer comes out as "Thanks!" or "The End", typed or copied over your
  clipboard: the recording is checked for speech first, and the orb says **No
  words heard.** A single short word still goes in, and the start of a hold
  is cut to just before you speak.
- **Esc no longer ends Welcome for good.** Esc and Skip ask **Skip setup?**
  first, with **Keep going** to stay.
- The History drawer opens under the traffic lights on macOS instead of
  beneath them.

## [0.2.7] - 2026-08-27

### Fixed
- **Talking to a local model (Ollama) failed with "No API key for Anthropic".**
  Picking a local provider was silently discarded — the check asked whether the
  provider had an API key, and a local one never does — so every turn ran against
  a keyed default nobody chose. Local providers are now honoured. (#13)
- **Linux: Sign in / Sign out / setup wizards opened nothing.** They ran in a
  headless shell with no window and no terminal, so the flow that needs you to
  type and approve in a browser had nowhere to happen, and it failed quietly.
  OpenLive now opens whichever terminal you actually have installed, and tells
  you what to run yourself if you have none.
- **Linux: "Open at Login" did nothing.** The switch flipped back off every time
  because the underlying API is macOS/Windows only. Linux now uses a standard
  autostart entry.
- **Linux: leftover servers weren't cleaned up on minimal systems.** The check
  relied on `lsof`, which many distributions don't ship; a missing `lsof` looked
  identical to "nothing running", so a stale server survived and the next launch
  hit it. Systems without `lsof` now fall back to `ss`.

## [0.2.6] - 2026-08-27

### Fixed
- **Coding agents installed through a Node version manager showed as "Not
  installed".** OpenLive only looked for agent binaries in a short list of
  fixed directories, so a `claude` (or any agent) living under nvm, fnm, volta
  or asdf was invisible whenever the app was launched from Finder or the dock —
  the Agents settings row offered "Install" for something already installed,
  and `npx`-based agent adapters could fail to start for the same reason.
  OpenLive now reads your real login-shell PATH, so agents resolve no matter
  where they were installed or how the app was started.
- **The window buttons did nothing.** The close / minimize / fullscreen controls
  sat underneath the draggable title strip, so macOS and Windows handed every
  click to the window-drag handler instead of the button. macOS now uses its
  real native traffic lights (which also makes the green button enter true OS
  fullscreen instead of just growing the window), and on Windows and Linux the
  controls are no longer covered by the drag strip.

## [0.2.5] - 2026-07-18

### Added
- **Linux support.** OpenLive now ships a Linux build (unsigned `.AppImage`,
  64-bit) alongside macOS and Windows — download, `chmod +x`, run. The release
  and CI pipelines build and smoke-test all three platforms on their native
  runners.

## [0.2.4] - 2026-07-17

### Fixed
- **Windows: the 0.2.3 crash fix didn't fully take.** On the Windows build
  machine, some package links inside the build were broken and got silently
  skipped, so the installer still shipped without React. The packaging now
  reads package contents directly (no links involved) and refuses to build at
  all if any required package is missing. (#6)

## [0.2.3] - 2026-07-17

### Fixed
- **Windows: "The web service keeps crashing" on launch.** The bundled web
  server was assembled with symlinks that the Windows installer flattened
  one-by-one, tearing packages apart — the server died on a missing module the
  moment it started, on every install. The bundle is now assembled with no
  symlinks at all (a flat, npm-style layout), which behaves identically on
  every OS. (#6)

## [0.2.2] - 2026-07-17

### Fixed
- **Hermes works end to end.** OpenLive now detects Hermes installed via its
  official installer (which only puts the `hermes` launcher on PATH), drives it
  through `hermes acp`, and recognizes sign-in from any of its provider stores —
  API keys in `.env`, a selected provider in `config.yaml`, or OAuth in
  `auth.json`. Previously a fully configured Hermes showed as "not installed"
  or "Setup incomplete".
- **Install/Update/Uninstall for Hermes** use its official installer, and
  uninstall cleans up the launcher too.
- **Dev servers self-heal.** `pnpm dev` and `pnpm desktop:dev` now clear stale
  dev servers from either stack before starting, so a leftover Next process no
  longer blocks startup with "Another next dev server is already running".

## [0.2.1] - 2026-07-17

### Added
- **Chats and messages now persist in SQLite** (via `node:sqlite`), with a
  one-time migration that moves any existing JSON history over on first launch.
  Nothing to do; your past conversations carry across.

### Changed
- **Electron 33 to 43, with the renderer sandbox on.** The app runs on a current
  Electron with the renderer sandboxed, closing the gap between the web content
  and the OS.
- **Security hardening.** The agent WebSocket now requires an auth token, agent
  file operations are scoped to the selected workspace, and the pipeline pauses
  when the machine sleeps instead of talking to itself in the dark.
- **Typography on a strict scale.** An eight-step type scale on the bundled Geist
  font, so headings, body, and labels line up instead of drifting.
- **History is now Sessions.** The panel is renamed, filters by All or OpenLive,
  and collapses in one action.
- **Controls stop feeling like a web page.** Dropdowns are custom (no native OS
  select), navigable by arrow keys as a proper listbox, and window chrome is no
  longer text-selectable while content still is.
- **Launch and history motion.** A hero reveal on launch and a staggered cascade
  when the session list opens.
- **Lighter render load.** Store subscriptions are narrowed so fewer components
  re-render, and caption reveal is throttled to the word rate.

### Fixed
- **Screen share on recent macOS.** The system screen picker was cancelling the
  request, so sharing did nothing. OpenLive now shares the primary screen
  directly, which is reliable and skips the prompt.
- **Mini mode from the tray was dead.** Entering mini mode from the tray left the
  pill completely unresponsive; it works now.
- **Port cleanup and respawn.** Stale ports on relaunch are cleared more
  reliably.
- **Agent elicitation and permission modals.** Answering an agent's prompt (its
  elicitation and permission asks) now maps to the right option instead of
  getting lost.
- **Assorted ACP bugs** in the coding-agent bridge.

## [0.2.0] - 2026-07-16

### Fixed
- **"The web service keeps crashing" on launch (#6).** A crashed or force-killed
  run could leave the app's server processes alive (Windows especially), still
  holding OpenLive's ports — every later launch then died in an EADDRINUSE
  respawn loop that relaunching never fixed. The app now clears its own stale
  server processes from those ports at startup (other apps' processes are left
  alone), and the crash dialog says what to check if it ever still happens.
- **The workspace you picked is now the workspace the agent gets.** A bind race
  on new conversations could silently strand the session with no agent and no
  folder while the top bar showed both (the server's boot-time bind restore could
  supersede and reverse the client's bind). The server now yields to the client's
  bind, always receives the folder explicitly (empty means clear, not "keep
  stale"), and echoes back what it actually bound so the UI can't drift — with a
  one-shot self-heal re-bind if they ever disagree.
- **No more silent brain swap.** If a coding agent is selected but can't run
  (no folder, failed start), OpenLive says exactly that instead of quietly
  answering with the built-in assistant as if it were the agent.
- **Speaking to answer a permission no longer cancels it.** Starting to talk
  while an agent asked for permission counted as barge-in: the ask vanished
  mid-answer and your words became a new turn. Speech during a pending ask is
  now the answer ("yes"/"no", matched against the agent's real option ids).
- **Model/mode pickers stop blinking out.** Resumed sessions kept their model
  and mode lists (updates during session replay were dropped), the server
  re-sends them on a same-bind reconnect, and the in-call top bar falls back to
  the per-agent cache like the lobby always did.
- **Pre-call verification.** The lobby now checks the project folder actually
  exists on disk, the built-in brain's provider has an API key, and a microphone
  is present — gaps surface as chips (with a jump to the right Settings tab)
  before Start instead of failing mid-call. A missing folder also gets a clear
  error instead of a baffling "spawn npx ENOENT".
- **Cross-process data race.** Settings and conversations are written by both the
  web and agent processes; every read-modify-write now runs under a file lock, so
  a concurrent save can no longer silently drop the other side's update.
- **Agent plans and usage now actually show.** The server has always emitted the
  agent's working plan (ACP plan updates) and context/cost usage — the UI dropped
  both. Plans render as a live checklist above the transcript; a context/cost chip
  sits in the top bar.
- **Permission asks no longer time out silently.** An unanswered agent permission
  auto-denies after 2 minutes — the prompt now shows a visible countdown and the
  voice speaks a reminder 30 seconds before the deadline.
- **Hermes session history.** Discovery was querying columns that don't exist in
  hermes' database; rewritten against the real hermes-agent 0.18.2 schema.
- **History with huge session logs.** Reading titles from Codex rollout logs
  (hundreds of MB) no longer loads whole files into memory.
- **Workspace file confinement.** The built-in assistant's file tools now refuse
  symlinks that point outside the workspace, not just `../` escapes.
- Crash screen follows the OS theme and uses the brand accent.

### Added
- **Clone Voice — clone your own voice.** A dedicated Settings tab: pick a script (or
  just talk), record 5–30 seconds with a live level meter, listen back before
  saving, fix the auto-transcript, and your assistant speaks as you — zero-shot
  cloning (ZipVoice, Apache-2.0, via sherpa-onnx) running locally in the agent
  service at ~4x realtime on CPU. Optional ~208 MB download, removable anytime.
  Profiles preview with any text you type, rename, export/import between
  machines, play back their original recording, and delete; automatic Kokoro
  fallback; consent required — clone only your own voice or one you have
  permission for. The Pipeline TTS stage just picks among your cloned voices.
- **Persona.** Settings → General gains "Your assistant's style": your own words
  on how it should behave and speak, applied to the built-in assistant AND every
  coding agent via its session preamble.
- **Spoken progress narration (opt-in).** While a coding agent works in silence,
  OpenLive voices its plan steps ("Step 2 of 4 — …"), throttled and barge-in aware.
- **Notifications + menu bar.** A tray icon (Open / Mini mode / Quit) and OS
  notifications when a turn finishes or an agent asks permission while you're in
  another app — clicking brings OpenLive forward.
- **Markdown transcript.** Agent replies render as real markdown — code blocks
  with copy buttons, lists, tables — plus per-message copy and a one-tap export
  of the whole conversation to a Markdown file.
- **In-call keyboard shortcuts.** M mute, C camera, S screen share, T activity
  panel, H history, Cmd/Ctrl-E end call — press `?` for the cheat sheet.
- **Lobby readiness check.** Picking an agent that isn't installed or signed in
  shows a one-tap jump to Settings → Agents instead of failing the call.
- **A real player for voice previews.** Everything Clone Voice plays back — the
  recorded take, a synthesized preview, the original recording — now goes through
  a compact seekable player (play/pause, drag to seek, elapsed/total time) instead
  of fire-and-forget playback. Only one plays at a time.
- **Agent sign-in that can't strand you.** Sign-in and setup flows open in your
  terminal; the row now polls while you finish there and flips to Ready by itself.
  If the terminal can't open (macOS Automation permission), the panel explains the
  fix and a Copy command button gives you the manual path. Hermes gets an honest
  "Setup incomplete" state (its wizard was started but no provider picked), a
  "Finish setup" button, and an Uninstall that removes `~/.hermes` after a warning.

### Changed
- **Light mode rebuilt.** A stepped warm-paper ladder (no pure white): cards,
  panels, and popovers now separate cleanly instead of fusing into one white
  field, and borders are actually visible.
- **README and docs rewritten** around what OpenLive is: the open voice and
  vision layer for AI agents — bring your own model, with coding agents over ACP
  as the flagship integration. Includes an honest note that the pipeline is
  cascaded, not full-duplex speech-to-speech.
- **VAD assets are served from the app itself** (vendored at build time) instead
  of a CDN — the voice loop no longer touches jsdelivr at runtime.
- **Agents settings shows each CLI's version** and gains an **Update** button;
  a failed npm install from a root-owned prefix now gets actionable guidance
  instead of a raw error dump.
- Slash-command metadata (never surfaced in the UI) removed from the wire protocol.
- **Settings reorganized.** The Voices tab is now **Clone Voice**. Speaking speed
  and "Narrate agent progress" moved from Pipeline → Text-to-speech to General
  under a new **Voice & speech** group, next to voice input — everyday preferences
  in General, engine choices in Pipeline. Same settings underneath; nothing resets.

## [0.1.9] - 2026-07-11

### Added
- **A dozen more model providers.** Alongside Anthropic, OpenAI, and MiniMax,
  OpenLive now speaks to Google Gemini, xAI Grok, DeepSeek, Mistral, Groq, Cerebras,
  Together, Fireworks, OpenRouter, Perplexity, and Ollama (local and cloud). Paste a
  key and the model list loads live from the provider — nothing hardcoded.
- **Separate vision model (optional).** If your live model can't see, point OpenLive
  at a dedicated vision model under Settings → Vision model. Camera and screen frames
  are described by that model and handed to your live model, so a fast text-only
  model can still watch your screen. Leave it off and the live model sees for itself.
- **Real vision capability in the picker.** The `vision` badge now comes from actual
  provider / models.dev metadata rather than a name guess, and the picker warns when
  the selected model can't accept images.

### Changed
- A third wire adapter (OpenAI Chat Completions) joins the Anthropic and OpenAI
  Responses adapters, so most hosted providers work through one code path.
- Snapshot model defaults refreshed to current IDs (e.g. DeepSeek V4, Grok 4.5),
  preferring fast vision-capable models for the voice + camera loop.

[0.2.1]: https://github.com/katipally/openlive/releases/tag/v0.2.1
[0.2.0]: https://github.com/katipally/openlive/releases/tag/v0.2.0
[0.1.9]: https://github.com/katipally/openlive/releases/tag/v0.1.9
