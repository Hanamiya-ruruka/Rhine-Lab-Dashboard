# 卡池更新 · `set_pool_info`

[简体中文](pool-CN.md) · [English](pool-EN.md) · [日本語](pool-JP.md)

在终端设置中开启「允许 AI 操作」，保持终端运行。仅执行用户或自动任务已授权的更新。若助手提示 `user denied permission`，停止并检查助手的命令授权。

在项目根目录执行 `list`，根据游戏名核对返回的 `id` 和现有卡池记录。使用已安装的技能时，将 `$helper` 改为该技能目录下的脚本路径。

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action list
```

| PowerShell 参数 | JSON / `list` 字段 | 含义 |
|---|---|---|
| `-CurrentUp` | `currentUp` | 当期 UP 角色 |
| `-PoolDate` | `poolEndDate` | 当期截止日 |
| `-NextStart` | `nextStart` | 下期开始日 |
| `-NextEnd` | `nextEnd` | 下期截止日 |
| `-NextUp` | `nextUp` | 下期 UP 角色 |

用查询返回的游戏 ID 替换示例 ID。以下两条写入命令分别演示完整更新和只补结束日期。

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -CurrentUp '角色甲' -PoolDate '2027-01-23' -NextStart '2027-01-24' -NextEnd '2027-02-14' -NextUp '角色乙'

powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -NextEnd '2027-02-14'
```

每次至少传一项。省略字段会保留旧值。仅在明确要求清除时传空字符串。角色为单行文本，最多 80 字符，可用顿号分隔多人。

日期传 `YYYY-MM-DD`，界面只显示月日。下期截止日不能早于开始日，单独修改一端时也会校验另一端的存档值。未官宣的日期不要猜测。

自动任务可向已授权的 `POST /api/assistant/command` 提交下方示例，实际调用时替换 `gameId`，每个新操作使用唯一 `requestId`。

```json
{
  "requestId": "banner-example-001",
  "action": "set_pool_info",
  "gameId": "<game-id>",
  "nextEnd": "2027-02-14"
}
```

确认 `ok` 和 `saved` 都为 `true`，再核对 `game`。结果不明时先用 `list` 复查。重试同一操作时保持编号和参数不变。旧命令 `set_pool_date` 仍可单独更新当期截止日。
