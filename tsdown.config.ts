import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    cli: "cli/index.ts",
    luacheck: "presets/luacheck-worker.ts",
  },
  format: "esm",
  fixedExtension: false,
  platform: "node",
  target: "node24",
  dts: { entry: ["src/index.ts"], generator: "oxc" },
  clean: true,
  sourcemap: false,
});
