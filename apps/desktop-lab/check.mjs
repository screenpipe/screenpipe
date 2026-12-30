// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { mkdir } from "node:fs/promises";

const browser = await chromium.launch();
const output = process.env.LAB_SHOTS;
if (output) await mkdir(output, { recursive: true });
try {
  for (const os of ["mac", "windows"]) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("requestfailed", r => errors.push(r.url()));
    await page.route(/^https?:/, route => route.abort());
    const base = new URL("./dist/index.html", import.meta.url);
    base.searchParams.set("os", os);
    // WebKit can reject bursts of history writes. A single event should
    // publish its final link without an intermediate Desktop hash.
    await page.addInitScript(() => {
      const replace = history.replaceState.bind(history);
      window.labWrites = [];
      history.replaceState = (...args) => {
        window.labWrites.push(new URL(args[2], location.href).hash);
        return replace(...args);
      };
    });
    await page.goto(base.href + "#Timeline");
    await page.locator(".lab").click();
    const options = label => page.getByLabel(label, { exact: true })
      .locator("option:enabled").evaluateAll(items => items.map(item => item.value));
    const scenes = await options("App state");
    const events = await options("Trigger event");
    assert(scenes.includes("Transcript") && scenes.includes("Access revoked") && events.includes("missing"));
    const root = page.locator(os === "windows" ? ".app.win" : ".app.mac");
    for (const scene of scenes) {
      await page.locator(".labmenu").waitFor();
      await page.getByLabel("App state", { exact: true }).selectOption(scene);
      await page.locator('.app[data-scene="' + scene + '"]').waitFor();
      assert(await root.isVisible(), scene);
      if (output && ["Welcome", "Transcript", "Settings", "Timeline", "Access", "Business", "AI search", "Reply failed"].includes(scene))
        await page.screenshot({animations: "disabled", path: output + "/" + os + "-" + scene + ".png"});
      if (!await page.locator(".labmenu").isVisible()) await page.locator(".lab").click();
    }
    const destinations = {
      recap: "Meetings", meeting: "Meetings", audio: "Audio recording",
      display: "Screen recording", summary: "Daily summary", disk: "Storage full",
      frame: "Timeline", time: "Timeline", range: "Timeline", storage: "Storage & retention",
    };
    for (const event of events) {
      await page.evaluate(() => { window.labWrites = []; });
      await page.getByLabel("Trigger event", { exact: true }).selectOption(event);
      await page.locator('.app[data-event="' + event + '"] .eventBody').waitFor();
      assert.deepEqual(await page.evaluate(() => window.labWrites), ["#event/" + event]);
      if (output && event === "upcoming") await page.screenshot({animations: "disabled", path: output + "/" + os + "-alert.png"});
      await page.locator(".eventBody").click();
      if (destinations[event]) {
        await page.locator('.app[data-scene="' + destinations[event] + '"]').waitFor();
      } else if (event === "missing") {
        await page.getByText("Frame unavailable", { exact: true }).waitFor();
        await page.locator(".eventBody").click();
        await page.locator('.app[data-scene="Search"]').waitFor();
      } else {
        await page.locator(".activeCall.withNotes").waitFor();
      }
      await page.locator(".lab").click();
    }
    assert.deepEqual(errors, []);
    console.log(os, scenes.length, "scenes and", events.length, "events");
    await page.close();
  }
} finally {
  await browser.close();
}
