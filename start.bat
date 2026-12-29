@echo off
setlocal EnableExtensions
chcp 65001 >nul
title 山河食帖 · 本地预览

rem 山河食帖一键启动器：调用同目录的 serve.ps1（默认端口 8328，可用 PORT 环境变量或 -Port 参数覆盖）
set "APP_DIR=%~dp0"
if not exist "%APP_DIR%serve.ps1" (
    echo [错误] 找不到 serve.ps1，请确认 start.bat 与 serve.ps1 在同一个文件夹里。
    pause
    exit /b 1
)

set "PS_EXE=powershell.exe"
where powershell.exe >nul 2>nul
if errorlevel 1 (
    where pwsh.exe >nul 2>nul
    if errorlevel 1 (
        echo [错误] 没有找到 PowerShell（powershell.exe / pwsh.exe），无法启动本地服务。
        echo        请确认系统是 Windows 10/11，或改用任意静态服务器托管本目录。
        pause
        exit /b 1
    )
    set "PS_EXE=pwsh.exe"
)

pushd "%APP_DIR%" >nul
"%PS_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%APP_DIR%serve.ps1" %*
set "EXIT_CODE=%ERRORLEVEL%"
popd >nul

if not "%EXIT_CODE%"=="0" (
    echo.
    echo [提示] 本地服务已退出（退出码 %EXIT_CODE%）。如果上面有错误信息，请按提示处理后重试。
    pause
)
endlocal & exit /b %EXIT_CODE%
