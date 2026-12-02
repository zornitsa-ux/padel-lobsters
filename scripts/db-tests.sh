#!/usr/bin/env bash
# Runs every database test in supabase/tests against the local stack: each .sql
# through psql after _helpers.sql, each .sh as it is; files starting with _
# aren't tests. Every test rolls back its own transaction, so the data is left
# as it was. Exits non-zero if any test fails.
#
#   npm run db:test
set -uo pipefail

tests_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../supabase/tests" && pwd)"
db_container=supabase_db_padel-lobsters
failed=()

for test in "$tests_dir"/*.sql "$tests_dir"/*.sh; do
  name="$(basename "$test")"
  [[ "$name" == _* ]] && continue
  if [[ "$test" == *.sql ]]; then
    # Shared helpers first, in the same session (supabase/tests/_helpers.sql).
    output="$(cat "$tests_dir/_helpers.sql" "$test" | docker exec -i "$db_container" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q 2>&1)"
  else
    output="$(bash "$test" 2>&1)"
  fi
  if [[ $? -eq 0 ]]; then
    echo "ok    $name"
  else
    echo "FAIL  $name"
    echo "$output" | sed 's/^/      /'
    failed+=("$name")
  fi
done

if (( ${#failed[@]} )); then
  echo "${#failed[@]} database test(s) failed: ${failed[*]}" >&2
  exit 1
fi
