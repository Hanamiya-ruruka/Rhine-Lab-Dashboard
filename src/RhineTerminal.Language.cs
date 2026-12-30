using System;
using System.Collections.Generic;
using System.IO;

public partial class RhineTerminal
{
    // WebView2 owns the preference. Keep a local copy for dialogs before navigation.
    static string uiLanguage = "zh-CN";
    const string LanguageFile = "ui-language.txt";
    static readonly string DefaultHome = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PersonalGRhineTerminal");

    static void LoadLanguage(string home)
    {
        uiLanguage = "zh-CN";
        try
        {
            string path = Path.Combine(home, LanguageFile);
            string raw = ReadOptionalSnapshotText(path);
            if (raw == null) return;
            string saved = raw.Trim();
            if (saved == "en" || saved == "ja") uiLanguage = saved;
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    void SyncLanguage(string language)
    {
        if (language != "zh-CN" && language != "en" && language != "ja") return;
        if (language == uiLanguage) return;
        uiLanguage = language;
        trayMenu.Items[0].Text = Ui("完全退出");
        try { WriteAtomic(Path.Combine(homeDir, LanguageFile), language); }
        catch (Exception error) { Trace("LANGUAGE-CACHE " + error.Message); }
    }

    static string Ui(string source)
    {
        string[] pair;
        if (uiLanguage == "zh-CN" || !NativeText.TryGetValue(source, out pair)) return source;
        return pair[uiLanguage == "ja" ? 1 : 0];
    }

    static readonly Dictionary<string, string[]> NativeText =
        new Dictionary<string, string[]>(StringComparer.Ordinal)
        {
            { "终端启动失败，原存档已保留。\r\n", new[] { "The terminal could not start. Your saved data is intact.\r\n", "端末を起動できませんでした。保存データは保持されています。\r\n" } },
            { "Personal G Rhine Terminal 已经在运行，请查看系统托盘。", new[] { "Personal G Rhine Terminal is already running. Check the system tray.", "Personal G Rhine Terminal はすでに起動しています。システムトレイを確認してください。" } },
            { "完全退出", new[] { "Quit", "完全に終了" } },
            { "缺少界面目录：\r\n", new[] { "Interface folder not found:\r\n", "画面表示用のフォルダーが見つかりません。\r\n" } },
            { "界面初始化失败：\r\n", new[] { "Could not initialize the interface:\r\n", "画面を初期化できませんでした。\r\n" } },
            { "只能从终端设置执行此操作", new[] { "Use the terminal settings for this operation.", "この操作は端末設定から行ってください。" } },
            { "本地数据格式无效，请修复文件后重试", new[] { "Invalid local data. Repair the file and try again.", "ローカルデータの形式が無効です。ファイルを修復してから再試行してください。" } },
            { "本地数据读写失败，请检查文件后重试", new[] { "Could not read or write local data. Check the file and try again.", "ローカルデータを読み書きできません。ファイルを確認してから再試行してください。" } },
            { "本地数据无法访问，请检查权限后重试", new[] { "Cannot access local data. Check permissions and try again.", "ローカルデータにアクセスできません。アクセス権を確認してから再試行してください。" } },
            { "请求方法不支持", new[] { "Unsupported request method", "未対応のリクエスト方式です" } },
            { "未知操作", new[] { "Unknown operation", "不明な操作です" } },
            { "存档格式无效", new[] { "Invalid save format", "保存データの形式が無効です" } },
            { "游戏编号无效或重复", new[] { "Invalid or duplicate game ID", "ゲームIDが無効または重複しています" } },
            { "保存序号无效", new[] { "Invalid save revision", "保存番号が無効です" } },
            { "较旧的保存请求已忽略，请重试最新修改", new[] { "An older save was skipped. Retry your latest changes.", "古い保存リクエストを無視しました。最新の変更をもう一度保存してください。" } },
            { "日常日志条目无效", new[] { "Invalid daily log entry", "デイリーログの項目が無効です" } },
            { "日志请求格式无效", new[] { "Invalid log request", "ログのリクエスト形式が無効です" } },
            { "缺少日志条目", new[] { "Missing log entry", "ログの項目がありません" } },
            { "日志条目缺少字段：", new[] { "Missing log field: ", "ログに必要な項目がありません：" } },
            { "日志字段不能为空：", new[] { "Empty log field: ", "ログの項目が空です：" } },
            { "日志字段过长：", new[] { "Log field too long: ", "ログの項目が長すぎます：" } },
            { "未知日志操作", new[] { "Unknown log operation", "不明なログ操作です" } },
            { "本地数据格式无效", new[] { "Invalid local data format", "ローカルデータの形式が無効です" } },
            { "设置请求格式无效", new[] { "Invalid settings request", "設定リクエストの形式が無効です" } },
            { "缺少设置键或值", new[] { "Missing setting key or value", "設定のキーまたは値がありません" } },
            { "设置键无效", new[] { "Invalid setting key", "設定のキーが無効です" } },
            { "设置值过长", new[] { "Setting value too long", "設定値が長すぎます" } },
            { "账本格式无效", new[] { "Invalid ledger format", "支出データの形式が無効です" } },
            { "账本读取失败，请检查文件后重试", new[] { "Could not load the ledger. Check the file and try again.", "支出帳を読み込めません。ファイルを確認してから再試行してください。" } },
            { "账本内容为空", new[] { "The ledger is empty.", "支出データが空です" } },
            { "账本 JSON 无效: ", new[] { "Invalid ledger JSON: ", "支出データのJSONが無効です：" } },
            { "账本缺少 transactions 数组", new[] { "Missing transactions array in ledger", "支出データに transactions 配列がありません" } },
            { "请先成功读取账本", new[] { "Load the ledger successfully before saving.", "支出帳の読み込みが完了してから保存してください。" } },
            { "缺少游戏编号", new[] { "Missing game ID", "ゲームIDがありません" } },
            { "请先在设置中保存启动位置", new[] { "Save a launch path in Settings first.", "先に設定で起動先を保存してください。" } },
            { "请填写完整的程序路径", new[] { "Enter the full path to the program.", "プログラムのフルパスを入力してください。" } },
            { "请选择 .exe 程序、.lnk 快捷方式或 Steam 启动链接", new[] { "Select an .exe file, an .lnk shortcut or a Steam launch link.", ".exe ファイル、.lnk ショートカット、または Steam の起動リンクを選択してください。" } },
            { "启动文件不存在，请在设置中重新选择", new[] { "Launch file not found. Select it again in Settings.", "起動ファイルが見つかりません。設定で選び直してください。" } },
            { "快捷方式无效，请在设置中重新选择", new[] { "The shortcut is invalid. Select it again in Settings.", "ショートカットが無効です。設定で選び直してください。" } },
            { "选择游戏程序或快捷方式", new[] { "Select a game executable or shortcut", "ゲームの実行ファイルまたはショートカットを選択" } },
            { "程序与快捷方式 (*.exe;*.lnk)|*.exe;*.lnk|所有文件 (*.*)|*.*", new[] { "Programs and shortcuts (*.exe;*.lnk)|*.exe;*.lnk|All files (*.*)|*.*", "プログラムとショートカット (*.exe;*.lnk)|*.exe;*.lnk|すべてのファイル (*.*)|*.*" } },
            { "保存未确认", new[] { "Save not confirmed", "保存を確認できませんでした" } },
            { "保存或切换未完成，窗口已保留。\r\n", new[] { "Could not finish saving or switching folders. The window will stay open.\r\n", "保存またはフォルダーの切り替えが完了しなかったため、ウィンドウを開いたままにします。\r\n" } },
            { "终端设置无法读取", new[] { "Could not read terminal settings.", "端末設定を読み込めません。" } },
            { "终端正忙，请稍后重试", new[] { "The terminal is busy. Try again later.", "端末が処理中です。しばらくしてから再試行してください。" } },
            { "设置值无效", new[] { "Invalid setting value", "設定値が無効です" } },
            { "同名启动项指向其他程序，请先检查 Windows 启动设置", new[] { "A startup entry with the same name points to another program. Check Windows startup settings.", "同名のスタートアップ項目に別のプログラムが登録されています。Windows のスタートアップ設定を確認してください。" } },
            { "请先确认接管独立启动项", new[] { "Confirm the switch from standalone tracking first.", "先に単独起動から端末管理への切り替えを確認してください。" } },
            { "计时服务文件缺失，已保留独立启动项", new[] { "Tracker files are missing. The standalone startup entry was kept.", "計測用ファイルが見つからないため、単独起動の設定を残しました。" } },
            { "旧启动项已发生变化，请重新检查", new[] { "The old startup entry has changed. Check it again.", "以前のスタートアップ項目が変更されました。再度確認してください。" } },
            { "请先开启终端登录自启，以免下次登录漏记时长", new[] { "Enable launch at sign-in first so tracking continues after your next login.", "次回ログイン時の計測漏れを防ぐため、先に端末の自動起動を有効にしてください。" } },
            { "未知设置", new[] { "Unknown setting", "不明な設定です" } },
            { "启动项已变更", new[] { "The startup entry has changed.", "スタートアップ項目が変更されました。" } },
            { "无法访问存档目录，请连接原磁盘后重试。\r\n", new[] { "Cannot access the data folder. Reconnect the original drive and try again.\r\n", "データフォルダーにアクセスできません。元のドライブを接続してから再試行してください。\r\n" } },
            { "复制校验失败 ", new[] { "Copy verification failed: ", "コピーの検証に失敗しました：" } },
            { "独立计时器仍在运行", new[] { "The standalone tracker is still running.", "単独タイマーがまだ動作中です。" } },
            { "备份清单无效", new[] { "Invalid backup manifest", "バックアップのファイル一覧が無効です" } },
            { "备份校验失败 ", new[] { "Backup verification failed: ", "バックアップの検証に失敗しました：" } },
            { "请选用空目录，原文件未覆盖", new[] { "Choose an empty folder. No files were overwritten.", "空のフォルダーを選択してください。既存のファイルは上書きされていません。" } },
            { "请先接管独立计时器", new[] { "Switch to managed tracking first.", "先にタイマーの管理を端末に切り替えてください。" } },
            { "请等待当前操作完成", new[] { "Wait for the current operation to finish.", "現在の処理が完了するまでお待ちください。" } },
            { "已打开数据目录", new[] { "Data folder opened", "データフォルダーを開きました" } },
            { "未知数据操作", new[] { "Unknown data operation", "不明なデータ操作です" } },
            { "请先接管独立计时器，待旧进程退出后再操作", new[] { "Switch to managed tracking and wait for the standalone tracker to exit before continuing.", "端末管理に切り替え、単独タイマーが終了してから操作してください。" } },
            { "选择含 backup.json 的可信备份目录", new[] { "Choose a trusted backup folder containing backup.json", "backup.json を含む信頼できるバックアップフォルダーを選択" } },
            { "选择新的空数据目录", new[] { "Choose a new, empty data folder", "新しい空のデータフォルダーを選択" } },
            { "选择备份存放位置", new[] { "Choose a backup location", "バックアップの保存先を選択" } },
            { "已取消", new[] { "Canceled", "キャンセルしました" } },
            { "备份已校验并保存到 ", new[] { "Backup verified and saved to ", "バックアップを検証し、次の場所に保存しました：" } },
            { "为恢复的存档选择一个新空目录", new[] { "Choose a new, empty folder for the restored data", "復元先として新しい空のフォルダーを選択" } },
            { "请选择空目录，现有文件将保留", new[] { "Choose an empty folder. Existing files will be kept.", "空のフォルダーを選択してください。既存のファイルは保持されます。" } },
            { "仅恢复可信备份，恢复后 AI 操作和托管默认关闭。\r\n", new[] { "Restore only trusted backups. AI actions and managed tracking are disabled by default after restoration.\r\n", "信頼できるバックアップのみ復元してください。復元後は AI 操作と端末によるタイマー管理が初期設定で無効になります。\r\n" } },
            { "保存并完全退出？下次启动将使用以下目录，原存档保留。\r\n", new[] { "Save and quit? The next launch will use the folder below. Your original data will be kept.\r\n", "保存して完全に終了しますか？次回起動時から次のフォルダーを使用します。元のデータは保持されます。\r\n" } },
            { "正在保存并退出…", new[] { "Saving and exiting…", "保存して終了しています…" } },
            { "正在保存计时记录", new[] { "Saving playtime…", "プレイ時間を保存中…" } },
            { "运行中 · 由终端托管", new[] { "Running · Managed by terminal", "稼働中 · 端末で管理" } },
            { "正在启动", new[] { "Starting…", "起動中" } },
            { "独立计时器仍在运行，退出后自动接管", new[] { "Waiting for the standalone tracker to exit before taking over", "単独タイマーの終了後に自動で切り替えます" } },
            { "独立计时器运行中", new[] { "Standalone tracker running", "単独タイマー稼働中" } },
            { "托管已关闭", new[] { "Managed tracking off", "管理停止中" } },
            { "等待启动", new[] { "Waiting to start", "起動待ち" } },
            { "计时进程已退出", new[] { "Tracker exited", "タイマーが終了しました" } },
            { "请先接管独立启动项", new[] { "Switch from standalone startup first.", "先に単独起動から切り替えてください。" } },
            { "等待日常存档初始化", new[] { "Waiting for daily data", "デイリーデータの初期化待ち" } },
            { "本机打卡接口未启动", new[] { "Local check-in service unavailable", "ローカルのデイリー記録サービスが起動していません" } },
            { "缺少计时服务文件", new[] { "Tracker files not found", "計測用ファイルが見つかりません" } },
            { "，请检查后重新开启", new[] { ". Check the tracker and enable it again.", "。タイマーを確認し、再度有効にしてください。" } },
            { "，稍后重试", new[] { ". Retrying shortly.", "。しばらくしてから再試行します。" } },
            { "计时器仍在保存，请稍后重试", new[] { "The tracker is still saving. Try again later.", "タイマーが保存中です。しばらくしてから再試行してください。" } },
            { "计时器没有确认保存，请检查数据目录", new[] { "Tracker save not confirmed. Check the data folder.", "タイマーの保存を確認できません。データフォルダーを確認してください。" } },
            { "指令格式无效", new[] { "Invalid command format", "コマンドの形式が無効です" } },
            { "开关值无效", new[] { "Invalid toggle value", "切り替え設定の値が無効です" } },
            { "操作结果无效", new[] { "Invalid operation result", "操作結果が無効です" } },
            { "指令回执无效", new[] { "Invalid command receipt", "コマンドの受領記録が無効です" } },
        };
}
