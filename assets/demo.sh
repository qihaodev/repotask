#!/usr/bin/env bash

set -euo pipefail

repo_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
demo_dir=$(mktemp -d "${TMPDIR:-/tmp}/repotask-demo.XXXXXX")
trap 'rm -rf "$demo_dir"' EXIT

mkdir -p \
  "$demo_dir/packages/web" \
  "$demo_dir/packages/api" \
  "$demo_dir/packages/shared"

cat > "$demo_dir/pnpm-workspace.yaml" <<'EOF'
packages:
  - packages/*
EOF

cat > "$demo_dir/package.json" <<'EOF'
{
  "name": "repotask-demo-workspace",
  "private": true,
  "type": "module"
}
EOF

cat > "$demo_dir/repotask.config.ts" <<'EOF'
const randomDelay = (label: string) => ({
  executable: "node",
  args: [
    "-e",
    `const delay = 900 + Math.floor(Math.random() * 2200); setTimeout(() => console.log('${label} passed in ' + delay + 'ms'), delay)`,
  ],
});

export default {
  tasks: {
    "demo:typecheck": () => randomDelay("typecheck"),
    "demo:lint": () => randomDelay("lint"),
    "demo:test": () => randomDelay("tests"),
  },
};
EOF

cli_path="$repo_root/dist/cli.js"

for package in web api shared; do
  package_name="@demo/$package"
  cat > "$demo_dir/packages/$package/package.json" <<EOF
{
  "name": "$package_name",
  "scripts": {
    "check": "node $cli_path exec demo:typecheck,demo:lint,demo:test"
  }
}
EOF
  mkdir -p "$demo_dir/packages/$package/node_modules"
done

printf 'This is a demo monorepo: the root task runs first, then each package runs its checks in sequence.\n\n'
(
  cd "$demo_dir"
  node "$repo_root/dist/cli.js" exec --name=root-check -- node -e "const delay = 900 + Math.floor(Math.random() * 2200); setTimeout(() => console.log('root project checks passed in ' + delay + 'ms'), delay)"
  node "$repo_root/dist/cli.js" workspace check
)
