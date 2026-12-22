# Regista a tarefa agendada que mede a carteira todos os dias, sem ser preciso
# abrir a app. Corre-se uma vez; mexer no daily-sync.ps1 nao obriga a regerar.
#
#   powershell -ExecutionPolicy Bypass -File scripts\register-daily-sync.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\register-daily-sync.ps1 -At 10:00
#   powershell -ExecutionPolicy Bypass -File scripts\register-daily-sync.ps1 -Remove

param(
    # Uma hora a que o PC esta ligado de certeza vale mais do que a hora ideal:
    # as 22:30, depois do fecho de Nova Iorque, os precos eram os do dia, mas
    # bastava o PC estar desligado para o dia ficar sem medicao.
    [string]$At = "09:30",
    [switch]$Remove
)

$ErrorActionPreference = "Stop"

$TaskName = "MoneyMap daily sync"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$script = Join-Path $RepoRoot "scripts\daily-sync.ps1"

if ($Remove) {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
        Write-Host "Task removed: $TaskName"
    } else {
        Write-Host "There was no task named '$TaskName'."
    }
    return
}

if (-not (Test-Path $script)) {
    throw "daily-sync.ps1 was not found next to this script. Run this from inside the repository."
}

# conhost --headless: sem isto cada corrida abria uma janela de consola a
# piscar no ecra. O -WindowStyle Hidden sozinho so a esconde depois de abrir.
$action = New-ScheduledTaskAction `
    -Execute "conhost.exe" `
    -Argument "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`"" `
    -WorkingDirectory $RepoRoot

# So dias uteis: ao fim de semana os mercados estao fechados e a medicao
# repetia a de sexta. Se o PC estiver desligado a hora marcada, o
# StartWhenAvailable la em baixo corre a tarefa assim que ele for ligado.
$weekdays = New-ScheduledTaskTrigger -Weekly `
    -DaysOfWeek Monday, Tuesday, Wednesday, Thursday, Friday `
    -At $At

$settings = New-ScheduledTaskSettingsSet `
    -StartWhenAvailable `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

# So com a sessao iniciada: o Docker Desktop corre na sessao do utilizador, e
# assim a tarefa nao precisa de guardar palavra-passe nem de direitos de admin.
$principal = New-ScheduledTaskPrincipal `
    -UserId "$env:USERDOMAIN\$env:USERNAME" `
    -LogonType Interactive `
    -RunLevel Limited

Register-ScheduledTask `
    -TaskName $TaskName `
    -Description "Measures the Trading 212 portfolio once a day so the MoneyMap chart has no gaps." `
    -Action $action `
    -Trigger $weekdays `
    -Settings $settings `
    -Principal $principal `
    -Force | Out-Null

Write-Host "Task registered: $TaskName"
Write-Host "Runs Monday to Friday at $At, or as soon as the PC is on if it was off then."
Write-Host "What each run did: logs\daily-sync.log"
