# Medicao diaria do MoneyMap, sem abrir a app.
#
# O grafico dos investimentos so tem valor da conta nos dias em que a API
# correu, e a API so corre enquanto o lancador esta aberto. Este script e para a
# tarefa agendada (ver register-daily-sync.ps1): liga a base e a API, espera
# que a sincronizacao com a Trading 212 acabe, e deixa tudo como encontrou.
#
# Nao arranca o frontend nem abre janela nenhuma. O que aconteceu fica em
# logs\daily-sync.log.

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$LogDir = Join-Path $RepoRoot "logs"
$LogFile = Join-Path $LogDir "daily-sync.log"
$LockFile = Join-Path $LogDir "launcher.lock"
$DockerDesktopExe = "C:\Program Files\Docker\Docker\Docker Desktop.exe"

# As etapas da sincronizacao, pela ordem em que correm. A medicao do dia e
# escrita na "summary"; espera-se pelas outras para nao desligar a API a meio.
$Stages = @("positions", "summary", "orders", "dividends", "transactions", "bridge")

function Write-Log {
    param([string]$Text)
    $line = "{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $Text
    Add-Content -Path $LogFile -Value $line -Encoding utf8
}

# Os executaveis nativos escrevem na stderr mesmo quando correm bem, e no
# PowerShell 5.1 isso com ErrorActionPreference=Stop vira erro terminante. Tudo
# o que chama o docker passa por aqui, e quem decide e o codigo de saida.
function Invoke-Native {
    param([scriptblock]$Command)
    $old = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $out = & $Command 2>$null
        return [pscustomobject]@{ Ok = ($LASTEXITCODE -eq 0); Output = $out }
    }
    finally {
        $ErrorActionPreference = $old
    }
}

# A mesma pergunta que o lancador faz a si proprio: a fechadura so conta se o
# PID ainda for um PowerShell vivo.
function Test-LauncherRunning {
    if (-not (Test-Path $LockFile)) { return $false }
    $other = (Get-Content $LockFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not ($other -and $other -match "^\d+$")) { return $false }
    $proc = Get-Process -Id ([int]$other) -ErrorAction SilentlyContinue
    return [bool]($proc -and $proc.ProcessName -like "powershell*")
}

function Test-DockerEngine {
    return (Invoke-Native { docker info }).Ok
}

function Get-RunningServices {
    $res = Invoke-Native { docker compose --project-directory $RepoRoot ps --status running --services }
    if (-not $res.Ok -or -not $res.Output) { return @() }
    return @($res.Output | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}

# Uma linha por etapa: se ja correu desde $Since e o erro que deixou. O SQL vai
# por stdin porque o PowerShell 5.1 come as aspas duplas de um argumento, e sem
# elas o Postgres procura a tabela em minusculas.
function Get-SyncState {
    param([string]$Since)
    $sql = "select kind, (""lastRunAt"" >= '$Since'::timestamp), coalesce(""lastError"", '') from ""SyncState"";"
    $res = Invoke-Native { $sql | docker exec -i db psql -U moneymap_user -d moneymap -At }
    $state = @{}
    if (-not $res.Ok) { return $state }
    foreach ($line in @($res.Output)) {
        $parts = "$line".Split("|", 3)
        if ($parts.Count -lt 2) { continue }
        $state[$parts[0]] = [pscustomobject]@{
            Done  = ($parts[1] -eq "t")
            Error = if ($parts.Count -gt 2) { $parts[2] } else { "" }
        }
    }
    return $state
}

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir | Out-Null
}
# O registo nao cresce para sempre: ficam as ultimas corridas.
if (Test-Path $LogFile) {
    $tail = @(Get-Content $LogFile -Tail 400)
    Set-Content -Path $LogFile -Value $tail -Encoding utf8
}

$startedEngine = $false
$startedServices = @()
$skipped = $false

try {
    Write-Log "--- inicio"

    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw "o docker nao esta no PATH"
    }

    # Com o lancador aberto a API ja esta ligada e sincroniza sozinha, ao
    # arrancar e de seis em seis horas. Mexer-lhe aqui era reiniciar a API por
    # baixo de quem esta a usar a app.
    if (Test-LauncherRunning) {
        Write-Log "o lancador esta aberto -- a app sincroniza sozinha, nada a fazer"
        $skipped = $true
        return
    }

    if (-not (Test-DockerEngine)) {
        if (-not (Test-Path $DockerDesktopExe)) {
            throw "o Docker Desktop nao esta em '$DockerDesktopExe'"
        }
        Write-Log "a arrancar o Docker Desktop"
        Start-Process -FilePath $DockerDesktopExe | Out-Null
        $startedEngine = $true

        $up = $false
        for ($i = 0; $i -lt 60; $i++) {
            Start-Sleep -Seconds 3
            if (Test-DockerEngine) { $up = $true; break }
        }
        if (-not $up) { throw "o motor do Docker nao subiu em tres minutos" }
    }

    $before = Get-RunningServices
    # Em UTC, que e como o Prisma grava o lastRunAt. Tirado antes de ligar a
    # API, para a sincronizacao do arranque ficar sempre depois dele.
    $since = (Get-Date).ToUniversalTime().ToString("yyyy-MM-dd HH:mm:ss")

    if (-not (Invoke-Native { docker compose --project-directory $RepoRoot up -d }).Ok) {
        throw "o docker compose up falhou"
    }
    $startedServices = @(@("db", "api") | Where-Object { $before -notcontains $_ })

    # A API so sincroniza ao arrancar. Se ja estava ligada (ficou de um
    # lancador fechado no X, por exemplo), o up -d nao lhe faz nada e e preciso
    # reinicia-la para a sincronizacao correr.
    if ($before -contains "api") {
        Write-Log "a API ja estava ligada -- reiniciada para sincronizar"
        if (-not (Invoke-Native { docker compose --project-directory $RepoRoot restart api }).Ok) {
            throw "o reinicio da API falhou"
        }
    }

    # Ate dez minutos: a primeira corrida depois de muito tempo parada pode ter
    # paginas de historico para ir buscar, e a T212 limita os pedidos por minuto.
    $state = @{}
    $allDone = $false
    for ($i = 0; $i -lt 120; $i++) {
        Start-Sleep -Seconds 5
        $state = Get-SyncState -Since $since
        $missing = @($Stages | Where-Object { -not ($state[$_] -and $state[$_].Done) })
        if ($missing.Count -eq 0) { $allDone = $true; break }
    }

    $summary = $state["summary"]
    if ($summary -and $summary.Done -and -not $summary.Error) {
        Write-Log "medicao de hoje gravada"
    }
    elseif ($summary -and $summary.Done) {
        Write-Log "FALHOU a medicao: $($summary.Error)"
    }
    else {
        Write-Log "FALHOU: a sincronizacao nao chegou a medicao em dez minutos (ver 'docker compose logs api')"
    }

    foreach ($kind in $Stages) {
        if ($kind -eq "summary") { continue }
        $s = $state[$kind]
        if ($s -and $s.Done -and $s.Error) { Write-Log "etapa $kind com erro: $($s.Error)" }
    }
    if (-not $allDone -and $summary -and $summary.Done) {
        Write-Log "as outras etapas nao acabaram em dez minutos"
    }
}
catch {
    Write-Log "FALHOU: $($_.Exception.Message)"
}
finally {
    # Deixa-se tudo como estava. Volta-se a perguntar pelo lancador: se o
    # utilizador abriu a app entretanto, o stack agora e dele e desliga-lo aqui
    # deixava-lhe a pagina aberta com todos os pedidos a falhar.
    try {
        if ($skipped) {
            # Nao se ligou nada, nao ha nada para desligar.
        }
        elseif (Test-LauncherRunning) {
            Write-Log "o lancador abriu entretanto -- o stack fica ligado"
        }
        else {
            if ($startedServices.Count -gt 0) {
                Invoke-Native { docker compose --project-directory $RepoRoot stop $startedServices } | Out-Null
                Write-Log "desligado: $($startedServices -join ', ')"
            }
            if ($startedEngine) {
                Invoke-Native { docker desktop stop } | Out-Null
                Write-Log "Docker Desktop desligado"
            }
        }
    }
    catch {
        Write-Log "a limpeza teve um problema: $($_.Exception.Message)"
    }
    Write-Log "--- fim"
}
