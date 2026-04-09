#!/bin/bash
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Usage: $0 <academic-year>" >&2
  exit 1
fi

YEAR=$1
RUNNER="node --enable-source-maps build/index.js"

TMPDIR_KDB=$(mktemp -d)
trap 'rm -rf "$TMPDIR_KDB"' EXIT

COURSE_IDS="$TMPDIR_KDB/course-ids.txt"
SYLLABI_DIR="$TMPDIR_KDB/syllabi"

echo "==> Downloading KDB file..." >&2
excel_path=$($RUNNER dl-kdb)
excel_name=$(basename "$excel_path")

echo "==> Extracting course IDs from $excel_name..." >&2
$RUNNER kdb-to-course-ids --input "$excel_path" --output "$COURSE_IDS"

echo "==> Fetching syllabi for academic year $YEAR..." >&2
$RUNNER fetch-syllabi --input "$COURSE_IDS" --year "$YEAR" --output-dir "$SYLLABI_DIR"

echo "==> Parsing syllabi..." >&2
$RUNNER parse-syllabi --syllabi-dir "$SYLLABI_DIR" --output "${excel_name}.json"

echo "==> Done: $excel_name and ${excel_name}.json" >&2
