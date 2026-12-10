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
      "src/view/fonts/inter-OFL.txt": "views/mainview/inter-OFL.txt",
    },
    mac: {
      codesign: Boolean(process.env.ELECTROBUN_DEVELOPER_ID),
      bundleCEF: true,
      defaultRenderer: "cef",
      entitlements: {
        "com.apple.security.device.camera": "Preview your camera before joining a meeting.",
        "com.apple.security.device.microphone": "Check your microphone before joining a meeting.",
      },
      // Rendered from assets/icon.svg with rsvg-convert.
      icons: "assets/icon.iconset",
    },
    linux: {
      bundleCEF: true,
      defaultRenderer: "cef",
      icon: "assets/icon.iconset/icon_512x512@2x.png",
    },
    win: {
      bundleCEF: true,
      defaultRenderer: "cef",
      icon: "assets/icon.iconset/icon_512x512@2x.png",
    },
  },
  runtime: { exitOnLastWindowClosed: true },
} satisfies ElectrobunConfig;
