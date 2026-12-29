# Rhine Lab Dashboard V2.3

[简体中文](readme_CN.md) · [English](readme_EN.md) · **日本語**

**Rhine Lab Dashboard** は、複数のゲームのデイリーやウィークリー、支出、プレイ時間をまとめて管理できる Windows 用デスクトップアプリです。

今日のデイリーがまだ残っているゲームは？　このガチャ、天井まであと何回？　先月はゲームにいくら使った？

自分が遊んでいるゲームについて、こうした疑問にすぐ答えられるように作ったのが、この端末です。ゲーム名をクリックすると、デイリーとウィークリーの達成状況、月パスの残り日数、ガチャの回数を一度に確認できます。そこから支出帳やプレイ履歴も開けます。

![メビウスの帯が二重らせんの支出帳に変わり、時計の長押しでプレイ時間の画面に移る様子。カードを裏返すと分析結果が表示されます。](docs/media/terminal-tour.gif)

デイリー画面の[メビウスの帯（4K 画像）](docs/media/rhine-terminal-cover.jpg)、支出帳の二重らせん、プレイ時間のカードは、同じ 240 枚のガラスパネルでできています。**中央を 1 秒間長押し**すると、デイリーと支出帳が切り替わります。プレイ時間を見るには、**右上の時計を 1.8 秒間長押し**してください。途中で `ACCESS DENIED` と表示されても、そのまま押し続けます。

[使い始める](#使い始める) · [V2.2 からの移行](#v22-からの移行) · [更新と復元](#更新と復元) · [自動起動](#自動起動とバックグラウンド動作) · [画面の使い方](#3つの画面) · [自動計測](#プレイ時間の自動計測とデイリーの自動記録) · [Steam](#プレイ時間の集計方法) · [バックアップ](#バックアップと移行) · [外部連携](#ローカルアシスタントとの連携) · [カスタマイズ](#カスタマイズ) · [よくある質問](#よくある質問) · [開発](#開発とビルド) · [変更履歴](CHANGELOG.md)

> [!IMPORTANT]
> 画面レイアウトは **3440 × 1440、Windows の拡大率 125%** に合わせて調整しています。ほかの解像度や拡大率では、レイアウトの調整が必要になる場合があります。1080p や 1440p への対応にご協力いただける方は、ぜひプルリクエストをお寄せください。

**V2.4 の予定**　ゲーム ID を共通化し、デイリー、支出、プレイ時間をまとめたゲーム情報から各画面に移動できるようにする予定です。

## 使い始める

**Windows 10 / 11（x64）** と Microsoft Edge WebView2 ランタイムが必要です。ポータブル版には RhineWatcher、ローカルアシスタント用のスキル、3 言語のガイドが付属します。Python、Node.js、.NET SDK は不要です。

### ポータブル版の導入

1. [GitHub Releases](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/releases) を開き、**Assets** から `Rhine-Lab-Dashboard-v2.3.0-win-x64.zip` を選びます。バージョン番号はリリースごとに変わります。`Source code (zip)` と **Code → Download ZIP** はソースコード用です。
2. `D:\Apps\Rhine` など、書き込み可能な専用フォルダーにすべて展開します。3 つの DLL、`web`、`services`、`RhineUpdater.exe`、`portable.files` は本体と同じ場所に残してください。
3. `RhineTerminal.exe` を起動します。WebView2 ランタイムが見つからない場合は、[Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/) からインストールして再度起動してください。

SmartScreen の警告が出た場合は、配布元とファイル名を確認します。ダウンロード先で PowerShell を開き、次のコマンドで求めたハッシュ値を同じバージョンの `.zip.sha256` と照合し、一致しない場合は実行しないでください。ファイルが隔離された場合は保護機能を有効にしたまま、検出内容を確認してください。

```powershell
Get-FileHash .\Rhine-Lab-Dashboard-v2.3.0-win-x64.zip -Algorithm SHA256
```

### V2.2 からの移行

V2.2 からの初回の移行は手動で行います。プレイ時間の計測が終わったら、旧版の「設定 → データ管理」でバックアップを作成し、保存先を控えます。「自動起動」がオンの場合は旧版でオフにしてから、トレイメニューの「完全に終了」を選びます。

ソースコードのフォルダーはそのまま残し、別のフォルダーにポータブル版を展開します。同じ Windows アカウントで新版を起動し、デイリー、支出帳、プレイ時間、保存先を確認してから、自動起動を再設定してください。別の PC に移す場合は[バックアップと移行](#バックアップと移行)をご覧ください。

### ソースから起動

[リポジトリ](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard)をクローンするか、ソースコードの ZIP をダウンロードして展開します。`build`、`src`、`web` が並ぶフォルダーで PowerShell を開き、次のコマンドを実行します。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build\Start.ps1
```

Windows 付属の .NET Framework コンパイラでビルドします。ソースの更新後はトレイから完全に終了し、もう一度スクリプトを実行してください。ソース版では更新の確認のみ可能です。ポータブル版の更新時には配布ファイルが置き換わるため、画面や音声の変更はソース側に保存してください。

### 初回の設定

1. 左下の **设置 → 常规 → 界面语言** から **日本語** を選びます。画面が再読み込みされ、次回起動時も日本語で表示されます。トレイメニューや端末のメッセージも切り替わります。Windows 標準のボタンやシステムエラーの詳細は、Windows の表示言語に従う場合があります。
2. **設定 → ゲーム管理** を開き、サンプルのゲームを自分が遊んでいるゲームに変更します。まずは画面に収まる 6 本以内での利用をおすすめします。
3. 端末からゲームを起動する場合は、**起動先** に `.exe` または `.lnk` のパスか、`steam://rungameid/APPID` を入力します。記録だけなら空欄で構いません。**ゲーム設定を保存** をクリックします。
4. ゲーム名をクリックして詳細を開きます。月パスの残り日数、ガチャ終了日、ガチャの回数は、各項目をクリックして編集できます。今日のデイリーが終わったら、左の一覧で **完了にする** をクリックします。

**デイリーは毎日 05:00、ウィークリーは毎週月曜日の 05:00 に更新されます。** 基準は日本標準時（JST、UTC+9）です。右上の時計は PC の現地時刻を表示します。Windows のタイムゾーンを変更しても、更新時刻の基準は変わりません。

右上のサウンドスイッチは、3 画面共通の効果音と英語ボイスを切り替えます。手動操作では複数のボイスが順番に再生されます。デイリーの自動記録時には音は鳴りません。

<kbd>F11</kbd> キーを押すか、時計の横にある全画面アイコンをクリックすると、現在のモニターで枠なしの全画面表示になります。<kbd>Esc</kbd> キーを押すと、直前のウィンドウサイズまたは最大化状態に戻ります。終了時の表示モードは次回起動時にも引き継がれます。

## 自動起動とバックグラウンド動作

**設定 → 一般 → 自動起動** をオンにすると、現在の Windows ユーザーのスタートアップに 1 件だけ登録されます。ログイン時に `RhineTerminal.exe --login` が実行されます。

| 機能 | ログイン時の動作 |
| --- | --- |
| デスクトップ端末 | 設定と保存データを読み込み、トレイアイコンを作成して WebView2 を起動します。**自動起動時はトレイに格納** がオンの場合、起動アニメーションを省略し、ウィンドウを表示せずに起動します。 |
| ローカル API | `127.0.0.1` のランダムなポートで待ち受けます。Watcher とアシスタントの権限は別々です。アシスタントから操作するには **AIによる操作を許可** をオンにします。 |
| RhineWatcher | **設定 → バックグラウンド → 端末でタイマーを管理** がオンの場合、ゲームのプロセスを監視し、条件を満たしたデイリーを記録します。ローカルと Steam のプレイ時間も集計します。 |

ログイン直後からバックグラウンドで計測するには、**自動起動**、**自動起動時はトレイに格納**、**端末でタイマーを管理** の 3 つをオンにします。ゲーム、Steam、AI クライアントは端末を起動しただけでは開きません。

初期設定では、ウィンドウの **×** をクリックすると端末がトレイに格納され、計測は続きます。トレイアイコンをダブルクリックするとウィンドウが再表示されます。データを保存して計測も終了するには、トレイアイコンを右クリックして **完全に終了** を選びます。**×** の動作は **設定 → 一般** で変更できます。

## 3つの画面

画像内のゲーム名、金額、プレイ時間はサンプルです。画像をクリックすると原寸で表示できます。

### 01　デイリー · Daily Archive

[![6 本のゲーム、メビウスの帯、ガチャの進捗、デイリーの履歴を表示した画面](docs/media/daily-archive.jpg)](docs/media/daily-archive.jpg)

- **デイリー未完了** を選ぶと、今日のデイリーが残っているゲームだけを表示します。上部のデイリー、ウィークリー、月パスの集計欄にカーソルを合わせると、該当するゲームがリング上で強調されます。
- **ピックアップ** をクリックすると、今回と次回のピックアップキャラ、次回のガチャの開始日と終了日を編集できます。詳細画面では月日のみを表示します。未定の日付は空欄にできます。
- キャラと武器のガチャごとに、現在の回数、目標回数、確定状態を管理できます。外周の目盛りは 28 日が基準です。残りが 28 日を超えていても、数字は実際の残り日数を示します。
- 右下の履歴では、今日を含む直近 3 日間のデイリーと、先週のウィークリーを確認できます。

詳細を開いたままリング上でマウスホイールを回すと、別のゲームに切り替わります。<kbd>Esc</kbd> キーで詳細を閉じます。その日初めて全ゲームのデイリーを完了すると、光の波がリングを一周します。

### 02　支出帳 · Game Ledger

[![買い切りと継続課金を表す二重らせん。右側に支出の内訳、下部に最近の明細が並びます。](docs/media/game-ledger.jpg)](docs/media/game-ledger.jpg)

リングの中央を 1 秒間長押しすると、支出帳が開きます。二重らせんの一方はゲーム本編や DLC などの買い切り、もう一方はチャージや月パス、バトルパスなどの継続課金を表します。

**＋ 支出を記録** をクリックし、ゲーム名、支出の種類、メモ、支出日、支払額を入力します。オレンジ色の破線で、時間軸上のどこに記録されるかを確認できます。**記録する** をクリックすると保存されます。過去の支出を追加するときは、実際の購入日を指定してください。

上部の合計額は集計期間に合わせて変わります。たとえば今月のパス代を調べるには、**今月 → 継続課金 → 月パス / シーズンパス** の順に選びます。下部の明細の番号をクリックすると同じ期間の支出をまとめて確認でき、明細の本文をクリックするとその支出を選択して修正できます。

### 03　プレイ時間 · Time Archive

[![シングルプレイと運営型ゲームの一覧の間に並ぶガラスのカードから、1 枚を取り出した画面](docs/media/time-archive.jpg)](docs/media/time-archive.jpg)

デイリーまたは支出帳で、右上の時計を **1.8 秒間長押し**します。ウィンドウの幅が狭い場合は **TIME** を長押ししてください。途中の `ACCESS DENIED` は演出です。左下の矢印をクリックすると元の画面に戻ります。

| 目的 | 操作 |
| --- | --- |
| ゲーム別の分析を見る | 左右の一覧でゲーム名にカーソルを合わせると、5 × 48 枚のカードの中から該当する 1 枚が手前に出てきます。クリックするとカードが固定され、分析結果が表示されます。 |
| 直近 30 日間を振り返る | ローカルの計測記録があるゲームで **詳細** を開きます。グラフをドラッグするか、左右の矢印キーで日ごとのプレイ時間を確認できます。 |
| 上位 5 本以外のゲームを探す | <kbd>Ctrl</kbd> + <kbd>K</kbd> で検索を開き、ゲーム名（中国語名・英語名）、グループ内の管理番号、Steam AppID のいずれかを入力して <kbd>Enter</kbd> を押します。 |
| よく遊ぶゲームを固定する | **追跡設定** を開きます。初期表示は各グループの上位 5 本で、最大 7 本まで選べます。選択を解除しても計測は続きます。計測自体の設定は **設定 → ゲーム管理** で変更します。 |

固定したカードは、クリック、横方向のドラッグ、左右の矢印キーで裏返せます。<kbd>Esc</kbd> キーで元の位置に戻ります。Steam の累計データやセッションの詳細がない古い記録では、プレイ時間の割合を表示します。推移の集計には終了を確認できたセッションを使い、履歴が一部しかない場合はその旨を表示します。

## プレイ時間の自動計測とデイリーの自動記録

RhineWatcher はゲームのプロセスが動作していた時間をもとに、デイリーを完了扱いにするかどうかを判断します。ゲーム内のミッションの達成状況は確認できません。手動で完了を記録したい場合は **計測のみ** を選んでください。

1. **タイマーを準備する**　端末は `services\RhineWatcher.exe` があれば優先して使います。この場合、Python のインストールは不要です。EXE がない場合は Python 3.11 以降と Windows 用 Python Launcher をインストールし、`py -3 --version` が実行できることを確認します。端末が同梱のスクリプトを自動で起動します。
2. **ゲーム本体を指定する**　**設定 → ゲーム管理 → プロセス名** に、`Game.exe` などの実行ファイル名を入力します。起動先にはランチャーを指定できますが、計測にはゲーム本体のプロセス名を使います。空欄にすると標準ルールが適用されるため、インストール先が一致しているか確認してください。
3. **端末での管理を有効にする**　ゲーム設定を保存し、**設定 → バックグラウンド → 端末でタイマーを管理** をオンにします。状態が **稼働中 · 端末で管理** になれば準備完了です。プロセス名や完了までの秒数を変更したら、タイマーを再起動してください。
4. **一度プレイして確認する**　**計測と自動完了** を選び、端末を起動したまま数分間プレイして、ゲームを通常どおり終了します。Watcher は約 10 秒ごとにプロセスを確認し、終了時にプレイ時間が設定値（初期値は 120 秒）に達したかを判定します。その日のデイリー完了を手動で取り消すと、同じ日に再び自動で完了扱いになることはありません。

### アンチチートとプロセスの検出

『ゼンレスゾーンゼロ』『鳴潮』『异象回声』『蓝色星原』『ブラウンダスト2』『Silver Palace（白银之城）』には標準の検出ルールがあります。海外版 VALORANT にはランチャーだけを計測するルールがあります。それ以外のゲームでは個別の設定が必要になる場合があります。

作者の PC では、HoYoverse の一部のゲームや『蓝色星原』の日本版で、アンチチートの起動後に実行ファイルのパスを取得できなくなることがありました。記録が残らない場合は、次の順に確認してください。

1. **インストール先**　ゲーム本体のフォルダーを確認します。フォルダーで判別する場合は **プロセス名** を空欄にし、[監視対象のフォルダー](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md#本机监视目录)を実際のパスに合わせます。常駐するランチャーや更新プログラムは除外します。
2. **実行ファイル名**　パスを取得できない場合、Watcher は許可リストのプロセス名と完全に一致するかを調べます。ほかのゲームと重複しない名前であれば、**ゲーム管理** に正確な `.exe` ファイル名を入力し、タイマーを再起動してください。手動で名前を指定すると、そのゲームのフォルダーによる判定は無効になります。
3. **同じプロセスかどうかの判定**　一度検出したプロセスは、パスが一時的に取得できなくなっても、プロセス ID、作成時刻、名前を照合して計測を続けられます。プロセス自体が見えない場合や作成時刻が取得できない場合は、正確な追跡ができません。

> [!CAUTION]
> Watcher はプロセス情報を読み取ります。ゲームへのコード注入やメモリの書き換えは行いません。アンチチートの運用はゲームごとに異なるため、誤検出やアカウントへの処分の可能性は否定できません。**VALORANT などの対戦ゲームでは、ランチャーだけを計測することを強くおすすめします。** 海外版 VALORANT の標準ルールでは Riot Client の起動時間を記録するため、待機時間やほかの Riot ゲームを遊んだ時間も含まれる場合があります。

## プレイ時間の集計方法

ローカル計測は Steam がなくても利用できます。Steam の累計プレイ時間を取り込むには、Steam クライアントをインストールし、対象アカウントの記録が PC に保存されていることを確認してください。

| グループ | データ元 | 確認できる統計 |
| --- | --- | --- |
| A · シングルプレイ | Steam が PC に保存した累計時間（分）をスクリプトの分類ルールで抽出 | 累計プレイ時間、順位、割合 |
| B · 運営型ゲーム | Watcher がローカルで計測したセッション | 累計プレイ時間、回数、1 回あたりの平均時間、当日および過去 7 日間・30 日間の推移 |

たとえば Steam の累計が 300 時間でも、そのうち何時間を先月プレイしたかは累計値だけではわかりません。デイリーの自動記録には、ローカルで計測したセッションを使います。日付の切り替わりをまたいでプレイした場合、**05:00 JST** を境に時間を分けて集計します。

端末でタイマーを管理している間は、保存先の `playtime.json` が約 1 分ごとに更新されます。**プレイ時間を同期** をクリックすると、このファイルを再読み込みし、作成日時を日本時間で表示します。Steam のプレイ時間は、Steam が PC に書き込んだ後に反映されます。ゲーム名が不明な場合、Watcher が AppID を使って Steam ストアに問い合わせることがあります。

**初期設定では、PC 上で読み取れるすべての Steam アカウントのプレイ時間をゲームごとに合算します。** 共有 PC では、集計したいアカウントを指定してください。

<details>
<summary>集計する Steam アカウントを指定する（複数可）</summary>

1. Steam のインストール先にある `userdata` を開き、`config\localconfig.vdf` が入っている数字のフォルダーを探します。ここで使うのはそのフォルダー名です。17 桁の SteamID64 やゲームの AppID とは異なります。
2. <kbd>Win</kbd> + <kbd>R</kbd> を押して `%LOCALAPPDATA%\PersonalGRhineTerminal` を開きます。フォルダーがなければ作成します。
3. このフォルダーに UTF-8 で `steam-accounts.json` を作成します。次の例の数字を、手順 1 で確認したフォルダー名に置き換えてください。半角の二重引用符と角括弧は残します。

```json
["123456789"]
```

2 つのアカウントを合算する場合は `["123456789", "987654321"]` と書きます。`[]` にするかファイルを削除すると、すべてのアカウントが対象に戻ります。JSON の形式に誤りがあると、次回の集計では Steam の記録が除外されます。ローカル計測は続きます。

スクリプト版、EXE 版ともに次回の集計時に設定を読み込みます。約 1 分待ってから **プレイ時間を同期** をクリックしてください。保存データを移動しても、この設定ファイルは同じ Windows ユーザーフォルダーに残ります。このファイルやアカウント情報を含む `playtime.json` は共有しないでください。

Steam のゲームの分類を変えるには、[steam_playtime.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/steam_playtime.py) の `STEAM_EXCLUDE_IDS` と `STEAM_LIVE_IDS` を編集します。運営型ゲームではローカルの計測記録が優先されます。

</details>

## 更新と復元

「設定 → 一般 → システム更新」で現在のバージョン、最新バージョン、前回の確認成功日時を確認できます。初期設定では 1 日 1 回、GitHub の安定版を確認します。「更新を自動確認」をオフにしても「更新を確認」は使えます。オフライン時の自動確認では通知を出さず、手動確認では結果を表示します。

1. 新しいバージョンがあると、設定ボタンにオレンジ色の点が付きます。通知は各バージョンにつき 1 回です。「更新履歴」で変更内容を確認できます。
2. **今すぐ更新** を押すと、バックグラウンドでダウンロードし、ZIP の SHA-256 と署名を検証します。その間も端末を使えます。
3. 計測が終わったら **再起動してインストール** を選び、確認します。端末がデータを保存し、タイマーを管理している場合は Watcher がもう一度計測状況を確認します。計測中のゲームがなければ、更新プログラムがファイルを置き換え、新版を起動します。

| 状況 | 対処方法 |
| --- | --- |
| 計測終了またはサービスの準備を待っている | 「設定 → バックグラウンド」で状態を確認し、計測中のゲームを終了して次の確認まで待ちます。 |
| ダウンロードまたは検証に失敗した | 現在のバージョンを引き続き使用できます。配布ページに ZIP、`.zip.sha256`、`.zip.sig` がそろっているか確認し、時間をおいて再試行してください。 |
| 保存できない | インストールは中止され、画面は開いたままになります。保存先への書き込み権限を確認してください。 |
| インストールや起動に失敗した | 旧版の復元を試みます。中断した場合は応答しない端末を終了し、元のフォルダーから再起動してください。復元が終わるまで `.rhine-pending` と `.rhine-*` フォルダーを残してください。 |

更新時にバックアップするのはアプリのファイルです。個人のデータも別に保管するには、[バックアップと移行](#バックアップと移行)をご覧ください。

## バックアップと移行

初期設定の保存先は `%LOCALAPPDATA%\PersonalGRhineTerminal\` です。現在の保存先は **設定 → データ管理 → 開く** で確認できます。

| 操作 | 内容 |
| --- | --- |
| 今すぐバックアップ / 全データの書き出し | 更新や PC の移行前に、ゲーム、支出、プレイ時間、ルール、設定を保存します。バックアップ時に進行中の計測を終了します。 |
| 全データの読み込み | 信頼できるバックアップを新しいフォルダーに復元します。元のデータは残ります。 |
| 保存先を変更 | 空のフォルダーにデータをコピーして検証します。保存して終了すると、次回起動時から新しい保存先が使われます。 |
| デイリー記録の JSON 読み込み / 書き出し | 旧バージョンと互換性があります。読み込むとゲーム設定とデイリー記録が上書きされます。プレイ時間の画面で固定したゲームの一覧は保持されます。JSON に支出とプレイ時間は含まれません。 |

**単独タイマーから移行する場合**　以前に `AutoDailyWatch` をスタートアップに登録していた場合は、先に **一般 → 自動起動** をオンにし、**バックグラウンド** で端末管理への切り替えを確認します。単独タイマーが終了すると、端末が自動で計測を引き継ぎます。`start-watch.cmd` の再登録は不要です。

## ローカルアシスタントとの連携

ローカルスクリプトやスキルを実行できるアシスタントから、進捗の確認、記録の更新、ゲームの起動ができます。AI クライアントとモデルは各自で用意してください。

<details>
<summary>BIONIC LINK · 操作の許可、照会とガチャ情報の更新</summary>

**設定 → バックグラウンド → AIによる操作を許可** をオンにし、端末を起動したまま、プロジェクトのルートフォルダーで次のコマンドを実行します。ゲーム一覧と今月の支出を確認できます。

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action list
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action ledger_list -Period month
```

[スキルの説明](tools/bionic/daily-helper/SKILL.md)と [PowerShell スクリプト](tools/bionic/daily-helper/scripts/daily-helper.ps1)を使ってアシスタントを接続します。操作を許可すると、デイリーなどの達成状況、月パスの残り日数、ピックアップキャラ、ガチャの開催期間と回数を確認・更新できるほか、支出の追加や登録済みの起動先からのゲーム起動もできます。支出の修正・削除は端末の画面で行ってください。

**ガチャ情報の更新**

`set_pool_info` で今回と次回のガチャ情報を更新できます。`list` でゲーム ID を確認してください。次の例では次回の終了日だけを変更し、ほかの項目はそのまま残します。

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -NextEnd '2027-02-14'
```

[引数一覧と自動タスクの使用例](tools/bionic/daily-helper/references/pool-JP.md)

月パスやガチャの操作で変わるのは端末の記録だけです。書き込みが成功したか不明な場合は、重複を防ぐため、同じ `requestId` と引数を使って処理結果を確認してください。

**`%LOCALAPPDATA%\PersonalGRhineTerminal\assistant-endpoint.json` は共有しないでください。** ローカル接続用のアクセストークンが含まれています。スクリプトが自動で読み込むので、チャットやスクリーンショット、Issue には載せないでください。

</details>

## カスタマイズ

以下のパスは、すべてプロジェクトのルートフォルダーを基準にしています。

| 変更する項目 | 設定場所 | 反映のタイミング |
| --- | --- | --- |
| プロセス名、計測ルール、完了までの秒数 | 設定 → ゲーム管理 | 保存してタイマーを再起動 |
| ゲームのフォルダーと除外対象 | [auto_daily.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py) の `RULES` と `EXTRA_PREFIXES` | スクリプトを再起動。EXE 版は再ビルド |
| Steam アカウント | `configured_accounts` が読み込む [steam-accounts.json](#プレイ時間の集計方法) | 次回の集計時 |
| Steam のゲームの分類 | [steam_playtime.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/steam_playtime.py) の `STEAM_EXCLUDE_IDS` と `STEAM_LIVE_IDS` | スクリプトを再起動。EXE 版は再ビルド |
| アシスタントに公開するゲーム情報 | [app.js](web/app.js) の `assistantGameSnapshot` | 端末を完全に終了して再起動 |
| ガチャの残り日数を示す外周の目盛り | [rhine-orbit.js](web/rhine-orbit.js) の `VERSION_CYCLE_DAYS`（初期値は 28） | 端末を完全に終了して再起動 |
| ボイスの再生順と遅延 | [voices.json](web/audio/voices.json) の `voices` と `actions`。遅延の単位は秒 | 音声ファイル名を確認し、端末を完全に終了して再起動 |

<details>
<summary>例 1 · ゲームを計測対象に追加し、常駐する更新プログラムを除外する</summary>

ゲーム本体の実行ファイル名がほかと重複しない場合は、タスク マネージャーの **詳細** で名前を確認し、**設定 → ゲーム管理 → プロセス名** に `DemoClient.exe` のようにファイル名だけを入力します。複数のゲームに同じプロセス名は登録できません。

自分の PC 固有のパスと除外対象は [watcher-paths.json](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md#本机监视目录) に保存できます。スクリプト版でも EXE 版でも、Watcher の再起動時に読み込まれます。コードを共有するときは、ソース内のパスをサンプルのままにしてください。

2 つのゲームがどちらも `Game.exe` を使う場合は、インストール先で区別します。たとえば「Demo Game」の本体と、ゲーム終了後も常駐する更新プログラムがどちらも `D:\Games\Demo\Client` にあるとします。標準ルールに加える場合は、[auto_daily.py](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py) の `RULES` 辞書の末尾に、既存の項目を残したまま次の項目を追加します。

```python
    "Demo Game": (
        r"D:\Games\Demo\Client",
        (r"D:\Games\Demo\Client\Updater.exe",),
    ),
```

- ゲーム名は端末の登録名と完全に一致させ、同じ名前のルールは 1 つだけ定義します。計測ルールは **計測と自動完了** または **計測のみ** を選びます。
- デイリーに登録せずに計測するには、`watcher-paths.json` の `TRACK_ONLY` にゲーム名を追加し、同名の `RULES` 項目を用意します。ゲームはプレイ時間の画面だけに表示されます。
- 1 つ目の値には、サブフォルダーも含めて計測対象にするパスを指定します。対象をできるだけ狭く絞ってください。追加のパスには `EXTRA_PREFIXES` を使います。
- 2 つ目の値は、除外するファイルのフルパスをまとめたタプルです。除外対象がなければ `()` と書きます。1 件だけの場合は末尾のカンマを残してください。
- **「プロセス名」は空欄にしてください。** `apply_host_rules` では手入力のプロセス名が優先され、フォルダーのルールが置き換わります。照合順序は `match_process` で確認できます。

編集前にゲームを終了し、**端末でタイマーを管理** をオフにしてください。Python のソースを変更し、`services\RhineWatcher.exe` を使っている場合は、[EXE を再ビルド](#開発とビルド)します。再び計測を有効にし、更新プログラムを起動したままゲーム本体だけを終了して、セッションが正しく記録されるか確認してください。

</details>

<details>
<summary>例 2 · 今日のデイリーが未完了のゲームだけをアシスタントで一覧表示する</summary>

上記の手順でアシスタントによる操作を許可し、`list` が返す `games` 配列を絞り込みます。

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
$result = powershell.exe -NoProfile -ExecutionPolicy Bypass -File $helper -Action list | ConvertFrom-Json
if (-not $result.ok) { throw $result.message }
$result.games | Where-Object { -not $_.daily } | Select-Object name, weekly, cardLeft
```

月パスが有効かどうかをアシスタントから直接確認できるようにするには、[app.js](web/app.js) の `assistantGameSnapshot(game)` が返すオブジェクトの `cardLeft:game.cardLeft,` の直後に、次の 1 行を追加します。

```javascript
    hasActiveCard: game.cardLeft > 0,
```

端末を完全に終了して起動し直し、`list` で新しい項目を確認します。既存の残り日数から判定するため、保存形式は変わりません。

アシスタントのコマンドを追加する場合は、リクエストの流れに沿って次の箇所を変更します。

1. [daily-helper.ps1](tools/bionic/daily-helper/scripts/daily-helper.ps1) の `ValidateSet` とリクエスト引数を拡張します。このスクリプトはローカルの接続ファイルを読み込み、`POST /api/assistant/command` でリクエストを送信します。
2. [RhineTerminal.Assistant.cs](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/src/RhineTerminal.Assistant.cs) の `SubmitAssistantCommandAsync` で、コマンド、引数、権限、リクエストの重複を検証します。Watcher の権限は独立させたままにします。
3. [app.js](web/app.js) の `executeAssistantCommand` で許可するコマンドの一覧と処理を更新します。書き込みを伴う場合は、保存を確認してから成功を返します。
4. [スキルの説明](tools/bionic/daily-helper/SKILL.md)とテストを更新します。C# を変更した場合は、端末を完全に終了して `build\Start.ps1` を再実行します。

</details>

## よくある質問

**タスク マネージャーで Steam が Rhine Terminal の下に表示されるのはなぜですか？**　端末から Steam のゲームを起動すると、Steam や WebHelper も起動し、ゲーム終了後も動作し続けることがあります。グループを展開すると、プロセスごとのメモリ使用量を確認できます。プレイ時間の読み込みや同期だけで Steam が起動することはありません。

**3D 表示が消えたときは？**　WebGL2 が使えない場合や描画中にコンテキストが失われた場合は、平面表示に切り替わります。デイリー画面下部のボタンからほかの画面に移動できます。3D 表示を再試行するには端末を再起動してください。

**Python は動くのに Watcher が起動しないのはなぜですか？**　PowerShell で `py -3 --version` を実行してください。ソース版の端末は `py.exe` を使います。`python.exe` しか使えない場合は、Python Launcher をインストールするか、[Watcher の EXE を作成してください](#開発とビルド)。

**更新したのに以前の画面が表示されるときは？**　端末は同時に 1 つしか起動できません。トレイから **完全に終了** を選び、保存が終わるのを待ってから起動し直してください。

**プレイ時間が空のままのときは？**　**バックグラウンド** でタイマーの稼働状況を確認し、ゲームのプロセス名、Steam アカウントの絞り込み、集計データの作成日時を確認してください。**追跡設定** で変わるのは一覧の表示だけです。

## 開発とビルド

[更新プログラム](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/updater/Program.cs) · [ポータブル版のビルド](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/Package.ps1) · [リリース署名の手順（中国語）](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/RELEASE.md)

デスクトップ側は WinForms と WebView2、画面側は HTML、CSS、JavaScript で構成されています。描画には WebGL2、音声には Web Audio を使っています。

| フォルダー | 主な内容 |
| --- | --- |
| [src](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/src/) | ウィンドウ、トレイ、設定、保存データの移行、ローカル API |
| [web](web/) | [3D 描画](web/rhine-motif.js) · [画面操作](web/rhine-pages.js) · [音声制御](web/rhine-audio.js) |
| [build](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/build/) | [ビルドと起動](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/build/Start.ps1) · [WebView2 の依存ファイル](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/build/lib/) |
| [tools](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/tree/ea792da728b7d02c463464050d9eddc77de8b12c/tools/) | [タイマーのソース](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/auto_daily.py) · [単独起動と診断の手順（中国語）](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/auto-daily/README.md) · [回帰テスト](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/blob/ea792da728b7d02c463464050d9eddc77de8b12c/tools/check-daily.cjs) |

<details>
<summary>Watcher の EXE 化と回帰テスト</summary>

Python 環境に PyInstaller をインストールし、次のコマンドを実行すると `services\RhineWatcher.exe` が生成されます。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\build-watcher.ps1
```

次のコマンドはソースのルートで実行します。Watcher のテストには Python 3.11 以降、更新機能のテストには PowerShell 7.4 以降（`pwsh`）が必要です。フロントエンドのテストには、さらに Node.js、Node.js から読み込める Playwright、Microsoft Edge が必要です。テスト用データは普段の保存データとは別に用意されます。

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

## 謝辞と利用について

メビウスの帯と WebGL2 レンダラーは、[rhine-lock](https://github.com/tmc5csxr9m-cpu/rhine-lock) をもとに改良・拡張しました。原作者に感謝いたします。3D のカードや画面のデザインには [RhineLabUI](https://github.com/LBEILC/RhineLabUI) と [Rhine Music Database](https://github.com/MikeQu223/Rhine-Music-Database) も参考にしました。`build/lib/` 内のコンポーネントは Microsoft Edge WebView2 SDK に由来します。

開発の各段階で AI ツールを活用しました。画面の設計と調整には Gemini と GPT、実装・レビュー・テストには Codex、進捗の整理と作業の調整には DeepSeek を使用しました。アニメーションや画面の改善へのご協力を歓迎します。

本プロジェクトは『アークナイツ』のライン生命をモチーフにした非公式の個人制作ファン作品です。Hypergryph および『アークナイツ』公式とは関係ありません。プロジェクトのコードは GNU General Public License v3.0 の下で公開しています（[LICENSE](LICENSE) を参照）。名称、設定、素材の権利は各権利者に帰属します。権利に関するお問い合わせは [Issue](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard/issues) からお願いいたします。

Anthropic 社の大規模言語モデルを使って本プロジェクトの内容を読み取ったり、整理・変更したりすることはご遠慮ください。また、これらのモデルが生成したプルリクエストや Issue は受け付けません。

Copyright (c) 2026, 花见谷凰仙
