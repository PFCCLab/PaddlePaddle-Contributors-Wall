#!/bin/sh
# Netlify's build step (netlify.toml): publish the site GitHub Actions built.
#
# The workflow builds each push to main and force-pushes the result to the
# `site` branch, naming the commit it was built from ("... from 2f3aac5").
# A production deploy of main waits, up to 12 minutes, for `site` to carry
# the build of this very commit, so a merge goes live with its own changes
# rather than the build before it. Previews, and a build that never comes,
# publish whatever `site` holds.
set -e
want=$(printf '%s' "${COMMIT_REF:-}" | cut -c1-7)
deadline=$(( $(date +%s) + 720 ))
while :; do
  git fetch -q --depth 1 origin site
  have=$(git log -1 --format=%s FETCH_HEAD)
  if [ "${CONTEXT:-}" != "production" ] || [ -z "$want" ]; then break; fi
  case "$have" in *"$want"*) echo "site has the build of $want"; break ;; esac
  if [ "$(date +%s)" -ge "$deadline" ]; then echo "no build of $want after 12 minutes; publishing: $have"; break; fi
  echo "waiting for the build of $want (site has: $have)"
  sleep 20
done
rm -rf dist && mkdir -p dist
git archive FETCH_HEAD | tar -x -C dist
