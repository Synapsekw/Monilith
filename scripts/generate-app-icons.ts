import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

// pnpm exec tsx scripts/generate-app-icons.ts
// Use the desktop tile as the master. Apple and maskable icons need a full
// bleed background because the OS applies its own mask.
const tile = readFileSync("src/app/icon.svg", "utf8");
const fullBleed = tile.replace(/ rx="[0-9]+"/, "");

const targets = [
  { file: "public/icon-192.png", size: 192, svg: tile },
  { file: "public/icon-512.png", size: 512, svg: tile },
  { file: "public/icon-maskable-512.png", size: 512, svg: fullBleed },
  { file: "src/app/apple-icon.png", size: 180, svg: fullBleed },
];

async function main() {
  const browser = await chromium.launch({
    channel: process.env.PLAYWRIGHT_CHANNEL,
  });
  try {
    const page = await browser.newPage();
    for (const { file, size, svg } of targets) {
      await page.setContent(
        `<!doctype html><style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
      );
      await page
        .locator("svg")
        .screenshot({ path: file, omitBackground: true });
      console.log("wrote", file);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
