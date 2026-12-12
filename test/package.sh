#!/bin/sh
set -eu

root=$(pwd)
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
npm pack --pack-destination "$temp" --silent

for react in 18 19; do
  app="$temp/react-$react"
  mkdir "$app"
  cp "$root/test/consumer.tsx" "$app/"
  cd "$app"
  printf '%s\n' '{"private":true,"type":"module"}' > package.json
  npm install --no-audit --no-fund "$temp"/devalparikh-point-review-*.tgz \
    "react@$react" "react-dom@$react" "@types/react@$react" "@types/react-dom@$react" @types/node@24
  "$root/node_modules/.bin/tsc" --module nodenext --target es2022 --jsx react-jsx --strict consumer.tsx
  node consumer.js
  node --conditions=production --input-type=module -e '
    import assert from "node:assert/strict";
    import { PointReview } from "@devalparikh/point-review";
    assert.equal(PointReview({}), null);
  '
  echo "React $react consumer passed"
done
