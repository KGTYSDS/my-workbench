@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title 项目工作台 · React + Vite

where node >nul 2>nul
if errorlevel 1 (
  echo [错误] 未找到 Node.js，请先安装 Node.js 18 或更高版本。
  pause
  exit /b 1
)

if not exist "node_modules\vite\bin\vite.js" (
  echo [1/3] 首次运行，正在安装前端依赖...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto :fail
)

echo [2/3] 正在构建 React 前端...
call npm run build
if errorlevel 1 goto :fail

echo [3/3] 正在启动本地静态预览...
echo.
echo   访问地址：http://127.0.0.1:8765
echo   数据默认自动保存在浏览器 localStorage。
echo   关闭此窗口即停止本地静态服务，再次双击即可重启。
echo.
call npm run preview -- --open
if errorlevel 1 goto :fail
exit /b 0

:fail
echo.
echo [错误] 启动失败，请查看上方错误信息。
pause
exit /b 1