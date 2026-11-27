import type { ElectrobunConfig } from "electrobun";

export default {
  app: {
    name: "Horse",
    identifier: "dev.horse.app",
    version: process.env.HORSE_VERSION || "0.0.0",
  },
  build: {
    bun: { entrypoint: "src/bun/main.ts" },
    copy: {
      "dist/index.html": "views/mainview/index.html",
      "dist/assets": "views/mainview/assets",
    },
    mac: {
      codesign: Boolean(process.env.ELECTROBUN_DEVELOPER_ID),
      bundleCEF: true,
      defaultRenderer: "cef",
    },
    linux: { bundleCEF: true, defaultRenderer: "cef" },
    win: { bundleCEF: true, defaultRenderer: "cef" },
  },
  runtime: { exitOnLastWindowClosed: true },
} satisfies ElectrobunConfig;
