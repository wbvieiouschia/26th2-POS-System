@echo off
REM Launch Chrome/Edge in kiosk-printing mode so window.print() prints silently
REM without showing the destination dialog. Adjust the URL/port as needed.
set URL=http://localhost:3000
start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing "%URL%"
REM If Chrome is not installed, try Edge:
REM start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --kiosk-printing "%URL%"