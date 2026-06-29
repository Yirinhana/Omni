@echo off
chcp 65001 >nul
echo ========================================
echo   Omni-Factory 网文自动化编写系统
echo ========================================
echo.

:: 检查亚莉莉是否运行
curl -s http://127.0.0.1:38789/api/status >nul 2>&1
if %errorlevel% neq 0 (
    echo [警告] 亚莉莉 (OpenClaw) 未运行！
    echo 请先启动 D:\openclaw 的 OpenClaw 服务
    echo.
    pause
    exit /b 1
)

echo [OK] 亚莉莉连接正常
echo.

:: 启动 Omni-Factory
cd /d E:\Omni-Factory-UI\src-tauri\target\debug
start "" "omni-factory.exe"

echo [OK] Omni-Factory 已启动
echo.
