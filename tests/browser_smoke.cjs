// Optional browser smoke test. Uses an isolated temporary database.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

function localTime(date) {
  const pad = n => String(n).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
    "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

async function run() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "healthtrack-browser-"));
  const server = spawn(process.env.PYTHON || "python3", [
    "-m", "healthtrack.server", "--port", "0", "--db", path.join(temp, "test.sqlite3"), "--no-demo"
  ], { cwd: path.resolve(__dirname, ".."), stdio: ["ignore", "pipe", "pipe"] });
  let browser;
  let stderr = "";
  server.stderr.on("data", chunk => { stderr += chunk; });
  try {
    const base = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Server startup timed out. " + stderr)), 10000);
      server.stdout.on("data", chunk => {
        const match = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) { clearTimeout(timeout); resolve(match[0]); }
      });
      server.once("error", error => { clearTimeout(timeout); reject(error); });
      server.once("exit", code => { clearTimeout(timeout); reject(new Error("Server exited " + code + ". " + stderr)); });
    });
    const launch = { headless: true };
    if (process.env.CHROME_PATH) launch.executablePath = process.env.CHROME_PATH;
    browser = await chromium.launch(launch);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(base);
    await page.locator("#patient-switch").click();
    await page.locator("#journal-id").fill("test-patient");
    await page.getByRole("button", { name: "Open journal" }).click();
    for (const offset of [3, 0, 4, 1, 2]) {
      await page.locator("#add-log").click();
      await page.locator("#description").fill(offset % 2 ? "Fatigue" : "Headache");
      await page.locator("#severity").evaluate((el, value) => {
        el.value = String(value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, offset + 1);
      await page.locator("#entry-time").fill(localTime(new Date(Date.now() - offset * 86400000)));
      await page.getByRole("button", { name: "Save entry" }).click();
      await page.locator("#log-dialog").waitFor({ state: "hidden" });
    }
    await page.waitForFunction(() => document.querySelector(".metric-value")?.textContent === "5");
    assert.equal(await page.locator(".week-bar").count(), 7);
    const todayBar = page.locator(".week-bar").last();
    await todayBar.hover();
    await page.locator("#week-tooltip").waitFor({ state: "visible" });
    assert.match(await page.locator("#week-tooltip-content").innerText(), /Headache/);
    assert.match(await page.locator("#week-tooltip-content").innerText(), /1\/10/);
    await todayBar.click();
    assert.equal(await page.locator("#week-tooltip").getAttribute("role"), "dialog");
    await page.keyboard.press("Escape");
    await page.locator("#week-tooltip").waitFor({ state: "hidden" });
    await page.locator(".week-bar").first().focus();
    assert.match(await page.locator("#week-tooltip-content").innerText(), /No symptoms/);
    await page.keyboard.press("Escape");
    const response = await page.request.get(base + "/api/patients/test-patient/logs");
    const logs = (await response.json()).logs;
    assert.equal(logs.length, 5);
    assert.deepEqual(logs.map(x => x.timestamp), logs.map(x => x.timestamp).sort());
    await page.getByRole("link", { name: "Symptom log", exact: true }).click();
    await page.locator("#history-search").fill("Headache");
    assert.equal(await page.locator("#log-rows tr").count(), 3);
    const downloadPromise = page.waitForEvent("download");
    await page.locator("#export-csv").click();
    assert.ok((await downloadPromise).suggestedFilename().endsWith(".csv"));
    await page.getByRole("link", { name: "Trends", exact: true }).click();
    await page.locator("#trend-range").selectOption("30");
    await page.locator("#chart svg").waitFor();
    await page.locator("#add-log").click();
    await page.getByRole("button", { name: "Save entry" }).click();
    assert.match(await page.locator("#form-error").innerText(), /description/i);
    await page.locator("#description").fill("Test failure");
    await page.route("**/api/logs", route => route.abort());
    await page.getByRole("button", { name: "Save entry" }).click();
    await page.locator("#form-error").waitFor({ state: "visible" });
    assert.match(await page.locator("#form-error").innerText(), /connect/i);
    await page.unroute("**/api/logs");
    await page.route("**/api/logs", route => route.fulfill({
      status: 500, contentType: "application/json", body: JSON.stringify({ error: "Please try again." })
    }));
    await page.getByRole("button", { name: "Save entry" }).click();
    await page.waitForFunction(() => document.querySelector("#form-error").textContent.includes("Please try again"));
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.unroute("**/api/logs");
    await page.getByRole("link", { name: "Visit brief", exact: true }).click();
    await page.locator("#visit-panel").waitFor();
    assert.match(await page.locator("#visit-patient").innerText(), /test-patient/);
    assert.equal(await page.locator("#visit-rows tr").count(), 5);
    await page.locator("#visit-range").selectOption("7");
    await page.locator("#visit-notes").fill("Discuss symptom timing.");
    assert.match(await page.locator("#notes-status").innerText(), /saved/i);
    await page.evaluate(() => { window.print = () => { window.printCalled = true; }; });
    await page.getByRole("button", { name: "Print / Save PDF" }).click();
    assert.equal(await page.evaluate(() => window.printCalled), true);
    await page.reload();
    await page.locator("#visit-notes").waitFor();
    assert.equal(await page.locator("#visit-notes").inputValue(), "Discuss symptom timing.");
    assert.deepEqual(errors, []);
    console.log("Browser smoke checks passed.");
  } finally {
    if (browser) await browser.close();
    if (server.pid && server.exitCode === null && server.signalCode === null) {
      const stopped = new Promise(resolve => server.once("exit", resolve));
      server.kill("SIGINT");
      await stopped;
    }
    await fs.rm(temp, { recursive: true, force: true });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
