// Run against the local light-mode demo after building Studio.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright-core");
const port = Number(process.env.TONKAGO_TEST_PORT || 8081);
assert(Number.isInteger(port) && port >= 1024 && port <= 65535);
const base = "http://127.0.0.1:" + port;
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
      if (path.includes("/documents/") && width === 1440) {
        const frame = page.frames().find(frame => frame.url().includes("/preview"));
        assert(frame, "Missing document editor");
        // Only add temporary markup in the browser. No editor events or saves.
        await frame.evaluate(() => {
          const sample = document.createElement("div");
          sample.innerHTML = '<a href="#missing-test-anchor">Broken anchor</a><div class="tonkago-brick" data-brick-id="tmp" data-brick="qa"><span data-tonkago-editable="qa-field" data-tonkago-type="input"></span></div>';
          document.body.append(sample);
        });
        await panel.getByRole("button", { name: "Check links and content" }).click();
        await panel.getByText("Broken anchor", {exact:true}).waitFor();
        assert(await panel.getByText("qa / qa-field", {exact:true}).count());
        assert(await trigger.evaluate(el => el.classList.contains("is-incomplete")));
      }
      const rect = await panel.boundingBox();
      const button = await trigger.boundingBox();
      assert(rect && button && rect.x >= 0 && rect.x + rect.width <= width &&
        rect.y >= 0 && rect.y + rect.height <= button.y, path + " clipped panel at " + width);
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
    }
    console.log(path, "footer passed");
  }
  await page.goto(base + "/admin/documents/9");
  await page.getByText("Dependencies", { exact: true }).first().evaluate(el => el.click());
  const picker = page.locator(".dependencies-per-page");
  await picker.waitFor();
  for (const size of [10, 50, 100, 20]) {
    await picker.locator("button").first().click();
    await page.locator(".studio-select-option-label").filter({ hasText: new RegExp("^" + size + "$") }).first().click();
    assert((await picker.innerText()).includes(String(size)));
    assert(await picker.evaluate(group => {
      const mid = el => el.getBoundingClientRect().top + el.offsetHeight / 2;
      return Math.abs(mid(group.querySelector("button")) - mid(group.lastElementChild)) < 1;
    }), "Misaligned page size caption");
  }
  console.log("Dependency page sizes and alignment passed");
} finally {
  await browser.close();
}
