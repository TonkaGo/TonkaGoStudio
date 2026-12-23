// Run against the local light-mode demo after building Studio.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const base = "http://127.0.0.1:8081";
const { TONKAGO_USER: username, TONKAGO_PASSWORD: password } = process.env;
assert(username && password, "Set TONKAGO_USER and TONKAGO_PASSWORD for the local demo.");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage({ colorScheme: "light", hasTouch: true });
  page.setDefaultTimeout(6000);
  const login = await page.request.post(base + "/admin/api/v1/auth/login", {
    data: { username, password }, maxRedirects: 0,
  });
  assert(login.ok(), "Local demo login failed");
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  if (process.argv.includes("--dist")) {
    await page.route(base + "/admin/assets/*", route => {
      const name = new URL(route.request().url()).pathname.split("/").pop();
      return route.fulfill({ path: dist + "assets/" + name });
    });
  }

  for (const path of ["/admin/documents/9", "/admin/objects/2"]) {
    if (process.argv.includes("--dist")) {
      await page.route(base + path, route => route.fulfill({ path: dist + "index.html" }));
    }
    await page.goto(base + path);
    const status = page.locator(".studio-action-info > .footer-status:visible");
    const trigger = status.locator(":scope > button");
    const panel = status.getByRole("region");
    await trigger.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert(await status.evaluate(node =>
      node.previousElementSibling?.classList.contains("document-more-menu") &&
      node.nextElementSibling?.matches("strong[title]")), path + " status order");
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 920 });
      if (width === 390) await trigger.tap();
      else await trigger.press("Enter");
      await panel.waitFor();
      const rect = await panel.boundingBox();
      const button = await trigger.boundingBox();
      assert(rect && button && rect.x >= 0 && rect.x + rect.width <= width &&
        rect.y >= 0 && rect.y + rect.height <= button.y, path + " clipped panel at " + width);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
    }
    console.log(path, "footer passed");
  }
} finally {
  await browser.close();
}
