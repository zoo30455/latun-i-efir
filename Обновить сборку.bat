@echo off
chcp 65001 >nul
title Обновление сборки «Латунь и Эфир»
cd /d "%~dp0"

rem Ищем Java 21: сначала в PATH, потом в обычных местах установки.
set "JAVA="
where java >nul 2>nul && set "JAVA=java"
if not defined JAVA for /d %%D in ("%ProgramFiles%\Eclipse Adoptium\jdk-21*" "%ProgramFiles%\Java\jdk-21*" "%ProgramFiles%\Microsoft\jdk-21*" "%ProgramFiles%\Zulu\zulu-21*") do if exist "%%~D\bin\java.exe" set "JAVA=%%~D\bin\java.exe"
if not defined JAVA (
  echo Не найдена Java 21. Установите Temurin 21: https://adoptium.net/temurin/releases/?version=21
  pause
  exit /b 1
)

if not exist mods (
  echo Похоже, файл лежит не в папке игры: рядом нет папки mods.
  echo Положите «Обновить сборку.bat» и packwiz-installer-bootstrap.jar туда, где лежит папка mods.
  pause
  exit /b 1
)

echo Проверяю обновления сборки...
"%JAVA%" -jar packwiz-installer-bootstrap.jar -s client https://raw.githubusercontent.com/zoo30455/latun-i-efir/main/pack.toml
if errorlevel 1 (
  echo.
  echo Обновление не удалось. Проверьте интернет и запустите ещё раз.
  pause
  exit /b 1
)
echo.
echo Готово! Можно запускать игру.
timeout /t 5 >nul
