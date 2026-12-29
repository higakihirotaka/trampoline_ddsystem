@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo 本番のデータを手元に書き出します（読み取りだけ。本番は変わりません）
echo 書き出し先: backups フォルダ
echo.
node tools/backup_firestore.mjs %*
echo.
pause
