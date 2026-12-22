@echo off
setlocal DisableDelayedExpansion
set "R=%~dp0"
if exist "%~dp0reproduce.py" set "R=%~dp0..\..\"
set "B=%BLENDER_EXE%"
if not defined B if exist "%R%blender\blender.exe" set "B=%R%blender\blender.exe"
if not defined B if exist "%ProgramFiles%\Blender Foundation\Blender 5.3\blender.exe" set "B=%ProgramFiles%\Blender Foundation\Blender 5.3\blender.exe"
if not defined B if exist "%ProgramFiles%\Blender Foundation\Blender 5.2\blender.exe" set "B=%ProgramFiles%\Blender Foundation\Blender 5.2\blender.exe"
if not defined B for %%G in (blender.exe) do set "B=%%~$PATH:G"
if not defined B (
 echo Blender 5.2.5 or 5.3.1 is required. Set BLENDER_EXE to the full path of blender.exe.
 exit /b 2
)
if not exist "%R%tools\film9\reproduce.py" (
 echo Check the repository layout and tools directory.
 exit /b 3
)
"%B%" --background --factory-startup --disable-autoexec --python-exit-code 5 --python "%R%tools\film9\reproduce.py" -- %*
exit /b %errorlevel%
