# Rhine Lab Dashboard V2.3

**简体中文** · [English](readme_EN.md) · [日本語](readme_JP.md)

**莱茵生命个人终端**是一款 Windows 桌面应用，用来记录游戏日常、消费和游玩时长。

> [!IMPORTANT]
> 目前仅针对 **3440 × 1440、125% 系统缩放** 做了界面适配。使用其他分辨率或缩放比例时，请自行调整界面布局。

欢迎提交适配 1080p 和 1440p 的 PR。

**下一步 · V2.4**　计划用统一的游戏 ID 串联日常、账本和时长，支持跨页跳转和综合游戏档案。

今天还有哪款游戏没打卡？这个池子离保底还差几抽？上个月花了多少钱？

这台终端最早只是我自己用的一个小工具。现在，打开一份游戏档案，就能把日常、周常、月卡和抽数放在一起看。想查支出或游玩时长，再从同一页调出账本和时长档案。

![终端界面演示，莫比乌斯环展开为双螺旋账本，长按时钟进入时长档案，抽取卡片查看分析](docs/media/terminal-tour.gif)

日常页的[莫比乌斯环（4K 封面）](docs/media/rhine-terminal-cover.jpg)、账本的双螺旋和时长档案共用 240 片玻璃。**长按环心 1 秒**，日常和账本互换。**按住右上角的时钟 1.8 秒**，看到 `ACCESS DENIED` 也别松手。

[快速开始](#快速开始) · [从 V2.2 迁移](#从-v22-迁移) · [更新与恢复](#更新与恢复) · [三个页面](#三个页面) · [开机自启](#开机自启会启动什么) · [自动打卡](#自动计时与打卡) · [Steam 时长](#时长数据从哪里来) · [存档与升级](#存档与升级) · [接入本地助手](#接入本地助手) · [DIY](#自己改哪里) · [变更记录](CHANGELOG.md)

## 快速开始

适用于 **Windows 10 / 11 x64**，需要 Microsoft Edge WebView2 Runtime。便携版内含 RhineWatcher、助手 Skill 和三语手册，无需安装 Python、Node.js 或 .NET SDK。

### 安装便携版

1. 打开 [GitHub Releases](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases)，在目标版本的 **Assets** 中下载 `Rhine-Lab-Dashboard-v2.3.0-win-x64.zip`。以后版本的文件名只有版本号不同。`Source code (zip)` 和 **Code → Download ZIP** 提供源码。
2. 将 ZIP 完整解压到独立、可写的目录，例如 `D:\Apps\Rhine`。保留三个 DLL、`web`、`services`、`RhineUpdater.exe` 和 `portable.files`，不要只复制主程序。
3. 双击 `RhineTerminal.exe`。如果提示缺少 WebView2 Runtime，请从 [Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/) 安装后再打开。

遇到 SmartScreen 提示时，先核对仓库和文件名。在下载目录打开 PowerShell，运行下方命令，将结果与同一版本的 `.zip.sha256` 中的校验值比对。校验值不一致时不要运行。若安全软件隔离了文件，请先查看检测详情，保留安全防护。

```powershell
Get-FileHash .\Rhine-Lab-Dashboard-v2.3.0-win-x64.zip -Algorithm SHA256
```

### 从 V2.2 迁移

V2.2 需要手动升级一次。等游戏计时结束，在旧版「设置 → 数据管理」备份存档并记下存档目录。如果启用了「开机自启动」，先在旧版关闭，再从托盘选择「完全退出」。

把便携包解压到新目录，保留原来的源码目录。使用同一 Windows 账户启动新版后，核对日常、账本、时长和存档路径，确认无误再开启自启。需要换电脑时请参考[存档与升级](#存档与升级)。

### 从源码运行

克隆[仓库](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard)，或下载源码 ZIP 并解压。在包含 `build`、`src`、`web` 的根目录打开 PowerShell，运行以下命令。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build\Start.ps1
```

脚本调用系统自带的 .NET Framework 编译器。更新源码后，先从托盘完全退出，再运行脚本。源码版只检查更新。自行修改界面或音频时请保留源码副本，便携版升级会替换发行文件。

> 日常每天 **05:00 JST** 刷新，周常在每周一同一时间刷新，对应北京时间 **04:00**。右上角时钟跟随电脑本地时间，切换系统时区不会改变换日规则。

### 第一次打开

1. 从日常页左下角进入 **设置 → 游戏管理**，把示例游戏改成自己玩的游戏。建议先用 6 款以内，更多条目的布局尚未完整适配。
2. 想从终端启动游戏，可以填入 `.exe`、`.lnk` 或 `steam://rungameid/应用编号`。只记日常可以留空。点 **保存游戏配置** 让修改生效。
3. 回到日常页，点游戏名打开档案。点月卡天数、卡池截止日期或抽数就能编辑。左栏的「完成日常」可以直接打卡。

可在 **设置 → 常规 → 界面语言** 切换简体中文、英语和日语。托盘菜单和终端提示会同步切换，Windows 自带的按钮和系统错误详情可能沿用系统语言。

右上角的声音开关控制三页的音效和英文播报。手动操作会轮换播报，自动打卡保持静音。窗口 **×** 默认收进托盘，双击托盘图标可以恢复，在「设置 → 常规」里可改为完全退出。

点击右上角时钟左侧的四角图标或按 **F11**，可在当前显示器上切换无边框全屏。按 **Esc** 退出全屏，恢复原来的窗口或最大化状态。完全退出后，下次启动会沿用上次的全屏状态。

## 开机自启会启动什么

在 **设置 → 常规 → 开机自启动** 打开开关后，Windows 会在当前用户登录时执行 `RhineTerminal.exe --login`。系统只登记一个终端启动项，后续由终端依次初始化界面和后台服务。

| 组件 | 登录后会做什么 | 开启条件 |
| --- | --- | --- |
| 桌面终端 | 读取设置和存档，创建托盘图标，加载 WebView2 界面 | 开启「开机自启动」。勾选「自启时收进托盘」后跳过动画并隐藏窗口 |
| 本机接口 | 在 `127.0.0.1` 的随机端口接收本机请求，分别校验计时器和外部助手的权限 | 随终端启动。只有开启「允许 AI 操作」才接受外部助手指令 |
| 后台计时器（Watcher） | 识别游戏进程、记录时长、按规则打卡，并汇总本地和 Steam 数据 | 另行开启「设置 → 后台服务 → 终端托管计时器」 |

**开机自启不会代你打开游戏、Steam 客户端或 AI 助手。** 如果只想开机后在后台计时，开启「开机自启动」「自启时收进托盘」和「终端托管计时器」即可。窗口收进托盘后仍会计时，选择「完全退出」会保存并停止托管服务。

## 三个页面

下图取自 4K 演示素材，游戏、金额和时长均为模拟数据。点击图片可查看原图。

### 01　日常档案 · Daily Archive

[![日常页的六款游戏、莫比乌斯环、卡池进度和近三日归档](docs/media/daily-archive.jpg)](docs/media/daily-archive.jpg)

- **今天还差谁？** 切到「日常未完成」筛选。悬停顶部的日常、周常或月卡统计，环上会同时标出对应的游戏。
- **下一期是谁？** 点击游戏档案里的「当期 UP」，填写当期和下期角色、下期开始日和截止日。未确定的日期可以留空。档案只显示月日，编辑时保留年份。
- **距离保底还有几抽？** 打开档案，分别记录角色池和武器池的已垫抽数、目标和保底状态。卡池外环按 28 天显示，超过 28 天仍显示实际剩余天数。
- **昨天漏了哪一款？** 右下角保留今天和前两天的打卡情况，另列上周周常。

展开档案后，在环上滚动滚轮可切换游戏，按 <kbd>Esc</kbd> 收回。当天第一次全部完成时，整圈会扫亮一次。

### 02　消费账本 · Game Ledger

[![账本按买断和持续消费分成两条链，右侧显示构成，底部显示近期流水](docs/media/game-ledger.jpg)](docs/media/game-ledger.jpg)

长按日常页环心 **1 秒**进入账本。双螺旋的一条链记录本体和 DLC，另一条记录抽卡充值、月卡和通行证。

点「记录消费」，填入游戏、类型、备注、日期和金额。橙色虚线会预览这笔支出在时间轴上的位置，保存确认后才正式入账。补记上月消费时，记得选实际消费日期。

顶部金额始终对应所选周期。想看本月月卡一共花了多少，选「本月 → 持续消费」，再点右侧的月卡细分。点底部流水编号可以回查同一时间段的记录，点正文可以定位并更正单笔。

### 03　时长档案 · Time Archive

[![暗色档案阵列中抽出一张游戏卡片，左右两栏分别列出单机和持续运营游戏](docs/media/time-archive.jpg)](docs/media/time-archive.jpg)

在日常或账本页按住右上角时钟 **1.8 秒**，窄窗按住 `TIME`。访问拒绝和覆写是转场演出。点击左下角的返回按钮可回到来时的页面。

| 想查看什么 | 操作 |
| --- | --- |
| 某款游戏的累计时长 | 悬停左右索引，档案卡会从 5 × 48 阵列中抽出。单击索引锁定并翻到分析面 |
| 过去一个月每天玩了多久 | 选有本地会话明细的游戏，点「详情」，拖动柱状图或用方向键逐日查看 |
| 排名靠后的游戏 | 按 <kbd>Ctrl</kbd> + <kbd>K</kbd>，输入中英文名、组内编号或 Steam AppID，回车调阅 |
| 固定显示常玩的游戏 | 点「管理追踪」。两组默认各列前 5 款，每组最多追踪 7 款。移出名单只影响展示，计时规则在游戏管理里修改 |

卡片锁定后可以点击、横拖或用左右键翻面，按 <kbd>Esc</kbd> 归位。Steam 累计时长和缺少明细的旧存档会显示占比分析。本地趋势只统计可核实的已结束会话，历史不全时会标注「部分记录」。

## 自动计时与打卡

终端根据游戏进程运行时间判断是否打卡，无法知道游戏里的每日任务是否真的完成。只想记时长，可以把该游戏设为「仅计时」。

1. **准备计时器**　源码仓库同捆 Python 脚本，打包后的 `services\RhineWatcher.exe` 单独生成。有这个文件时，终端优先运行它，无需另装 Python。没有时，安装 Python 3.11+ 和 Windows Python Launcher，确认 `py -3 --version` 可用，终端会自动调用脚本。
2. **配置游戏**　在「设置 → 游戏管理」填写游戏本体的进程名，例如 `Game.exe`。启动位置可以指向启动器，计时要填实际运行的游戏进程。留空会沿用内置规则，其中的安装路径可能与你的电脑不同。
3. **开启托管**　保存游戏配置，进入「设置 → 后台服务」，打开「终端托管计时器」，确认状态为「运行中 · 由终端托管」。以后修改进程名或阈值，要等计时器重启才会生效。
4. **验证一次**　选「计时并打卡」的游戏，保持终端运行，正常游玩几分钟后退出游戏。计时器约每 10 秒采样一次，游戏进程正常结束后才判断本次记录是否达到默认的 120 秒阈值。当天手动撤销的日常不会再次自动补勾。

### 反作弊与进程识别

Watcher 内置了绝区零、鸣潮、异象回声、蓝色星原、棕色尘埃2、白银之城的进程识别规则，以及瓦洛兰特外服的启动器计时规则。其他游戏可能需要手动适配。

作者在本机测试米哈游旗下多款游戏和蓝色星原日服时，遇到过反作弊开启后无法读取游戏进程路径的情况。遇到漏计时，可以按 **路径匹配 → 进程名兜底 → 进程身份追踪** 的方式排查。

1. **路径匹配**　先核对游戏本体的安装目录。使用目录规则时，请将「游戏进程名」留空，按[本机监视目录](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md#本机监视目录)配置实际路径，并排除常驻启动器和更新器。
2. **进程名兜底**　路径不可读时，Watcher 会尝试匹配白名单中的完整进程名。如果游戏尚未适配且本体文件名唯一，可以在「设置 → 游戏管理」填写准确的 `.exe` 文件名并重启计时器。手填名称会替代该游戏的目录规则。
3. **进程身份追踪**　游戏已被识别后，即使路径暂时不可读，Watcher 仍可通过进程 ID、创建时间和进程名确认是同一进程，继续计时。如果进程完全不可见，或无法读取创建时间，Watcher 就无法可靠追踪。

> [!CAUTION]
> Watcher 只读取进程信息，不向游戏注入代码或修改游戏内存。各游戏的反作弊规则不同，无法保证零误判或零封号风险。**对于瓦洛兰特等竞技游戏，强烈建议只追踪启动器，避免直接追踪游戏本体。** 瓦洛兰特外服的内置规则记录的是 Riot Client 的运行时间，启动器空闲或运行其他 Riot 游戏的时间也可能计入。

## 时长数据从哪里来

**本地游戏可以独立计时，无需安装 Steam。** 如果要显示 Steam 已经积累的游戏时长，电脑上需要有 Steam 客户端和相应账号的本地记录。

| 时长档案 | 数据来源 | 能看到什么 |
| --- | --- | --- |
| A · 单机 | Steam 在本机保存的累计分钟数，按脚本中的分类和排除规则筛选 | 累计时长、排名和占比 |
| B · 持续运营 | Watcher 通过游戏本体进程记录的有效会话 | 累计时长、场次、场均、当日及近 7 日和 30 日趋势 |

举例来说，一款游戏在 Steam 上已有 300 小时，终端能从本地 Steam 记录读出这 300 小时，但无法据此还原过去 30 天每天玩了多久。自动打卡也只依据本机观察到的游戏会话。跨日会话以 **05:00 JST** 为界分段统计。

托管计时器约每分钟更新一次存档目录中的 `playtime.json`。时长页的「同步时长」会重新读取这份快照，快照生成时间按 JST 显示。Steam 客户端尚未写入本地的时长，要等它更新后才会出现在终端。缺少游戏名称时，计时器可能按 AppID 联网查询 Steam 商店。

**发布版不预设 Steam 账号。** 默认读取本机所有可用账号，同一款游戏的时长会相加。多人共用电脑时，建议先指定要统计的账号。

<details>
<summary><strong>配置 Steam 账号与多账号合并</strong></summary>

1. 打开 Steam 安装目录的 `userdata`，找到自己账号对应的数字文件夹，里面应有 `config\localconfig.vdf`。记下文件夹名，注意与 17 位 SteamID64 和游戏 AppID 区分。
2. 按 <kbd>Win</kbd> + <kbd>R</kbd>，输入 `%LOCALAPPDATA%\PersonalGRhineTerminal` 并回车。首次使用可自行创建这个目录。
3. 在该目录新建 UTF-8 文本文件 `steam-accounts.json`，把示例数字换成你的文件夹名，保留英文双引号和方括号。

```json
["123456789"]
```

只合并两个账号可以写成 `["123456789", "987654321"]`。填入 `[]` 或删除文件可恢复全部账号。配置格式错误时，本次快照会跳过 Steam 统计，本地计时仍然有效。

源码和打包版都会在下次生成快照时读取此文件，无需重新打包。等约一分钟，再点「同步时长」。配置跟随当前 Windows 用户，迁移存档目录后仍用这个位置。对外分享时请排除这个文件和含账号信息的 `playtime.json`。

要调整游戏分类，可修改 [steam_playtime.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/steam_playtime.py#L11) 的 `STEAM_EXCLUDE_IDS` 和 `STEAM_LIVE_IDS`。后者用于划分 Steam 游戏分类，持续运营栏优先显示本地计时数据。

</details>

## 更新与恢复

打开 **设置 → 常规 → 系统更新**，查看当前版本、最新版本和上次成功检查时间。默认每天向 GitHub 查询一次稳定版。你可以关闭「自动检查更新」，仍可随时点击「检查更新」。离线时自动检查会静默跳过，手动检查会显示结果。

1. 发现新版时，设置按钮会出现橙色提示点。同一版本只主动提醒一次。点「更新日志」可查看发布说明。
2. 点 **一键更新** 开始后台下载。终端会校验 ZIP 的 SHA-256 和发布签名。下载期间可以继续使用。
3. 等游戏计时结束，点 **重启并安装** 并确认。终端会先保存数据，托管计时器还会再次采样。确认没有活动会话后，更新器才会替换程序文件并启动新版。

| 遇到的情况 | 处理方法 |
| --- | --- |
| 一直显示等待 | 在「设置 → 后台服务」查看计时器状态。退出正在计时的游戏，等待下一次采样。 |
| 下载或签名校验失败 | 保留当前版本，稍后重试。检查发布页是否同时提供 ZIP、`.zip.sha256` 和 `.zip.sig`。 |
| 保存失败 | 安装取消，窗口保留。确认存档目录可写后重试。 |
| 安装或启动失败 | 更新器会尝试恢复旧版。如果更新中断，关闭无响应的终端，再从原目录启动。恢复完成前保留 `.rhine-pending` 和 `.rhine-*` 目录。 |

更新器备份的是程序文件。若要保留可恢复的个人数据副本，请使用[完整存档备份](#存档与升级)。

## 存档与升级

默认存档目录为 `%LOCALAPPDATA%\PersonalGRhineTerminal\`。如果更改过位置，从 **设置 → 数据管理 → 打开目录** 查看当前存档。

| 操作 | 适用场景 |
| --- | --- |
| 立即备份 / 导出完整存档 | 升级或换电脑前使用，包含游戏、账本、时长、规则和设置。备份会结束当前计时段 |
| 导入完整存档 | 从可信备份恢复到新目录，原存档保留 |
| 更改保存位置 | 选择空目录，复制并校验后保存退出，下次启动使用新目录 |
| 导入 / 导出日常 JSON | 兼容旧版。导入会覆盖游戏配置和日常记录，保留本机时长追踪名单。文件不含账本和游玩时长 |

**从旧版独立计时器升级**　如果之前注册过 `AutoDailyWatch`，先在「常规」开启终端自启，再到「后台服务」确认接管。旧计时器退出后，终端会自动接手。无需再次注册 `start-watch.cmd`。

## 接入本地助手

如果你在用支持本地脚本或 Skill 的助手，可以让它查询进度、更新记录和启动游戏。仓库提供调用工具，AI 客户端和模型由你自行配置。

<details>
<summary><strong>BIONIC LINK · 授权、查询示例与调用范围</strong></summary>

在「设置 → 后台服务」开启「允许 AI 操作」，保持终端运行。在项目根目录执行以下只读示例，分别查询游戏列表和本月账本。

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action list
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action ledger_list -Period month
```

给本地助手接入时，使用 [Skill 说明](tools/bionic/daily-helper/SKILL.md) 和 [PowerShell 脚本](tools/bionic/daily-helper/scripts/daily-helper.ps1)。授权后，助手能查询和更新打卡、月卡、UP 角色、卡池日期及抽数记录，新增账目，或按已配置的路径启动游戏。更正和删除账目需在界面中操作。

**卡池更新**

使用 `set_pool_info` 更新当期和下期卡池。先用 `list` 查找游戏 ID。以下示例只补下期结束日，其他字段保持原值。

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -NextEnd '2027-02-14'
```

[查看全部参数和自动任务示例](tools/bionic/daily-helper/references/pool-CN.md)

月卡和抽数操作只修改终端里的数字。写入结果不明时，保留原 `requestId` 和参数核对回执，避免重复记账。

连接文件 `%LOCALAPPDATA%\PersonalGRhineTerminal\assistant-endpoint.json` 含本机访问令牌。脚本会自动读取，请勿把该文件贴到聊天、截图或 Issue 里。

</details>

## 自己改哪里

下面的文件都以仓库根目录为起点。点击链接可直接看源码，下载后也可以在编辑器里搜索对应的符号名。

| 想改什么 | 在哪里改 | 怎样生效 |
| --- | --- | --- |
| 游戏本体、打卡阈值 | 「设置 → 游戏管理」里的游戏进程名、计时规则、打卡阈值（秒） | 保存后重启计时器 |
| 按安装目录监视游戏，排除启动器 | [auto_daily.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py#L46) 的 `RULES`、`EXTRA_PREFIXES` | 重启脚本，打包版需先重新打包 |
| Steam 账号筛选 | [本机配置](#时长数据从哪里来) `steam-accounts.json`，由 [configured_accounts](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/steam_playtime.py#L98) 读取 | 下次生成快照 |
| Steam 游戏分类 | [steam_playtime.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/steam_playtime.py#L11) 的 `STEAM_EXCLUDE_IDS`、`STEAM_LIVE_IDS` | 重启脚本，打包版需先重新打包 |
| AI 可以看到哪些游戏字段 | [app.js](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/web/app.js#L855) 的 `assistantGameSnapshot` | 完全退出并重开终端 |
| 卡池外环按多少天显示 | [rhine-orbit.js](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/web/rhine-orbit.js#L185) 的 `VERSION_CYCLE_DAYS`，默认 28 | 完全退出并重开终端 |
| 语音轮换与触发延迟 | [voices.json](web/audio/voices.json) 的 `voices` 和 `actions`，延迟单位为秒 | 完全退出并重开终端，确认音频文件名一致 |

<details>
<summary><strong>例 1 · 给 Watcher 加一款游戏，排除常驻更新器</strong></summary>

如果游戏本体有独立的进程名，先在任务管理器的「详细信息」页确认文件名，再填进「游戏管理 → 游戏进程名」，例如 `DemoClient.exe`。这里只填文件名，不带路径。两款游戏不能共用同一个自定义进程名。

内置路径是示例。你可以用 [watcher-paths.json](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md#本机监视目录) 单独保存自己的目录和排除项，源码和打包版都会在计时器重启时读取。分享代码时请保留示例路径。

如果两款游戏的本体都叫 `Game.exe`，可以按安装目录区分。假设「示例游戏」的本体和更新器都在 `D:\Games\Demo\Client` 下，退出游戏后更新器仍会常驻。在 [`RULES` 字典](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py#L46) 的右花括号前加入下面这一项，保留原有条目。

```python
    "示例游戏": (
        r"D:\Games\Demo\Client",
        (r"D:\Games\Demo\Client\Updater.exe",),
    ),
```

- 键名要与终端里的游戏名完全一致，且只配置一次。计时规则选择「计时并打卡」或「仅计时」。
- 只想在后台记时长、不要在日常列表里出现，可以把游戏名写进 `watcher-paths.json` 的 `TRACK_ONLY` 并在 `RULES` 里配同名规则，不必在「游戏管理」建条目；这类游戏只出现在时长档案里。
- 第一项是本体所在目录，也会匹配子目录。尽量选范围小的目录，避免把同盘其他游戏算进去。
- 第二项是要排除的程序完整路径。没有排除项就写 `()`，只有一条时保留末尾逗号。另一个安装位置可以加到 `EXTRA_PREFIXES`。
- **使用目录规则时，把界面里的「游戏进程名」留空。** [`apply_host_rules`](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py#L91) 会优先使用手填的进程名，替换该游戏的目录规则。具体匹配顺序见 [`match_process`](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py#L169)。

退出游戏并关闭「终端托管计时器」。修改后，如果已有 `services\RhineWatcher.exe`，按[打包说明](#开发与构建)重新生成 EXE。然后重新开启托管。验证时可以让更新器保持运行，只退出游戏本体，检查这段时长是否正常结算。

</details>

<details>
<summary><strong>例 2 · 让本地助手只列出今天还没打卡的游戏</strong></summary>

先按上方说明开启「允许 AI 操作」。已有的 `list` 会返回 `games` 数组。只想过滤结果，在自己的 PowerShell 脚本中处理即可。

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
$result = powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action list | ConvertFrom-Json
if (-not $result.ok) { throw $result.message }
$result.games | Where-Object { -not $_.daily } | Select-Object name, weekly, cardLeft
```

如果希望助手还能直接判断月卡是否有效，打开 [`assistantGameSnapshot(game)`](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/web/app.js#L855)，在返回对象的 `cardLeft:game.cardLeft,` 后加一行。

```javascript
    hasActiveCard: game.cardLeft > 0,
```

完全退出并重开终端，再执行 `list`，检查每款游戏是否多了 `hasActiveCard` 字段。这个字段由剩余天数算出，不需要改存档格式。

**要新增一条 AI 指令时**，沿用已有指令的路径，依次核对以下位置。

1. [daily-helper.ps1](tools/bionic/daily-helper/scripts/daily-helper.ps1) 的 `ValidateSet` 和请求参数。脚本读取本机连接文件，通过 `POST /api/assistant/command` 提交请求。
2. [RhineTerminal.Assistant.cs](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/src/RhineTerminal.Assistant.cs#L309) 的 `SubmitAssistantCommandAsync`。校验指令、参数、授权和重复请求，保留本地计时器的独立权限范围。
3. [app.js](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/web/app.js#L702) 的 `executeAssistantCommand`。同步更新允许的指令及执行分支。涉及写入时，等保存确认后再返回成功。
4. 更新 [助手调用说明](tools/bionic/daily-helper/SKILL.md) 和测试。修改过 C# 后，完全退出终端并重新运行 `build\Start.ps1`。

</details>

## 常见问题

- **为什么任务管理器把 Steam 列在 Rhine Terminal 下面，内存占用看起来很高？** 如果 Steam 尚未运行，从终端启动 Steam 游戏时会一并打开客户端。Windows 任务管理器可能把 `Steam` 和多个 `Steam Client WebHelper` 列在终端下面。退出游戏后，Steam 仍可能在后台运行。单独读取或同步游戏时长不会启动 Steam。

  **这时，分组显示的内存总量也包含 Steam 的用量。** 在「进程」页展开分组，就能看到 Steam 和 WebHelper 各自占了多少内存。如果游戏已经退出，从分组合计中减去这些数值，就能估算终端自身的占用。这种分组属于正常现象，无需手动结束进程。

- **没有三维画面怎么办？** WebGL2 不可用或画布丢失时会进入平面模式。用日常页下方的按钮打开账本和时长档案，重启终端会再次尝试三维模式。
- **能运行 Python，托管却启动失败？** 在 PowerShell 运行 `py -3 --version`。源码模式的终端通过 `py.exe` 启动计时器，只有 `python.exe` 可用时，需要安装 Python Launcher，或自行[打包计时器](#开发与构建)。
- **更新后为什么还是旧界面？** 终端只运行一个实例。更新后请从托盘选择「完全退出」，等保存结束再打开。
- **时长页为什么是空的？** 先看「后台服务」的计时器状态，再检查游戏本体进程名、Steam 账号和快照时间。时长页的追踪名单只决定哪些游戏常驻索引。

## 开发与构建

[独立更新器](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/updater/Program.cs) · [便携包构建](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/Package.ps1) · [发布与签名](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/RELEASE.md)

桌面宿主使用 WinForms + WebView2，界面用原生 HTML、CSS 和 JavaScript，三维与音频分别由 WebGL2 和 Web Audio 驱动。

| 目录 | 入口 |
| --- | --- |
| [src](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/src/) | 桌面窗口、托盘、设置、存档迁移和本地接口 |
| [web](web/) | [三维渲染](web/rhine-motif.js) · [页面交互](web/rhine-pages.js) · [声音调度](web/rhine-audio.js) |
| [build](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/build/) | [编译并启动](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/Start.ps1) · [WebView2 依赖](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/build/lib/) |
| [tools](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/tools/) | [计时器源码](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py) · [独立运行与诊断](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md) · [回归脚本](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/check-daily.cjs) |

<details>
<summary>打包计时器与运行回归测试</summary>

需要分发独立计时器时，在已安装 PyInstaller 的 Python 环境里执行以下命令。输出文件为 `services\RhineWatcher.exe`。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\build-watcher.ps1
```

在源码根目录运行以下命令。计时器自测需要 Python 3.11 或更高版本，更新器测试需要 PowerShell 7.4 或更高版本（`pwsh`）。前端回归还需要 Node.js、可被 Node 解析的 Playwright 和 Microsoft Edge。测试脚本使用隔离数据。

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

## 致谢与声明

莫比乌斯环和 WebGL2 渲染器基于 [rhine-lock](https://github.com/tmc5csxr9m-cpu/rhine-lock) 修改和扩展，感谢原作者。三维档案与界面设计也参考了 [RhineLabUI](https://github.com/LBEILC/RhineLabUI) 和 [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database)。`build/lib/` 中的 WebView2 组件来自 Microsoft Edge WebView2 SDK。

这个项目有大量 AI 辅助开发。Gemini  GPT主要负责前端设计和 UI 调整， Codex 负责实现、代码审查和测试，DeepSeek 帮忙整理进度和协调任务。如果有大佬愿意一起优化动画和界面，感激不尽.jpg

本项目是受《明日方舟》莱茵生命启发的个人同人作品，与鹰角网络及《明日方舟》官方无关。项目代码以 GNU General Public License v3.0 授权，详见 [LICENSE](LICENSE)。相关名称、设定与素材的权利归各自权利人所有。如有权利方面的问题，请通过 [Issue](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/issues) 联系作者。

本项目不欢迎使用 Anthropic 旗下的大语言模型读取、整理或修改项目内容，也不接受由这些模型生成的 PR 或 Issue。

Copyright (c) 2026, 花见谷凰仙
