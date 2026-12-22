const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
(async () => {
  const browser = await chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: "chrome" },
  );
  try {
    const errors = [];
    const trackPage = (page) => {
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("requestfailed", (r) => errors.push(r.url()));
      page.on("console", (msg) => {
        if (msg.type() === "error" || msg.type() === "warning") {
          errors.push("console." + msg.type() + ": " + msg.text());
        }
      });
    };
    const p = await browser.newPage({ viewport: { width: 380, height: 560 } });
    trackPage(p);
    let w;
    const btn = (page, name) => page.getByRole("button", { name, exact: true });
    const radio = (page, name) => page.getByRole("radio", { name, exact: true });
    const sw = (page, name) => page.getByRole("switch", { name, exact: true });
    async function preferences(label = "Settings") {
      const opened = p.waitForEvent("popup");
      await btn(p, label).click();
      w = await opened;
      trackPage(w);
      await w.getByRole("heading", { name: label }).waitFor();
      await w.waitForFunction(() => document.getElementById("sheetBody").querySelector("button"));
      return w;
    }
    async function closePrefs() {
      const done = w.waitForEvent("close");
      await w.keyboard.down("Escape").catch((e) => {
        if (!w.isClosed()) throw e;
      });
      await done;
    }
    async function openOptions(title) {
      await preferences();
      await btn(w, "Tool options").click();
      await btn(w, "Options for " + title).click();
    }
    await p.goto(pathToFileURL(path.resolve("build/panel/index.html")).href);
    const { version: productVersion } = require("../package.json");
    const factoryProfile = require("./fixtures/factory-profile-2.0.json");
    Object.assign(factoryProfile.appearance,{iconStyle:"Line", font:12, accent:"#dedede"});
    const seqIdx = factoryProfile.layout.order.indexOf("sequence");
    factoryProfile.layout.order.splice(seqIdx + 1, 0, "freezeLastFrame", "reverseKeys");
    const afIdx = factoryProfile.layout.order.indexOf("autoFader");
    if (afIdx >= 0) factoryProfile.layout.order.splice(afIdx, 1);
    factoryProfile.layout.order.push("saveLayers", "saveEffects");
    delete factoryProfile.tools.autoFader;
    for (const id of ["textMoveIn", "textMoveOut", "textMoveBoth"])
      Object.assign(factoryProfile.tools[id], { travelUnit: 1, travelPercent: 5 });
    factoryProfile.tools.textMoveOut.variant = 3;
    factoryProfile.tools.saveLayers = { adapt: 1 };
    factoryProfile.tools.saveEffects = {};
    factoryProfile.appearance.language = "en";
    factoryProfile.layout.order.push("expressionReplace");
    factoryProfile.tools.expressionReplace = {};
    factoryProfile.buttonNames = {};
    factoryProfile.tools.trimKeys = { scope: 0, edges: 0 };
    factoryProfile.tools.sequence = { overlap: 0 };
    factoryProfile.tools.freezeLastFrame = { target: 0 };
    factoryProfile.tools.reverseKeys = { scope: 0 };
    factoryProfile.tools.trimBelow.range = 0;
    factoryProfile.tools.trimAbove.range = 0;
    async function exportedProfile() {
      await w.evaluate(() => {
        document.execCommand = () => false;
      });
      await btn(w, "Copy settings").click();
      return JSON.parse(await w.getByRole("textbox", { name: "Settings JSON" }).inputValue());
    }
    await preferences();
    assert.deepEqual(await exportedProfile(), { ...factoryProfile, productVersion });
    // Verify no legacy native <select> or <input type=color> controls anywhere.
    assert.equal(await w.locator("select, input[type=color]").count(), 0);

    // Test Import settings live validation, preview summary, promotion to personal default, and custom icon retention.
    await btn(w, "Import settings").click();
    await w.getByRole("textbox", { name: "Import settings JSON" }).fill("{not json");
    await w.locator(".import-preview").waitFor();
    assert.match(await w.locator(".import-preview").textContent(), /Paste valid AE Tools settings JSON/);
    await btn(w, "Apply settings").click();
    await w.getByText("Paste valid AE Tools settings JSON.").waitFor();
    const customImport = {
      ...factoryProfile,
      productVersion,
      appearance: { ...factoryProfile.appearance, theme: "Light", accent: "#3388ff", gap: 2 },
      tools: { ...factoryProfile.tools, sequence: { overlap: 8 }, trimKeys: { scope: 1, edges: 2 } },
      icons: { parent: "glyph:group", "direction.2": "custom image" },
      buttonColors: { parent: { fill: "#112233" } },
    };
    await w.getByRole("textbox", { name: "Import settings JSON" }).fill(JSON.stringify(customImport));
    await w.waitForFunction(() => document.querySelector(".import-preview")?.textContent.includes("Valid · Light"));
    await w.getByRole("checkbox", { name: "Also save as my default reset profile" }).check();
    await btn(w, "Apply settings").click();
    await w.getByText("Settings imported and saved as default.").waitFor();
    await p.waitForFunction(
      () =>
        document.body.classList.contains("light") &&
        getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() === "#3388ff",
    );
    assert.equal(await p.evaluate(() => ToolState.data.params.sequence?.overlap === 8 && ToolState.data.params.trimKeys?.edges === 2), true);

    // Modify gap, then test Reset to my default vs Factory defaults vs Clear saved default.
    await w.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).fill("10");
    await btn(w, "Reset to my default").click();
    assert.equal(await w.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).inputValue(), "2");
    await btn(w, "Factory defaults").click();
    assert.equal(await w.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).inputValue(), "4");
    await btn(w, "Clear saved default").click();
    await btn(w, "Reset appearance").waitFor();

    // Test density presets (Compact -> Comfortable -> Custom) & unbounded numeric input + dynamic slider extension.
    await radio(w, "Comfortable").click();
    assert.equal(await w.getByRole("spinbutton", { name: "Button size (px) exact value" }).inputValue(), "48");
    assert.equal(await w.locator(".custom-pill").isVisible(), false);
    const tileNum = w.getByRole("spinbutton", { name: "Button size (px) exact value" });
    await tileNum.fill("280");
    await w.locator(".custom-pill").waitFor();
    await w.locator(".control").filter({has:tileNum}).locator(".extended-badge").waitFor();
    assert.equal(await w.getByRole("slider", { name: "Button size (px)", exact: true }).getAttribute("aria-valuetext"), "280 px");
    assert.equal(await w.getByRole("slider", { name: "Button size (px)", exact: true }).evaluate((el) => el.value === el.max), true);
    // Double-clicking the numeric input must NOT reset it; double-clicking the slider or Reset button DOES restore 16.
    await tileNum.dblclick();
    assert.equal(await tileNum.inputValue(), "280");
    await btn(w, "Reset Button size (px)").click();
    assert.equal(await tileNum.inputValue(), "16");
    await btn(w, "Reset appearance").click();

    await btn(w, "Tool options").click();
    // Test Source precomp custom themed listbox (18 items) + Escape focus return.
    await btn(w, "Options for Source precomp").click();
    const labelTrigger = w.getByRole("button", { name: "Precomp label" });
    await labelTrigger.click();
    const labelList = w.getByRole("listbox", { name: "Precomp label" });
    await labelList.waitFor();
    const listBg = await labelList.evaluate((n) => getComputedStyle(n).backgroundColor);
    assert.equal(listBg, "rgb(33, 33, 33)");
    await w.keyboard.press("Escape");
    assert.equal(await labelTrigger.evaluate((n) => document.activeElement === n), true);
    await btn(w, "Back to tools").click();

    await btn(w, "Options for Sequence layers").click();
    await btn(w, "Reset tool defaults").click();
    await btn(w, "Back to tools").click();
    await btn(w, "Options for Trim to keys").click();
    await btn(w, "Reset tool defaults").click();
    await btn(w, "Icons").click();
    const pick = (id) => w.locator('[data-edit-slot="' + id + '"]');
    await pick("parent").click();
    await btn(w, "Use pack default").click();
    await w.locator(".button-color").filter({ hasText: "Button color" }).getByRole("button", { name: "Auto", exact: true }).click();
    // Shift+Tab from the first visible control wraps to a visible control, never a hidden file or saved-name input.
    await w.locator("#close").focus();
    await w.keyboard.press("Shift+Tab");
    assert.equal(await w.evaluate(() => document.activeElement?.offsetParent !== null && !document.activeElement?.hidden), true);
    assert.equal(await w.locator(".tool-picker button").count(), 24);
    assert.equal(await w.locator("[data-edit-slot]").count(), 47);
    assert.equal(await w.locator(".icon-workspace select, .icon-workspace input[type=color]").count(), 0);
    for (const width of [210, 320, 340, 360, 380, 480, 780]) {
      await w.setViewportSize({ width, height: 650 });
      const bounds = await w.evaluate(() => {
        const sheet = document.getElementById("sheetBody"),
          sizes = [...document.querySelectorAll(".pref-tab .icon")].map((n) => n.getBoundingClientRect());
        return {
          square: sizes.length === 6 && sizes.every((r) => r.width === 16 && r.height === 16),
          fits: sheet.scrollWidth <= sheet.clientWidth + 1,
          navFits: document.getElementById("prefNav").scrollWidth <= window.innerWidth + 1,
          lowestTool: Math.max(...Array.from(document.querySelectorAll(".tool-picker button"), (n) => n.getBoundingClientRect().bottom)),
        };
      });
      assert.ok(bounds.square && bounds.fits && bounds.navFits && bounds.lowestTool < 650, JSON.stringify({ width, bounds }));
    }
    await w.screenshot({ path: "build/icon-canvas.png" });
    await pick("sequence").evaluate((node) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="8"/></svg>'], "circle.svg", { type: "image/svg+xml" }));
      node.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
    });
    await p.waitForFunction(() => document.querySelector('[data-icon-slot="sequence"] img')?.naturalWidth > 0);
    assert.equal(await pick("sequence").getAttribute("aria-pressed"), "true");
    await btn(w, "Use pack default").click();
    await pick("parent").click();
    await w.getByRole("searchbox", { name: "Find an icon" }).fill("ClipDrop");
    if (await w.evaluate(() => GLASS_ICONS.includes("clip-save"))) {
      await btn(w, "Use ClipDrop · Save").click();
      await p.waitForFunction(() => document.querySelector('[data-id="parent"] img')?.getAttribute("src") === "icons/glass/clip-save.webp");
    } else {
      assert.equal(await btn(w, "Use ClipDrop · Save").count(), 0);
      assert.equal(await w.locator(".icon-gallery .hint").innerText(), "No matching icons.");
      assert.equal(await p.locator('[data-id="parent"] svg').count(), 1);
      await w.getByRole("searchbox", { name: "Find an icon" }).fill("download");
      await btn(w, "Use Download").click();
      await p.waitForFunction(() => document.querySelector('[data-id="parent"] use')?.getAttribute("href") === "#ae-icon-download");
    }
    await radio(w, "Line").click();
    await p.locator('[data-id="textMoveBoth"] svg').waitFor();
    await pick("direction.2").click();
    await w.getByLabel("Custom icon file").setInputFiles({
      name: "studio.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"><rect width="64" height="32" fill="#f09"/></svg>'),
    });
    await p.waitForFunction(() => document.querySelector('[data-icon-slot="direction.2"] img')?.naturalWidth > 0);
    await btn(w, "Icon color #999999").click();
    await p.waitForFunction(() => document.querySelector('[data-icon-slot="direction.2"] img')?.style.filter.includes("ae-ink-999999"));
    await closePrefs();
    await p.reload();
    assert.ok(await p.locator('[data-icon-slot="direction.2"] img').getAttribute("src").then((v) => v.startsWith("data:image/webp;base64,")));
    const iconPopup = p.waitForEvent("popup");
    await p.locator('[data-icon-slot="direction.2"]').click({ button: "right" });
    w = await iconPopup;
    trackPage(w);
    await pick("direction.2").waitFor();
    assert.equal(await pick("direction.2").getAttribute("aria-pressed"), "true");
    await btn(w, "Use pack default").click();
    await closePrefs();
    await p.locator('[data-icon-slot="direction.2"] svg').waitFor();
    await preferences();
    await btn(w, "Icons").click();
    await pick("parent").click();
    await btn(w, "Use pack default").click();
    await w.locator(".icon-quick").getByRole("button", { name: "Use Group", exact: true }).click();
    await btn(w, "Icon color #dedede").click();
    const fill = w.getByRole("textbox", { name: "Button color hex" });
    await fill.fill("#234");
    await fill.press("Enter");
    const parent = p.locator('[data-icon-slot="parent"]');
    await p.waitForFunction(() => document.querySelector('[data-icon-slot="parent"]').style.backgroundColor === "rgb(34, 51, 68)");
    assert.equal(await parent.locator("use").getAttribute("href"), "#ae-icon-group");
    assert.equal(await parent.locator("svg").evaluate((el) => getComputedStyle(el).color), "rgb(222, 222, 222)");
    assert.equal(await p.locator('[data-icon-slot="sequence"]').evaluate((el) => el.style.backgroundColor), "");
    assert.equal(await radio(w, "Smoked").count(), 0);
    await pick("anchor.0").click();
    await btn(w, "Icon color #bcbcbc").click();
    const point = p.locator('[data-icon-slot="anchor.0"]');
    await p.waitForFunction(() => getComputedStyle(document.querySelector('[data-icon-slot="anchor.0"]'), "::before").backgroundColor === "rgb(188, 188, 188)");
    await w.locator(".icon-quick").getByRole("button", { name: "Use Crosshair", exact: true }).click();
    await point.locator("svg").waitFor();
    await radio(w, "Frosted").click();
    await pick("textMoveBoth").click();
    await btn(w, "Icon color #777777").click();
    const hasGlass = await p.evaluate(() => GLASS_ICONS.includes("textMoveBoth"));
    if (hasGlass)
      await p.waitForFunction(() => document.querySelector('[data-icon-slot="textMoveBoth"] img')?.style.filter.includes("ae-tint-777777"));
    else
      await p.waitForFunction(() => document.querySelector('[data-icon-slot="textMoveBoth"] svg')?.style.color === "rgb(119, 119, 119)");
    await w.locator(".button-color").filter({ hasText: "Icon color" }).getByRole("button", { name: "Auto", exact: true }).click();
    if (hasGlass)
      await p.waitForFunction(() => document.querySelector('[data-icon-slot="textMoveBoth"] img')?.style.filter === "");
    else
      await p.waitForFunction(() => document.querySelector('[data-icon-slot="textMoveBoth"] svg')?.style.color === "");
    await w.screenshot({ path: "build/icon-editor.png" });
    await closePrefs();
    await p.reload();
    assert.equal(await parent.locator("use").getAttribute("href"), "#ae-icon-group");
    assert.equal(await parent.evaluate((el) => el.style.backgroundColor), "rgb(34, 51, 68)");
    await p.evaluate(() => {
      const old = JSON.parse(JSON.stringify(ToolState.data));
      old.appearance.iconStyle = "Smoked";
      localStorage.setItem("com.nasaat.aetools.preferences.v1", JSON.stringify(old));
    });
    await p.reload();
    assert.equal(await p.locator("body").getAttribute("data-icon-style"), "Line");
    assert.equal(await parent.locator("use").getAttribute("href"), "#ae-icon-group");
    // A materialized 1.9 profile may explicitly choose an earlier factory value.
    await p.evaluate(() => {
      const old = JSON.parse(JSON.stringify(ToolState.data));
      Object.assign(old.appearance, { tile: 30, height: 31, autoFit: false, gap: 0, motion: false, accent: "#67c887" });
      old.appearance.palettes.Dark.surface = "#252525";
      old.params = { textMoveOut: { travel: 24 }, textMoveBoth: { variant: 0 }, textMoveIn: { motion: 0 } };
      old.order.reverse();
      old.hidden = ["sequence"];
      old.favorites = ["anchor"];
      old.wide = ["parent"];
      localStorage.setItem("com.nasaat.aetools.preferences.v1", JSON.stringify(old));
    });
    await p.reload();
    await preferences();
    const upgraded = await exportedProfile();
    assert.equal(upgraded.appearance.tile, 30);
    assert.equal(upgraded.appearance.gap, 0);
    assert.equal(upgraded.appearance.autoFit, false);
    assert.equal(upgraded.appearance.motion, false);
    assert.equal(upgraded.appearance.palettes.Dark.surface, "#252525");
    assert.equal(upgraded.tools.textMoveOut.travelUnit, 0);
    assert.equal(upgraded.tools.textMoveOut.travel, 24);
    assert.equal(upgraded.tools.textMoveBoth.variant, 0);
    assert.equal(upgraded.tools.textMoveIn.motion, 0);
    assert.equal(upgraded.tools.textMoveOut.variant, 3);
    assert.deepEqual(upgraded.layout, { order: [...factoryProfile.layout.order].reverse(), hidden: ["sequence"], favorites: ["anchor"], wide: ["parent"] });
    await btn(w, "Reset appearance").click();
    assert.deepEqual((await exportedProfile()).appearance, factoryProfile.appearance);
    await btn(w, "Animation").click();
    await radio(w, "Move Out").click();
    await btn(w, "Reset these defaults").click();
    await radio(w, "Move In + Out").click();
    await btn(w, "Reset these defaults").click();
    await btn(w, "Appearance").click();
    const reset = await exportedProfile();
    assert.equal(reset.tools.textMoveOut.travelUnit, 1);
    assert.equal(reset.tools.textMoveOut.travelPercent, 5);
    assert.equal(reset.tools.textMoveBoth.variant, 2);
    assert.equal(reset.tools.textMoveIn.motion, 0);
    await closePrefs();
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    const migrated = await p.evaluate(() => {
      const old = { ...ToolState.data, layoutVersion: 2, appearance: { ...ToolState.data.appearance, tile: 40, height: 53, gap: 0, icon: 18, font: 13, accent: "#e8bd84", motion: false } };
      ToolState.adopt(old);
      const a = { ...ToolState.data.appearance };
      localStorage.clear();
      return a;
    });
    assert.equal(migrated.tile, 16);
    assert.equal(migrated.height, 53);
    assert.equal(migrated.gap, 0);
    assert.equal(migrated.accent, "#dedede");
    assert.equal(migrated.motion, false);
    await p.reload();
    assert.equal(await p.locator("article").count(), 24);
    assert.equal(await p.locator("article .lbl, .brand, .timing").count(), 0);
    assert.equal(await p.locator('[data-id="anchor"] button').count(), 9);
    await p.screenshot({ path: "build/panel-dark.png" });
    await openOptions("Reveal text by character");
    await sw(w, "Favorite").click();
    await w.getByRole("spinbutton", { name: "Intro duration (frames) exact value" }).fill("18");
    await closePrefs();
    await p.getByRole("button", { name: "Show favorites" }).click();
    assert.equal(await p.locator("article").count(), 1);
    await p.getByRole("button", { name: "Reveal text by character", exact: true }).click();
    assert.match(await p.locator("textarea").inputValue(), /Open AE Tools in After Effects/);
    await p.keyboard.press("Escape");
    await preferences();
    const factory = { "Button size": 16, "Grid gap": 4, "Corner radius": 6, "Icon size": 9, "Text size": 12 };
    for (const [name, value] of Object.entries(factory)) {
      const num = w.getByRole("spinbutton", { name: name + " (px) exact value" });
      assert.equal(await num.inputValue(), String(value));
      assert.ok(Number(await num.getAttribute("min")) < value && (await num.getAttribute("max")) === null);
      await num.fill(String(value - 1));
      const range = w.getByRole("slider", { name: name + " (px)", exact: true });
      await range.dblclick();
      assert.equal(await num.inputValue(), String(value));
    }
    // Race guard: dragging a slider then immediately double-clicking must not let debounced drag save overwrite reset default.
    const gapRange = w.getByRole("slider", { name: "Grid gap (px)", exact: true });
    await gapRange.evaluate((el) => {
      el.value = "12";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await gapRange.dblclick();
    await w.waitForTimeout(200);
    assert.equal(await w.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).inputValue(), "4");
    await p.waitForFunction(() => ToolState.data.appearance.gap === 4);

    await btn(w, "Copy settings").click();
    await w.getByText("Copied · ready to paste.").waitFor();
    const recipient = await w.evaluateHandle(() => {
      const field = document.createElement("textarea");
      document.body.append(field);
      field.focus();
      return field;
    });
    await w.keyboard.press("Control+v");
    const data = await recipient.evaluate((n) => JSON.parse(n.value));
    await recipient.evaluate((n) => n.remove());
    await w.evaluate(() => {
      document.execCommand = () => false;
    });
    await btn(w, "Copy settings").click();
    const fallback = w.getByRole("textbox", { name: "Settings JSON" });
    assert.equal((await fallback.inputValue()).length, await fallback.evaluate((n) => n.selectionEnd - n.selectionStart));
    assert.equal(data.appearance.tile, 16);
    assert.equal(data.appearance.accent, "#dedede");
    assert.equal(data.tools.textReveal.frames, 18);
    await btn(w, "Guide").click();
    await w.getByRole("searchbox", { name: "Search guide" }).fill("sequence");
    assert.equal(await w.locator(".guide-item h3").first().textContent(), "Sequence layers");
    await btn(w, "Appearance").click();
    // Test radiogroup keyboard navigation on Color scheme (Dark -> ArrowRight -> Light).
    await radio(w, "Dark").focus();
    await w.keyboard.press("ArrowRight");
    assert.equal(await radio(w, "Light").getAttribute("aria-checked"), "true");
    await w.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).fill("0");
    await sw(w, "Interface motion").click();
    await p.waitForFunction(() => document.body.classList.contains("light"));
    await closePrefs();
    await p.reload();
    assert.equal(await p.locator("body.light").count(), 1);
    assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--gap")), "0px");
    await btn(p, "Customize layout").click();
    w = p;
    await w.getByRole("button", { name: "Hide · Sequence layers" }).click();
    await w.getByRole("button", { name: "Earlier · Trim to layer below" }).click();
    // Moving Trim to layer below to the first Timeline slot keeps focus on its Later button instead of dropping to Close.
    assert.equal(await w.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Later · Trim to layer below");
    await btn(p, "Close").click();
    assert.equal(await p.locator('[data-id="sequence"]').count(), 0);
    assert.equal(
      await p.locator(".group").filter({ has: p.getByRole("heading", { name: "Timeline" }) }).locator("article").first().getAttribute("data-id"),
      "trimBelow",
    );
    await btn(p, "Customize layout").click();
    await btn(p, "Reset layout").click();
    await btn(p, "Close").click();
    assert.equal(await p.locator('[data-id="sequence"]').count(), 1);
    await p.getByRole("searchbox").fill("source");
    assert.ok(await p.locator("[data-id=sourceComp]").isVisible());
    await p.setViewportSize({ width: 210, height: 260 });
    await preferences();
    await btn(w, "Reset appearance").click();
    await w.locator("summary").filter({ hasText: "Colors" }).click();
    // Test themed color picker popover + Escape focus return + per-token reset + monochrome R=G=B checks.
    const bgSwatch = w.getByRole("button", { name: "Background color" });
    await bgSwatch.click();
    const picker = w.getByRole("dialog", { name: "Background color picker" });
    await picker.waitFor();
    assert.equal(await picker.evaluate((n) => getComputedStyle(n).backgroundColor), "rgb(33, 33, 33)");
    assert.ok(await picker.locator(".cp-sv").evaluate(n => {
      for (let node = n; node; node = node.parentElement) if (getComputedStyle(node).filter !== "none") return false;
      return true;
    }));
    await w.keyboard.press("Escape");
    assert.equal(await bgSwatch.evaluate((n) => document.activeElement === n), true);
    const color = w.getByRole("textbox", { name: "Background hex" });
    await color.fill("#303030");
    await p.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(48, 48, 48)");
    await color.fill("#363636");
    await p.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(54, 54, 54)");
    await btn(w, "Reset Background").click();
    await p.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(25, 25, 25)");
    await color.fill("#303030");
    await w.getByRole("button", { name: "Reset palette", exact: true }).click();
    await p.waitForFunction(() => getComputedStyle(document.body).backgroundColor === "rgb(25, 25, 25)");
    for (const key of ["bg", "surface", "raised", "edge", "fg", "sub", "muted"]) {
      const hex = await p.evaluate((k) => getComputedStyle(document.body).getPropertyValue("--" + k).trim(), key);
      assert.equal(hex.slice(1, 3), hex.slice(3, 5));
      assert.equal(hex.slice(1, 3), hex.slice(5));
    }
    await btn(w, "Animation").click();
    await radio(w, "Move In + Out").click();
    await radio(w, "Opacity only").click();
    await p.waitForFunction(() => ToolState.data.params.textMoveBoth?.motion === 0);
    await btn(w, "Appearance").click();
    assert.equal(await w.locator(".copy-settings .sub[role=status]").textContent(), "");
    await w.screenshot({ path: "build/panel-settings.png" });
    assert.ok((await w.evaluate(() => innerWidth)) >= (await p.evaluate(() => innerWidth)) + 100);
    assert.equal(await w.evaluate(() => document.getElementById("sheetBody").scrollWidth > innerWidth), false);
    await closePrefs();
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await openOptions("Reveal text by character");
    await radio(w, "Reverse reveal").click();
    assert.equal(await radio(w, "Reverse reveal").getAttribute("aria-checked"), "true");
    await closePrefs();
    await openOptions("Move in");
    assert.equal(await radio(w, "Lines").getAttribute("aria-checked"), "true");
    await radio(w, "Words").click();
    await w.getByRole("spinbutton", { name: "Travel (% of composition) exact value" }).fill("0");
    await w.getByRole("spinbutton", { name: "Duration (frames) exact value" }).fill("48");
    await w.screenshot({ path: "build/text-move-options.png" });
    await closePrefs();
    await p.reload();
    await openOptions("Move in");
    assert.equal(await radio(w, "Words").getAttribute("aria-checked"), "true");
    assert.equal(await w.getByRole("spinbutton", { name: "Travel (% of composition) exact value" }).inputValue(), "0");
    assert.equal(await w.getByRole("spinbutton", { name: "Duration (frames) exact value" }).inputValue(), "48");
    await closePrefs();
    await openOptions("Move out");
    assert.equal(await w.getByRole("spinbutton", { name: "Travel (% of composition) exact value" }).inputValue(), "5");
    await closePrefs();
    const widths = [];
    for (const [width, height] of [[210, 260], [380, 560], [700, 720]]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      widths.push((await p.locator('[data-id="textMoveBoth"] .icon').boundingBox()).width);
      assert.equal(await p.evaluate(() => document.querySelector("main").scrollWidth <= innerWidth), true);
    }
    assert.ok(widths[0] < widths[1] && widths[1] < widths[2]);
    for (const [width, height, flow] of [[210, 680, "vertical"], [925, 235, "horizontal"]]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await p.waitForFunction((expected) => document.querySelector("#groups").dataset.flow === expected, flow);
      const rect = (id) => p.locator('[data-id="' + id + '"]').boundingBox();
      const anchor = await rect("anchor"),
        align = await rect("align"),
        tile = await rect("textMoveBoth");
      const metrics = await p.locator("#groups .tile,#groups .run,#groups .direction-strip .mini").evaluateAll((nodes) =>
        nodes.map((n) => {
          const r = n.getBoundingClientRect();
          return [r.width, r.height];
        }),
      );
      assert.ok(metrics.every(([w, h]) => Math.abs(w - h) < 1), JSON.stringify(metrics));
      assert.equal(await p.locator(".align-refs svg,.align-refs img").count(), 0);
      assert.deepEqual(await p.locator(".align-ref .ref-word").allInnerTexts(), ["Comp", "Sel"]);
      assert.ok(anchor.width * anchor.height >= 3.8 * tile.width * tile.height);
      assert.ok(Math.abs(anchor.width - align.width) < 1);
      assert.equal(await p.locator("main").evaluate((n) => n.scrollWidth <= n.clientWidth + 1), true);
      await p.screenshot({ path: "build/panel-" + flow + ".png" });
    }
    const geometryPage = await browser.newPage();
    trackPage(geometryPage);
    await geometryPage.goto(pathToFileURL(path.resolve("build/panel/index.html")).href);
    for (const [width, height, autoFit, gap, size] of [[210, 210, false, 4, 16], [260, 240, false, 32, 250], [1000, 220, true, 3, 30], [300, 790, true, 4, 16], [480, 480, true, 0, 16]]) {
      await geometryPage.setViewportSize({ width, height });
      await geometryPage.evaluate(
        ({ autoFit, gap, size }) => {
          Object.assign(ToolState.data.appearance, { autoFit, gap, tile: size, height: 73 });
          ToolState.data.wide = ["parent"];
          ToolState.data.iconOverrides["reference.0"] = "glyph:star";
          appearance();
          render();
        },
        { autoFit, gap, size },
      );
      await geometryPage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const shape = await geometryPage.evaluate(() => {
        const bounds = (s) => document.querySelector(s).getBoundingClientRect();
        const nodes = [...document.querySelectorAll("#groups .tile,#groups .run,.direction-strip .mini,.align-action,.align-ref")];
        return {
          bad: nodes.filter((n) => {
            const r = n.getBoundingClientRect();
            return Math.abs(r.width - r.height) > 1.25;
          }).map((n) => n.className),
          parent: bounds('[data-id="parent"]').width,
          regular: bounds('[data-id="sequence"]').width,
          labels: [...document.querySelectorAll(".ref-word")].every((n) => n.offsetWidth > 0 && n.offsetWidth <= n.parentElement.clientWidth + 1),
          icons: document.querySelectorAll(".align-refs svg,.align-refs img").length,
          fits: document.querySelector("main").scrollWidth <= document.querySelector("main").clientWidth + 1,
        };
      });
      assert.deepEqual(shape.bad, [], JSON.stringify({ width, height, shape }));
      assert.ok(shape.labels && shape.fits && !shape.icons && shape.parent >= shape.regular * 2 - 1, JSON.stringify({ width, height, shape }));
    }
    await geometryPage.close();
    const scaled = await browser.newPage({ viewport: { width: 385, height: 565 }, deviceScaleFactor: 1.25 });
    trackPage(scaled);
    await scaled.goto(pathToFileURL(path.resolve("build/panel/index.html")).href);
    const glyph = scaled.locator('[data-id="textMoveBoth"] .icon');
    const inspectGlyph = () =>
      glyph.evaluate((n) => {
        const css = getComputedStyle(n),
          box = n.getBoundingClientRect(),
          use = n.querySelector("use");
        return [n.tagName, n.tagName === "IMG" ? n.naturalWidth > 0 : use?.getBBox().width > 0, css.maskImage, css.transform, box.x, box.y, box.width, box.height];
      });
    const resting = await inspectGlyph();
    assert.deepEqual(resting.slice(0, 4), ["svg", true, "none", "none"]);
    await glyph.locator("..").hover();
    for (const delay of [0, 60, 100]) {
      if (delay) await scaled.waitForTimeout(delay);
      assert.deepEqual(await inspectGlyph(), resting);
    }
    await scaled.getByRole("button", { name: "Details" }).click();
    await scaled.getByRole("textbox", { name: "Diagnostic report" }).waitFor();
    await scaled.keyboard.press("Escape");
    assert.equal(await scaled.locator("#sheet").isVisible(), false);
    await scaled.close();
    await p.context().addInitScript(() => {
      window.motionRequests = [];
      window.__adobe_cep__ = {
        evalScript(code, reply) {
          window.motionRequests.push(code);
          if (code.includes("compositionInfo")) reply("ok|1080|1920|23.97602398");
          else if (code.includes("savedButtonList")) reply(window.savedMock ? "ok|saved.00000000-0000-4000-8000-000000000001|layers||Title%20Group|intro" + (window.extraButton || "") : "error|Unable to read saved items");
          else if (code.includes("saveLayers")) {
            window.savedMock = true;
            reply("ok|Saved");
          } else if (code.includes("animationSelection")) reply("ok|" + (window.testSelection || "70:100,101"));
          else if (code.includes("inspectAnimations") && window.testError) reply("error|Mock read failure|1160|host.jsx|0|");
          else if (code.includes("inspectAnimations") && window.testSelection === "70:102") reply("ok|1|0|1|0|0,20,20,100,1,2,3,24,24|0|0||||70%3A102%3A901");
          else if (code.includes("inspectAnimations")) reply("ok|2|2|1|0|0,20,20,100,1,2,3,24,24|2|1|1,2,48,0,12|mixed||70%3A100%2C101%3A899");
          else reply("ok|Done");
        },
      };
    });
    await p.reload();
    await p.getByText("1080 × 1920 · 23.976 fps", { exact: true }).waitFor();
    await p.locator('[data-icon-slot="anchor.0"]').click();
    assert.equal(await p.locator(".anchor-block [aria-pressed]").count(), 0);
    assert.ok(await p.evaluate(() => window.motionRequests.some((x) => x.includes("'anchor','0'"))));
    // Search + Enter shortcut launches Freeze last frame; Reverse keyframes dispatches directly.
    await p.getByRole("searchbox").fill("freeze");
    await p.getByRole("searchbox").press("Enter");
    await p.getByRole("searchbox").fill("");
    await btn(p, "Reverse keyframes").click();
    await btn(p, "Save selected layers").click();
    await btn(p, "Title Group").click();
    assert.ok(await p.evaluate(() => window.motionRequests.some((x) => x.includes("'recallSaved','saved.00000000-0000-4000-8000-000000000001,1'"))));
    const savedEditor = p.waitForEvent("popup");
    await btn(p, "Title Group").click({ button: "right" });
    w = await savedEditor;
    trackPage(w);
    const savedName = w.getByRole("textbox", { name: "Button name" });
    await savedName.fill("My title");
    await savedName.press("Tab");
    await btn(p, "My title").waitFor();
    await p.waitForFunction(()=>window.motionRequests.some(line=>line.includes("'savedRename'") && line.includes("My%20title")));
    // An actual changed manifest reaches the detached editor while the search has focus.
    const findIcon=w.getByRole("searchbox",{name:"Find an icon"});
    const gallery=w.locator(".icon-gallery");
    await w.locator(".icon-filters").getByText("Camera & 3D",{exact:true}).click();
    await findIcon.fill("камера объём");
    await gallery.locator('[data-art="glyph:camera"]').hover();
    assert.equal(await w.locator(".icon-sample").getAttribute("title"),"Camera");
    assert.equal(await gallery.locator('[data-art="glyph:diamond"]').count(),0);
    await w.locator(".icon-filters").getByText("All",{exact:true}).click();
    await findIcon.fill("a");
    const scrollTop=await gallery.evaluate(g=>{g.scrollTop=94;return g.scrollTop;});
    assert.ok(scrollTop>0);
    await p.evaluate(async()=>{
      window.extraButton="|saved.00000000-0000-4000-8000-000000000002|effects||Ripple|waves";
      await refreshSavedButtons();
      await refreshSavedButtons();
    });
    await btn(w,"Edit Saved buttons · Ripple").waitFor();
    assert.equal(await findIcon.evaluate(e=>document.activeElement===e),true);
    assert.equal(await findIcon.inputValue(),"a");
    assert.equal(await gallery.evaluate(g=>g.scrollTop),scrollTop);
    await findIcon.fill("");
    await btn(w,"Layout").click();
    const rippleId="saved.00000000-0000-4000-8000-000000000002";
    const titleId="saved.00000000-0000-4000-8000-000000000001";
    await w.locator('[data-layout-id="'+rippleId+'"]').waitFor();
    for(const action of ["Earlier","Favorite","Large square","Hide"]) await btn(w,action+" · Ripple").click();
    await p.waitForFunction(([id,first])=>{
      const s=ToolState.data;
      return s.order.indexOf(id)<s.order.indexOf(first) && ["favorites","hidden","wide"].every(k=>s[k].includes(id));
    },[rippleId,titleId]);
    await btn(w,"Appearance").click();
    const settings=await exportedProfile();
    assert.equal(settings.buttonNames[titleId],"My title");
    settings.buttonNames[titleId]="Snapshot title";
    await w.evaluate(data=>Object.defineProperty(navigator,"clipboard",{value:{readText:async()=>JSON.stringify(data)},configurable:true}) && true,settings);
    await btn(w,"Paste snapshot").click();
    await btn(p,"Snapshot title").waitFor();
    await closePrefs();
    await p.evaluate(()=>document.dispatchEvent(new KeyboardEvent("keydown",{key:"л",code:"KeyK",ctrlKey:true,bubbles:true,cancelable:true})));
    assert.equal(await p.getByRole("searchbox").inputValue(),">");
    await p.getByRole("searchbox").fill("> intro");
    await p.locator(".command-item").filter({hasText:"Snapshot title"}).first().waitFor();
    await p.getByRole("searchbox").fill("");
    await btn(p, "Bottom to top · entry & inverted exit").click();
    assert.equal(await p.evaluate(() => ToolState.data.params.textMoveIn.variant === 0 && ToolState.data.params.textMoveOut.variant === 1 && ToolState.data.params.textMoveBoth.variant === 0), true);
    await btn(p, "Left to right · entry & inverted exit").click();
    assert.equal(await p.evaluate(() => ToolState.data.params.textMoveIn.variant === 2 && ToolState.data.params.textMoveOut.variant === 3 && ToolState.data.params.textMoveBoth.variant === 2), true);
    await btn(p, "Move in + out").click();
    await btn(p, "Move out").click();
    await btn(p, "Remove animations").click();
    await radio(p, "Composition").check();
    await btn(p, "Center layers").click();
    await radio(p, "Selection").check();
    await btn(p, "Align left").click();
    assert.equal(await radio(p, "Composition").isChecked(), false);
    const requests = await p.evaluate(() => window.motionRequests);
    for (const [id, params] of [
      ["align", "0,0"],
      ["align", "1,1"],
      ["freezeLastFrame", "0"],
      ["reverseKeys", "0"],
      ["textMoveBoth", "0,2,5,0,10,1"],
      ["textMoveOut", "0,3,5,0,10,1"],
      ["removeMotion", "0,2"],
    ])
      assert.ok(requests.some((x) => x.includes("'" + id + "','" + params + "'")), id + " missing");

    await p.evaluate(() => {
      const original = window.__adobe_cep__.evalScript;
      window.__adobe_cep__.evalScript = (code, done) => {
        if (code.includes("'workArea'")) {
          window.finishWorkArea = () => done("ok|Done");
          return;
        }
        original(code, done);
      };
    });
    await p.locator('[data-id="workArea"] .run').click();
    await p.getByRole("searchbox").fill("anchor");
    await p.getByRole("searchbox").fill("");
    assert.equal(await p.locator('[data-id="workArea"] .run').isDisabled(), true);
    await p.evaluate(() => window.finishWorkArea());
    await p.waitForFunction(() => ![...document.querySelectorAll("#groups .run,.anchor-block button,.align-action")].some((b) => b.disabled));

    await btn(p, "Transition Shifter").click();
    await radio(p, "In marker").click();
    await btn(p, "Later").click({ modifiers: ["Shift"] });
    await p.getByText("Shifted 5 fr later.").first().waitFor();
    await radio(p, "Stagger").click();
    await radio(p, "Selection order").click();
    await p.getByRole("spinbutton", { name: "Spacing (frames) exact value" }).fill("7");
    await btn(p, "Earlier").click();
    await p.getByText("Staggered 7 fr earlier.").first().waitFor();
    await p.waitForTimeout(160);
    await p.screenshot({ path: "build/transition-shifter.png" });
    await radio(p, "Align").click();
    await p.getByRole("button", { name: "Align target" }).click();
    await p.getByRole("option", { name: "Out marker" }).click();
    await btn(p, "Align to playhead").click();
    await p.getByText("Aligned to playhead.").first().waitFor();
    assert.ok(await p.evaluate(() => window.motionRequests.some((s) => s.includes("'transitionShifter','1,2,0,0,3,7,0'"))));
    assert.ok(await p.evaluate(() => window.motionRequests.some((s) => s.includes("'transitionShifter','2,2,0,5,3,7,1'"))));
    await btn(p, "Close").click();

    await p.setViewportSize({ width: 380, height: 560 });
    await btn(p, "Manage animations").click();
    w = p;
    await w.getByText("2 selected · 2 text").waitFor();
    await w.waitForTimeout(200); // Ensure sheet animation finished with 100% solid backdrop before screenshot.
    assert.equal(await w.locator("#sheet").evaluate((n) => getComputedStyle(n).opacity), "1");
    await w.screenshot({ path: "build/animation-manager.png" });
    await btn(w, "Text Move").click();
    await radio(w, "In").click();
    assert.equal(await radio(w, "From left").getAttribute("aria-checked"), "true");
    await btn(w, "Apply / replace").click();
    await w.getByText("2 selected · 2 text").waitFor();
    assert.ok(await w.evaluate(() => window.motionRequests.some((code) => code.includes("'textMotion','0,0,1,2,48,0,12','70:100,101:899'"))));
    await radio(w, "Layer Motion").click();
    await w.getByRole("spinbutton", { name: "Ease (%) exact value" }).fill("45");
    await btn(w, "Apply changes").click();
    assert.ok(await w.evaluate(() => window.motionRequests.some((code) => code.includes("'editFader','8,0,20,20,45,1,2,3,24,24'"))));
    await btn(w, "Remove In").click();
    assert.ok(await w.evaluate(() => window.motionRequests.some((code) => code.includes("'removeMotion','2,0'"))));
    await w.getByText("2 selected · 2 text").waitFor();
    await w.evaluate(() => (window.testSelection = "70:102"));
    await w.getByText("1 selected · 0 text").waitFor();
    const ease = w.getByRole("spinbutton", { name: "Ease (%) exact value" });
    await ease.fill("67");
    await w.evaluate(() => (window.testSelection = "70:100,101"));
    await w.getByText(/Selection changed. Refresh selection/).waitFor();
    assert.equal(await ease.inputValue(), "67");
    assert.equal(await btn(w, "Apply changes").isDisabled(), true);
    await w.evaluate(() => (window.testError = true));
    await btn(w, "Refresh selection").click();
    await btn(w, "Copy error report").waitFor();
    await w.evaluate(() => {
      document.execCommand = () => false;
    });
    await btn(w, "Copy error report").click();
    assert.match(await w.getByRole("textbox", { name: "Error report" }).inputValue(), /Mock read failure.*1160/);
    await w.evaluate(() => {
      window.testError = false;
      window.testSelection = "70:102";
    });
    await w.getByText("1 selected · 0 text").waitFor();
    await btn(p, "Close").click();
    await preferences();
    await sw(w, "Open Settings in a separate window").click();
    await closePrefs();
    await btn(p, "Settings").click();
    await sw(p, "Open Settings in a separate window").waitFor();
    await btn(p, "Close").click();

    // Wave 2: Alt+Click Quick Options + Run, Alt+Enter search, > Command Mode, spatial grid arrows, Workflow Presets.
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await p.setViewportSize({ width: 380, height: 560 });

    // Multi-word token search & Alt+Enter opens Quick Options inline.
    await p.keyboard.press("/");
    await p.getByRole("searchbox").fill("freeze frame");
    assert.equal(await p.locator('[data-id="freezeLastFrame"]').count(), 1);
    await p.getByRole("searchbox").press("Alt+Enter");
    await p.getByRole("heading", { name: "Freeze last frame" }).waitFor();
    await btn(p, "Close").click();
    await p.getByRole("searchbox").fill("");

    // Alt+Click Sequence layers in dock (even with detachedSettings ON) -> inline Quick Options -> edit overlap -> Run.
    await p.locator('[data-id="sequence"] .run').click({ modifiers: ["Alt"] });
    await p.getByRole("heading", { name: "Sequence layers" }).waitFor();
    await p.getByRole("spinbutton", { name: "Overlap (frames) exact value" }).fill("12");
    await btn(p, "Run Sequence layers").click();
    await p.waitForFunction(() => document.getElementById("sheet").hidden === true);
    assert.ok(await p.evaluate(() => window.motionRequests.some((x) => x.includes("'sequence','12'"))));

    // > Command Mode in search + Alt+Click Star Workflow Presets menu + Customize layout custom preset lifecycle.
    await p.getByRole("searchbox").fill(">preset text");
    await p.locator(".command-item").filter({ hasText: "Preset · Text & Motion" }).waitFor();
    await p.getByRole("searchbox").press("Enter");
    assert.equal(await p.locator("article").count(), 7);
    await p.getByRole("button", { name: "Show favorites" }).click({ modifiers: ["Alt"] });
    const presetList = p.getByRole("listbox", { name: "Workflow presets" });
    await presetList.waitFor();
    await presetList.getByRole("option", { name: "Timeline & Cut" }).click();
    assert.equal(await p.locator("article").count(), 8);
    await p.locator('[data-id="freezeLastFrame"]').waitFor();

    // Save custom preset in Customize layout, verify persistence across reload, then delete.
    await btn(p, "Customize layout").click();
    await btn(p, "Save preset…").click();
    await p.getByRole("textbox", { name: "New preset name" }).fill("My Cut Set");
    await btn(p, "Save").click();
    await p.getByRole("button", { name: "Workflow preset" }).filter({ hasText: "My Cut Set" }).waitFor();
    await btn(p, "Close").click();
    await p.reload();
    assert.equal(await p.locator("article").count(), 8);
    await btn(p, "Customize layout").click();
    await btn(p, "Delete preset").click();
    await p.getByRole("button", { name: "Workflow preset" }).filter({ hasText: "All tools" }).waitFor();
    await btn(p, "Close").click();
    assert.equal(await p.locator("article").count(), 24);

    // Dock spatial Arrow navigation (Search -> ArrowDown -> Anchor 3x3 grid -> ArrowUp back to Search).
    await p.getByRole("searchbox").focus();
    await p.keyboard.press("ArrowDown");
    assert.equal(await p.evaluate(() => document.activeElement?.dataset.iconSlot), "anchor.0");
    await p.keyboard.press("ArrowRight");
    assert.equal(await p.evaluate(() => document.activeElement?.dataset.iconSlot), "anchor.1");
    await p.keyboard.press("ArrowDown");
    assert.equal(await p.evaluate(() => document.activeElement?.dataset.iconSlot), "anchor.4");
    await p.keyboard.press("ArrowUp");
    await p.keyboard.press("ArrowUp");
    assert.equal(await p.evaluate(() => document.activeElement?.id), "search");

    // Wave 2 Settings & UX Stress Test (clean browser page without mock popup blocking).
    const stressPage = await browser.newPage({ viewport: { width: 380, height: 560 } });
    trackPage(stressPage);
    await stressPage.goto(pathToFileURL(path.resolve("build/panel/index.html")).href);
    const stressPopupPromise = stressPage.waitForEvent("popup");
    await btn(stressPage, "Settings").click();
    const swWin = await stressPopupPromise;
    trackPage(swWin);
    await swWin.getByRole("heading", { name: "Settings" }).waitFor();

    // 1. Color Picker multi-format (HEX / RGB / HSL), partial Escape revert, R=G=B cue, Tab trap, and 210px popover fit.
    await swWin.locator("summary").filter({ hasText: "Colors" }).click();
    const sBgHex = swWin.getByRole("textbox", { name: "Background hex" });
    await sBgHex.fill("#1z");
    await sBgHex.press("Enter");
    assert.equal(await sBgHex.getAttribute("aria-invalid"), "true");
    await sBgHex.press("Escape");
    assert.equal(await sBgHex.inputValue(), "#191919");
    assert.equal(await swWin.locator("#sheet").isVisible(), true);
    await sBgHex.fill("rgb(48, 48, 48)");
    await sBgHex.press("Enter");
    assert.equal(await sBgHex.inputValue(), "#303030");
    await sBgHex.fill("hsl(0, 0%, 25%)");
    await sBgHex.press("Enter");
    assert.equal(await sBgHex.inputValue(), "#404040");
    const sBgSwatch = swWin.getByRole("button", { name: "Background color" });
    await sBgSwatch.click();
    const sPicker = swWin.getByRole("dialog", { name: "Background color picker" });
    await sPicker.waitFor();
    assert.equal(await sPicker.evaluate((pop) => getComputedStyle(pop).filter), "none");
    assert.equal(await swWin.locator("#sheet").evaluate((el) => getComputedStyle(el).filter), "none");
    assert.equal(await sPicker.locator(".cp-mono").textContent(), "R=G=B");
    await radio(sPicker, "RGB").click();
    assert.equal(await sPicker.getByRole("textbox", { name: "Background formatted color" }).inputValue(), "rgb(64, 64, 64)");
    await radio(sPicker, "HSL").click();
    assert.equal(await sPicker.getByRole("textbox", { name: "Background formatted color" }).inputValue(), "hsl(0, 0%, 25%)");
    const fmtInput = sPicker.getByRole("textbox", { name: "Background formatted color" });
    await fmtInput.fill("rgb(32, 32, 32)");
    await fmtInput.press("Enter");
    assert.equal(await sBgHex.inputValue(), "#202020");
    // Verify Tab wraps inside open color popover.
    await sPicker.getByRole("button", { name: "Done" }).focus();
    await swWin.keyboard.press("Tab");
    assert.equal(await sPicker.evaluate((pop) => pop.contains(document.activeElement)), true);
    await swWin.setViewportSize({ width: 210, height: 650 });
    await sBgSwatch.click(); // resize closes floating overlay cleanly; single click reopens at 210px
    const popBox = await swWin.getByRole("dialog", { name: "Background color picker" }).boundingBox();
    assert.ok(popBox && popBox.x >= 0 && popBox.x + popBox.width <= 210.5, JSON.stringify(popBox));
    await swWin.keyboard.press("Escape");
    await btn(swWin, "Reset palette").click();

    // 2. Extreme numeric inputs (invalid negative dimensions revert, valid font=256 + gap=512 + tile=2000 stability).
    await swWin.setViewportSize({ width: 320, height: 650 });
    const sTileNum = swWin.getByRole("spinbutton", { name: "Button size (px) exact value" });
    await sTileNum.fill("-5");
    assert.equal(await sTileNum.getAttribute("aria-invalid"), "true");
    await sTileNum.press("Escape");
    assert.equal(await sTileNum.inputValue(), "16");
    await sTileNum.fill("2000");
    await swWin.getByRole("spinbutton", { name: "Text size (px) exact value" }).fill("256");
    await swWin.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).fill("512");
    await sw(swWin, "Fit tools to panel size").click();
    await stressPage.waitForFunction(() => ToolState.data.appearance.font === 256 && ToolState.data.appearance.gap === 512 && ToolState.data.appearance.autoFit === false);
    // Settings sheet itself stays readable & within 210px viewport despite extreme 256px dock font.
    await swWin.setViewportSize({ width: 210, height: 650 });
    assert.equal(await swWin.evaluate(() => document.getElementById("sheetBody").scrollWidth <= document.getElementById("sheetBody").clientWidth + 1), true);
    await btn(swWin, "Reset appearance").click();

    // 3. Dblclick race when first click moves thumb onto baseline (4) while dirty -> must still persist 4!
    const sGapRange = swWin.getByRole("slider", { name: "Grid gap (px)", exact: true });
    await sGapRange.evaluate((el) => {
      el.value = "10";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sGapRange.evaluate((el) => {
      el.value = "4";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await sGapRange.dblclick();
    await swWin.waitForTimeout(260);
    await swWin.waitForFunction(() => document.querySelector(".save-badge")?.textContent === "Saved");
    await stressPage.waitForFunction(() => JSON.parse(localStorage.getItem("com.nasaat.aetools.preferences.v1"))?.appearance?.gap === 4);

    // 4. Promote falsy 0/false defaults, verify per-slider dblclick resets to 0 (not factory 4) and persists across reload.
    await swWin.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).fill("0");
    await swWin.getByRole("spinbutton", { name: "Corner radius (px) exact value" }).fill("0");
    await sw(swWin, "Interface motion").click();
    await sw(swWin, "Fit tools to panel size").click();
    await btn(swWin, "Save as default").click();
    await swWin.getByText("Current settings saved as your default.").waitFor();
    await swWin.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).fill("10");
    await swWin.getByRole("slider", { name: "Grid gap (px)", exact: true }).dblclick();
    assert.equal(await swWin.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).inputValue(), "0");
    await stressPage.waitForFunction(() => ToolState.data.appearance.gap === 0 && ToolState.data.appearance.motion === false);
    await swWin.reload();
    await swWin.getByRole("heading", { name: "Settings" }).waitFor();
    assert.equal(await swWin.getByRole("spinbutton", { name: "Grid gap (px) exact value" }).inputValue(), "0");
    assert.equal(await sw(swWin, "Interface motion").getAttribute("aria-checked"), "false");

    // 5. Pref-nav Arrow navigation & 210px/320px responsive reflow across ALL 6 Settings tabs.
    await swWin.getByRole("button", { name: "Appearance", exact: true }).focus();
    await swWin.keyboard.press("ArrowRight");
    assert.equal(await swWin.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Icons");
    await swWin.keyboard.press("End");
    assert.equal(await swWin.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Guide");
    for (const tabName of ["Appearance", "Icons", "Animation", "Tool options", "Layout", "Guide"]) {
      await btn(swWin, tabName).click();
      for (const width of [210, 320]) {
        await swWin.setViewportSize({ width, height: 650 });
        const ok = await swWin.evaluate(() => {
          const s = document.getElementById("sheetBody"),
            n = document.getElementById("prefNav");
          return s.scrollWidth <= s.clientWidth + 1 && n.scrollWidth <= window.innerWidth + 1;
        });
        assert.ok(ok, tabName + " overflowed at " + width + "px");
      }
    }

    // 6. Wave 3: Light-mode WCAG AA contrast, focus retention across redraws & tabs, Reset on invalid draft, -0 normalization, slider keyboard, LIFO color Escape, Cyrillic Slash shortcut, and empty grid cleanup.
    await swWin.setViewportSize({ width: 480, height: 650 });
    await btn(swWin, "Appearance").click();
    await btn(swWin, "Clear saved default").click();
    await btn(swWin, "Reset appearance").click();
    await radio(swWin, "Dark").focus();
    await swWin.keyboard.press("ArrowRight");
    assert.equal(await swWin.evaluate(() => document.activeElement?.textContent), "Light");
    const lightContrast = await swWin.evaluate(() => {
      function parseCssColor(str) {
        const m = str.trim().match(/^#([0-9a-f]{6})$/i);
        if (m) return [1, 3, 5].map((i) => parseInt(str.trim().slice(i, i + 2), 16));
        return str.match(/\d+/g).slice(0, 3).map(Number);
      }
      function lum(rgb) {
        const c = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
      }
      function ratio(a, b) {
        const la = lum(parseCssColor(a)),
          lb = lum(parseCssColor(b));
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
      }
      const rootCss = getComputedStyle(document.documentElement);
      const bodyCss = getComputedStyle(document.body);
      const accentUi = bodyCss.getPropertyValue("--accent-ui");
      const success = bodyCss.getPropertyValue("--success");
      const bg = bodyCss.getPropertyValue("--bg");
      const surface = bodyCss.getPropertyValue("--surface");
      const raised = bodyCss.getPropertyValue("--raised");
      return {
        rawAccent: rootCss.getPropertyValue("--accent").trim(),
        accentOnRaised: ratio(accentUi, raised),
        accentOnBg: ratio(accentUi, bg),
        successOnSurface: ratio(success, surface),
        successOnBg: ratio(success, bg),
      };
    });
    assert.equal(lightContrast.rawAccent, "#dedede");
    assert.ok(lightContrast.accentOnRaised >= 4.5 && lightContrast.accentOnBg >= 4.5, JSON.stringify(lightContrast));
    assert.ok(lightContrast.successOnSurface >= 4.5 && lightContrast.successOnBg >= 4.5, JSON.stringify(lightContrast));
    await swWin.keyboard.press("ArrowRight");
    assert.equal(await swWin.evaluate(() => document.activeElement?.textContent), "System");
    await radio(swWin, "Dark").click();

    await swWin.getByRole("button", { name: "Appearance", exact: true }).focus();
    await swWin.keyboard.press("ArrowRight");
    await swWin.keyboard.press("Enter");
    await swWin.locator('[data-edit-slot="parent"]').waitFor();
    assert.equal(await swWin.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Icons");

    await btn(swWin, "Animation").click();
    await radio(swWin, "Move In").focus();
    await swWin.keyboard.press("ArrowRight");
    assert.equal(await swWin.evaluate(() => document.activeElement?.textContent), "Move Out");
    await swWin.keyboard.press("ArrowRight");
    assert.equal(await swWin.evaluate(() => document.activeElement?.textContent), "Move In + Out");

    await btn(swWin, "Appearance").click();
    const gapSpin = swWin.getByRole("spinbutton", { name: "Grid gap (px) exact value" });
    await gapSpin.fill("-5");
    assert.equal(await gapSpin.getAttribute("aria-invalid"), "true");
    assert.equal(await btn(swWin, "Reset Grid gap (px)").isDisabled(), false);
    await btn(swWin, "Reset Grid gap (px)").click();
    assert.equal(await gapSpin.inputValue(), "4");
    assert.equal(await gapSpin.getAttribute("aria-invalid"), null);

    await gapSpin.fill("-0");
    await stressPage.waitForFunction(() => Object.is(ToolState.data.appearance.gap, 0));
    assert.equal(await swWin.evaluate(() => Object.is(ToolState.data.appearance.gap, 0)), true);
    await sGapRange.focus();
    await swWin.keyboard.press("PageUp");
    assert.equal(await gapSpin.inputValue(), "10");
    await swWin.keyboard.press("Home");
    assert.equal(await gapSpin.inputValue(), "0");
    await swWin.keyboard.press("End");
    assert.equal(await gapSpin.inputValue(), "32");
    await btn(swWin, "Reset Grid gap (px)").click();

    await swWin.locator("summary").filter({ hasText: "Colors" }).click();
    await sBgSwatch.click();
    const w3Picker = swWin.getByRole("dialog", { name: "Background color picker" });
    await w3Picker.waitFor();
    const svEl = w3Picker.getByRole("slider", { name: "Saturation and brightness" });
    assert.equal(await svEl.getAttribute("aria-valuemin"), "0");
    assert.equal(await svEl.getAttribute("aria-valuemax"), "100");
    assert.ok((await svEl.getAttribute("aria-valuenow")) !== null);
    const w3Fmt = w3Picker.getByRole("textbox", { name: "Background formatted color" });
    await w3Fmt.fill("#12");
    await w3Fmt.press("Escape");
    assert.equal(await w3Picker.isVisible(), true);
    assert.equal(await w3Fmt.inputValue(), "#191919");
    await swWin.keyboard.press("Escape");
    assert.equal(await w3Picker.isVisible(), false);
    assert.equal(await sBgSwatch.evaluate((n) => document.activeElement === n), true);

    await swWin.getByRole("spinbutton", { name: "Text size (px) exact value" }).fill("256");
    for (const tabName of ["Appearance", "Icons", "Animation", "Tool options", "Layout", "Guide"]) {
      await btn(swWin, tabName).click();
      for (const width of [441, 480]) {
        await swWin.setViewportSize({ width, height: 650 });
        const ok = await swWin.evaluate(() => {
          const s = document.getElementById("sheetBody"),
            n = document.getElementById("prefNav");
          return s.scrollWidth <= s.clientWidth + 1 && n.scrollWidth <= window.innerWidth + 1;
        });
        assert.ok(ok, tabName + " overflowed at " + width + "px under font=256");
      }
    }
    await btn(swWin, "Appearance").click();
    await btn(swWin, "Reset appearance").click();

    await btn(swWin, "Import settings").click();
    await swWin.getByRole("textbox", { name: "Import settings JSON" }).press("Escape");
    assert.equal(await swWin.locator(".import-box").count(), 0);
    assert.equal(await swWin.evaluate(() => document.activeElement?.dataset.prefAction), "importSettings");
    await btn(swWin, "Import settings").click();
    await btn(swWin, "Cancel").click();
    assert.equal(await swWin.evaluate(() => document.activeElement?.dataset.prefAction), "importSettings");
    await swWin.evaluate(() => document.activeElement?.blur?.());
    await swWin.keyboard.press("Tab");
    assert.equal(await swWin.evaluate(() => document.getElementById("sheet").contains(document.activeElement)), true);

    await stressPage.bringToFront();
    await stressPage.evaluate(() => {
      document.activeElement?.blur?.();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: ".", code: "Slash", bubbles: true, cancelable: true }));
    });
    assert.equal(await stressPage.evaluate(() => document.activeElement?.id), "search");
    await stressPage.getByRole("searchbox").fill(">");
    assert.equal(await stressPage.locator(".command-list").getAttribute("role"), "group");
    await stressPage.getByRole("searchbox").fill("zzzzz");
    await stressPage.locator("#groups .empty").waitFor();
    const emptyGrid = await stressPage.evaluate(() => {
      const g = document.getElementById("groups");
      return { cols: g.style.gridTemplateColumns, rows: g.style.gridTemplateRows };
    });
    assert.deepEqual(emptyGrid, { cols: "", rows: "" });
    await stressPage.getByRole("searchbox").fill("");
    assert.equal(await stressPage.locator("article").count(), 24);

    // 7. Wave 4 stress: invalid hex + blur retention, RGB out-of-range in popover, color drag pointerup flush, badInput on slider, Alt+Click anchor icon editor, narrow 210px Manager & footer reflow.
    await swWin.setViewportSize({ width: 480, height: 650 });
    await swWin.locator("summary").filter({ hasText: "Colors" }).click();
    const w4BgHex = swWin.getByRole("textbox", { name: "Background hex" });
    await w4BgHex.fill("#1z");
    await w4BgHex.press("Tab"); // blur triggers onchange -> keeps aria-invalid="true" on row input
    assert.equal(await w4BgHex.getAttribute("aria-invalid"), "true");
    await w4BgHex.focus();
    await w4BgHex.press("Escape");
    assert.equal(await w4BgHex.inputValue(), "#191919");
    assert.equal(await w4BgHex.getAttribute("aria-invalid"), null);

    // Drag color SV -> pointerup at same hex still flushes immediately ("Saved", not stuck at "Preview...")
    const w4Swatch = swWin.getByRole("button", { name: "Background color" });
    await w4Swatch.click();
    const w4Pop = swWin.getByRole("dialog", { name: "Background color picker" });
    const w4Sv = w4Pop.getByRole("slider", { name: "Saturation and brightness" });
    const svBox = await w4Sv.boundingBox();
    await swWin.mouse.move(svBox.x + svBox.width * 0.4, svBox.y + svBox.height * 0.5);
    await swWin.mouse.down();
    await swWin.mouse.move(svBox.x + svBox.width * 0.6, svBox.y + svBox.height * 0.4);
    await swWin.mouse.up();
    await swWin.waitForFunction(() => document.querySelector(".save-badge")?.textContent === "Saved");
    const w4Fmt = w4Pop.getByRole("textbox", { name: "Background formatted color" });
    await w4Fmt.fill("rgb(300, 0, 0)");
    await w4Fmt.press("Enter");
    assert.equal(await w4Fmt.getAttribute("aria-invalid"), "true");
    await w4Fmt.press("Escape");
    assert.equal(await w4Fmt.getAttribute("aria-invalid"), null);
    await swWin.keyboard.press("Escape");

    // BadInput ("e") on numeric spinbutton sets aria-invalid="true" instead of clearing it
    const w4Gap = swWin.getByRole("spinbutton", { name: "Grid gap (px) exact value" });
    await w4Gap.focus();
    await w4Gap.press("Backspace");
    await swWin.keyboard.type("e");
    assert.equal(await w4Gap.getAttribute("aria-invalid"), "true");
    await w4Gap.press("Escape");
    assert.equal(await w4Gap.getAttribute("aria-invalid"), null);
    await btn(swWin, "Reset appearance").click();
    const swDone = swWin.waitForEvent("close");
    await swWin.keyboard.down("Escape").catch((e) => {
      if (!swWin.isClosed()) throw e;
    });
    await swDone;

    // Alt+Click on Anchor point opens Icon Editor directly (matching tooltip) & footer stays within 210px width
    await stressPage.bringToFront();
    await stressPage.evaluate(() => { ToolState.data.appearance.detachedSettings = false; });
    await stressPage.locator('[data-icon-slot="anchor.0"]').click({ modifiers: ["Alt"] });
    await stressPage.getByRole("heading", { name: "Button icons" }).waitFor();
    assert.equal(await stressPage.locator('[data-edit-slot="anchor"]').getAttribute("aria-pressed"), "true");
    await btn(stressPage, "Close").click();

    await stressPage.setViewportSize({ width: 210, height: 500 });
    await stressPage.evaluate(() => {
      document.getElementById("compositionInfo").textContent = "3840 × 2160 · 23.976 fps";
      setStatus("A very long diagnostic error status message that must truncate cleanly at 210px", "error");
    });
    assert.equal(await stressPage.evaluate(() => document.querySelector("footer").scrollWidth <= 211), true);

    await stressPage.close();

    // Manage animations 210px narrow reflow check on mocked dock page
    await p.bringToFront();
    await p.setViewportSize({ width: 210, height: 560 });
    await btn(p, "Manage animations").click();
    await p.getByText("2 selected · 2 text").waitFor();
    assert.equal(await p.evaluate(() => document.getElementById("sheetBody").scrollWidth <= document.getElementById("sheetBody").clientWidth + 1), true);
    await btn(p, "Close").click();

    // Wave 4 Craft: Ctrl+K Command Mode, Repeat Last (pinned + Alt+Shift+R), Alt+Enter Quick Options inside Command Mode, ? Shortcuts Guide under Cyrillic, enriched Diagnostics, and Import Merge vs Replace diff.
    await p.setViewportSize({ width: 380, height: 560 });
    await p.evaluate(() => { window.motionRequests = []; });
    await p.locator('[data-icon-slot="anchor.8"]').click();
    await p.waitForFunction(() => window.motionRequests.some((x) => x.includes("'anchor','8'")));
    await p.evaluate(() => { window.motionRequests = []; });

    // Ctrl+K (layout-independent KeyK) opens Command Mode with Repeat · Move anchor pinned first
    await p.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "л", code: "KeyK", ctrlKey: true, bubbles: true, cancelable: true }));
    });
    assert.equal(await p.getByRole("searchbox").inputValue(), ">");
    await p.locator(".command-item").filter({ hasText: "Repeat · Move anchor" }).waitFor();
    assert.match(await p.locator(".command-item").first().textContent(), /Bottom right/);

    // 210px Command Mode reflow check
    await p.setViewportSize({ width: 210, height: 560 });
    assert.equal(await p.evaluate(() => document.getElementById("workspace").scrollWidth <= document.getElementById("workspace").clientWidth + 1), true);
    await p.setViewportSize({ width: 380, height: 560 });

    // Press Enter on > to execute Repeat · Move anchor (Bottom right -> anchor 8)
    await p.getByRole("searchbox").press("Enter");
    await p.waitForFunction(() => window.motionRequests.some((x) => x.includes("'anchor','8'")));
    assert.equal(await p.getByRole("searchbox").inputValue(), "");

    // Alt+Shift+R (layout-independent KeyR) repeats Move anchor again
    await p.evaluate(() => {
      window.motionRequests = [];
      document.activeElement?.blur?.();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "К", code: "KeyR", altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    });
    await p.waitForFunction(() => window.motionRequests.some((x) => x.includes("'anchor','8'")));

    // Alt+Enter inside Command Mode opens Quick Options for matching parameterized tool
    await p.getByRole("searchbox").fill(">freeze last");
    await p.getByRole("searchbox").press("Alt+Enter");
    await p.getByRole("heading", { name: "Freeze last frame" }).waitFor();
    await btn(p, "Close").click();
    await p.getByRole("searchbox").fill("");

    // ? (Shift+Slash even on Cyrillic layout) opens Tool guide (detached popup when detachedSettings=true) with Keyboard shortcuts card
    const guidePopPromise = p.waitForEvent("popup");
    await p.evaluate(() => {
      document.activeElement?.blur?.();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: ",", code: "Slash", shiftKey: true, bubbles: true, cancelable: true }));
    });
    const guidePop = await guidePopPromise;
    trackPage(guidePop);
    await guidePop.getByRole("heading", { name: "Tool guide" }).waitFor();
    await guidePop.getByRole("heading", { name: "Keyboard shortcuts" }).waitFor();
    const guideDone = guidePop.waitForEvent("close");
    await guidePop.keyboard.down("Escape").catch((e) => {
      if (!guidePop.isClosed()) throw e;
    });
    await guideDone;

    // Enriched Diagnostic report includes Comp, State, Overrides, Last command, and sanitized Logs
    await btn(p, "Details").click();
    const diagText = await p.getByRole("textbox", { name: "Diagnostic report" }).inputValue();
    assert.match(diagText, /Comp: 1080 × 1920/);
    assert.match(diagText, /State: Dark/);
    assert.match(diagText, /Last command: anchor \(Bottom right\)/);
    await btn(p, "Close").click();

    // Import Settings Merge vs Replace mode radio + live pre-flight diff preview in detached Settings
    await p.evaluate(() => {
      ToolState.data.favorites = ["anchor"];
      ToolState.savePreset("Local Keep", ["anchor", "align"]);
      ToolState.save();
    });
    const mergePopPromise = p.waitForEvent("popup");
    await btn(p, "Settings").click();
    const mWin = await mergePopPromise;
    trackPage(mWin);
    await mWin.getByRole("heading", { name: "Settings" }).waitFor();
    await btn(mWin, "Import settings").click();
    const mergeSnap = {
      format: "AE Tools settings",
      schema: 1,
      productVersion,
      appearance: { theme: "Light", gap: 2 },
      layout: { favorites: ["sequence"] },
      tools: { sequence: { overlap: 9 } },
      presets: { "custom.pack": { name: "Pack Set", ids: ["sequence"] } },
    };
    await mWin.getByRole("textbox", { name: "Import settings JSON" }).fill(JSON.stringify(mergeSnap));
    await mWin.waitForFunction(() => document.querySelector(".import-preview")?.textContent.includes("(Replace)"));
    await radio(mWin, "Merge into current").click();
    await mWin.waitForFunction(() => document.querySelector(".import-preview")?.textContent.includes("(Merge)"));
    assert.match(await mWin.locator(".import-preview").textContent(), /1 tool.*1 preset/);
    await btn(mWin, "Apply settings").click();
    await mWin.getByText("Settings merged into workspace.").waitFor();
    await p.waitForFunction(() => ToolState.data.favorites.includes("anchor") && ToolState.data.favorites.includes("sequence") && Object.hasOwn(ToolState.data.presets, "custom.local-keep") && Object.hasOwn(ToolState.data.presets, "custom.pack") && ToolState.data.params.sequence?.overlap === 9);
    const mergeDone = mWin.waitForEvent("close");
    await mWin.keyboard.down("Escape").catch((e) => {
      if (!mWin.isClosed()) throw e;
    });
    await mergeDone;

    // Nightly regression pack (AE-1, AE-3, AE-4, AE-5, AE-6, AE-7, AE-8, AE-9)
    // AE-1: .align-ref.is-checked toggles cleanly without CSS :has()
    await p.locator(".align-ref input").nth(1).click();
    assert.equal(await p.locator(".align-ref.is-checked").count(), 1);
    assert.equal(await p.locator(".align-ref").nth(1).evaluate((n) => n.classList.contains("is-checked")), true);
    await p.locator(".align-ref input").nth(0).click();

    // AE-8: Global dock shortcuts ignore keys while activeOverlay (preset menu) is open
    await p.locator("#favorites").click({ modifiers: ["Alt"] });
    await p.locator(".select-popover").waitFor();
    await p.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true, bubbles: true, cancelable: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "/", code: "Slash", bubbles: true, cancelable: true }));
    });
    assert.equal(await p.locator(".select-popover").isVisible(), true);
    assert.equal(await p.evaluate(() => document.activeElement === document.getElementById("search")), false);
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".select-popover").count(), 0);

    // AE-3, AE-4, AE-5, AE-6, AE-7, AE-9 inside detached Settings popup
    const regPopPromise = p.waitForEvent("popup");
    await btn(p, "Settings").click();
    const rWin = await regPopPromise;
    trackPage(rWin);
    await rWin.setViewportSize({ width: 780, height: 650 });
    await rWin.getByRole("heading", { name: "Settings" }).waitFor();

    // AE-3: Extended slider freezes drag bounds during pointer drag (no exponential collapse) + numeric mid-typing keeps input intact
    const rTileSpin = rWin.getByRole("spinbutton", { name: "Button size (px) exact value" });
    const rTileRange = rWin.getByRole("slider", { name: "Button size (px)" });
    await rTileSpin.fill("300");
    const maxBeforeDrag = await rTileRange.evaluate((r) => Number(r.max));
    assert.ok(maxBeforeDrag > 100, "extended slider rail max should expand for 300px");
    const dragCheck = await rTileRange.evaluate((r) => {
      const startMax = Number(r.max);
      r.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      r.value = String(startMax - 80);
      r.dispatchEvent(new Event("input", { bubbles: true }));
      const maxDuringDrag = Number(r.max);
      const valDuringDrag = Number(r.value);
      window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
      const maxAfterDrag = Number(r.max);
      return { startMax, maxDuringDrag, valDuringDrag, maxAfterDrag };
    });
    assert.equal(dragCheck.maxDuringDrag, dragCheck.startMax);
    assert.equal(dragCheck.valDuringDrag, dragCheck.startMax - 80);
    assert.ok(dragCheck.maxAfterDrag < dragCheck.startMax);
    await btn(rWin, "Reset Button size (px)").click();

    // AE-4 & AE-6 & AE-9: Color popover fits without clipping Done, invalid .hex gets danger styling, Reset palette focuses visible summary
    await rWin.locator("summary").filter({ hasText: "Colors" }).click();
    const bgHex = rWin.getByRole("textbox", { name: "Background hex" });
    await bgHex.fill("bad-hex");
    await bgHex.press("Enter");
    assert.equal(await bgHex.getAttribute("aria-invalid"), "true");
    assert.notEqual(await bgHex.evaluate((el) => getComputedStyle(el).outlineStyle), "none");
    const rBgSwatch = rWin.getByRole("button", { name: "Background color" });
    await rBgSwatch.click();
    const rPicker = rWin.getByRole("dialog", { name: "Background color picker" });
    await rPicker.waitFor();
    const pickerFits = await rPicker.evaluate((el) => el.scrollHeight <= el.clientHeight + 2);
    assert.equal(pickerFits, true, "Color popover should not clip Done on 650px Settings window");
    await rWin.keyboard.press("Escape");
    await btn(rWin, "Reset palette").click();
    assert.equal(await rWin.evaluate(() => document.activeElement?.tagName === "SUMMARY" && document.activeElement.getClientRects().length > 0), true);

    // AE-9: Switching from scrolled Appearance to Animation resets scrollTop to 0
    await rWin.evaluate(() => { document.getElementById("sheetBody").scrollTop = 240; });
    await btn(rWin, "Animation").click();
    assert.equal(await rWin.evaluate(() => document.getElementById("sheetBody").scrollTop), 0);

    // AE-7: LIFO Escape in Tool options search clears filter first without closing Settings, and .has-guide-search is set
    await btn(rWin, "Tool options").click();
    assert.equal(await rWin.evaluate(() => document.getElementById("sheetBody").classList.contains("has-guide-search")), true);
    const optSearch = rWin.getByRole("searchbox", { name: "Filter tool options" });
    await optSearch.fill("align");
    await optSearch.press("Escape");
    assert.equal(rWin.isClosed(), false);
    assert.equal(await optSearch.inputValue(), "");

    // AE-7: LIFO Escape on Layout saveRow Cancel button closes saveRow without closing Settings
    await btn(rWin, "Layout").click();
    await btn(rWin, "Save preset…").click();
    const cancelSave = rWin.locator(".preset-save-row button", { hasText: "Cancel" });
    await cancelSave.focus();
    await rWin.keyboard.press("Escape");
    assert.equal(rWin.isClosed(), false);
    assert.equal(await rWin.locator(".preset-save-row").isHidden(), true);

    // AE-5: Mid-width 645/680px at --font:16px does not overflow .pref-nav
    await btn(rWin, "Appearance").click();
    await rWin.getByRole("spinbutton", { name: "Text size (px) exact value" }).fill("16");
    for (const width of [645, 680]) {
      await rWin.setViewportSize({ width, height: 650 });
      const navOk = await rWin.evaluate(() => {
        const nav = document.getElementById("prefNav");
        return nav.scrollWidth <= window.innerWidth + 1;
      });
      assert.equal(navOk, true, ".pref-nav overflowed at " + width + "px under font=16");
    }
    await btn(rWin, "Reset appearance").click();
    const regDone = rWin.waitForEvent("close");
    await rWin.keyboard.down("Escape").catch((e) => {
      if (!rWin.isClosed()) throw e;
    });
    await regDone;

    // AET-3: Ctrl+Shift+K and IME-composing events must not hijack dock search into Command Mode
    await p.evaluate(() => {
      document.getElementById("search").value = "";
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "K", code: "KeyK", ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true, isComposing: true, bubbles: true, cancelable: true }));
    });
    assert.equal(await p.locator("#search").inputValue(), "");

    await require("./saved-library-browser")(browser, trackPage);
    await require("./r3-browser")(browser, trackPage);
    assert.deepEqual(errors, []);
    console.log("Dock interactions, control semantics, themed popovers, slider resets, default promotion, transition timing, motion editor, saved library and responsive sizing passed at 210–925 px.");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});