#!/usr/bin/env bash
# Installs one ansible-core per version the reference pages show, each in its
# own virtualenv under ~/.ansible101-versions/<version>, with the Python
# libraries and collections the examples use. Nothing outside that folder
# changes. The verify scripts run each version from here:
#
#   bash scripts/ansible-versions.sh        (on Windows: inside WSL)
#   npm run verify:all
#
# To add a version, add it to VERSIONS and to seo/versions.js.
set -euo pipefail

ROOT="$HOME/.ansible101-versions"
VERSIONS="2.17.14 2.18.20 2.19.15 2.20.12 2.21.7 2.22.1"

# The controller Python each version supports.
python_for() {
  case "$1" in
    2.17.*) echo 3.12 ;;
    *) echo 3.13 ;;
  esac
}

mkdir -p "$ROOT"
if ! command -v uv >/dev/null 2>&1 && [ ! -x "$HOME/.local/bin/uv" ]; then
  python3 -m pip install --user --quiet uv
fi
UV="$(command -v uv || echo "$HOME/.local/bin/uv")"
export UV_PYTHON_INSTALL_DIR="$ROOT/python"

for v in $VERSIONS; do
  minor="${v%.*}"
  dir="$ROOT/$minor"
  if [ -x "$dir/bin/ansible-playbook" ] && "$dir/bin/ansible" --version 2>/dev/null | head -1 | grep -q "core $v\]"; then
    echo "ansible-core $v: already installed"
  else
    echo "ansible-core $v: installing with Python $(python_for "$v")"
    rm -rf "$dir"
    "$UV" venv --quiet --python "$(python_for "$v")" "$dir"
    "$UV" pip install --quiet --python "$dir/bin/python" "ansible-core==$v" jmespath netaddr
  fi
  # Collections the examples and scripts use: community.general (ini_file,
  # json_query), ansible.utils (ipaddr) and ansible.posix (the json output
  # the verify scripts read). 2.17 keeps the versions its results were
  # first recorded with; newer cores get the newest galaxy resolves.
  if [ "$minor" = "2.17" ]; then
    want="community.general:==9.5.2 ansible.utils:==4.1.0 ansible.posix:==1.6.2"
  elif [ "$minor" = "2.18" ]; then
    # community.general 13 and later need ansible-core 2.19.
    want="community.general:>=12.0.0,<13.0.0 ansible.utils ansible.posix"
  else
    want="community.general ansible.utils ansible.posix"
  fi
  PYTHONWARNINGS=ignore ANSIBLE_COLLECTIONS_PATH="$dir/collections" "$dir/bin/ansible-galaxy" collection install -p "$dir/collections" $want 2>&1 | grep -E 'installed successfully|ERROR' || true
done
