#!/bin/sh
# Fresh install, or update an existing Along in place.
# Without --update, existing layouts and mods are left untouched.
# With --update, back up existing Along files, then replace the layout, mods and icons.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
export HERDR_APP_HOME="${HERDR_APP_HOME:-${HOME:?HOME is not set}/.config/herdr-app}"
cd "$here"

update=0
for arg in "$@"; do
  case "$arg" in
    --update) update=1 ;;
    -h|--help)
      echo "Usage: sh install.sh [--update]"
      echo "  --update  back up and replace an existing Along layout and mods"
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg" >&2
      echo "Usage: sh install.sh [--update]" >&2
      exit 2
      ;;
  esac
done

existing=0
for src in layouts/along.json layouts/along.svg mods/along-*; do
  dest="$HERDR_APP_HOME/$src"
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    existing=1
    if [ "$update" -eq 0 ]; then
      echo "$dest already exists. To update Along, run sh along/install.sh --update from the repo root." >&2
      exit 1
    fi
  fi
done

backup=""
if [ "$existing" -eq 1 ]; then
  stamp=$(date +%Y%m%d-%H%M%S)
  backup="$HERDR_APP_HOME/along-backup-$stamp"
  n=1
  while [ -e "$backup" ]; do
    backup="$HERDR_APP_HOME/along-backup-$stamp-$n"
    n=$((n + 1))
  done
  for src in layouts/along.json layouts/along.svg mods/along-*; do
    dest="$HERDR_APP_HOME/$src"
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      mkdir -p "$backup/$(dirname "$src")"
      cp -R "$dest" "$backup/$src"
    fi
  done
  echo "Backed up existing Along files to $backup"
fi

sh program-icons/install.sh
mkdir -p "$HERDR_APP_HOME/layouts" "$HERDR_APP_HOME/mods"
if [ "$update" -eq 1 ]; then
  # Remove shipped mod copies (already backed up above) so stale files do not linger.
  for src in mods/along-*; do
    dest="$HERDR_APP_HOME/$src"
    if [ -e "$dest" ] || [ -L "$dest" ]; then
      rm -rf "$dest"
    fi
  done
fi
cp layouts/along.json layouts/along.svg "$HERDR_APP_HOME/layouts/"
for dir in mods/along-*; do
  cp -R "$dir" "$HERDR_APP_HOME/mods/"
done
if [ "$update" -eq 1 ] && [ -n "$backup" ]; then
  echo "Updated Along in $HERDR_APP_HOME (backup: $backup). Restart Herdr or reload the along layout."
else
  echo "Installed Along in $HERDR_APP_HOME. Restart Herdr and select the along layout."
fi
