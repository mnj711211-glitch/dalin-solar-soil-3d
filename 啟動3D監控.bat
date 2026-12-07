@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在啟動大林薯光案場 3D 土壤補水監控系統...
start "" "http://127.0.0.1:3456"
node server.js
pause
