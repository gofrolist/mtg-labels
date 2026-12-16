#!/usr/bin/env bash
# Usage: release-check.sh <component> <ci-run-event>
#
# Decides whether a green CI run on main should deploy <component>, and writes
# deploy=true|false to $GITHUB_OUTPUT. Run it in a checkout of the commit CI
# tested, with its parent fetched (fetch-depth: 2).
#
# - A CI run started by hand (workflow_dispatch) on main always deploys: that is
#   the way to redeploy or to ship a fix without cutting a release.
# - A push deploys only when it is the merge of a release PR that bumped this
#   component's version in .release-please-manifest.json. Every other commit to
#   main waits for the next release.
set -euo pipefail

component="$1"
event="$2"
manifest=.release-please-manifest.json

version_at() {
  git show "$1:$manifest" 2>/dev/null | jq -r --arg c "$component" '.[$c] // empty' || true
}

deploy=false
if [ "$event" = "workflow_dispatch" ]; then
  echo "CI was started by hand: deploying $component."
  deploy=true
else
  old="$(version_at HEAD^)"
  new="$(version_at HEAD)"
  if [ -n "$new" ] && [ "$old" != "$new" ]; then
    echo "Release commit: $component ${old:-none} -> $new. Deploying."
    deploy=true
  else
    echo "Not a $component release (version ${new:-unset}). Skipping the deploy."
  fi
fi

echo "deploy=$deploy" >> "${GITHUB_OUTPUT:-/dev/stdout}"
