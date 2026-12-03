#!/usr/bin/env bash
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

# Everything runs inside main(), which bash reads in full before starting.
# This script updates itself via `git merge`; without the function, bash would
# keep executing the old copy it had partly read and skip any new steps.
main() {
    echo "========================================"
    echo " Galaxy Map Updater"
    echo "========================================"

    if ! git diff --quiet || ! git diff --cached --quiet; then
        echo "ERROR: Tracked files have uncommitted changes."
        echo "Commit or otherwise safely preserve them before deploying."
        git status --short
        exit 1
    fi

    echo "Fetching latest code..."
    git fetch --prune origin main

    echo "Updating local branch..."
    git merge --ff-only origin/main

    echo "Preparing uploads folder..."
    # Editor uploads are stored here; the container runs as the "node" user (uid 1000).
    mkdir -p uploads
    chown 1000:1000 uploads

    echo "Rebuilding Docker image..."
    docker compose build

    echo "Restarting application..."
    docker compose up -d

    echo "Removing old images and stale build cache..."
    docker image prune -f
    docker builder prune -f --filter until=72h

    echo
    echo "Current container status:"
    docker compose ps

    echo
    echo "Update complete."
}

main "$@"
exit
