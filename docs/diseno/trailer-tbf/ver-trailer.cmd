@echo off
rem Abre el trailer de TBF: levanta su servidor local (no usa internet) y lo muestra.
rem   ver-trailer.cmd         el recorrido completo
rem   ver-trailer.cmd corto   el corte de 90 segundos
rem En el navegador: F pantalla completa, ESPACIO pausa, flechas cambian de toma, I capitulos.
cd /d "%~dp0"
start "Trailer TBF (no cerrar)" /min node servir.mjs
timeout /t 2 /nobreak >nul
if /i "%1"=="corto" (start "" "http://127.0.0.1:5192/?corto=1") else (start "" "http://127.0.0.1:5192/")
