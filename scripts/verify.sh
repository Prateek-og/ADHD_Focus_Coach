#!/bin/sh
# Runs every check that must pass before a commit. Exits non-zero on the
# first failure. Used by the git pre-commit hook (scripts/install-hooks.sh).
set -e
root="$(cd "$(dirname "$0")/.." && pwd)"

echo "== backend tests"
cd "$root/backend"
PYTHONIOENCODING=utf-8 ./.venv/Scripts/python.exe -m pytest tests -q -p no:warnings

echo "== frontend tests"
cd "$root/frontend"
npm test --silent

echo "== language check"
npm run --silent check:i18n

echo "== lint"
npx eslint src scripts --max-warnings 0

echo "== all checks passed"
