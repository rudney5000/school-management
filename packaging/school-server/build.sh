#!/usr/bin/env bash
# Builds the Windows package of a school's server (ADR-015 D3), from Linux:
#
#   bash packaging/school-server/build.sh
#
# Output: packaging/school-server/out/ecolinga-school-server-<version>-win-x64.zip
# holding node\ (a private node.exe), app\ (the compiled API, its migrations and
# production dependencies), pgsql\ (PostgreSQL's binaries), winsw\ (the service
# wrapper of the API) and the install scripts.
#
# Downloads are pinned and checked against their SHA-256, then kept in
# .cache/school-server/ (or $ECOLINGA_PACKAGING_CACHE) for the next build.
set -euo pipefail

NODE_VERSION=22.23.5
# From https://nodejs.org/dist/v22.23.5/SHASUMS256.txt
NODE_SHA256=4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3

POSTGRES_VERSION=17.12-1
# EDB publishes no checksum: recorded on first download, 2026-11-30.
POSTGRES_SHA256=a2cd8a774389347b70be7748ac4a37ef43cb6ee539c5fc3e85ae264b15e4a04c

# The .NET Framework 4.6.1 build: 650 kB, against 18 MB for the one bundling
# .NET. Windows 10 and 11 ship that framework.
WINSW_VERSION=2.12.0
WINSW_SHA256=b5066b7bbdfba1293e5d15cda3caaea88fbeab35bd5b38c41c913d492aadfc4f

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
CACHE="${ECOLINGA_PACKAGING_CACHE:-$ROOT/.cache/school-server}"
OUT_DIR="$HERE/out"
PACKAGE="$OUT_DIR/school-server-win-x64"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

step() { printf '\n==> %s\n' "$*"; }

# fetch <url> <file name> <sha256>: downloads once, always checks.
fetch() {
  local url="$1" name="$2" sha="$3" file="$CACHE/$2"
  mkdir -p "$CACHE"
  if [[ ! -f "$file" ]]; then
    echo "    downloading $name"
    curl -fSL --retry 3 -o "$file.part" "$url"
    mv "$file.part" "$file"
  fi
  if ! echo "$sha  $file" | sha256sum --check --status; then
    echo "✗ $name does not match its pinned SHA-256: removed from the cache" >&2
    rm -f "$file"
    exit 1
  fi
}

step "Downloads (pinned)"
fetch "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-win-x64.zip" \
  "node-v$NODE_VERSION-win-x64.zip" "$NODE_SHA256"
fetch "https://get.enterprisedb.com/postgresql/postgresql-$POSTGRES_VERSION-windows-x64-binaries.zip" \
  "postgresql-$POSTGRES_VERSION-windows-x64-binaries.zip" "$POSTGRES_SHA256"
fetch "https://github.com/winsw/winsw/releases/download/v$WINSW_VERSION/WinSW.NET461.exe" \
  "WinSW-$WINSW_VERSION.NET461.exe" "$WINSW_SHA256"

step "Building the API"
cd "$ROOT"
pnpm --filter @school-hub/pdf-templates build
pnpm --filter @school-hub/documents build
# From clean: a file left by an older build would ship too.
rm -rf backend/dist
pnpm --filter @school/backend build
APP_VERSION="$(node -p "require('./backend/package.json').version")"

step "Production dependencies"
# pnpm deploy records its own settings (production, hoisted) as the
# workspace's: the next pnpm command would then purge the developer's
# node_modules. The record is put back as it was.
STATE="$ROOT/node_modules/.pnpm-workspace-state-v1.json"
cp "$STATE" "$WORK/workspace-state.json"
trap 'cp "$WORK/workspace-state.json" "$STATE"; rm -rf "$WORK"' EXIT
# Hoisted: real folders, no symbolic links, which a zip for Windows would lose.
pnpm --filter @school/backend deploy --legacy --prod --ignore-scripts \
  --config.node-linker=hoisted "$WORK/deploy" >/dev/null
cp "$WORK/workspace-state.json" "$STATE"
# A native addon would be built for Linux and fail on Windows.
if native="$(find "$WORK/deploy/node_modules" -name '*.node' -print -quit)" && [[ -n "$native" ]]; then
  echo "✗ Native addon in the production dependencies: $native" >&2
  exit 1
fi

step "Assembling $PACKAGE"
rm -rf "$PACKAGE"
mkdir -p "$PACKAGE"/{node,app,winsw}

# The API: compiled code, migrations where index.ts and migrate.js look for
# them (next to the app, as in the Docker image), and its dependencies.
cp -r backend/dist "$PACKAGE/app/dist"
cp -r backend/src/db/migrations "$PACKAGE/app/migrations"
cp backend/package.json "$PACKAGE/app/package.json"
cp -r "$WORK/deploy/node_modules" "$PACKAGE/app/node_modules"
# Not needed to run: command links (symbolic), sources, maps and types.
rm -rf "$PACKAGE/app/node_modules/.bin" \
  "$PACKAGE/app/node_modules/@school-hub/pdf-templates/src" \
  "$PACKAGE/app/node_modules/@school-hub/pdf-templates/tsconfig.json"
find "$PACKAGE/app/node_modules" \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.cts' -o -name '*.d.mts' \) -type f -delete
if link="$(find "$PACKAGE" -type l -print -quit)" && [[ -n "$link" ]]; then
  echo "✗ Symbolic link left in the package: $link" >&2
  exit 1
fi

# Node: the runtime and its licence, without npm.
unzip -q -j "$CACHE/node-v$NODE_VERSION-win-x64.zip" \
  "node-v$NODE_VERSION-win-x64/node.exe" "node-v$NODE_VERSION-win-x64/LICENSE" -d "$PACKAGE/node"

# PostgreSQL: the server, its tools and their licences, without pgAdmin,
# StackBuilder, the documentation, the headers and the static libraries.
unzip -q "$CACHE/postgresql-$POSTGRES_VERSION-windows-x64-binaries.zip" \
  'pgsql/bin/*' 'pgsql/lib/*' 'pgsql/share/*' \
  'pgsql/server_license.txt' 'pgsql/commandlinetools_3rd_party_licenses.txt' -d "$PACKAGE"
rm -f "$PACKAGE"/pgsql/bin/wx*.dll "$PACKAGE/pgsql/bin/stackbuilder.exe"
find "$PACKAGE/pgsql/lib" \( -name '*.lib' -o -name '*.a' \) -type f -delete
# The server's messages stay in English: they only go to its log.
rm -rf "$PACKAGE/pgsql/share/locale"

# WinSW reads EcoLingaServer.xml next to EcoLingaServer.exe; the install
# script writes it, with this PC's paths.
cp "$CACHE/WinSW-$WINSW_VERSION.NET461.exe" "$PACKAGE/winsw/EcoLingaServer.exe"

# With a BOM and Windows line ends: Windows PowerShell 5.1 reads a script
# without BOM as Windows-1252, which would garble every accented message.
for file in install-server.ps1 uninstall-server.ps1 LISEZMOI.txt; do
  { printf '\xEF\xBB\xBF'; sed -e '1s/^\xEF\xBB\xBF//' -e 's/\r$//' -e 's/$/\r/' "$HERE/windows/$file"; } \
    >"$PACKAGE/$file"
done

COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)"
DIRTY="$(git -C "$ROOT" status --porcelain --untracked-files=no | head -1)"
cat >"$PACKAGE/manifest.json" <<EOF
{
  "version": "$APP_VERSION",
  "commit": "$COMMIT${DIRTY:+-dirty}",
  "builtAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "node": "$NODE_VERSION",
  "postgres": "$POSTGRES_VERSION",
  "winsw": "$WINSW_VERSION"
}
EOF

step "Zip"
ZIP="$OUT_DIR/ecolinga-school-server-$APP_VERSION-win-x64.zip"
rm -f "$ZIP"
(cd "$OUT_DIR" && zip -qr -9 "$ZIP" "$(basename "$PACKAGE")")
echo "    $(du -sh "$PACKAGE" | cut -f1) unpacked, $(du -h "$ZIP" | cut -f1) zipped"
echo "    $(sha256sum "$ZIP" | cut -d' ' -f1)  $(basename "$ZIP")"
echo "✓ $ZIP"
