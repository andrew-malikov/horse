import type { ElectrobunConfig } from "electrobun";

export default {
  scripts: { postBuild: "scripts/build-windows.ts" },
  app: {
    name: "Horse",
    identifier: "dev.horse.app",
    version: process.env.HORSE_VERSION || "0.0.0",
  },
  build: {
    bun: { entrypoint: "src/desktop/main.ts", external: ["playwright-core"] },
    copy: {
      "node_modules/playwright-core": "node_modules/playwright-core",
      "dist/index.html": "views/mainview/index.html",
      "dist/assets": "views/mainview/assets",
      "node_modules/lib-jitsi-meet/LICENSE": "views/mainview/lib-jitsi-meet.LICENSE",
      "node_modules/lib-jitsi-meet/dist/umd/lib-jitsi-meet.min.js.LICENSE.txt":
        "views/mainview/assets/lib-jitsi-meet.min.js.LICENSE.txt",
      "src/view/fonts/inter-OFL.txt": "views/mainview/inter-OFL.txt",
    },
    mac: {
      ...(process.env.HORSE_LOCAL_INSTALL && { bundleMode: "expanded", createDmg: false }),
      codesign: Boolean(process.env.ELECTROBUN_DEVELOPER_ID),
      bundleCEF: true,
      defaultRenderer: "cef",
      entitlements: {
        "com.apple.security.device.camera": true,
        "com.apple.security.device.audio-input": true,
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
