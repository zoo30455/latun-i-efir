@echo off
title Obnovlenie sborki Latun i Efir
cd /d "%~dp0"

rem Ищем Java 21: PATH, обычные папки установки (JDK и JRE), Java лаунчера.
set "JAVA="
where java >nul 2>nul && set "JAVA=java"
if not defined JAVA for /d %%D in ("%ProgramFiles%\Eclipse Adoptium\*" "%ProgramFiles%\Java\*" "%ProgramFiles%\Microsoft\jdk-21*" "%ProgramFiles%\Zulu\*" "%APPDATA%\.minecraft\runtime\*" "%APPDATA%\.tlauncher\*") do if exist "%%~D\bin\java.exe" set "JAVA=%%~D\bin\java.exe"
if not defined JAVA for /r "%APPDATA%\.minecraft\runtime" %%F in (java.exe) do if exist "%%F" set "JAVA=%%F"
if not defined JAVA (
  echo Не найдена Java 21. Установите Temurin 21: https://adoptium.net/temurin/releases/?version=21
  pause
  exit /b 1
)

if not exist mods (
  echo Файл лежит не в папке игры: рядом нет папки mods.
  echo Положите этот файл и packwiz-installer-bootstrap.jar туда, где лежит папка mods.
  pause
  exit /b 1
)

echo Проверяю обновления сборки...
echo Java: %JAVA%
"%JAVA%" -jar packwiz-installer-bootstrap.jar -s client https://raw.githubusercontent.com/zoo30455/latun-i-efir/main/pack.toml
if errorlevel 1 (
  echo.
  echo Обновление не удалось. Сфотографируйте это окно и пришлите.
  pause
  exit /b 1
)
echo.
echo Готово! Можно запускать игру.
pause
