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
    const select = document.querySelector("select");
    select.onchange = () => { window.selected = select.value; };
    select.add(new Option("Site B", "b"));
  });
  await page.locator(".studio-select-trigger").click();
  await page.locator(".studio-select-option").getByText("Site B").click();
  assert.equal(await page.evaluate(() => window.selected), "b");
  await page.evaluate(() => { document.querySelector("select").disabled = true; });
  await page.locator(".studio-select-trigger:disabled").waitFor();
  await page.evaluate(() => {
    const select = document.querySelector("#language");
    select.onchange = () => { window.language = select.value; };
    select.append(new Option("Deutsch", "de"), new Option("English", "en"));
  });
  const picker = page.locator(".language-picker-footer");
  await picker.locator(".language-picker-value-name").getByText("Deutsch").waitFor();
  await picker.getByPlaceholder("Find").click();
  await picker.locator(".language-picker-option").getByText("English").click();
  assert.equal(await page.evaluate(() => window.language), "en");
  await picker.locator(".language-picker-value-name").getByText("English").waitFor();
  assert.equal(await picker.locator(".language-picker-popover").count(), 0);
  await picker.getByPlaceholder("Find").click();
  await picker.locator(".language-picker-popover").waitFor();
  await page.keyboard.press("Escape");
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
  assert.deepEqual(errors, []);
  console.log("Passed dynamic filters, form validation, search, sorting, keyboard actions and list refresh");
} finally {
  await browser.close();
}
