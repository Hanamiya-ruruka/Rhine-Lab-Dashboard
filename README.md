![Rhine Lab Dashboard — Daily / Ledger / Playtime](docs/media/rhine-lab-banner.jpg)

# Rhine Lab Dashboard V2.3

**Windows 10 / 11 x64** · WebView2 Runtime · [GitHub Releases](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases) · [CHANGELOG](CHANGELOG.md) · [GPL-3.0](LICENSE)

[![No Anthropic](https://img.shields.io/badge/NO-ANTHROPIC-black?style=flat-square&labelColor=CC785C)](#no-anthropic)

[中文使用手册](readme_CN.md) · [English guide](readme_EN.md) · [日本語ガイド](readme_JP.md)

![Rhine Lab Dashboard — Daily Archive, Game Ledger and Time Archive](docs/media/terminal-tour.gif)

## 简体中文

莱茵生命个人终端是一款受《明日方舟》启发的 Windows 桌面应用，把游戏日常、消费和游玩时长放在一起管理。

**首次使用**　从 [Releases](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases) 下载文件名以 `-win-x64.zip` 结尾的便携包，完整解压到可写目录，双击 `RhineTerminal.exe`。已包含 RhineWatcher，无需安装 Python。[从 V2.2 迁移](readme_CN.md#从-v22-迁移) · [从源码运行](readme_CN.md#从源码运行)

**后续更新**　在「设置 → 常规 → 系统更新」查看新版。点击「一键更新」下载并校验，计时结束后再确认重启。[更新与恢复](readme_CN.md#更新与恢复)

在 **设置 → 常规 → 界面语言** 切换简体中文、英语和日语。托盘菜单和终端提示同步切换，语音保持英文。

- **日常档案**　查看今天还有哪些游戏没打卡，追踪周常、月卡剩余天数、当期和下期 UP 角色、卡池日期及保底进度。
- **消费账本**　记录游戏本体、DLC、充值和通行证支出，按游戏、类型和时间段查看花费。
- **时长档案**　汇总 Steam 累计时长和本地游玩记录，查看排名、场次和近 30 天的游玩趋势。

**[AI 助手接入](readme_CN.md#接入本地助手)**　你可以接入支持本地脚本或 Skill 的 AI 助手。在「设置 → 后台服务」开启「允许 AI 操作」后，就能让助手查询日常进度、更新卡池角色和日期、记录支出，或启动已配置的游戏。

开启可选的 **RhineWatcher** 后，终端会自动记录游玩时长。每款游戏都可以选择仅计时，或在退出游戏且时长达标后自动打卡。

## English

Rhine Lab Dashboard is a Windows desktop app inspired by *Arknights*. Keep track of your daily tasks, spending, and playtime across games.

**Get started.** Download the asset ending in `-win-x64.zip` from [Releases](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases). Extract the entire archive to a writable folder and run `RhineTerminal.exe`. RhineWatcher is included and runs without Python. [Moving from V2.2](readme_EN.md#moving-from-v22) · [Run from source](readme_EN.md#run-from-source)

Choose **English** under **设置 → 常规 → 界面语言**. The tray menu and terminal messages follow your selection. Voice lines remain in English.

**Future updates.** Go to **Settings → General → System updates** and select **Update now**. Once the download is verified and tracking has finished, confirm the restart. [Updates and recovery](readme_EN.md#updates-and-recovery)

- **Daily Archive** — See which games still need a check-in today. Track weeklies, monthly passes, current and upcoming featured characters, banner dates, and progress toward pity.
- **Game Ledger** — Log purchases, DLC, top-ups, and passes. Review spending by game, category, or date range.
- **Time Archive** — Browse Steam totals and locally recorded sessions. Compare playtime rankings, session counts, and 30-day trends.

**[AI assistant integration](readme_EN.md#local-assistants)** — Connect your own AI assistant with support for local scripts or skills. Turn on **Settings → Services → Allow AI control** to let it check daily progress, update featured characters and banner dates, log expenses, or launch games you’ve configured.

Enable **RhineWatcher** to track playtime automatically. For each game, choose whether to log time only or also check in when you exit after playing long enough.

## 日本語

Rhine Lab Dashboard は、『アークナイツ』のライン生命をモチーフにした Windows 用デスクトップアプリです。複数のゲームのデイリー、支出、プレイ時間をまとめて管理できます。

**はじめに**　[Releases](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases) から末尾が `-win-x64.zip` のファイルをダウンロードします。書き込み可能なフォルダーにすべて展開し、`RhineTerminal.exe` を起動してください。RhineWatcher が付属するため、Python は不要です。[V2.2 からの移行](readme_JP.md#v22-からの移行) · [ソースから起動](readme_JP.md#ソースから起動)

**设置 → 常规 → 界面语言** で **日本語** を選ぶと、トレイメニューや端末のメッセージも日本語に切り替わります。ボイスは英語のままです。

**次回からの更新**　「設定 → 一般 → システム更新」で「今すぐ更新」を選びます。ダウンロードと検証が済み、プレイ時間の計測が終わったら、再起動を確認してください。[更新と復元](readme_JP.md#更新と復元)

- **日課管理**　今日のデイリーが残っているゲームを一覧で確認。ウィークリーの達成状況、月パスの残り日数、今回と次回のピックアップキャラ、ガチャの開催期間や天井までの回数も記録できます。
- **支出管理**　ゲーム本編や DLC の購入費、課金額、パス代を記録し、ゲーム別・項目別・期間別に振り返れます。
- **プレイ時間**　Steam の累計プレイ時間と PC 上で記録したプレイ履歴を一覧で確認。プレイ時間のランキングやプレイ回数、直近 30 日間の推移もわかります。

**[AI アシスタントとの連携](readme_JP.md#ローカルアシスタントとの連携)**　ローカルスクリプトやスキルに対応した AI アシスタントと連携できます。「設定 → バックグラウンド」で「AIによる操作を許可」をオンにすると、デイリーの進捗確認、ピックアップキャラや開催期間の更新、支出の記録、登録済みゲームの起動を依頼できます。

**RhineWatcher** を有効にすると、プレイ時間を自動で記録できます。時間だけを記録するか、設定した時間以上プレイしてゲームを終了したときにデイリーも自動で完了扱いにするかを、ゲームごとに選べます。

## No Anthropic

This project supports the No Anthropic License movement and the goals of [MIT + No Claude (MITNC-1.0)](https://github.com/the-shop/mitnc/blob/main/versions/MITNC-1.0/LICENSE). We oppose Anthropic's use of this project's code, documentation, and assets for model training or commercial development.

This statement expresses the maintainer's position and does not modify the terms of the [GNU GPL v3.0](LICENSE).

Please read the [contribution guidelines](CONTRIBUTING.md) before opening an issue or pull request.

Copyright (c) 2026, 花见谷凰仙
