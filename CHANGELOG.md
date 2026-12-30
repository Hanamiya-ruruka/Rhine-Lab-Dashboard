# Rhine Terminal 变更记录

## v2.3.3 · 2026-12-31

### 简体中文

【代码脆弱性修复 建议更新】

- 修复自动更新失败时可能无法正常回滚、陷入重复恢复循环的问题。完善试运行确认与回滚机制，确保后台进程退出后再替换程序文件。
- 修复本地接口访问权限校验不完整的问题。加强请求来源与身份验证，限制外部页面导航及文件拖入。
- 修复日常日志及账本中异常数据可能导致恶意脚本执行的问题。增加数据校验与安全转义。
- 修复本地助手通信可能通过系统代理泄露访问凭据的问题。限制本地通信路径并禁用请求重定向。
- 修复存档与后台计时服务并发读写时可能导致保存失败、记录重复处理的问题。完善文件读写重试及重复操作保护机制。
- 修复系统时间回拨可能导致当日打卡记录被错误重置的问题。增加日期校验及异常时间保护。
- 修复启动过程中可能永久停留在加载界面，以及助手通信异常导致程序无法正常退出的问题。增加超时处理与异常恢复机制。
- 若干轻微bug修复

### English

**Security fixes · Update recommended**

- Fixed a rollback failure that could leave the app in a recovery loop after an unsuccessful update. The updater now checks that the new version starts correctly and waits for background processes to exit before replacing files.
- Strengthened origin and authentication checks for local APIs. The app now restricts navigation to external pages and blocks files dragged in from outside the app.
- Fixed an issue that could allow malicious scripts to run when displaying malformed daily logs or ledger entries. The app now validates and escapes this data before displaying it.
- Prevented local assistant requests from leaking credentials through system proxies. These requests now use a direct loopback connection and do not follow redirects.
- Fixed save failures and duplicate processing when the app and background timer accessed files at the same time. Added retries for temporary file locks and checks to prevent duplicate operations.
- Added date checks to prevent the app from resetting today’s check-ins when the system clock moves backward.
- Added timeouts and recovery steps to prevent the app from getting stuck on the loading screen or failing to exit when communication with the assistant breaks down.
- Fixed several minor bugs.

### 日本語

**【脆弱性を修正しました。アップデートを推奨します】**

- 自動更新に失敗した際に、旧バージョンに戻せず復旧処理を繰り返すことがある問題を修正しました。新バージョンの起動確認と復旧処理を見直し、バックグラウンドプロセスの終了を待ってからファイルを置き換えるようにしました。
- ローカル API のアクセス制御に不備があったため、リクエストの送信元の確認と認証を強化しました。外部ページへの移動を制限し、外部からのファイルのドロップを無効にしました。
- 不正な形式のデイリーログや支出記録を表示する際に、悪意のあるスクリプトが実行されるおそれがある問題を修正しました。表示前にデータの検証とエスケープ処理を行います。
- ローカルアシスタントの認証情報がシステムプロキシ経由で漏れるおそれがある問題を修正しました。端末内で直接通信し、リダイレクトを無効にしました。
- アプリとバックグラウンドの計測サービスが同時にファイルにアクセスすると、保存に失敗したり、同じ記録を重複して処理したりする問題を修正しました。一時的なロック時の再試行と重複防止の処理を改善しました。
- システム時刻を戻すと当日のチェックイン記録が誤ってリセットされることがあるため、日付の確認処理を追加しました。
- 起動画面から先に進めなくなる問題と、アシスタントとの通信エラーでアプリを終了できなくなる問題を修正しました。タイムアウトとエラー発生時の復旧処理を追加しました。
- 軽微な不具合を数件修正しました。

## v2.3.2 · 2026-12-30

### 简体中文

- 系统更新页会显示并缓存 GitHub 最新正式版的更新说明。
- 在「设置 → 后台服务」查看托管计时器的采样时间、进程匹配、阈值进度及最近 100 场会话的结算原因。修正过的记录会继续保留在列表中。
- 支持按日本时间补录、修正起止时间、排除整场挂机及撤销修正。原始采样和日常打卡保持不变。请等待下一次采样确认保存。

### English

- System Updates now displays and caches release notes from GitHub.
- Background Services now shows managed timer samples, process matches, threshold progress and the last 100 sessions plus edited entries.
- Add or adjust intervals in JST, exclude idle sessions and undo changes. Corrections affect statistics only. Wait for the next sample to confirm.

### 日本語

- システム更新画面に GitHub の最新リリースノートを表示し、端末に保存します。
- バックグラウンドサービスで計測時刻、プロセス、基準時間までの進捗、直近100件と修正済みの履歴を確認できます。
- 日本時間での手動追加、時刻の修正、放置セッションの除外、修正の取り消しに対応しました。元の記録とデイリーの状態は変わりません。次回の計測時に保存結果が表示されます。

## v2.3.1 · 2026-12-22

### 简体中文

- **便携版关闭开发者工具**　便携发布版默认禁用 WebView2 开发者工具（`F12` / `Ctrl+Shift+I`），源码运行环境继续保留以便调试与 DIY。
- **接口响应异常处理**　修复 `HandleApiAsync` 构造响应抛出异常时未写回 500 JSON 错误响应且未记录 `requests.log` 的问题，并保证请求 `deferral` 始终正常完成。

### English

- **DevTools disabled in portable releases.** Portable builds keep WebView2 DevTools disabled by default, while source checkouts retain DevTools for debugging and customization.
- **API response error handling.** Fixed `HandleApiAsync` so response-building errors are logged to `requests.log`, return a 500 JSON error response when possible, and always complete the request deferral.

## v2.3.0 · 2026-12-22

### 简体中文

- **Windows x64 便携版**　完整解压 ZIP 后即可启动终端。包内含 RhineWatcher、WebView2 依赖库、本地助手 Skill 和三语手册。仍需 WebView2 Runtime，无需单独安装 Python。
- **更新提醒**　启动后在后台检查 GitHub 稳定版，同一版本只主动提醒一次。可在「设置 → 常规 → 系统更新」查看版本和上次成功检查时间、手动检查或关闭每日检查。
- **一键更新与恢复**　便携版按需下载，验证 SHA-256 和发布签名。计时中会推迟安装。确认重启后，独立更新器备份并替换发行文件，等待新版启动确认。安装或启动失败时尝试恢复旧版。
- **首次迁移**　V2.2 用户需要手动下载便携包。源码版保留检查更新功能，继续通过源码构建升级。[迁移步骤](readme_CN.md#从-v22-迁移)

### English

- **Portable Windows x64 build.** Extract the ZIP and run the terminal. The package includes RhineWatcher, WebView2 libraries, the local assistant skill, and all three guides. WebView2 Runtime is required. Python is optional for source builds and unnecessary for the portable build.
- **Update notifications.** The terminal checks GitHub for stable releases in the background and announces each new version once. Under **Settings → General → System updates**, see the last successful check, check manually, or turn off daily checks.
- **In-app updates and recovery.** The portable build downloads updates on request and verifies the SHA-256 checksum and release signature. Installation waits for tracking to finish and for you to confirm the restart. A separate updater backs up the application files, installs the update, and checks that the new version starts. It attempts to restore the previous version if installation or startup fails.
- **Moving from V2.2.** Download the first portable build manually. Source builds can check for releases and still require a rebuild to upgrade. [Migration steps](readme_EN.md#moving-from-v22)

## v2.2 · 2026-12-21

### 简体中文

- **三语界面与手册**　从「设置 → 常规 → 界面语言」选择简体中文、English 或日本語，切换前等待日常与账本保存，托盘菜单、通知和桌面提示同步切换（语音保持英语）。[首页](README.md) 新增三语简介与本地 AI 助手接入说明，完整手册见 [简体中文](readme_CN.md)、[English](readme_EN.md) 和 [日本語](readme_JP.md)。
- **游戏档案与卡池信息**　新增当期和下期 UP 角色、下期起止日期；截止日和下期区间只显示月日，存档保留年份。助手可用 [`set_pool_info`](tools/bionic/daily-helper/references/pool-CN.md) 更新指定字段，原有 `set_pool_date` 继续可用。
- **音频与资源瘦身**　移除 38 个未被引用的旧版音频，将 128 个在用语音和音效转为 Ogg Opus（语音单声道、音效立体声），音频目录由 26.2 MB 缩减至 1.79 MB；宿主新增 `.ogg` MIME 支持并继续兼容自定义 `.wav`。清理未引用的演示 GIF 并压缩 `terminal-tour.gif`，仓库跟踪体积由约 47.3 MB 降至 11.0 MB。
- **后台计时修复**　《白银之城》客户端退出后挂起残留按最后一次正常采样结算，不再虚增时长。
- **开源协议**　项目协议更新为 GNU GPL v3.0。

### English

- **Trilingual UI & Guides**　Switch between Simplified Chinese, English, and Japanese under **Settings → General → Language**; tray menus, notifications, and desktop prompts follow the selection while voice lines remain in English. Updated [README.md](README.md) with trilingual overviews, local AI assistant highlights, and full manuals ([CN](readme_CN.md) / [EN](readme_EN.md) / [JP](readme_JP.md)).
- **Game Profiles & Banners**　Added current and upcoming featured characters and next banner date ranges (displayed as month/day while keeping the year in storage). Local assistants can update individual fields via [`set_pool_info`](tools/bionic/daily-helper/references/pool-EN.md), with `set_pool_date` remaining compatible.
- **Audio & Media Optimization**　Removed 38 unused legacy audio files and transcoded all 128 active voice lines and SFX to Ogg Opus (mono voices, stereo SFX), shrinking `web/audio` from 26.2 MB to 1.79 MB while keeping `.wav` MIME support for custom replacements. Removed unused demo GIFs and compressed `terminal-tour.gif`, reducing tracked repository size from ~47.3 MB to 11.0 MB.
- **Watcher Fix**　Settles suspended *Silver Palace* client residue at the last live sample instead of over-counting playtime.
- **License**　Switched the project license to GNU GPL v3.0.

## v2.1 · 2026-12-20

- **后台计时**：`watcher-paths.json` 新增可选字段 `TRACK_ONLY`，列出的游戏只记时长、不进日常列表，也不必在终端里建游戏条目；这类游戏只出现在时长档案里，不触发打卡或任何写入。名单里写了不存在的规则名时启动报错，不会静默漏记。
- **窗口**：日常、账本和时长页支持无边框全屏（右上角四角图标或 **F11** 切换，**Esc** 退出），并记住窗口位置、大小或最大化状态，收进托盘再唤回与重启后沿用。
- **系统**：关机、重启或注销时终端直接响应 Windows 请求，不再因等待 WebView2 保存回执阻塞关机；取消关机后可继续使用，手动「完全退出」仍等待存档确认。
- **说明更新**：补充 Watcher 内置游戏规则、进程路径不可读时的排查顺序与竞技游戏计时建议；明确界面按 3440 × 1440、125% 缩放适配；更新项目名称与仓库链接。

### 2026-12-20 · 后台仅计时名单

- `watcher-paths.json` 新增可选字段 `TRACK_ONLY`：列出的游戏只在后台记录时长，不出现在终端日常列表，也不需要建游戏条目；`RULES` 中的同名规则会保留。名单里写了不存在的规则名时启动报错，不会静默漏记。
- 只影响本机配置，不改变已有游戏与内置规则的行为。

### 2026-12-18 · 无边框全屏与窗口状态记忆

- 日常、账本和时长页都可以点击右上角时钟左侧的四角图标，或按 **F11** 在当前显示器上切换全屏。按 **Esc** 退出全屏，恢复原来的窗口位置、大小或最大化状态。
- 收进托盘再唤回时保留全屏状态。完全退出后，下次启动也会沿用上次的显示模式。
- 在隔离的 WinForms 和 WebView2 窗口中验证了快捷键、时长页图标对齐与点击、托盘恢复和启动状态记忆。尚未实测跨显示器切换。
- [使用说明](readme_CN.md#反作弊与进程识别) 补充了 Watcher 的内置游戏规则、进程路径不可读时的排查方法和竞技游戏计时建议。

### 2026-12-15 · 白银之城退出残留

- 白银之城游戏本体没有可见窗口、全部线程等待且至多一个线程未挂起时，连续观察 30 秒后按最后一次正常采样结算。新启动的计时器会直接忽略已挂起的旧实例。正常运行的另一实例仍会继续计时。
- 只读取 Windows 进程状态，不终止游戏。保留原有退出打卡阈值和手动撤销保护。

### 2026-12-15 · 核对自动打卡与中断恢复

- 确认《白银之城》与其他游戏沿用相同规则。选择「计时并打卡」后，计时器在检测到游戏正常退出且时长达标时尝试打卡，默认阈值为 120 秒。
- 若关机前未检测到游戏退出，重启后可根据最后一次有效采样恢复时长，不自动补勾日常。两种情况均已通过隔离模拟验证，未启动真实游戏复测。本次未改变运行逻辑。

### 2026-12-14 · 修复 Windows 关机被终端拦截

- 关机、重启或注销时，终端直接响应 Windows 的请求，不再弹出“保存未确认”。系统确认结束会话后才通知计时器停止，不等待界面回执或切换存档目录。
- 取消关机后可继续使用终端。手动「完全退出」仍等待存档确认。
- 在隔离的 WinForms 和 WebView2 窗口中验证取消关机、确认关机、手动退出与关机重叠、托盘退出。未执行整机关机。

## v2.0 · 2026-12-13

- 日常档案支持每日与每周任务、月卡、卡池记录和历史查询。按日本标准时间 05:00 换日。
- 长按莫比乌斯环切换至消费账本。长按时钟进入时长档案，可按游戏查看累计时间、最近会话和逐日趋势。
- 设置页支持管理游戏、启动选项、托盘、备份迁移和本地助手权限。
- 随附后台计时脚本。进程监视路径和 Steam 账号可按 Windows 用户单独配置。
- 更新界面动效、语音与音效，并补充 [使用说明和 DIY 示例](readme_CN.md)。
