#!/bin/zsh
cd "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export PYTHONDONTWRITEBYTECODE=1
echo 'NEEDLE  /  Keep this window open. Press Control+C to quit.'
exec .runtime/env/bin/python studio.py
