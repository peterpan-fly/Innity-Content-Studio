#!/usr/bin/env bash
# Creates the local owner role and database. Run once, as a Postgres superuser.
# For example: PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres scripts/create-local-db.sh
set -euo pipefail
name="${1:-ics}"
psql -v ON_ERROR_STOP=1 -d postgres <<SQL
SELECT 'CREATE ROLE ics_owner LOGIN CREATEROLE PASSWORD ''ics_owner''' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ics_owner') \gexec
SELECT 'CREATE DATABASE $name OWNER ics_owner' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '$name') \gexec
SQL
