import { readdirSync } from "node:fs";
import { join } from "node:path";

if (process.env.ELECTROBUN_OS === "macos") {
  const dir = process.env.ELECTROBUN_BUILD_DIR!;
  const app = readdirSync(dir).find((name) => name.endsWith(".app"));
  if (!app) throw new Error("Missing Horse app bundle");
  const library = join(dir, app, "Contents/Frameworks/HorseWindows.dylib");
  await Bun.$`xcrun clang -fobjc-arc -dynamiclib -framework AppKit -framework AVKit -framework AVFoundation -framework CoreMedia src/desktop/windows.m src/desktop/video.m -o ${library}`;
}
