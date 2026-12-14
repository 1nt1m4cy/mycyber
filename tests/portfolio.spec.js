import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const snapshot = JSON.parse(readFileSync(new URL("../content.json", import.meta.url), "utf8"));
const clone = () => structuredClone(snapshot);
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "Content-Type" };

async function mockApi(page, { content = snapshot, contact } = {}) {
  const posted = [];
  await page.route("**/api/**", async route => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    if (path === "/api/all") return route.fulfill({ json: content, headers: cors });
    if (path === "/api/contact") {
      posted.push(req.postDataJSON());
      const reply = contact ?? { status: 201, json: { ok: true } };
      if (reply.abort) return route.abort("failed");
      return route.fulfill({ status: reply.status, json: reply.json, headers: cors });
    }
    return route.fulfill({ status: 404, json: { error: "Not found" }, headers: cors });
  });
  return posted;
}

// Fails the test on any console error, uncaught exception, CSP or Trusted Types violation.
function watchErrors(page) {
  const errors = [];
  page.on("console", m => {
    if (m.type() === "error" || /Content Security Policy|TrustedHTML|Trusted Type/i.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", e => errors.push(String(e)));
  return errors;
}

async function noHorizontalOverflow(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("delivery", () => {
  test.use({ javaScriptEnabled: false });

  test("ships prerendered, script-free markup with strict security headers", async ({ request }) => {
    const res = await request.get("/");
    expect(res.status()).toBe(200);
    const csp = res.headers()["content-security-policy"];
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("require-trusted-types-for 'script'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["x-frame-options"]).toBe("DENY");

    const html = await res.text();
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>/i);
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    expect(ld).toMatchObject({ "@type": "Person", name: snapshot.profile.name, jobTitle: snapshot.profile.role });
    expect(ld.sameAs.every(u => u.startsWith("https://"))).toBe(true);
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).not.toContain("<!--app-->");
    expect(html).toContain(snapshot.profile.role.replace("&", "&amp;"));
    for (const cert of snapshot.certs) expect(html).toContain(cert.name.replace("&", "&amp;"));
    for (const project of snapshot.projects) expect(html).toContain(project.title.replace("&", "&amp;"));
  });

  test("social crawlers can read the card and fetch the signature without JavaScript", async ({ page, request }) => {
    await page.goto("/");
    const meta = selector => page.locator(`head meta[${selector}]`).getAttribute("content");
    const title = await meta('property="og:title"');
    const description = await meta('property="og:description"');
    const image = new URL(await meta('property="og:image"'));
    expect(title).toContain(snapshot.profile.name);
    expect(description).toContain("case studies");
    expect(image.href).toBe("https://mycyber.is-a.dev/assets/signature-preview-4761dfd8f52c.jpg");
    expect(await meta('name="twitter:title"')).toBe(title);
    expect(await meta('name="twitter:description"')).toBe(description);
    expect(await meta('name="twitter:image"')).toBe(image.href);
    expect(await meta('name="twitter:card"')).toBe("summary_large_image");

    const jpeg = await request.get(image.pathname);
    expect(jpeg.status()).toBe(200);
    expect(jpeg.headers()["content-type"]).toMatch(/^image\/jpeg\b/);
    expect((await jpeg.body()).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  });

  test("unknown paths get a real 404 page without scripts", async ({ request }) => {
    const res = await request.get("/does-not-exist");
    expect(res.status()).toBe(404);
    const html = await res.text();
    expect(html).toContain("This page doesn't exist.");
    expect(html).not.toMatch(/<script/i);
  });

  test("source files and headers file are not served", async ({ request }) => {
    for (const path of ["/_headers", "/src/main.tsx", "/package.json", "/content.json", "/.git/config"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  test("content-hashed image assets are cached immutably", async ({ request }) => {
    for (const [path, contentType] of [
      ["/assets/identity-1nt1m4cy-480-03e7797c2fdb.webp", /^image\/webp/],
      ["/assets/profile-640-ca4b5926c131.webp", /^image\/webp/],
      ["/assets/signature-preview-4761dfd8f52c.jpg", /^image\/jpeg/],
      ["/assets/cohort-cover-f1357453a5d7.webp", /^image\/webp/],
    ]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      expect(response.headers()["content-type"]).toMatch(contentType);
      expect(response.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
      expect((await response.body()).byteLength).toBeGreaterThan(1000);
    }
  });
});

for (const [name, viewport] of [["desktop", DESKTOP], ["phone", PHONE]]) {
  test.describe(`${name} page`, () => {
    test.use({ viewport, ...(name === "phone" ? { isMobile: true, hasTouch: true } : {}) });

    test("hydrates cleanly and matches the published content", async ({ page }) => {
      const errors = watchErrors(page);
      await mockApi(page);
      await page.goto("/");
      const p = snapshot.profile;
      await expect(page.locator(".hero__role")).toHaveText(p.role);
      await expect(page.locator(".hero__bio")).toHaveText(p.bio);
      await expect(page.locator(".about__text p")).toHaveText(p.about.split(/\n\s*\n/));
      await expect(page.locator(".langs")).not.toContainText(/\b(expert|advanced|intermediate)\b/i);
      await expect(page.locator(".langs dt").filter({ hasText: /^Python$/ })).toBeVisible();
      await expect(page.locator(".langs dd").filter({ hasText: "data parsing" })).toBeVisible();
      await expect(page.locator(".contact__lede")).toHaveText(p.availability);
      await expect(page.locator(".contact__email")).toHaveAttribute("href", `mailto:${p.email}`);
      await expect(page.locator(".identity__handle")).toHaveText(p.handle);
      await expect(page.locator(".projects > li")).toHaveCount(snapshot.projects.length);
      await expect(page.locator(".posts > li")).toHaveCount(Math.min(snapshot.posts.filter(x => x.published !== false).length, 6));
      await expect(page.locator(".cert-item")).toHaveCount(snapshot.certs.length);
      await expect(page.locator('[data-stat="certs"], .facts__item').filter({ hasText: "Certifications" }).locator("dd")).toHaveText(
        String(snapshot.certs.filter(c => !c.inProgress).length),
      );
      await expect(page.locator("footer")).toContainText(String(new Date().getFullYear()));
      await noHorizontalOverflow(page);
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });

    test("loads only the correctly proportioned portrait for the screen", async ({ page }) => {
      const portraits = [];
      page.on("request", request => {
        const path = new URL(request.url()).pathname;
        if (["/assets/profile-6a0873e9f2d9.webp", "/assets/profile-640-ca4b5926c131.webp", "/assets/avatar-1nt1m4cy-222686e18717.webp"].includes(path)) portraits.push(path);
      });
      await mockApi(page);
      await page.goto("/");
      const photo = page.locator(".hero__portrait img");
      await expect(photo).toHaveAccessibleName(`Portrait of ${snapshot.profile.name}`);
      const image = await photo.evaluate(async img => {
        await img.decode();
        const rect = img.getBoundingClientRect();
        return {
          source: new URL(img.currentSrc).pathname,
          naturalRatio: img.naturalWidth / img.naturalHeight,
          renderedRatio: rect.width / rect.height,
        };
      });
      const versionedExpected = name === "phone" ? "/assets/avatar-1nt1m4cy-222686e18717.webp" : "/assets/profile-640-ca4b5926c131.webp";
      expect(image.source).toBe(versionedExpected);
      expect(image.naturalRatio).toBeCloseTo(name === "phone" ? 1 : 4 / 5, 2);
      expect(image.renderedRatio).toBeCloseTo(image.naturalRatio, 2);
      expect(portraits).toEqual([versionedExpected]);
      const aboutImage = page.locator(".identity img");
      await expect(aboutImage).toHaveAttribute("loading", "eager");
      await aboutImage.evaluate(img => img.decode());
      await expect.poll(() => aboutImage.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
      await expect(aboutImage).toHaveAttribute("src", "/assets/identity-1nt1m4cy-40d5e8c9bb54.jpg");
      await noHorizontalOverflow(page);
    });

    test("the portrait opens full size and closes back to the page", async ({ page }) => {
      await mockApi(page);
      await page.goto("/");
      const name = snapshot.profile.name;
      const portrait = page.getByRole("button", { name: `View portrait of ${name}` });
      const viewer = page.getByRole("dialog", { name: `Portrait of ${name}` });
      const close = viewer.getByRole("button", { name: "Close portrait" });
      await expect(viewer).toHaveCount(0);
      await portrait.click();
      await expect(viewer).toBeVisible();
      await expect(close).toBeFocused();
      await expect(viewer.locator("figcaption")).toContainText(name);
      const photo = viewer.locator("img");
      await expect.poll(() => photo.evaluate(img => img.complete && img.naturalWidth)).toBeGreaterThan(0);
      const box = await photo.evaluate(img => {
        const r = img.getBoundingClientRect();
        return { ratio: r.width / r.height, natural: img.naturalWidth / img.naturalHeight, inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth };
      });
      expect(box.ratio).toBeCloseTo(box.natural, 2);
      expect(box.inView).toBe(true);
      await close.click();
      await expect(viewer).toBeHidden();
      await expect(portrait).toBeFocused();
      await portrait.click();
      await expect(viewer).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(viewer).toBeHidden();
      await noHorizontalOverflow(page);
    });

    test("every social link points at the profile's destinations and opens safely", async ({ page }) => {
      await mockApi(page);
      await page.goto("/");
      for (const link of await page.locator('a[target="_blank"]').all()) {
        await expect(link).toHaveAttribute("rel", /noopener/);
        await expect(link).toHaveAttribute("rel", /noreferrer/);
      }
      await expect(page.locator(".quick a[aria-label=GitHub]")).toHaveAttribute("href", snapshot.profile.github);
      await expect(page.locator(".quick a[aria-label=LinkedIn]")).toHaveAttribute("href", snapshot.profile.linkedin);
      const twitter = page.locator(`a[href="${snapshot.profile.twitter}"]`);
      await expect(twitter).toHaveCount(1);
      await expect(twitter).toHaveAccessibleName("Twitter");
      await expect(twitter.locator("svg")).toBeVisible();
      if (name === "phone") await expect(twitter.getByText("Twitter")).toBeVisible();
    });

    test("the CV is offered from the hero, about and contact sections and downloads as a PDF", async ({ page, request }) => {
      await mockApi(page);
      await page.goto("/");
      const file = snapshot.profile.cvUrl;
      expect(file).toBe("/Osman-Mohammed-Abutazure-CV.pdf");
      for (const area of [".hero__actions", "#about", ".contact__links"]) {
        const link = page.locator(area).getByRole("link", { name: "Download CV" });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute("href", file);
        await expect(link).toHaveAttribute("download", file.slice(1));
      }
      const res = await request.get(file);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toMatch(/application\/pdf/);
      expect((await res.body()).subarray(0, 5).toString()).toBe("%PDF-");
      await noHorizontalOverflow(page);
    });

    test("hovering a social shows the logo's real colours", async ({ page }) => {
      test.skip(name === "phone", "hover styling applies to pointer devices");
      await mockApi(page);
      await page.goto("/");
      for (const [label, glyph] of [["GitHub", "rgb(24, 23, 23)"], ["LinkedIn", "rgb(10, 102, 194)"], ["Twitter", "rgb(0, 0, 0)"]]) {
        const link = page.locator(`.quick a[aria-label=${label}]`);
        await link.hover();
        await expect(link).toHaveCSS("background-color", "rgb(255, 255, 255)");
        await expect(link.locator("svg")).toHaveCSS("color", glyph);
      }
      const contact = page.locator(".contact__links a", { hasText: "LinkedIn" });
      await contact.scrollIntoViewIfNeeded();
      await contact.hover();
      await expect(contact.locator(".plate")).toHaveCSS("color", "rgb(10, 102, 194)");
    });

    test("every certificate image loads", async ({ page, request }) => {
      await mockApi(page);
      await page.goto("/");
      for (const cert of snapshot.certs) {
        for (const url of [cert.imageUrl, cert.thumbUrl].filter(Boolean)) {
          const res = await request.get(url);
          expect(res.status(), url).toBe(200);
          expect(res.headers()["content-type"], url).toMatch(/^image\//);
        }
      }
    });
  });
}

test.describe("certifications on desktop", () => {
  test.use({ viewport: DESKTOP });

  test("list, keyboard selection, filters and the full-size viewer", async ({ page }) => {
    const errors = watchErrors(page);
    await mockApi(page);
    await page.goto("/#certifications");
    const items = page.locator(".cert-item");
    const detail = page.locator(".cert-detail__title");
    await expect(detail).toHaveText(snapshot.certs[0].name);

    await items.nth(0).focus();
    await page.keyboard.press("ArrowDown");
    await expect(detail).toHaveText(snapshot.certs[1].name);
    await expect(items.nth(1)).toBeFocused();
    await expect(items.nth(1)).toHaveAttribute("aria-current", "true");
    await page.keyboard.press("End");
    await expect(detail).toHaveText(snapshot.certs.at(-1).name);
    await page.keyboard.press("Home");
    await expect(detail).toHaveText(snapshot.certs[0].name);

    await items.nth(2).click();
    await expect(detail).toHaveText(snapshot.certs[2].name);
    await items.nth(2).click();
    const viewer = page.locator("dialog.sheet--viewer");
    await expect(viewer).toBeVisible();
    await expect(viewer.locator(".sheet__meta")).toHaveText(`3 / ${snapshot.certs.length}`);
    await expect
      .poll(() => viewer.locator(".viewer__slide").nth(2).locator("img").evaluate(img => img.complete && img.naturalWidth > 0))
      .toBeTruthy();
    await page.keyboard.press("ArrowRight");
    await expect(viewer.locator(".sheet__meta")).toHaveText(`4 / ${snapshot.certs.length}`);
    await page.keyboard.press("Escape");
    await expect(viewer).toBeHidden();
    await expect(detail).toHaveText(snapshot.certs[3].name);
    await expect(items.nth(2)).toBeFocused();

    const offensive = snapshot.certs.filter(c => c.category === "offensive");
    await page.getByRole("button", { name: /^Offensive/ }).click();
    await expect(page.getByRole("button", { name: /^Offensive/ })).toHaveAttribute("aria-pressed", "true");
    await expect(items).toHaveCount(offensive.length);
    await page.getByRole("button", { name: /^All/ }).click();
    await expect(items).toHaveCount(snapshot.certs.length);

    await page.locator(".cert-detail__actions").getByRole("button", { name: "View full size" }).click();
    await expect(viewer).toBeVisible();
    await viewer.getByRole("button", { name: "Close" }).click();
    await expect(viewer).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("credential IDs can be copied", async ({ page }) => {
    await page.addInitScript(() => {
      window.__copied = [];
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async t => void window.__copied.push(t) } });
    });
    await mockApi(page);
    await page.goto("/#certifications");
    const withId = snapshot.certs.findLastIndex(c => c.credentialId);
    expect(withId).toBeGreaterThan(0);
    await page.locator(".cert-item").nth(withId).click();
    await expect(page.locator(".cert-detail__title")).toHaveText(snapshot.certs[withId].name);
    await page.getByRole("button", { name: "Copy credential ID" }).click();
    await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Credential ID copied" })).toBeAttached();
    expect(await page.evaluate(() => window.__copied)).toEqual([snapshot.certs[withId].credentialId]);
    await expect(page.getByRole("button", { name: "Copy credential ID" })).toBeVisible({ timeout: 4000 });
  });
});

test.describe("certifications on a phone", () => {
  test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

  test("tapping a card opens the swipeable viewer", async ({ page }) => {
    const errors = watchErrors(page);
    await mockApi(page);
    await page.goto("/#certifications");
    await expect(page.locator(".cert-detail")).toBeHidden();
    await page.locator(".cert-item").nth(1).tap();
    const viewer = page.locator("dialog.sheet--viewer");
    await expect(viewer).toBeVisible();
    await expect(viewer.locator(".sheet__meta")).toHaveText(`2 / ${snapshot.certs.length}`);
    await viewer.locator(".viewer__track").evaluate(el => el.scrollTo({ left: el.clientWidth * 2, behavior: "instant" }));
    await expect(viewer.locator(".sheet__meta")).toHaveText(`3 / ${snapshot.certs.length}`);
    const box = await viewer.boundingBox();
    expect(box.width).toBeLessThanOrEqual(PHONE.width);
    await viewer.getByRole("button", { name: "Close" }).tap();
    await expect(viewer).toBeHidden();
    await noHorizontalOverflow(page);
    expect(errors).toEqual([]);
  });

  test("the tab bar follows the section in view", async ({ page }) => {
    await mockApi(page);
    await page.goto("/");
    const tabbar = page.getByRole("navigation", { name: "Sections" });
    await expect(tabbar).toBeVisible();
    await tabbar.getByRole("link", { name: "Writeups" }).tap();
    await expect(tabbar.getByRole("link", { name: "Writeups" })).toHaveAttribute("aria-current", "true");
  });
});

test.describe("live content", () => {
  test.use({ viewport: DESKTOP });

  test("new CMS items appear, rich text is sanitised and unsafe URLs are dropped", async ({ page }) => {
    const errors = watchErrors(page);
    const live = clone();
    live.certs.unshift({
      id: "cert-new",
      name: "Brand new credential",
      issuer: "Example Academy",
      date: "2026-12-01",
      category: "appsec",
      credentialId: "NEW-1",
      verifyUrl: "javascript:alert(1)",
      imageUrl: "/cert-acs-ctf.jpg",
      thumbUrl: "/cert-acs-ctf-preview.webp",
    });
    live.posts.unshift({
      id: "post-new",
      title: "Fresh writeup",
      slug: "fresh-writeup",
      excerpt: "A new one.",
      date: "2026-12-02",
      tag: "Web",
      content:
        '<h2 id="x">Recon</h2><p>Found <strong>it</strong>. <a href="https://example.org/ref">ref</a> <a href="javascript:window.pwned=1">bad</a></p>' +
        '<img src="/profile.webp" onerror="window.pwned=1"><script>window.pwned=1</script><iframe src="https://example.org"></iframe>' +
        '<form action="https://evil.example"><input name="q"></form><svg><script>window.pwned=1</script></svg>',
    });
    live.projects[0].link = "javascript:alert(1)";
    await mockApi(page, { content: live });
    await page.goto("/");

    await expect(page.locator(".cert-item").first()).toContainText("Brand new credential");
    await expect(page.locator(".facts__item").filter({ hasText: "Certifications" }).locator("dd")).toHaveText(
      String(live.certs.filter(c => !c.inProgress).length),
    );
    await page.locator(".cert-item").first().click();
    await expect(page.locator(".cert-detail__title")).toHaveText("Brand new credential");
    await expect(page.locator(".cert-detail").getByRole("link", { name: /Verify/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Fresh writeup" }).click();
    const reader = page.getByRole("dialog", { name: "Fresh writeup" });
    await expect(reader).toBeVisible();
    await expect(page).toHaveURL(/\?post=fresh-writeup$/);
    const body = reader.locator(".reader__content");
    await expect(body.locator("strong")).toHaveText("it");
    await expect(body.locator("script, iframe, form, input, svg, [onerror], [id], a[href^='javascript:']")).toHaveCount(0);
    await expect(body.locator('a[href="https://example.org/ref"]')).toHaveAttribute("rel", "noopener noreferrer");
    await expect(reader.getByRole("link", { name: "Read full page", exact: true })).toHaveAttribute("href", "/?read=fresh-writeup");
    await expect(reader.getByRole("link", { name: "Read full page", exact: true })).toHaveAttribute("target", "_blank");
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    await page.keyboard.press("Escape");
    await expect(reader).toBeHidden();
    await expect(page).not.toHaveURL(/post=/);

    await page.locator(".projects .row__link").first().click();
    const projectReader = page.getByRole("dialog", { name: live.projects[0].title });
    await expect(projectReader).toBeVisible();
    await expect(projectReader.locator(".reader__actions a")).toHaveCount(0);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    // DOMPurify parses the hostile markup in an inert document; Chrome still applies
    // the page CSP there and reports the onerror attribute as blocked. Nothing else may fail.
    expect(errors.filter(e => !/^Executing inline event handler .* The action has been blocked\.$/.test(e))).toEqual([]);
  });

  test("a writeup deep link opens the reader", async ({ page }) => {
    const live = clone();
    live.posts.unshift({ id: "p2", title: "Linked writeup", slug: "linked", date: "2026-12-03", content: "<p>Deep linked body.</p>" });
    await mockApi(page, { content: live });
    await page.goto("/?post=linked");
    await expect(page.getByRole("dialog", { name: "Linked writeup" })).toBeVisible();
    await expect(page.locator(".reader__content")).toHaveText("Deep linked body.");
  });

  test("a dedicated writeup page has named previous and next navigation", async ({ page }) => {
    const live = clone();
    live.posts = [
      { id: "p-newer", title: "Newer research", slug: "newer-research", date: "2026-12-04", content: "<p>Newer body.</p>" },
      { id: "p-current", title: "Linked writeup", slug: "linked", date: "2026-12-03", content: "<p><strong>Full page body.</strong></p>" },
      { id: "p-older", title: "Older research", slug: "older-research", date: "2026-12-02", content: "<p>Older body.</p>" },
    ];
    await mockApi(page, { content: live });
    await page.goto("/?read=linked");
    await expect(page.locator(".full-writeup h1")).toHaveText("Linked writeup");
    await expect(page.locator(".full-writeup__body strong")).toHaveText("Full page body.");
    await expect(page.locator(".topbar")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Previous writeup: Newer research", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Next writeup: Older research", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Next writeup: Older research", exact: true }).click();
    await expect(page).toHaveURL(/\?read=older-research$/);
    await expect(page.locator(".full-writeup h1")).toHaveText("Older research");
    await page.getByRole("button", { name: "Previous writeup: Linked writeup", exact: true }).click();
    await expect(page).toHaveURL(/\?read=linked$/);
    await expect(page.locator(".full-writeup h1")).toHaveText("Linked writeup");
    await page.goBack();
    await expect(page.locator(".full-writeup h1")).toHaveText("Older research");
  });

  test("code blocks are coloured by language, keep their exact text and copy it", async ({ page, context }) => {
    const errors = watchErrors(page);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const shell = "$ nmap -sV 10.10.11.5\nPORT   STATE SERVICE\n22/tcp open  ssh";
    const python = 'import os\ndef run(cmd):\n    return os.system(cmd)  # "x" -> y';
    const live = clone();
    live.posts = [{
      id: "p-code", title: "Coloured code", slug: "coloured", date: "2026-12-03",
      content:
        `<pre><code>${shell}</code></pre><pre><code>${python}</code></pre>` +
        '<pre><code>&lt;img src=x onerror="window.pwned=1"&gt;</code></pre>' +
        '<pre>plain <img src="/profile.webp" onerror="window.pwned=1"> text</pre>',
    }];
    await mockApi(page, { content: live });
    await page.goto("/?read=coloured");
    const blocks = page.locator(".full-writeup__body pre");
    await expect(blocks).toHaveCount(4);
    await expect(blocks.nth(0)).toHaveClass("code code--terminal");
    await expect(blocks.nth(0).locator("code")).toHaveText(shell);
    await expect(blocks.nth(0).locator(".t-m")).toHaveText("nmap");
    await expect(blocks.nth(0).locator(".t-ok")).toHaveText("open");
    await expect(blocks.nth(1)).toHaveClass("code code--python");
    await expect(blocks.nth(1).locator("code")).toHaveText(python);
    await expect(blocks.nth(1).locator(".t-k").first()).toHaveText("import");
    await expect(blocks.nth(1).locator(".t-c")).toHaveText('# "x" -> y');
    // Escaped markup stays text; a block that already holds other elements is left alone.
    await expect(blocks.nth(2).locator("code")).toHaveText('<img src=x onerror="window.pwned=1">');
    await expect(blocks.nth(2).locator("img")).toHaveCount(0);
    await expect(blocks.nth(3)).not.toHaveClass(/code--/);
    await expect(blocks.nth(3).locator("[onerror]")).toHaveCount(0);

    const copy = blocks.nth(1).getByRole("button", { name: "Copy python snippet" });
    await copy.click();
    await expect(copy).toHaveText("Copied");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(python);
    expect(await page.evaluate(() => window.pwned)).toBeUndefined();
    expect(errors.filter(e => !/^Executing inline event handler .* The action has been blocked\.$/.test(e))).toEqual([]);
  });

  test("writeup browsing paginates six cards in three columns and preserves cover-image proportions", async ({ page }) => {
    const live = clone();
    live.posts = Array.from({ length: 12 }, (_, i) => ({
      id: `page-${i + 1}`,
      title: `Writeup ${i + 1}`,
      slug: `writeup-${i + 1}`,
      date: `2026-12-${String(12 - i).padStart(2, "0")}`,
      excerpt: `Summary ${i + 1}`,
      content: `<p>Body ${i + 1}</p>`,
      coverImage: i === 0 ? "/shape-image.svg" : "",
    }));
    await page.route("**/shape-image.svg", route => route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200" viewBox="0 0 600 200"><path fill="#26d997" d="M0 200 300 0 600 200z"/></svg>',
    }));
    await mockApi(page, { content: live });
    await page.goto("/");
    const list = page.locator(".posts");
    await expect(list.locator(".row")).toHaveCount(6);
    await expect(page.locator(".posts-pagination")).toContainText("Showing 1–6 of 12");
    await expect(page.locator(".posts + .posts-pagination")).toHaveCount(1);
    const [first, second, third, fourth] = await list.locator(".row").evaluateAll(rows => rows.slice(0, 4).map(r => r.getBoundingClientRect().toJSON()));
    expect(second.top).toBeCloseTo(first.top, 0);
    expect(third.top).toBeCloseTo(first.top, 0);
    expect(second.left).toBeGreaterThan(first.right);
    expect(third.left).toBeGreaterThan(second.right);
    expect(fourth.top).toBeGreaterThanOrEqual(first.bottom);
    const thumbnail = list.locator(".post-cover").first();
    await thumbnail.scrollIntoViewIfNeeded();
    await expect.poll(() => thumbnail.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await thumbnail.evaluate(img => img.decode());
    const thumbnailShape = await thumbnail.evaluate(img => ({
      ratio: img.naturalWidth / img.naturalHeight,
      fit: getComputedStyle(img).objectFit,
      radius: getComputedStyle(img).borderRadius,
    }));
    expect(thumbnailShape).toEqual({ ratio: 3, fit: "contain", radius: "0px" });
    await page.getByRole("button", { name: "Writeup 1" }).click();
    const reader = page.getByRole("dialog", { name: "Writeup 1" });
    const readerImage = reader.locator(".reader__cover");
    await readerImage.evaluate(img => img.decode());
    await expect(readerImage).toHaveJSProperty("naturalWidth", 600);
    await expect(reader.getByRole("link", { name: "Read full page" })).toHaveAttribute("href", "/?read=writeup-1");
    await page.goto("/?read=writeup-1");
    const fullImage = page.locator(".full-writeup__cover img");
    await fullImage.evaluate(img => img.decode());
    const fullShape = await fullImage.evaluate(img => ({
      ratio: img.naturalWidth / img.naturalHeight,
      fit: getComputedStyle(img).objectFit,
      radius: getComputedStyle(img).borderRadius,
    }));
    expect(fullShape).toEqual({ ratio: 3, fit: "contain", radius: "0px" });
    await page.goto("/");
    await page.getByRole("button", { name: "Next writeups", exact: true }).click();
    await expect(list.locator(".row")).toHaveCount(6);
    await expect(list.locator(".row").first()).toContainText("Writeup 7");
    await expect(page.locator(".posts-pagination")).toContainText("Showing 7–12 of 12");
    await expect(page.getByRole("button", { name: "Next writeups", exact: true })).toBeDisabled();
    await expect.poll(() => page.locator("#writeups-title").evaluate(h => Math.round(h.getBoundingClientRect().top))).toBeGreaterThanOrEqual(0);
    await expect(list.locator(".row").first()).toBeInViewport();
    await expect(page).not.toHaveURL(/read=/);
  });

  test("returning from the CMS shows the saved links, cover, dates and profile settings", async ({ page }) => {
    const live = clone();
    await mockApi(page, { content: live });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    const cv = page.locator("#about").getByRole("link", { name: "Download CV" });
    await expect(cv).toHaveAttribute("href", "/Osman-Mohammed-Abutazure-CV.pdf");

    live.profile.cvUrl = "/new-cv.pdf";
    live.profile.available = false;
    live.profile.stats.projects = "12+";
    live.certs[0].date = "2026";
    Object.assign(live.posts[0], {
      date: "2026-07", coverImage: "/cert-nestcon-division-x-preview.webp",
      externalUrl: "https://example.org/article", content: "<p>Body retained by the editor</p>",
    });
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(cv).toHaveAttribute("href", "/new-cv.pdf");
    await expect(cv).toHaveAttribute("download", "new-cv.pdf");
    await expect(page.locator(".contact__lede")).toHaveCount(0);
    await expect(page.locator(".facts__item").filter({ hasText: "Case studies" }).locator("dd")).toHaveText("12+");
    await expect(page.locator(".cert-detail .cert-facts")).toContainText("2026");
    const row = page.locator(".posts .row").first();
    await expect(row.locator("time")).toHaveText("Jul 2026");
    await expect(row.locator("img")).toHaveAttribute("src", live.posts[0].coverImage);
    await row.getByRole("button", { name: live.posts[0].title }).click();
    const reader = page.getByRole("dialog", { name: live.posts[0].title });
    await expect(reader.getByRole("link", { name: "Read the original" })).toHaveAttribute("href", live.posts[0].externalUrl);
    await expect(reader.getByRole("link", { name: "Read full page" })).toHaveAttribute("href", `/?read=${live.posts[0].slug}`);
    await page.keyboard.press("Escape");
    live.profile.cvUrl = "";
    live.posts[0].coverImage = "";
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByRole("link", { name: "Download CV" })).toHaveCount(0);
    await expect(row.locator("img")).toHaveCount(0);
  });

  test("every writeup card has a preview: its cover, else its first screenshot, else its commands", async ({ page }) => {
    const live = clone();
    const base = { date: "2026-12-01", excerpt: "Summary", externalUrl: "" };
    live.posts = [
      { ...base, id: "cover", slug: "cover", title: "With cover", coverImage: "/cover.svg", content: '<p>x</p><img src="/shot-a.svg" alt="">' },
      { ...base, id: "shot", slug: "shot", title: "With screenshot", coverImage: "", content: '<p>Intro</p><p><img src="/shot-b.svg" alt="Nmap"></p><img src="/shot-c.svg" alt="">' },
      { ...base, id: "code", slug: "code", title: "Only commands", coverImage: "", content: "<p>Recon</p><pre><code>$ nmap -sV 10.10.11.5\n\nPORT   STATE SERVICE\n22/tcp open  ssh</code></pre>" },
      { ...base, id: "text", slug: "text", title: "Only prose", coverImage: "", content: "<p>Notes</p>" },
    ];
    await page.route(/\/(cover|shot-[abc])\.svg$/, route => route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="100" fill="#26d997"/></svg>',
    }));
    await mockApi(page, { content: live });
    await page.goto("/");
    const card = title => page.locator(".posts .row").filter({ hasText: title });
    await expect(card("With cover").locator(".post-cover")).toHaveAttribute("src", "/cover.svg");
    await expect(card("With screenshot").locator(".post-cover")).toHaveAttribute("src", "/shot-b.svg");
    await expect(card("Only commands").locator("img")).toHaveCount(0);
    await expect(card("Only commands").locator(".post-term__code")).toContainText("$ nmap -sV 10.10.11.5");
    await expect(card("Only commands").locator(".post-term__code .t-pr")).toHaveText("$ ");
    await expect(card("Only commands").locator(".post-term__code .t-m")).toHaveText("nmap");
    await expect(card("Only prose").locator(".post-term")).toContainText("cat text.md");
    // The thumbnail is decorative: the card title already names the writeup.
    await expect(card("With screenshot").locator(".post-cover")).toHaveAttribute("alt", "");
    // A cover that already appears in the body is not shown twice in the reader.
    live.posts[1].coverImage = "/shot-b.svg";
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await card("With screenshot").getByRole("button", { name: "With screenshot" }).click();
    const reader = page.getByRole("dialog", { name: "With screenshot" });
    await expect(reader.locator(".reader__cover")).toHaveCount(0);
    await expect(reader.locator('img[src="/shot-b.svg"]')).toHaveCount(1);
  });

  test("a refresh never flashes stale or deleted content before the live API answers", async ({ page }) => {
    const live = clone();
    live.posts = [{ id: "fresh", slug: "fresh", title: "Fresh writeup", date: "2026-12-12", excerpt: "New", content: "<p>New</p>" }];
    live.projects = [];
    live.profile.stats = { ...live.profile.stats, writeups: "", projects: "" };
    const stale = snapshot.posts.map(p => p.title);
    expect(stale.length).toBeGreaterThan(1);
    // Records what is actually painted, frame by frame, from the very first frame.
    await page.addInitScript(() => {
      const seen = (window.__seen = new Set());
      const tick = () => {
        for (const el of document.querySelectorAll(".posts .row__title, .facts dd")) {
          if (el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) seen.add(el.textContent.trim());
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    let release;
    const gate = new Promise(r => (release = r));
    await page.route("**/api/**", async route => {
      await gate;
      await route.fulfill({ json: live, headers: cors });
    });
    await page.goto("/", { waitUntil: "load" });
    await page.waitForTimeout(600);
    await expect(page.locator("#writeups .cms")).toBeHidden();
    // Cards keep their outline and shimmer where the text will be.
    await expect(page.locator(".posts .row").first()).toBeVisible();
    const bar = await page.locator(".posts .row__title").first().evaluate(el => {
      const cs = getComputedStyle(el, "::before");
      return { visibility: cs.visibility, width: parseFloat(cs.width), animation: cs.animationName };
    });
    expect(bar).toEqual({ visibility: "visible", width: expect.any(Number), animation: "sk-shimmer" });
    expect(bar.width).toBeGreaterThan(0);
    release();
    await expect(page.locator(".posts .row__title")).toHaveText(["Fresh writeup"]);
    const seen = await page.evaluate(() => [...window.__seen]);
    expect(seen.filter(t => stale.includes(t))).toEqual([]);
    expect(seen).not.toContain(String(snapshot.posts.length));
  });

  test("a refreshed full-page writeup never shows the home page first", async ({ page }) => {
    const slug = snapshot.posts[0].slug;
    await page.addInitScript(() => {
      window.__heroPainted = false;
      const tick = () => {
        const hero = document.querySelector(".hero");
        if (hero?.checkVisibility({ visibilityProperty: true })) window.__heroPainted = true;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    let release;
    const gate = new Promise(r => (release = r));
    await page.route("**/api/**", async route => {
      await gate;
      await route.fulfill({ json: snapshot, headers: cors });
    });
    await page.goto(`/?read=${slug}`, { waitUntil: "load" });
    await page.waitForTimeout(400);
    await expect(page.locator(".full-writeup--skeleton").first()).toBeVisible();
    release();
    await expect(page.locator(".full-writeup h1")).toHaveText(snapshot.posts[0].title);
    expect(await page.evaluate(() => window.__heroPainted)).toBe(false);
  });

  test("a deep link to a missing writeup is dropped once live content settles", async ({ page }) => {
    await mockApi(page);
    await page.goto("/?post=no-such-post");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  for (const [label, response] of [
    ["non-JSON", { body: "<html>oops</html>", contentType: "text/html" }],
    ["incomplete", { json: { profile: snapshot.profile, certs: [] } }],
    ["unreachable", null],
  ]) {
    test(`the published snapshot survives a response that is ${label}`, async ({ page }) => {
      const errors = response ? watchErrors(page) : [];
      await page.route("**/api/all", r => (response ? r.fulfill({ ...response, headers: cors }) : r.abort("failed")));
      await page.goto("/");
      await expect(page.locator(".cert-item")).toHaveCount(snapshot.certs.length);
      await expect(page.locator("#writeups .cms")).toBeVisible();
      await expect(page.locator(".posts .row").first()).toContainText(snapshot.posts[0].title);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("contact form", () => {
  test.use({ viewport: DESKTOP });

  const fill = async (page, { name = "Ada", email = "ada@example.org", message = "I'd like a web application test." } = {}) => {
    await page.getByRole("textbox", { name: "Name" }).fill(name);
    await page.getByRole("textbox", { name: "Email" }).fill(email);
    await page.getByRole("textbox", { name: "Message" }).fill(message);
  };

  test("validates before sending", async ({ page }) => {
    const posted = await mockApi(page);
    await page.goto("/#contact");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator("#c-email-err")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Email" })).toBeFocused();
    await expect(page.getByRole("textbox", { name: "Email" })).toHaveAttribute("aria-invalid", "true");
    await fill(page, { email: "not-an-email", message: "short" });
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator("#c-email-err")).toHaveText("That email address doesn't look right.");
    await expect(page.locator("#c-message-err")).toBeVisible();
    expect(posted).toEqual([]);
  });

  test("sends and confirms", async ({ page }) => {
    const posted = await mockApi(page);
    let finish;
    const reply = new Promise(resolve => { finish = resolve; });
    await page.route("**/api/contact", async route => {
      await reply;
      await route.fallback();
    });
    await page.goto("/#contact");
    await fill(page);
    const topic = page.getByRole("combobox", { name: "What is it about?" });
    for (const target of [page.getByText("What is it about?", { exact: true }), topic]) {
      await target.hover();
      await expect(target).toHaveCSS("cursor", "pointer");
    }
    await topic.selectOption("Training or speaking");
    await page.getByRole("button", { name: "Send message" }).click();
    try {
      await expect(page.getByRole("textbox", { name: "Message" })).toBeDisabled();
      await expect(topic).toBeDisabled();
    } finally {
      finish();
    }
    await expect(page.locator(".form__status")).toHaveText("Thanks, your message is in. I'll reply by email.");
    expect(posted).toEqual([{ name: "Ada", email: "ada@example.org", topic: "Training or speaking", message: "I'd like a web application test.", website: "" }]);
    await expect(page.getByRole("textbox", { name: "Message" })).toHaveValue("");
    await page.getByRole("textbox", { name: "Message" }).fill("A new enquiry");
    await expect(page.locator(".form__status")).toBeEmpty();
  });

  for (const [label, contact, expected] of [
    ["rate limited", { status: 429, json: { error: "Too many requests" } }, /Too many messages/],
    ["rejected", { status: 400, json: { error: "Message must be at least 10 characters" } }, /Message must be at least 10 characters/],
    ["offline", { abort: true }, /Couldn't reach the server/],
  ]) {
    test(`explains a ${label} response`, async ({ page }) => {
      await mockApi(page, { contact });
      await page.goto("/#contact");
      await fill(page);
      await page.getByRole("button", { name: "Send message" }).click();
      await expect(page.locator(".form__status")).toHaveText(expected);
      await expect(page.getByRole("textbox", { name: "Message" })).not.toHaveValue("");
    });
  }
});
