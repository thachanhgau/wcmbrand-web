#!/bin/sh
# Build clean bundles and deploy to wcmbrand.app
#   /cotmoc6000/                 internal invitation (index.html)
#   /cm6000dt/                   partner invitation: same index.html, its JS shows the RSVP buttons on this path
#   /cm6000dt/xacnhanthamdu/     partner RSVP form (xacnhanthamdu.html) -> worker /cm6000dt/api/rsvp
#
#   ./deploy.sh         build + ensure DB table + deploy
#   ./deploy.sh build   build + local DB table (for `npx wrangler dev` local testing)
set -e
cd "$(dirname "$0")"

# $1 = --local | --remote. CREATE TABLE IF NOT EXISTS is safe to repeat; SQLite has no
# "ADD COLUMN IF NOT EXISTS", so on a repeat run the ALTER's "duplicate column" error is expected.
db_schema() {
  npx -y wrangler@4 d1 execute wcmbrand "$1" --file worker/schema.sql
  out=$(npx -y wrangler@4 d1 execute wcmbrand "$1" --command \
    "ALTER TABLE rsvp_cotmoc6000 ADD COLUMN update_count INTEGER NOT NULL DEFAULT 0" 2>&1) ||
    echo "$out" | grep -q 'duplicate column' || { echo "$out"; exit 1; }
}
rm -rf dist
mkdir -p dist/cotmoc6000/assets dist/cm6000dt/assets dist/cm6000dt/xacnhanthamdu
# Minified copies only (sources stay readable): ~15% smaller over the wire after brotli
minify() {
  npx -y html-minifier-terser@7 --collapse-whitespace --conservative-collapse --remove-comments \
    --minify-css '{"level":1}' --minify-js true --decode-entities -o "$2" "$1"
}
minify index.html dist/cotmoc6000/index.html
# Partner copy: own canonical URL, and addresses guests as "Quý Đối Tác" instead of "Anh/Chị"
sed -e 's#"https://wcmbrand.app/cotmoc6000/"#"https://wcmbrand.app/cm6000dt/"#' -e 's#Anh/Chị#Quý Đối Tác#g' dist/cotmoc6000/index.html > dist/cm6000dt/index.html
minify xacnhanthamdu.html dist/cm6000dt/xacnhanthamdu/index.html
# Only ship the assets the pages reference (identical files are uploaded once by Cloudflare)
for f in $(grep -ohE 'assets/[A-Za-z0-9._-]+' index.html xacnhanthamdu.html | sort -u); do
  cp "$f" dist/cotmoc6000/assets/
  cp "$f" dist/cm6000dt/assets/
done
cp _headers dist/
find dist -type f | sort
[ "$1" = build ] && { db_schema --local; exit 0; }
db_schema --remote
npx -y wrangler@4 deploy
