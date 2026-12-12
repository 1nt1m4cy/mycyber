const { test, expect } = require("@playwright/test");
const path = require("node:path");

const emptyContent = { profile: {}, projects: [], posts: [], certs: [] };
const profile = {
  name: "Osman Mohammed Abutazure",
  role: "Cybersecurity Specialist & Ethical Hacker",
  bio: "Independent <strong>security research</strong>.",
  github: "https://github.com/codelearnwithosman",
  email: "abutazure@gmail.com",
  stats: { years: "4+" },
  available: false,
  cvUrl: "https://example.org/resume.pdf",
};

async function mockContent(page, content = emptyContent) {
  await page.route("**/api/all", route => route.fulfill({ json: content }));
}

test("CMS profile updates every availability indicator and fixes the retired GitHub destination", async ({ page }) => {
  await mockContent(page, { ...emptyContent, profile });
  await page.goto("/");
  await expect(page.locator("#profile-bio")).toHaveText("Independent security research.");
  await expect(page.locator("[data-availability]")).toHaveText([
    "Not taking new engagements", "Not taking new engagements",
  ]);
  for (const link of await page.locator('[data-social="github"]').all()) {
    await expect(link).toHaveAttribute("href", "https://github.com/1nt1m4cy");
  }
  await expect(page.locator("#cv-link")).toBeVisible();
  await expect(page.locator("#cv-link")).toHaveAttribute("href", profile.cvUrl);
  await expect(page.locator("#project-list a")).toHaveCount(2);
  await expect(page.locator("#post-list a")).toHaveCount(1);
});

test("CMS projects, certificates, rich text and keyboard article navigation remain usable", async ({ page }) => {
  await mockContent(page, {
    ...emptyContent,
    projects: [
      { title: "Security toolkit", description: "A research toolkit.", tag: "Research", stack: ["Python"], link: "https://example.org/toolkit" },
      { title: "Ongoing research", link: "" },
    ],
    certs: [
      { name: "Ethical Hacker", issuer: "Cisco", imageUrl: "/cert-ethical-hacker.png" },
      { name: "Research training", issuer: "Training provider", imageUrl: "/cert-acs-ctf.jpg" },
      { name: "Training in progress", issuer: "Training provider", inProgress: true },
    ],
    posts: [
      { title: "A field note", tag: "Research", excerpt: "A short summary.", content: '<h2>A finding</h2><p>Some <strong>details</strong>.</p><pre><code>print("hello")</code></pre><img src="/profile.png" onerror="window.injected=true"><script>window.injected=true</script><a href="javascript:alert(1)">unsafe</a>' },
      { title: "Unpublished", published: false },
    ],
  });
  await page.goto("/");
  await expect(page.locator("#project-list a")).toHaveCount(1);
  await expect(page.locator("#project-list article")).toHaveCount(1);
  await expect(page.locator("#credential-list a[data-image]")).toHaveCount(6);
  await expect(page.locator("[data-cms-certificate]")).toHaveCount(2);
  await expect(page.getByText("Training in progress", { exact: true })).toBeVisible();
  await expect(page.getByText("Unpublished", { exact: true })).toHaveCount(0);
  const note = page.getByRole("button", { name: /A field note/ });
  await note.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "A field note" })).toBeVisible();
  await expect(page.locator(".article-body strong")).toHaveText("details");
  await expect(page.locator(".article-body script, .article-body [onerror], .article-body a[href^='javascript:']")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy code" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#article-dialog")).not.toBeVisible();
  await expect(note).toBeFocused();
});

test("all local certificates open, close with Escape, and restore keyboard focus", async ({ page }) => {
  await mockContent(page);
  await page.goto("/");
  for (const certificate of await page.locator("#credential-list a[data-image]").all()) {
    await certificate.click();
    await expect(page.locator("#certificate-dialog")).toBeVisible();
    await expect(page.locator("#certificate-image")).toBeVisible();
    await expect.poll(() => page.locator("#certificate-image").evaluate(image => image.complete && image.naturalWidth > 0)).toBeTruthy();
    await page.keyboard.press("Escape");
    await expect(certificate).toBeFocused();
  }
});

test("contact form validates input, contains focus, sends the expected payload, and reports success", async ({ page }) => {
  await mockContent(page);
  let submitted;
  await page.route("**/api/contact", async route => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  const trigger = page.locator("[data-open-contact]");
  await trigger.click();
  await expect(page.getByLabel("Your email", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  expect(submitted).toBeUndefined();
  await page.getByLabel("Your email", { exact: true }).fill("visitor@example.org");
  await page.getByLabel("Your message", { exact: true }).fill("   ");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator("#contact-status")).toHaveText("Please enter your email and a message.");
  await page.getByLabel("Your message", { exact: true }).fill("A security consultation.");
  for (let index = 0; index < 8; index++) {
    await page.keyboard.press("Tab");
    expect(await page.locator("#contact-dialog").evaluate(dialog => dialog.contains(document.activeElement))).toBeTruthy();
  }
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator("#contact-status")).toContainText("Message sent.");
  expect(submitted).toEqual({ email: "visitor@example.org", message: "A security consultation." });
  await expect(page.getByLabel("Your message", { exact: true })).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("failed contact requests preserve the draft and allow a retry", async ({ page }) => {
  await mockContent(page);
  await page.route("**/api/contact", route => route.fulfill({ status: 503, body: "Unavailable" }));
  await page.goto("/");
  await page.locator("[data-open-contact]").click();
  await page.getByLabel("Your email", { exact: true }).fill("visitor@example.org");
  await page.getByLabel("Your message", { exact: true }).fill("Please get in touch.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator("#contact-status")).toContainText("couldn't be sent");
  await expect(page.getByLabel("Your message", { exact: true })).toHaveValue("Please get in touch.");
  await expect(page.locator("#send-button")).toBeEnabled();
  await expect(page.locator(".direct-email a")).toHaveAttribute("href", "mailto:abutazure@gmail.com");
});

test("failed CMS fetch leaves useful static content and reports that updates are unavailable", async ({ page }) => {
  await page.route("**/api/all", route => route.abort());
  await page.goto("/");
  await expect(page.locator("#project-status")).toContainText("Live updates are unavailable");
  await expect(page.locator("#project-list a")).toHaveCount(2);
  await expect(page.locator("#post-list a")).toHaveCount(1);
  await expect(page.locator("#credential-list a[data-image]")).toHaveCount(5);
  await expect(page.locator("#cv-link")).toBeHidden();
});

test("an empty live CMS response replaces removed cached projects and posts with the curated selection", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("mycyber-editorial-v1", JSON.stringify({
    timestamp: Date.now(),
    data: {
      projects: [{ title: "Removed project", link: "https://example.org" }],
      posts: [{ title: "Removed post" }],
      certs: [],
    },
  })));
  await mockContent(page);
  await page.goto("/");
  await expect(page.locator("#project-list")).not.toContainText("Removed project");
  await expect(page.locator("#post-list")).not.toContainText("Removed post");
  await expect(page.locator("#project-list a")).toHaveCount(2);
  await expect(page.locator("#post-list a")).toHaveCount(1);
});

for (const width of [320, 390, 768, 1440]) {
  test(`visitor layout and navigation work at ${width}px`, async ({ page }) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({ width, height: 960 });
    await mockContent(page);
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    await page.locator(".credential-preview img").evaluateAll(images => {
      images.forEach(image => { image.loading = "eager"; });
    });
    await expect.poll(() => page.locator(".credential-preview img").evaluateAll(images =>
      images.every(image => image.complete && image.naturalWidth > 0))).toBeTruthy();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const brokenAnchors = await page.locator('a[href^="#"]').evaluateAll(links =>
      links.filter(link => !document.getElementById(link.hash.slice(1))).map(link => link.hash));
    expect(brokenAnchors).toEqual([]);
    if (width <= 760) {
      const menu = page.getByRole("button", { name: "Menu" });
      await expect(page.locator("#site-nav")).toBeHidden();
      await menu.click();
      await expect(menu).toHaveAttribute("aria-expanded", "true");
      await page.locator("#site-nav a[href='#certs']").click();
      await expect(menu).toHaveAttribute("aria-expanded", "false");
      await expect(page).toHaveURL(/#certs$/);
      await expect.poll(() => page.locator("#certs").evaluate(element => Math.round(element.getBoundingClientRect().top))).toBeGreaterThanOrEqual(72);
      await menu.click();
      await page.keyboard.press("Escape");
      await expect(menu).toBeFocused();
    } else {
      await page.locator("#site-nav a[href='#skills']").click();
      await expect(page).toHaveURL(/#skills$/);
    }

    await page.locator(".expertise-item").nth(1).locator("summary").click();
    await expect(page.locator(".expertise-item").nth(1)).toHaveAttribute("open", "");
    await page.locator("[data-open-contact]").click();
    const bounds = await page.locator("#contact-dialog").boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await page.keyboard.press("Escape");
    expect(errors).toEqual([]);
    if (process.env.PORTFOLIO_SCREENSHOTS_DIR && [390, 1440].includes(width)) {
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      await page.locator(".credential-preview img").evaluateAll(images => {
        images.forEach(image => { image.loading = "eager"; });
      });
      await expect.poll(() => page.locator(".credential-preview img").evaluateAll(images =>
        images.every(image => image.complete && image.naturalWidth > 0))).toBeTruthy();
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
      await page.screenshot({ path: path.join(process.env.PORTFOLIO_SCREENSHOTS_DIR, `portfolio-${width}.png`), fullPage: true });
      await page.screenshot({ path: path.join(process.env.PORTFOLIO_SCREENSHOTS_DIR, `portfolio-${width}-hero.png`) });
    }
  });
}

test("touch visitors can move between sections, inspect work, and reach the entire contact form", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await mockContent(page);
  await page.goto("http://127.0.0.1:4173");
  await page.getByRole("button", { name: "Menu" }).tap();
  await page.locator('#site-nav a[href="#projects"]').tap();
  await expect(page.getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "false");
  await page.locator('[data-case-study="cohort"]').tap();
  await expect(page.locator("#case-dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close project overview" }).tap();
  await page.locator("[data-open-contact]").tap();
  await page.getByLabel("Your message", { exact: true }).fill("Touch-device inquiry.");
  await page.getByRole("button", { name: "Close message form" }).tap();
  await expect(page.locator("#contact-dialog")).not.toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await context.close();
});

test("content and credential source links remain available without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4173");
  await expect(page.getByRole("heading", { name: "Security is in the details." })).toBeVisible();
  await expect(page.locator("#project-list a")).toHaveCount(2);
  await page.locator(".expertise-item").nth(1).locator("summary").click();
  await expect(page.locator(".expertise-item").nth(1)).toHaveAttribute("open", "");
  await expect(page.locator("[data-email]").first()).toHaveAttribute("href", "mailto:abutazure@gmail.com");
  await expect(page.locator("#credential-list a[data-image]")).toHaveCount(5);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator("#site-nav")).toBeVisible();
  await context.close();
});

test("reduced motion preference disables smooth scrolling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockContent(page);
  await page.goto("/");
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe("auto");
  await expect(page.locator(".arrived")).toHaveCount(0);
});

test("project overviews keep scope honest and return focus without navigating away", async ({ page }) => {
  await mockContent(page);
  await page.goto("/");
  for (const [slug, title, repository] of [
    ["cohort", "Cohort. Following the chain.", "HTB-Cohort"],
    ["trotro", "Trotro Connect. A clearer commute.", "TrotroConnect"],
  ]) {
    const trigger = page.locator(`[data-case-study="${slug}"]`);
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("link")).toHaveAttribute("href", `https://github.com/1nt1m4cy/${repository}`);
    await expect(dialog).toContainText(slug === "cohort" ? "lab writeup" : "independent prototype");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});

test("a late empty CMS response preserves the project opener for focus restoration", async ({ page }) => {
  let releaseContent;
  const contentReady = new Promise(resolve => { releaseContent = resolve; });
  await page.route("**/api/all", async route => {
    await contentReady;
    await route.fulfill({ json: emptyContent });
  });
  await page.goto("/");
  const trigger = page.locator('[data-case-study="cohort"]');
  await trigger.click();
  await expect(page.locator("#case-dialog")).toBeVisible();
  const response = page.waitForResponse("**/api/all");
  releaseContent();
  await response;
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("mycyber-editorial-v1"))).not.toBeNull();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("credential gallery supports buttons, arrow keys, wraparound, and original downloads", async ({ page }) => {
  await mockContent(page, {
    ...emptyContent,
    certs: [{ name: "Additional training", issuer: "Training provider", imageUrl: "/cert-acs-ctf.jpg" }],
  });
  await page.goto("/");
  const trigger = page.locator("#credential-list a[data-image]").first();
  await trigger.click();
  await expect(page.locator("#certificate-position")).toHaveText("01 / 06");
  await page.getByRole("button", { name: "Next certificate" }).click();
  await expect(page.locator("#certificate-title")).toHaveText("Ethical Hacker");
  await expect(page.locator("#certificate-original")).toHaveAttribute("href", "./cert-ethical-hacker.png");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#certificate-title")).toHaveText("Additional training");
  await expect(page.locator("#certificate-position")).toHaveText("06 / 06");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#certificate-position")).toHaveText("01 / 06");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});

test("a broken credential image offers the original link and the gallery can recover", async ({ page }) => {
  await mockContent(page);
  await page.route("**/cert-mastercard.jpg", route => route.abort());
  await page.goto("/");
  await page.locator("#credential-list a[data-image]").first().click();
  await expect(page.locator("#certificate-error")).toBeVisible();
  await expect(page.locator("#certificate-original")).toHaveAttribute("href", "./cert-mastercard.jpg");
  await page.getByRole("button", { name: "Next certificate" }).click();
  await expect(page.locator("#certificate-error")).toBeHidden();
  await expect(page.locator("#certificate-image")).toBeVisible();
  await expect.poll(() => page.locator("#certificate-image").evaluate(image => image.complete && image.naturalWidth > 0)).toBeTruthy();
});

test("copy email uses the CMS address and reports clipboard failure honestly", async ({ page }) => {
  await mockContent(page, { ...emptyContent, profile: { email: "hello@example.org" } });
  await page.addInitScript(() => {
    window.copiedText = "";
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async text => { window.copiedText = text; },
    } });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Copy email address" }).click();
  await expect(page.locator("#copy-status")).toHaveText("Email address copied.");
  expect(await page.evaluate(() => window.copiedText)).toBe("hello@example.org");
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error("Permission denied"); };
  });
  await page.getByRole("button", { name: "Copy email address" }).click();
  await expect(page.locator("#copy-status")).toContainText("Couldn't copy.");
  await expect(page.locator(".contact-email")).toHaveAttribute("href", "mailto:hello@example.org");
});

test("contact topics preserve typed drafts and include context in the existing API message field", async ({ page }) => {
  await mockContent(page);
  let submitted;
  await page.route("**/api/contact", async route => {
    submitted = route.request().postDataJSON();
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await page.locator("[data-open-contact]").click();
  await page.getByLabel("Your email", { exact: true }).fill("visitor@example.org");
  await page.getByLabel("Your message", { exact: true }).fill("Please assess our application.");
  await page.getByText("Security assessment", { exact: true }).click();
  await expect(page.getByLabel("Your message", { exact: true })).toHaveValue("Please assess our application.");
  await page.keyboard.press("Escape");
  await page.locator("[data-open-contact]").click();
  await expect(page.getByRole("radio", { name: "Security assessment" })).toBeChecked();
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.locator("#contact-status")).toContainText("Message sent.");
  expect(submitted).toEqual({
    email: "visitor@example.org",
    message: "Regarding: Security assessment\n\nPlease assess our application.",
  });
  await expect(page.getByRole("radio", { name: "Say hello" })).toBeChecked();
});

test("reading progress reaches the bottom and reacts to resized content", async ({ page }) => {
  await mockContent(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const progress = () => page.locator("#reading-progress").evaluate(element =>
    new DOMMatrixReadOnly(getComputedStyle(element).transform).a);
  await expect.poll(progress).toBe(0);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect.poll(progress).toBeCloseTo(1, 2);
  await page.evaluate(() => {
    document.querySelectorAll(".expertise-item").forEach(item => { item.open = true; });
    scrollTo(0, document.documentElement.scrollHeight / 2);
  });
  await expect.poll(progress).toBeLessThan(1);
  await expect.poll(progress).toBeGreaterThan(0);
});

for (const width of [320, 390, 1440]) {
  test(`new project and gallery dialogs fit at ${width}px without hidden content`, async ({ page }) => {
    await mockContent(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/");
    await page.locator('[data-case-study="trotro"]').click();
    await expect(page.locator("#case-dialog")).toBeVisible();
    expect(await page.locator("#case-dialog").evaluate(element => element.scrollWidth <= element.clientWidth)).toBeTruthy();
    await page.locator("#case-dialog a").scrollIntoViewIfNeeded();
    await expect(page.locator("#case-dialog a")).toBeInViewport();
    await page.keyboard.press("Escape");
    await page.locator("#credential-list a[data-image]").first().click();
    expect(await page.locator("#certificate-dialog").evaluate(element => element.scrollWidth <= element.clientWidth)).toBeTruthy();
    await page.getByRole("button", { name: "Next certificate" }).click();
    await expect(page.locator("#certificate-title")).toHaveText("Ethical Hacker");
  });
}
