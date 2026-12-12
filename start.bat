@echo off
chcp 65001 >nul
cd /d "%~dp0"
title BlunderFind

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First run: installing dependencies. This can take a few minutes...
  call npm install
  if errorlevel 1 (
    echo Failed to install the dependencies.
    pause
    exit /b 1
  )
)

if not exist "node_modules\electron\dist\electron.exe" (
  echo Downloading Electron...
  node "node_modules\electron\install.js"
  if errorlevel 1 (
    echo Failed to download Electron.
    pause
    exit /b 1
  )
)

node build.mjs
if errorlevel 1 (
  echo Failed to build the program.
  pause
  exit /b 1
)

start "" "node_modules\electron\dist\electron.exe" .
