// Screenshots each Instagram card from out/cards.html (posts, 1080×1350) to out/cards/NN-<topic>.png
// and from out/stories.html (stories, 1080×1920) to out/stories/NN-<topic>[-<insight>].png.
//   npm run wrapped:cards   (run `npm run wrapped` first)
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

async function main() {
  const out = path.join(__dirname, "out");
  const browser = await chromium.launch();
  for (const [file, folder, height] of [["cards.html", "cards", 1350], ["stories.html", "stories", 1920]] as const) {
    const src = path.join(out, file);
    if (!fs.existsSync(src)) throw new Error(`[wrapped] out/${file} missing: run \`npm run wrapped\` first`);
    const dir = path.join(out, folder);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });

    const page = await browser.newPage({ viewport: { width: 1200, height: height + 150 }, deviceScaleFactor: 1 });
    await page.goto("file://" + src, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const cards = await page.locator("section.ig").all();
    for (const card of cards) {
      const id = (await card.getAttribute("id"))!.replace(/^card-/, "");
      await card.screenshot({ path: path.join(dir, `${id}.png`) });
      console.log(`[wrapped] ${folder}/${id}.png`);
    }
    await page.close();
    console.log(`[wrapped] ${cards.length} ${folder} → scripts/wrapped-2026/out/${folder}/`);
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
