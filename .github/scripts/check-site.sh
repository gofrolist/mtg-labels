#!/usr/bin/env bash
# Usage: check-site.sh <game>
#
# The last check before a built site goes live. Run it where `vercel pull` and
# `vercel build` ran. Fails unless the build is <game>'s and the Vercel project
# it is about to replace is that game's too, so that a wrong project id or
# setting can't put one game's site at the other's address.
set -euo pipefail

game="$1"
project="$(jq -r '.projectName // empty' .vercel/project.json)"
page=.vercel/output/static/index.html

fail() {
  echo "::error::$1"
  exit 1
}

case "$game" in
  mtg)
    address=https://mtg-labels.vercel.app/
    [ "$project" != poke-labels ] || fail "VERCEL_PROJECT_ID is the Pokémon site's"
    ;;
  pokemon)
    address=https://poke-labels.vercel.app/
    [ "$project" = poke-labels ] || fail "VERCEL_PROJECT_ID isn't the project poke-labels"
    ;;
  *) fail "Unknown game: $game" ;;
esac

grep -qF "<link rel=\"canonical\" href=\"$address\"" "$page" || fail "The build isn't the $game site"
echo "The $game site is ready to deploy"
