@echo off
title WICER PDF - Servidor Local
cd /d "%~dp0"
echo ===================================================
echo   Iniciando WICER PDF en modo Local Zero-Cloud...
echo ===================================================
start "" "http://localhost:4173"
call npx vite preview --port 4173
pause
