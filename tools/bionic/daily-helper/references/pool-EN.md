# Banner updates · `set_pool_info`

[简体中文](pool-CN.md) · [English](pool-EN.md) · [日本語](pool-JP.md)

Enable **Allow AI control** and keep the terminal running. Only make changes authorized by the user or scheduled task. If the assistant reports `user denied permission`, stop and check its command permissions.

Run `list` from the project root. Match the game name to its `id` and check the existing banner data. For an installed skill, point `$helper` to its own script.

```powershell
$helper = ".\tools\bionic\daily-helper\scripts\daily-helper.ps1"
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action list
```

| PowerShell Parameter | JSON / `list` Field | Meaning |
|---|---|---|
| `-CurrentUp` | `currentUp` | Current featured characters |
| `-PoolDate` | `poolEndDate` | Current banner end |
| `-NextStart` | `nextStart` | Next banner start |
| `-NextEnd` | `nextEnd` | Next banner end |
| `-NextUp` | `nextUp` | Next featured characters |

Replace the sample ID with the ID from `list`. The first example updates all five fields. The second updates only the next end date.

```powershell
powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -CurrentUp 'Character A' -PoolDate '2027-01-23' -NextStart '2027-01-24' -NextEnd '2027-02-14' -NextUp 'Character B'

powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $helper -Action set_pool_info -GameId '<game-id>' -NextEnd '2027-02-14'
```

Supply at least one field. Omitted fields retain their values. Send an empty string only to clear a field explicitly. Use a single line of up to 80 characters for each character list.

Send dates as `YYYY-MM-DD`. The profile displays month and day only. The next end date must be on or after the start date, including when one date comes from the saved record. Leave unconfirmed dates out.

Scheduled tasks can use the authenticated `POST /api/assistant/command` endpoint. Replace `gameId` and use a unique `requestId` for each new operation.

```json
{
  "requestId": "banner-example-001",
  "action": "set_pool_info",
  "gameId": "<game-id>",
  "nextEnd": "2027-02-14"
}
```

Check that both `ok` and `saved` are `true`, then verify `game`. If the result is uncertain, check `list` first. Reuse the same ID and arguments for a retry. Existing `set_pool_date` calls still update only the current end date.
