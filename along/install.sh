#!/bin/sh
# Fresh install. Keep existing layouts and mods intact.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
export HERDR_APP_HOME="${HERDR_APP_HOME:-${HOME:?HOME is not set}/.config/herdr-app}"
cd "$here"

for src in layouts/along.json layouts/along.svg mods/along-*; do
  dest="$HERDR_APP_HOME/$src"
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    echo "$dest already exists. To update just the icons, run sh along/program-icons/install.sh from the repo root." >&2
    exit 1
  fi
done

sh program-icons/install.sh
mkdir -p "$HERDR_APP_HOME/layouts" "$HERDR_APP_HOME/mods"
cp layouts/along.json layouts/along.svg "$HERDR_APP_HOME/layouts/"
cp -R mods/along-* "$HERDR_APP_HOME/mods/"
echo "Installed Along in $HERDR_APP_HOME. Restart Herdr and select the along layout."
