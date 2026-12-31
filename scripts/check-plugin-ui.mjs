// Run after the production build with Playwright and Chromium available.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(3000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("http://localhost/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: `
      <link rel="stylesheet" href="/plugin-ui.css">
      <body class="plugin-page">
        <form><input required><button type="submit" data-studio-submit>Save</button></form>
        <form><label>Kind <select id="kind" required data-studio-select><option value="">Choose</option><option value="a">Kind A</option></select></label></form>
        <input type="search" data-studio-search="Clear" aria-label="Search">
        <select name="site" data-studio-filter="Site"><option value="">All</option></select>
        <select id="language" data-studio-language="Language" data-search="Find" data-empty="None"></select>
        <div data-studio-list></div>
        <table data-studio-grid><thead><tr><th>Name</th><th data-actions>Action</th></tr></thead>
          <tbody><tr><td colspan="2">Loading</td></tr></tbody></table>
        <script type="module" src="/plugin-ui/controls-v1.js"></script>` });
    if (!["/plugin-ui.css", "/plugin-ui/controls-v1.js", "/plugin-ui/material-symbols-outlined.woff2"].includes(path)) return route.abort();
    return route.fulfill({ path: "dist" + path });
  });
  await page.goto("http://localhost/");
  await page.evaluate(() => {
    window.submits = 0;
    document.querySelector("form").onsubmit = event => { event.preventDefault(); window.submits++; };
    document.querySelector("[data-studio-search]").oninput = event => { window.query = event.target.value; };
  });
  await page.evaluate(() => {
    const select = document.querySelector("[name=site]");
    select.onchange = () => { window.selected = select.value; };
    select.add(new Option("Site B", "b"));
  });
  await page.getByRole("button", { name: "Site" }).click();
  await page.locator(".studio-select-option").getByText("Site B").click();
  assert.equal(await page.evaluate(() => window.selected), "b");
  await page.evaluate(() => { document.querySelector("[name=site]").disabled = true; });
  await page.locator(".studio-select-trigger:disabled").waitFor();
  await page.evaluate(() => {
    const select = document.querySelector("#language");
    select.onchange = () => { window.language = select.value; };
    select.append(new Option("Deutsch", "de"), new Option("English", "en"));
  });
  const picker = page.locator(".language-picker-root");
  await picker.locator(".language-picker-button-name").getByText("Deutsch").waitFor();
  await picker.getByRole("combobox").click();
  await picker.locator(".language-picker-option").getByText("English").click();
  assert.equal(await page.evaluate(() => window.language), "en");
  await picker.locator(".language-picker-button-name").getByText("English").waitFor();
  assert.equal(await picker.locator(".language-picker-popover").count(), 0);
  await picker.getByRole("combobox").click();
  await picker.locator(".language-picker-popover").waitFor();
  await page.keyboard.press("Escape");
  const kind = page.locator("label .studio-select-trigger");
  assert.equal(await kind.getAttribute("aria-label"), "Kind");
  assert.equal(await page.evaluate(() => document.querySelector("#kind").form.checkValidity()), false);
  await page.locator("label [role=alert]").waitFor();
  assert(await kind.evaluate(element => element === document.activeElement));
  await page.evaluate(() => { document.querySelector("#kind").value = "a"; });
  await kind.getByText("Kind A").waitFor();
  assert.equal(await page.locator("label [role=alert]").count(), 0);
  await page.evaluate(() => { document.querySelector("#kind").form.reset(); });
  await kind.getByText("Choose").waitFor();
  await page.evaluate(() => {
    const row = document.createElement("div");
    row.id = "added";
    row.innerHTML = '<label>Later <select data-studio-select><option>One</option></select></label>';
    document.body.append(row);
  });
  await page.locator("#added .studio-select-trigger").getByText("One").waitFor();
  assert.equal(await page.locator("#added .studio-select-trigger").count(), 1);
  const save = page.locator(".studio-button");
  await save.click();
  assert.equal(await page.evaluate(() => window.submits), 0);
  await page.locator("form input").fill("test");
  await save.click();
  assert.equal(await page.evaluate(() => window.submits), 1);
  await page.getByRole("searchbox").fill("query");
  assert.equal(await page.evaluate(() => window.query), "query");
  await page.getByRole("button", {name:"Clear"}).click();
  assert.equal(await page.evaluate(() => window.query), "");
  assert(await page.getByText("Loading").isVisible());
  await page.evaluate(() => {
    const body = document.querySelector("tbody");
    body.replaceChildren();
    for (const name of ["Z", "A"]) {
      const row = body.insertRow();
      row.insertCell().textContent = name;
      const action = document.createElement("button");
      action.textContent = "Open";
      action.onclick = () => { window.opened = name; };
      row.insertCell().append(action);
    }
  });
  const grid = page.locator(".studio-plugin-grid .data-grid");
  await grid.getByRole("button").first().waitFor();
  await page.evaluate(() => {
    const row = document.querySelector("[data-studio-grid] tbody").insertRow();
    row.insertCell().textContent = "Y";
    row.insertCell().textContent = "None";
  });
  await grid.getByText("Y", {exact:true}).waitFor();
  await grid.locator("th").first().click();
  await grid.getByRole("button").first().press("Enter");
  assert.equal(await page.evaluate(() => window.opened), "A");
  await page.evaluate(() => {
    document.querySelector("[data-studio-grid] tbody").replaceChildren();
    document.querySelector("[data-studio-list]").innerHTML =
      "<table><thead><tr><th>Item</th></tr></thead><tbody><tr><td>One</td></tr></tbody></table>";
  });
  await grid.getByText("One").waitFor();
  await page.evaluate(() => {
    const list = document.querySelector("[data-studio-list]");
    list.innerHTML = "<table><thead><tr><th>Item</th></tr></thead><tbody><tr><td>Two</td></tr></tbody></table>";
  });
  await grid.getByText("Two").waitFor();
  assert.equal(await grid.count(), 1);
  for (const colorScheme of ["dark", "light"]) {
    await page.evaluate(dark => document.documentElement.toggleAttribute("data-studio-dark", dark), colorScheme === "dark");
    const surface = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--tonkago-color-surface").trim()
    );
    assert.equal(surface, colorScheme === "dark" ? "#182231" : "#fffdf9");
  }
  // Messages: a bar without the Studio around the page, else its toasts.
  await page.route("http://localhost/notice", route => route.fulfill({ contentType: "text/html", body: `
    <link rel="stylesheet" href="/plugin-ui.css"><body class="plugin-page">
      <p id="notice" class="plugin-notice" role="status" hidden></p>
      <script type="module" src="/plugin-ui/controls-v1.js"></script>` }));
  await page.route("http://localhost/host", route => route.fulfill({ contentType: "text/html", body: `
    <script>window.toasts = [];
      addEventListener("message", event => {
        window.toasts.push(event.data.payload);
        event.source.postMessage({ "tonkago-bridge": true, version: 1, reply: event.data.nonce, ok: true }, location.origin);
      });</script><iframe src="/notice"></iframe>` }));
  const say = (frame, text, kind) => frame.evaluate(([text, kind]) => {
    const box = document.getElementById("notice");
    box.textContent = text;
    box.className = `plugin-notice is-${kind}`;
    box.hidden = !text;
  }, [text, kind]);
  await page.goto("http://localhost/notice", { waitUntil: "networkidle" });
  await say(page, "Saved", "success");
  await page.waitForTimeout(100);
  assert.equal(await page.locator("#notice").isVisible(), true);
  await page.goto("http://localhost/host", { waitUntil: "networkidle" });
  const inner = page.frames()[1];
  for (const [text, kind] of [["Saved", "success"], ["Saved", "success"], ["", "info"], ["<b>No</b>", "error"]]) {
    await say(inner, text, kind);
    await page.waitForTimeout(50);
  }
  assert.deepEqual(await page.evaluate(() => window.toasts), [
    { message: "Saved", kind: "success" }, { message: "Saved", kind: "success" }, { message: "<b>No</b>", kind: "error" },
  ]);
  assert.equal(await inner.locator("#notice").isVisible(), false);
  assert.deepEqual(errors, []);
  console.log("Passed dynamic filters, form validation, search, sorting, keyboard actions, list refresh and messages");
} finally {
  await browser.close();
}
