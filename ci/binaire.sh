#!/usr/bin/env bash
# Télécharge une archive d'outil, vérifie son empreinte SHA-256 figée, puis extrait un exécutable.
# Usage : ci/binaire.sh <url> <sha256> <membre-de-l-archive> <dossier-de-destination>
set -euo pipefail

url="$1"
empreinte="$2"
membre="$3"
destination="$4"

archive="$(mktemp "${RUNNER_TEMP:-/tmp}/archive.XXXXXX")"
trap 'rm -f "$archive"' EXIT

curl --fail --silent --show-error --location --retry 3 --output "$archive" "$url"
echo "$empreinte  $archive" | sha256sum --check --strict --quiet -
mkdir -p "$destination"
tar --extract --gzip --file "$archive" --directory "$destination" "$membre"
