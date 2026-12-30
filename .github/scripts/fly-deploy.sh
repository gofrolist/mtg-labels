#!/usr/bin/env bash
# Usage: fly-deploy.sh <image> <health-url> [fly-config]
#
# Deploys <image> with the app's Fly config (default fly.toml in this folder).
#
# The app runs on one machine with the rolling strategy, so a release that fails
# its health checks would stay live. Check the public health URL after the
# deploy; if the deploy or that check fails, redeploy the image that was live
# before and still fail.
set -euo pipefail

image="$1"
health_url="$2"
config="${3:-fly.toml}"

prev="$(flyctl releases --config "$config" --json |
  jq -r '[.[]? | select(.Status == "complete")][0].ImageRef // empty')"
echo "Live image before this deploy: ${prev:-none}"

deploy() {
  # --ha=false: an app's first deploy would otherwise make two machines.
  flyctl deploy --config "$config" --ha=false --image "$1"
}

healthy() {
  # The machine may be suspended; the first request wakes it.
  for _ in $(seq 1 12); do
    curl -fsS --max-time 10 -o /dev/null "$health_url" && return 0
    sleep "${HEALTH_RETRY_SECONDS:-5}"
  done
  return 1
}

if deploy "$image" && healthy; then
  echo "Deployed $image and $health_url is healthy"
  exit 0
fi

echo "::error::Deploy of $image failed or $health_url stayed unhealthy"
if [ -n "$prev" ] && [ "$prev" != "$image" ]; then
  echo "Rolling back to $prev"
  deploy "$prev"
  healthy || echo "::error::Still unhealthy after rolling back to $prev"
else
  echo "::error::No earlier image to roll back to"
fi
exit 1
