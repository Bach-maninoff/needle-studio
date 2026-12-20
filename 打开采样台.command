#!/bin/zsh
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export PYTHONDONTWRITEBYTECODE=1
echo 'NEEDLE  /  本地采样台   窗口保持打开，退出请按 Control+C。'
exec .runtime/env/bin/python studio.py
