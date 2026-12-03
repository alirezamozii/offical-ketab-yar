#!/usr/bin/env bash
set -euo pipefail

echo "=== 1. Pulling latest code ==="
git pull --ff-only origin main

echo "=== 2. Building, migrating, and starting services ==="
# Runs the one-shot `migrate` service (prisma migrate deploy) before starting `app`
docker compose up -d --build

echo "=== 3. Cleaning dangling unused images only (keeps build layer cache) ==="
docker image prune -f

echo "🎉 All Done! Application updated."
