@echo off
setlocal
title Repair Cursor Question Minimap

set "REPAIR_SCRIPT=%~dp0repair.ps1"

if not exist "%REPAIR_SCRIPT%" goto missing_script

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%REPAIR_SCRIPT%"
set "EXIT_CODE=%ERRORLEVEL%"
goto repair_result

:missing_script
echo Cannot find repair.ps1. Make sure the Cursor Plugin folder was not moved.
set "EXIT_CODE=1"

:repair_result

echo.
if "%EXIT_CODE%"=="0" (
    echo One-click repair completed successfully.
) else (
    echo Repair failed. Review the error shown above.
)

if not "%CQMN_NO_PAUSE%"=="1" pause
exit /b %EXIT_CODE%
