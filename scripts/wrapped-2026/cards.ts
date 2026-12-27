// Screenshots each Instagram card (1080×1350) from out/cards.html to out/cards/NN-<topic>.png.
//   npm run wrapped:cards   (run `npm run wrapped` first)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

async function main() {
  const out = path.join(__dirname, "out");
  const src = path.join(out, "cards.html");
  if (!fs.existsSync(src)) throw new Error("[wrapped] out/cards.html missing: run `npm run wrapped` first");
  const dir = path.join(out, "cards");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1200, height: 1500 }, deviceScaleFactor: 1 });
  await page.goto("file://" + src, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  const cards = await page.locator("section.ig").all();
  for (const card of cards) {
    const id = (await card.getAttribute("id"))!.replace(/^card-/, "");
    await card.screenshot({ path: path.join(dir, `${id}.png`) });
    console.log(`[wrapped] ${id}.png`);
  }
  await browser.close();
  console.log(`[wrapped] ${cards.length} cards → scripts/wrapped-2026/out/cards/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
