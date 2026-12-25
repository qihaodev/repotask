import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    cli: "cli/index.ts",
  },
  format: "esm",
  platform: "node",
  target: "node26",
  fixedExtension: false,
  minify: true,
  dts: {
    entry: ["src/index.ts"],
    generator: "oxc",
  },
  outputOptions: {
    chunkFileNames: "chunk-[hash].js",
  },
});
