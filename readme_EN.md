# Rhine Lab Dashboard V2.3

[简体中文](readme_CN.md) · **English** · [日本語](readme_JP.md)

**Rhine Lab Dashboard** is a Windows desktop app for tracking daily and weekly game tasks, spending, and playtime.

Which games still need a check-in today? How many pulls until pity? How much did I spend last month?

I built this terminal to answer those questions for the games I play. Open a game profile to see your tasks, monthly pass, and pull counts together. From the same screen, you can open the ledger or browse your play history.

![The Möbius strip unfolds into the ledger, then the clock opens the playtime archive and a card flips over for analysis](docs/media/terminal-tour.gif)

The [Möbius strip](docs/media/rhine-terminal-cover.jpg), double helix, and archive array share the same 240 glass panels. **Hold the center for one second** to switch between Dailies and the Ledger. **Hold the clock for 1.8 seconds** to open the Time Archive. Keep holding when you see `ACCESS DENIED`.

[Quick start](#quick-start) · [Moving from V2.2](#moving-from-v22) · [Updates and recovery](#updates-and-recovery) · [Startup](#startup-and-background-services) · [Screens](#the-three-screens) · [Watcher](#automatic-tracking-and-check-ins) · [Steam](#playtime-sources) · [Backups](#backups-and-upgrades) · [Local assistants](#local-assistants) · [Customization](#customization) · [FAQ](#faq) · [Development](#development-and-builds) · [Changelog](CHANGELOG.md)

> [!IMPORTANT]
> The layout is tuned for **3440 × 1440 at 125% Windows display scaling**. Other configurations may need layout adjustments. Contributions for 1080p and 1440p displays are welcome.

**Planned for V2.4** — Shared game IDs will connect daily tasks, expenses, and playtime in a single game profile with links to all three screens.

## Quick start

You need **Windows 10 or 11 (x64)** and Microsoft Edge WebView2 Runtime. The portable build includes RhineWatcher, the local assistant skill, and all three guides. You can use it without Python, Node.js, or the .NET SDK.

### Install the portable build

1. Open [GitHub Releases](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases). Under **Assets**, look for `Rhine-Lab-Dashboard-v2.3.0-win-x64.zip`. The version number changes with each release. Both `Source code (zip)` and **Code → Download ZIP** contain source files.
2. Extract the entire ZIP into its own writable folder, such as `D:\Apps\Rhine`. Keep the three DLLs, `web`, `services`, `RhineUpdater.exe`, and `portable.files` alongside the main executable.
3. Run `RhineTerminal.exe`. If Windows reports a missing WebView2 Runtime, install it from [Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/) and try again.

If SmartScreen displays a warning, check the repository and filename. Open PowerShell in the download folder, run the command below, and compare the hash with the matching `.zip.sha256` file. If they differ, do not run the program. If antivirus software quarantines a file, review the alert and leave protection enabled.

```powershell
Get-FileHash .\Rhine-Lab-Dashboard-v2.3.0-win-x64.zip -Algorithm SHA256
```

### Moving from V2.2

The first upgrade from V2.2 is manual. Wait for tracking to finish. In the old version, open **Settings → Storage**, back up your data, and note the data folder. If **Launch at sign-in** is enabled, turn it off in the old version before choosing **Quit** from the tray menu.

Extract the portable build to a separate folder and keep your source checkout. Start the new version under the same Windows account. Check your daily tasks, ledger, playtime, and data folder before turning startup back on. For a new PC, see [Backups and upgrades](#backups-and-upgrades).

### Run from source

Clone the [repository](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard) or download and extract the source ZIP. Open PowerShell in the folder containing `build`, `src`, and `web`, then run the following command.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build\Start.ps1
```

The script uses the .NET Framework compiler included with Windows. After updating the source, quit from the tray and run the script again. Source builds only check for updates. Keep custom interface and audio changes in your source checkout because portable updates replace distributed files.

### First launch

1. Open **设置 → 常规 → 界面语言** and select **English**. The interface reloads and remembers your choice. The tray menu and terminal messages follow your selection. Windows controls and system error details may use the Windows display language.
2. Open **Settings → Games** (设置 → 游戏管理) in the lower left. Replace the sample games with your own. Start with up to six games for the best fit.
3. To launch a game from the terminal, enter a path to an `.exe` or `.lnk` file, or use `steam://rungameid/APPID`. Leave it blank for tracking alone. Select **Save games**.
4. Click a game title to open its profile. Select the remaining pass days, banner end date, or pull count to edit it. Use **Check in** in the left column to mark today's tasks complete.

**Dailies reset at 05:00 JST (UTC+9)**. Weeklies reset on Monday at the same time. The clock in the upper right shows your computer's local time. Changing the system time zone leaves the reset schedule unchanged.

The sound toggle controls effects and English voice lines across all three screens. Manual actions cycle through voice lines. Automatic check-ins stay silent.

Press <kbd>F11</kbd> or click the full-screen icon beside the clock for borderless full screen on the current monitor. Press <kbd>Esc</kbd> to restore the previous window size or maximized state. The terminal remembers your display mode after you quit.

## Startup and background services

Turn on **Settings → General → Launch at sign-in** (设置 → 常规 → 开机自启动). Windows registers a single startup entry for the current user and runs `RhineTerminal.exe --login`.

| Component | What happens at sign-in |
| --- | --- |
| Desktop terminal | Loads settings and saved data, creates the tray icon, and opens WebView2. **Start in tray** skips the intro and hides the window. |
| Local API | Listens on a random port on `127.0.0.1`. Watcher and assistant requests use separate permissions. Assistant commands require **Allow AI control**. |
| RhineWatcher | Tracks game processes, checks in eligible sessions, and compiles local and Steam playtime when **Settings → Services → Managed tracker** is enabled. |

For background tracking at sign-in, enable **Launch at sign-in**, **Start in tray**, and **Managed tracker**. Startup leaves your games, Steam, and AI client closed unless you start them separately.

By default, closing the window minimizes it to the tray and tracking continues. Double-click the tray icon to restore it. Choose **Quit** (完全退出) from the tray to save and stop managed services. You can change the close button's behavior under **General**.

## The three screens

The screenshots use sample games, amounts, and hours. Click any image to view it at full size.

### 01 · Daily Archive

[![Daily Archive with six games, the Möbius strip, banner progress, and check-in history](docs/media/daily-archive.jpg)](docs/media/daily-archive.jpg)

- Select **Pending** to see unfinished dailies. Hover over the daily, weekly, or active pass counters to highlight the corresponding games on the ring.
- Click **Featured** to edit the current and next featured characters and the next banner’s start and end dates. The profile shows month and day only. You can leave either date blank.
- Track pity counts, targets, and guarantee status separately for character and weapon banners. The outer ring uses a 28-day scale. Longer countdowns still show the actual days remaining.
- Check the lower-right history for today, the previous two days, and last week's weeklies.

With a profile open, scroll over the ring to switch games. Press <kbd>Esc</kbd> to close it. The first time you finish all dailies each day, a wave of light travels around the ring.

### 02 · Game Ledger

[![Double helix with purchase and in-game spending, a breakdown on the right, and recent entries below](docs/media/game-ledger.jpg)](docs/media/game-ledger.jpg)

Hold the ring center for one second. One strand tracks base games and DLC. The other tracks top-ups, monthly passes, and battle passes.

Select **Add expense** and enter the game, type, note, date, and amount. An orange dashed line previews the expense on the timeline. Confirm to save it. When entering an older purchase, use the actual purchase date.

The totals at the top follow the selected period. To check pass spending this month, select **Month → In-game → Passes**. Click an entry number at the bottom to review purchases from the same time period, or click the entry text to locate and correct a purchase.

### 03 · Time Archive

[![A glass card slides out of the dark archive between the single-player and live-service indexes](docs/media/time-archive.jpg)](docs/media/time-archive.jpg)

From Dailies or the Ledger, hold the upper-right clock for **1.8 seconds**. In narrow windows, hold **TIME**. The access-denied message is part of the transition. The lower-left arrow takes you back.

| Goal | Action |
| --- | --- |
| Inspect a game | Hover over either index to extract a card from the 5 × 48 array. Click to lock it and see the analysis. |
| Review the last 30 days | Open **Details** for a game with local sessions. Drag across the chart or use the arrow keys to inspect each day. |
| Find a game outside the top five | Press <kbd>Ctrl</kbd> + <kbd>K</kbd>, search by Chinese or English title, group ID, or Steam AppID, then press <kbd>Enter</kbd>. |
| Pin favorites | Select **Manage**. Each group defaults to the top five and can show up to seven pinned games. Removing a pin leaves tracking enabled. Change tracking under **Settings → Games**. |

Click a locked card, drag sideways, or press the left and right arrow keys to flip it. Press <kbd>Esc</kbd> to return it. Steam totals and older saves without session details show playtime shares. Trends use verified, completed sessions and flag partial histories.

## Automatic tracking and check-ins

Watcher uses process runtime to estimate when you've finished your dailies. It cannot see your in-game objectives. Choose **Track only** if you prefer to check in manually.

1. **Prepare Watcher.** The terminal uses `services\RhineWatcher.exe` when available. Otherwise, install Python 3.11 or later and the Windows Python Launcher. Verify that `py -3 --version` works. The terminal then runs the bundled script.
2. **Identify the game.** In **Settings → Games**, enter the game executable under **Process name**, for example `Game.exe`. The launch path can point to a launcher. The tracker needs the actual game process. Leave the name blank for built-in rules and verify the installation path.
3. **Enable tracking.** Save the game settings and turn on **Settings → Services → Managed tracker** (设置 → 后台服务 → 终端托管计时器). Look for **Running · Managed**. Restart Watcher after changing process names or thresholds.
4. **Test one session.** Choose **Track & check in**, keep the terminal running, play for a few minutes, and exit the game normally. Watcher samples about every 10 seconds and checks the threshold on exit. The default is 120 seconds. Undoing a check-in manually prevents another automatic check-in that day.

### Anti-cheat and process detection

Built-in rules cover Zenless Zone Zero, Wuthering Waves, 异象回声, 蓝色星原, BrownDust2, and Silver Palace. The international version of VALORANT has a launcher-only rule. Other games may need custom configuration.

In local tests, some HoYoverse games and the Japanese version of 蓝色星原 stopped exposing executable paths after anti-cheat started. If a session is missing, check the following in order.

1. **Installation path.** Verify the game folder. Leave **Process name** blank for directory rules, set the [local paths](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md#本机监视目录), and exclude persistent launchers and updaters.
2. **Executable name.** When the path is unreadable, Watcher tries exact names on its allowlist. If the executable has a unique name, enter it in **Games** and restart Watcher. A manual name replaces that game's directory rule.
3. **Process identity.** Once Watcher recognizes a process, it can use the process ID, creation time, and name to follow it through temporary path failures. It cannot reliably track a hidden process or one whose creation time is unavailable.

> [!CAUTION]
> Watcher reads process information without injecting code or modifying game memory. Anti-cheat policies vary, and false positives or account penalties cannot be ruled out. **For competitive games such as VALORANT, track only the launcher.** The built-in international VALORANT rule measures Riot Client runtime, which can include idle time and other Riot games.

## Playtime sources

Local tracking works without Steam. To import existing Steam hours, install the Steam client and make sure it has local records for your account.

| Group | Source | Available statistics |
| --- | --- | --- |
| A · Single-player | Cumulative minutes saved locally by Steam, filtered by the script's classification rules | Total hours, rank, and share |
| B · Live service | Local sessions recorded by Watcher | Total hours, sessions, average length, today, and 7-day and 30-day trends |

A Steam total of 300 hours tells you how long you've played, but it can't tell you how those hours were distributed over the last month. Automatic check-ins depend on locally observed sessions. Sessions spanning the daily reset are split at **05:00 JST**.

The managed tracker updates `playtime.json` in your data folder roughly once a minute. **Sync playtime** rereads that snapshot and displays its timestamp in JST. New Steam hours appear after Steam writes them locally. Watcher may query the Steam store by AppID to fill in missing titles.

**By default, Steam hours from all available local accounts are added together for each game.** On a shared computer, select the accounts you want to include.

<details>
<summary>Choose one or more Steam accounts</summary>

1. Open `userdata` under your Steam installation. Find your numeric account folder containing `config\localconfig.vdf`. Use the folder name here, which differs from your 17-digit SteamID64 and a game's AppID.
2. Press <kbd>Win</kbd> + <kbd>R</kbd> and open `%LOCALAPPDATA%\PersonalGRhineTerminal`. Create the folder if necessary.
3. Create a UTF-8 file named `steam-accounts.json` in that folder. Replace the sample number with your folder name.

```json
["123456789"]
```

To combine two accounts, use `["123456789", "987654321"]`. Use `[]` or delete the file to restore all accounts. Invalid JSON causes the next snapshot to skip Steam records while local tracking continues.

Both the script and the packaged tracker read the file on the next snapshot. Wait about a minute, then select **Sync playtime**. The file stays in this Windows user folder even if you move your saved data. Keep it and any `playtime.json` containing account information out of shared copies.

To change Steam classification, edit `STEAM_EXCLUDE_IDS` and `STEAM_LIVE_IDS` in [steam_playtime.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/steam_playtime.py). The live-service group prioritizes local tracking data.

</details>

## Updates and recovery

Open **Settings → General → System updates** to see your version, the latest release, and the last successful check. By default, the terminal checks GitHub for stable releases once a day. You can turn off **Check for updates automatically** and still use **Check for updates**. Automatic checks fail silently when offline. Manual checks show the result.

1. An orange dot on Settings indicates an available update. Each release triggers one notification. Select **Release notes** to review the changes.
2. Select **Update now** to download in the background. You can keep using the app while it verifies the ZIP’s SHA-256 checksum and release signature.
3. After tracking ends, select **Restart and install** and confirm. The terminal saves your data. If managed tracking is enabled, Watcher takes another sample to confirm there are no active sessions before the updater replaces application files and starts the new version.

| What you see | What to do |
| --- | --- |
| Waiting for tracking or the service | Check **Settings → Services**. Exit any tracked games and wait for the next sample. |
| Download or verification failed | Keep your current version and retry later. Check that the release includes the ZIP, `.zip.sha256`, and `.zip.sig`. |
| Save failed | Installation stops and the window stays open. Check that you can write to the data folder, then retry. |
| Installation or startup failed | The updater attempts to restore the previous version. After an interruption, close any unresponsive instance and reopen the app from the original folder. Keep `.rhine-pending` and the `.rhine-*` folders until recovery finishes. |

The updater backs up application files. To keep a separate copy of your personal data, create a [full archive](#backups-and-upgrades).

## Backups and upgrades

The default data folder is `%LOCALAPPDATA%\PersonalGRhineTerminal\`. Open **Settings → Storage → Open folder** to find the active location.

| Action | What it does |
| --- | --- |
| Back up now / Export full archive | Saves games, expenses, playtime, rules, and settings before an upgrade or move. Creating a backup ends the current tracking session. |
| Import full archive | Restores a trusted backup to a new folder and keeps the original data. |
| Move data | Copies and verifies data in an empty folder. The change takes effect after saving and restarting. |
| Import / Export daily JSON | Supports older saves. Import replaces game settings and check-ins while preserving pinned games. This format excludes expenses and playtime. |

**Upgrading from the standalone tracker.** If you previously registered `AutoDailyWatch`, first enable **Launch at sign-in** under **General**. Confirm the handover under **Services**. The terminal takes over when the standalone tracker exits. You can leave `start-watch.cmd` unregistered.

## Local assistants

An assistant that supports local scripts or skills can query progress, update records, and launch games. Bring your own AI client and model.

<details>
<summary>BIONIC LINK · Permissions, queries, and banner updates</summary>

Enable **Settings → Services → Allow AI control** and keep the terminal running. Run these commands from the project root to list games and view this month's ledger.

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action list
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action ledger_list -Period month
```

Use the [skill instructions](tools/bionic/daily-helper/SKILL.md) and [PowerShell helper](tools/bionic/daily-helper/scripts/daily-helper.ps1) to connect your assistant. Once authorized, it can read and update check-ins, pass days, featured characters, banner dates, and pulls, add expenses, and launch games using configured paths. Edit or delete expenses in the interface.

**Banner updates**

Use `set_pool_info` to update current and upcoming banners. Get the game ID from `list`. This example updates only the next end date and preserves all other fields.

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -NextEnd '2027-02-14'
```

[Full parameter list and automation example](tools/bionic/daily-helper/references/pool-EN.md)

Pass and pull commands only update the terminal's counters. If a write is uncertain, keep the original `requestId` and parameters to verify the receipt and prevent duplicates.

**Keep `%LOCALAPPDATA%\PersonalGRhineTerminal\assistant-endpoint.json` private.** It contains a local access token. The helper reads it automatically. Keep it out of chats, screenshots, and issues.

</details>

## Customization

All paths are relative to the project root.

| Change | Where | When it takes effect |
| --- | --- | --- |
| Process, mode, check-in threshold | Settings → Games | Save and restart Watcher |
| Game directories and exclusions | `RULES` and `EXTRA_PREFIXES` in [auto_daily.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py) | Restart the script or rebuild the packaged tracker |
| Steam accounts | [steam-accounts.json](#playtime-sources), read by `configured_accounts` | Next snapshot |
| Steam categories | `STEAM_EXCLUDE_IDS` and `STEAM_LIVE_IDS` in [steam_playtime.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/steam_playtime.py) | Restart the script or rebuild the packaged tracker |
| Game fields exposed to assistants | `assistantGameSnapshot` in [app.js](web/app.js) | Quit and reopen |
| Banner countdown scale | `VERSION_CYCLE_DAYS` in [rhine-orbit.js](web/rhine-orbit.js), default 28 | Quit and reopen |
| Voice rotation and delays | `voices` and `actions` in [voices.json](web/audio/voices.json). Delays are in seconds. | Check filenames, quit, and reopen |

<details>
<summary>Example 1 · Track a game and exclude its updater</summary>

If the game has a unique executable, look it up in Task Manager under **Details**. Enter just the filename, such as `DemoClient.exe`, under **Settings → Games → Process name**. Two games cannot share a custom process name.

Keep personal paths and exclusions in [watcher-paths.json](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md#本机监视目录). Both builds read it when Watcher restarts. Leave the sample paths in the source when sharing code.

If two games use `Game.exe`, use installation folders to distinguish them. Suppose Demo Game and its persistent updater both live in `D:\Games\Demo\Client`. To make a built-in rule, add this entry inside the existing `RULES` dictionary in [auto_daily.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py).

```python
    "Demo Game": (
        r"D:\Games\Demo\Client",
        (r"D:\Games\Demo\Client\Updater.exe",),
    ),
```

- Match the game title exactly and define it once. Choose **Track & check in** or **Track only**.
- To track a game without adding it to Dailies, add its name to `TRACK_ONLY` in `watcher-paths.json` and provide a matching `RULES` entry. It will appear only in the Time Archive.
- The first value includes subfolders. Choose the narrowest relevant path. Use `EXTRA_PREFIXES` for additional locations.
- The second value is a tuple of full paths to exclude. Use `()` for no exclusions and keep the trailing comma for a single exclusion.
- Leave **Process name** blank. In `apply_host_rules`, a manual executable name overrides the folder rule. See `match_process` for matching order.

Exit the game and disable the managed tracker before editing. If you changed Python source and use `services\RhineWatcher.exe`, [rebuild it](#development-and-builds). Enable tracking again. To test, close the game while leaving the updater running and check that the session ends.

</details>

<details>
<summary>Example 2 · List games with outstanding dailies</summary>

Enable assistant access as described above, then filter the `games` array returned by `list`.

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
$result = powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action list | ConvertFrom-Json
if (-not $result.ok) { throw $result.message }
$result.games | Where-Object { -not $_.daily } | Select-Object name, weekly, cardLeft
```

To expose a pass status flag, add this property after `cardLeft:game.cardLeft,` in the object returned by `assistantGameSnapshot(game)` in [app.js](web/app.js).

```javascript
    hasActiveCard: game.cardLeft > 0,
```

Quit and reopen the terminal, then run `list` to verify the new field. It uses the existing day count, so the save format stays the same.

To add an assistant command, follow the existing request path.

1. Extend `ValidateSet` and request parameters in [daily-helper.ps1](tools/bionic/daily-helper/scripts/daily-helper.ps1). It reads the local connection file and sends `POST /api/assistant/command`.
2. Check arguments, authorization, and duplicate requests in `SubmitAssistantCommandAsync` in [RhineTerminal.Assistant.cs](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/src/RhineTerminal.Assistant.cs). Keep Watcher permissions separate.
3. Update the allowlist and implementation in `executeAssistantCommand` in [app.js](web/app.js). Wait for save confirmation before reporting success.
4. Update the [skill instructions](tools/bionic/daily-helper/SKILL.md) and tests. After changing C#, quit completely and rerun `build\Start.ps1`.

</details>

## FAQ

**Why does Task Manager group Steam under Rhine Terminal?** Launching a Steam game can start Steam and its WebHelper processes. They may remain open after you exit the game. Expand the process group to see their individual memory usage. Reading or syncing playtime alone does not launch Steam.

**Where did the 3D view go?** If WebGL2 is unavailable or the canvas loses its context, the terminal switches to 2D. Use the buttons at the bottom of Dailies to open the other screens. Restart to retry 3D.

**Why won't Watcher start even though Python works?** Run `py -3 --version`. The source build uses `py.exe`. If only `python.exe` works, install the Python Launcher or [package Watcher](#development-and-builds).

**Why do I still see the old interface?** The app runs a single instance. Quit from the tray, wait for the save to finish, and reopen it.

**Why is the Time Archive empty?** Check the tracker status under **Services**, the game process name, the Steam account filter, and the snapshot timestamp. Pinning games only changes the index.

## Development and builds

[Updater](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/updater/Program.cs) · [Portable build](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/Package.ps1) · [Release signing guide in Chinese](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/RELEASE.md)

The desktop host uses WinForms and WebView2. The interface uses HTML, CSS, and JavaScript, with WebGL2 for rendering and Web Audio for sound.

| Directory | Entry points |
| --- | --- |
| [src](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/src/) | Window, system tray, settings, data migration, and local API |
| [web](web/) | [Renderer](web/rhine-motif.js) · [Screen interactions](web/rhine-pages.js) · [Audio](web/rhine-audio.js) |
| [build](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/build/) | [Build and launch](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/Start.ps1) · [WebView2 dependencies](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/build/lib/) |
| [tools](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/tools/) | [Watcher](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py) · [Standalone setup and diagnostics in Chinese](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md) · [Regression tests](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/check-daily.cjs) |

<details>
<summary>Package Watcher and run regression tests</summary>

With PyInstaller installed in your Python environment, run the following command to build `services\RhineWatcher.exe`.

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\build-watcher.ps1
```

Run the following commands from the source root. Watcher tests require Python 3.11 or later. Update tests use PowerShell 7.4 or later (`pwsh`). Frontend tests also require Node.js, Playwright available to Node, and Microsoft Edge. The tests use isolated data.

```powershell
py -3 -B .\tools\auto-daily\auto_daily.py --selftest
pwsh -File .\tools\check-updates.ps1
pwsh -File .\tools\check-installer.ps1
foreach ($suite in 'boot','daily','ledger','access','timed','audio','resilience','updates') {
    node ".\tools\check-$suite.cjs"
    if ($LASTEXITCODE -ne 0) { throw "$suite failed" }
}
```

</details>

## Credits and usage

The Möbius strip and WebGL2 renderer build on [rhine-lock](https://github.com/tmc5csxr9m-cpu/rhine-lock). Thanks to its creator. [RhineLabUI](https://github.com/LBEILC/RhineLabUI) and [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database) also inspired the archive and interface. The components in `build/lib/` come from the Microsoft Edge WebView2 SDK.

AI tools contributed throughout development. Gemini and GPT helped design and refine the interface, Codex helped implement, review, and test the code, and DeepSeek helped organize progress and coordinate tasks. Contributions to the animation and interface are welcome.

This is an unofficial fan project inspired by Rhine Lab from *Arknights*. It is unaffiliated with Hypergryph or the official *Arknights* team. The project code is licensed under the GNU General Public License v3.0 — see [LICENSE](LICENSE). Names, settings, and assets belong to their respective rights holders. For rights concerns, [open an issue](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/issues).

We ask that you refrain from using Anthropic’s large language models to read, organize, or modify this project’s contents. We do not accept pull requests or issues generated by these models.

Copyright (c) 2026, 花见谷凰仙
