# ガチャ情報の更新 · `set_pool_info`

[简体中文](pool-CN.md) · [English](pool-EN.md) · [日本語](pool-JP.md)

「AIによる操作を許可」をオンにし、端末を起動したままにします。ユーザーまたは自動タスクが許可した範囲で更新します。`user denied permission` と表示されたら実行を止め、アシスタント側のコマンド実行権限を確認してください。

プロジェクトのルートで `list` を実行し、ゲーム名と `id`、現在の登録内容を確認します。インストール済みのスキルでは、`$helper` にそのスキル内のスクリプトのパスを指定します。

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action list
```

| PowerShell 引数 | JSON / `list` フィールド | 内容 |
|---|---|---|
| `-CurrentUp` | `currentUp` | 今回のピックアップキャラ |
| `-PoolDate` | `poolEndDate` | 今回の終了日 |
| `-NextStart` | `nextStart` | 次回の開始日 |
| `-NextEnd` | `nextEnd` | 次回の終了日 |
| `-NextUp` | `nextUp` | 次回のピックアップキャラ |

例の ID は `list` で取得したゲーム ID に置き換えてください。最初の例では全項目を更新し、次の例では次回の終了日だけを変更します。

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -CurrentUp 'キャラA' -PoolDate '2027-01-23' -NextStart '2027-01-24' -NextEnd '2027-02-14' -NextUp 'キャラB'

powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -NextEnd '2027-02-14'
```

少なくとも 1 項目を指定します。省略した項目は元の値を保持します。明示的に消去する場合だけ空文字列を渡します。キャラ名は複数の場合も含めて各欄 1 行、80 文字以内です。

日付は `YYYY-MM-DD` で指定し、画面には月日のみを表示します。次回の終了日は開始日以降にしてください。片方だけ変更する場合も保存済みのもう一方と照合します。未発表の日付は推測せず省略します。

自動タスクからは認証済みの `POST /api/assistant/command` を利用できます。`gameId` を置き換え、新しい操作ごとに一意の `requestId` を指定します。

```json
{
  "requestId": "banner-example-001",
  "action": "set_pool_info",
  "gameId": "<game-id>",
  "nextEnd": "2027-02-14"
}
```

`ok` と `saved` が両方とも `true` であることを確認し、`game` の値を照合します。結果が不明な場合は `list` で確認します。再試行には同じ ID と引数を使います。従来の `set_pool_date` でも今回の終了日だけを更新できます。
