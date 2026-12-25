import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Embeds build/icon.ico into the Windows .exe when signAndEditExecutable is
 * disabled (e.g. local Windows builds without Developer Mode symlinks).
 */
export default async function afterPack(context) {
  if (context.electronPlatformName !== "win32") return;

  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.resolve(context.packager.projectDir, "build", "icon.ico");
  if (!fs.existsSync(exePath) || !fs.existsSync(iconPath)) return;

  const cacheDir = path.join(
    process.env.LOCALAPPDATA || "",
    "electron-builder",
    "Cache",
    "winCodeSign"
  );
  let rcedit = null;
  if (fs.existsSync(cacheDir)) {
    for (const entry of fs.readdirSync(cacheDir)) {
      const candidate = path.join(cacheDir, entry, "rcedit-x64.exe");
      if (fs.existsSync(candidate)) {
        rcedit = candidate;
        break;
      }
    }
  }

  if (!rcedit) {
    console.warn("[afterPack] rcedit-x64.exe not found in electron-builder cache; skipping icon embed");
    return;
  }

  execFileSync(rcedit, [exePath, "--set-icon", iconPath], { stdio: "inherit" });
  console.log(`[afterPack] Embedded ${iconPath} into ${exePath}`);
}
