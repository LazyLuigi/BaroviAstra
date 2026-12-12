@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "ERRORLEVEL="
set "CD="
set "rc=1"
pushd "%~dp0" || goto :badfolder
if not exist "tools\cinema.mjs" goto :incomplete

rem Prefer a compatible local installation on PATH.
for %%N in (node.exe) do set "NODE_BIN=%%~$PATH:N"
if not defined NODE_BIN goto :portable
call :checkversion
if "%errorlevel%"=="0" goto :record

:portable
rem SHA-256 from https://nodejs.org/en/blog/release/v24.24.0
set "ARCH=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "ARCH=%PROCESSOR_ARCHITEW6432%"
set "DIST="
if /i "%ARCH%"=="AMD64" set "DIST=node-v24.24.0-win-x64"
if /i "%ARCH%"=="AMD64" set "SHA256=97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
if /i "%ARCH%"=="ARM64" set "DIST=node-v24.24.0-win-arm64"
if /i "%ARCH%"=="ARM64" set "SHA256=e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"
if not defined DIST goto :manual
set "NODE_BIN=%CD%\.runtime\%DIST%\node.exe"
if exist "%NODE_BIN%" goto :localnode

echo Node.js 22.18 or later is required.
echo Portable Node 24.24.0 LTS from nodejs.org, with SHA-256 verification.
echo Files stay in .runtime. No system-wide installation is needed.
"%SystemRoot%\System32\choice.exe" /C YON /N /M "Download and use this version? [Y/N] "
if errorlevel 3 goto :manual
if not errorlevel 1 goto :manual
echo Preparing Node.js...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command ^
  "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue';" ^
  "$base=Join-Path $PWD.Path '.runtime'; $dst=Join-Path $base $env:DIST;" ^
  "$tmp=Join-Path $base ([guid]::NewGuid().ToString('N')); [void][IO.Directory]::CreateDirectory($tmp);" ^
  "try { $zip=Join-Path $tmp 'node.zip';" ^
  "  $url='https://nodejs.org/dist/v24.24.0/'+$env:DIST+'.zip';" ^
  "  Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $zip -TimeoutSec 300;" ^
  "  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $env:SHA256) {throw 'SHA-256 mismatch. Archive rejected.'};" ^
  "  Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
  "  [IO.Compression.ZipFile]::ExtractToDirectory($zip,$tmp);" ^
  "  [IO.Directory]::Move((Join-Path $tmp $env:DIST),$dst);" ^
  "} finally {Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue}"
if not "%errorlevel%"=="0" goto :manual

:localnode
if not exist "%NODE_BIN%" goto :manual
call :checkversion
if not "%errorlevel%"=="0" goto :manual
set "PATH=%CD%\.runtime\%DIST%;%PATH%"

:record
"%NODE_BIN%" "tools\cinema.mjs" %*
set "rc=%errorlevel%"
goto :finish

:checkversion
"%NODE_BIN%" -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)" >nul 2>nul
exit /b %errorlevel%

:manual
echo Install Node.js 24 LTS from https://nodejs.org/en/download
echo Then open a new terminal or double-click RECORD.cmd.
goto :finish

:incomplete
echo Missing tools\cinema.mjs. Extract the entire ZIP before running this file.
:finish
popd
goto :end
:badfolder
echo Cannot open folder. Extract the ZIP to a local folder and try again.
:end
if not defined BAROVIA_NO_PAUSE if "%~1"=="" pause
exit /b %rc%
