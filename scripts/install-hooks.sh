#!/bin/sh
# Installs a pre-commit hook that blocks the commit when scripts/verify.sh fails.
root="$(git rev-parse --show-toplevel)"
hook="$root/.git/hooks/pre-commit"
printf '#!/bin/sh\nexec "%s/scripts/verify.sh"\n' "$root" > "$hook"
chmod +x "$hook" "$root/scripts/verify.sh"
echo "pre-commit hook installed: $hook"
