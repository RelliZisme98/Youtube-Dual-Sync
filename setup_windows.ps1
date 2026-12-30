$ErrorActionPreference = "Stop"
$baseDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$startBat = Join-Path $baseDir "start_server.bat"
$extDir = Join-Path $baseDir "extension"

Write-Host "=== CAI DAT YOUTUBE DUAL SYNC ===" -ForegroundColor Cyan

# 1. Kiem tra Python
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) {
    Write-Host "[!] Chua tim thay Python. Hay cai Python 3 (nho tick 'Add Python to PATH') roi chay lai." -ForegroundColor Yellow
} else {
    Write-Host "[OK] Da co Python: $($py.Source)" -ForegroundColor Green
}

# 2. Tao shortcut tren Desktop
$desktop = [Environment]::GetFolderPath("Desktop")
$ws = New-Object -ComObject WScript.Shell
if ($desktop) {
    $scDesk = $ws.CreateShortcut((Join-Path $desktop "YouTube Dual Sync.lnk"))
    $scDesk.TargetPath = $startBat
    $scDesk.WorkingDirectory = $baseDir
    $scDesk.Save()
    Write-Host "[OK] Da tao shortcut tren Desktop." -ForegroundColor Green
}

# 3. Them server vao Startup
$startup = [Environment]::GetFolderPath("Startup")
if ($startup) {
    $scStart = $ws.CreateShortcut((Join-Path $startup "YouTube Dual Sync.lnk"))
    $scStart.TargetPath = $startBat
    $scStart.WorkingDirectory = $baseDir
    $scStart.WindowStyle = 7
    $scStart.Save()
    Write-Host "[OK] Da them server vao Windows Startup." -ForegroundColor Green
}

# 4. Tuy chon mo 2 Chrome Profile khi bat may
$chromeExe = "C:\Program Files\Google\Chrome\Application\chrome.exe"
if (-not (Test-Path $chromeExe)) {
    $chromeExe = "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"
}
$localStatePath = Join-Path $env:LOCALAPPDATA "Google\Chrome\User Data\Local State"

if ((Test-Path $chromeExe) -and (Test-Path $localStatePath)) {
    $ans = Read-Host "`nBan co muon tu dong mo 2 Chrome Profile khi bat may khong? (y/n)"
    if ($ans -match "^[yY]") {
        $json = Get-Content $localStatePath -Raw | ConvertFrom-Json
        $profiles = @()
        $idx = 1
        foreach ($prop in $json.profile.info_cache.PSObject.Properties) {
            $profiles += [PSCustomObject]@{
                Index = $idx
                Dir = $prop.Name
                Name = $prop.Value.name
                Email = $prop.Value.user_name
            }
            $idx++
        }
        Write-Host "`nDanh sach Chrome Profile tren may nay:" -ForegroundColor Cyan
        $profiles | Format-Table Index, Dir, Name, Email -AutoSize | Out-String | Write-Host

        $pickA = [int](Read-Host "Nhap so Index cho Tai khoan A")
        $pickB = [int](Read-Host "Nhap so Index cho Tai khoan B")
        $profA = $profiles | Where-Object { $_.Index -eq $pickA }
        $profB = $profiles | Where-Object { $_.Index -eq $pickB }

        if ($profA -and $profB -and $startup) {
            $scA = $ws.CreateShortcut((Join-Path $startup "Chrome Sync - A.lnk"))
            $scA.TargetPath = $chromeExe
            $scA.Arguments = "--profile-directory=`"$($profA.Dir)`""
            $scA.Save()

            $scB = $ws.CreateShortcut((Join-Path $startup "Chrome Sync - B.lnk"))
            $scB.TargetPath = $chromeExe
            $scB.Arguments = "--profile-directory=`"$($profB.Dir)`""
            $scB.WindowStyle = 7
            $scB.Save()
            Write-Host "[OK] Da them 2 Chrome Profile vao Windows Startup." -ForegroundColor Green
        } else {
            Write-Host "[!] So Index khong hop le, bo qua buoc tu mo Chrome." -ForegroundColor Yellow
        }
    }
}

Write-Host "`n=== BUOC CUOI TREN CHROME ===" -ForegroundColor Cyan
Write-Host "1. Mo chrome://extensions/ tren ca 2 Chrome Profile."
Write-Host "2. Bat 'Che do danh cho nha phat trien' (Developer mode)."
Write-Host "3. Bam 'Tai tien ich da giai nen' (Load unpacked) -> chon thu muc:"
Write-Host "   $extDir" -ForegroundColor White
Write-Host "4. Chon Tai khoan A o Profile 1 va Tai khoan B o Profile 2."
Write-Host "5. Chay thu shortcut 'YouTube Dual Sync' tren Desktop."
