"use strict";

document.documentElement.classList.add("js");

const API = "https://portfolio.louisablq.workers.dev";
const CACHE_KEY = "mycyber-editorial-v1";
const CACHE_TTL = 5 * 60 * 1000;
const LOCAL_CERTIFICATES = new Set([
  "mastercard cybersecurity", "cybersecurity", "ethical hacker", "ccep",
  "certified cybersecurity educator professional (ccep)",
  "active defense & cyber deception", "acs ctf",
]);
const defaultProjects = document.getElementById("project-list").innerHTML;
const defaultPosts = document.getElementById("post-list").innerHTML;
let showingCMSProjects = false;
let showingCMSPosts = false;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function webURL(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value, location.href);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

document.getElementById("year").textContent = new Date().getFullYear();

const menuToggle = document.querySelector(".menu-toggle");
const navigation = document.getElementById("site-nav");
function closeMenu() {
  menuToggle.setAttribute("aria-expanded", "false");
  navigation.classList.remove("is-open");
}
menuToggle.addEventListener("click", () => {
  const open = menuToggle.getAttribute("aria-expanded") !== "true";
  menuToggle.setAttribute("aria-expanded", String(open));
  navigation.classList.toggle("is-open", open);
});
navigation.addEventListener("click", event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  closeMenu();
  if (matchMedia("(max-width: 760px)").matches) {
    const section = document.querySelector(link.hash);
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
  }
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menuToggle.focus();
  }
});
matchMedia("(min-width: 761px)").addEventListener("change", closeMenu);

const readingProgress = document.getElementById("reading-progress");
let progressFrame = 0;
function updateProgress() {
  cancelAnimationFrame(progressFrame);
  progressFrame = requestAnimationFrame(() => {
    const distance = document.documentElement.scrollHeight - innerHeight;
    const progress = distance > 0 ? Math.min(1, Math.max(0, scrollY / distance)) : 0;
    readingProgress.style.transform = `scaleX(${progress})`;
  });
}
window.addEventListener("scroll", updateProgress, { passive: true });
window.addEventListener("resize", updateProgress);
if ("ResizeObserver" in window) new ResizeObserver(updateProgress).observe(document.body);
updateProgress();

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      navigation.querySelectorAll("a").forEach(link => {
        if (link.hash === `#${entry.target.id}`) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      });
    }
  }, { rootMargin: "-20% 0px -65% 0px" });
  document.querySelectorAll("main > section").forEach(section => observer.observe(section));
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const entranceObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("arrived");
        entranceObserver.unobserve(entry.target);
      }
    }, { threshold: .1 });
    document.querySelectorAll(".section-heading, .about-heading, .approach-heading").forEach(element => {
      entranceObserver.observe(element);
    });
  }
}

document.querySelectorAll("dialog").forEach(dialog => {
  dialog.querySelector("[data-close-dialog]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const focusable = [...dialog.querySelectorAll("a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled)")]
      .filter(element => element.getClientRects().length && element.tabIndex >= 0);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
});

const certificateDialog = document.getElementById("certificate-dialog");
const certificateImage = document.getElementById("certificate-image");
let certificateItems = [];
let certificateIndex = 0;
certificateImage.addEventListener("error", () => {
  certificateImage.hidden = true;
  document.getElementById("certificate-error").hidden = false;
});
function showCertificate(index) {
  certificateIndex = (index + certificateItems.length) % certificateItems.length;
  const certificate = certificateItems[certificateIndex];
  document.getElementById("certificate-title").textContent = certificate.title;
  document.getElementById("certificate-issuer").textContent = certificate.issuer;
  document.getElementById("certificate-error").hidden = true;
  document.getElementById("certificate-original").href = certificate.image;
  document.getElementById("certificate-position").textContent =
    `${String(certificateIndex + 1).padStart(2, "0")} / ${String(certificateItems.length).padStart(2, "0")}`;
  certificateImage.hidden = false;
  certificateImage.alt = certificate.title;
  certificateImage.src = certificate.image;
}
document.getElementById("credential-list").addEventListener("click", event => {
  const button = event.target.closest("a[data-image]");
  if (!button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const links = [...document.querySelectorAll("#credential-list a[data-image]")];
  certificateItems = links.map(link => ({
    title: link.querySelector(".credential-title").textContent,
    issuer: link.dataset.issuer,
    image: link.dataset.image,
  }));
  showCertificate(links.indexOf(button));
  certificateDialog.showModal();
});
document.getElementById("certificate-prev").addEventListener("click", () => showCertificate(certificateIndex - 1));
document.getElementById("certificate-next").addEventListener("click", () => showCertificate(certificateIndex + 1));
certificateDialog.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    showCertificate(certificateIndex + (event.key === "ArrowRight" ? 1 : -1));
  }
});

document.getElementById("project-list").addEventListener("click", event => {
  const button = event.target.closest("[data-case-study]");
  if (!button) return;
  const template = document.getElementById(`case-${button.dataset.caseStudy}`);
  document.getElementById("case-content").replaceChildren(template.content.cloneNode(true));
  const dialog = document.getElementById("case-dialog");
  dialog.showModal();
  dialog.scrollTop = 0;
});

const copyEmail = document.querySelector(".copy-email");
copyEmail.hidden = false;
copyEmail.addEventListener("click", async () => {
  const status = document.getElementById("copy-status");
  const email = document.querySelector(".contact-email").textContent.trim();
  try {
    await navigator.clipboard.writeText(email);
    status.textContent = "Email address copied.";
  } catch (error) {
    console.warn("Portfolio clipboard:", error);
    status.textContent = "Couldn't copy. Select the email address or open your mail app using the link.";
  }
});

const contactDialog = document.getElementById("contact-dialog");
const contactStatus = document.getElementById("contact-status");
const contactForm = document.getElementById("contact-form");
const sendButton = document.getElementById("send-button");
document.querySelectorAll("[data-open-contact]").forEach(button => {
  button.addEventListener("click", () => {
    contactDialog.showModal();
    document.getElementById("contact-email").focus();
  });
});
contactForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (sendButton.disabled) return;
  const email = contactForm.elements.email.value.trim();
  const message = contactForm.elements.message.value.trim();
  const topic = contactForm.elements.topic.value;
  if (!email || !message) {
    contactStatus.textContent = "Please enter your email and a message.";
    contactStatus.className = "error";
    return;
  }
  sendButton.disabled = true;
  contactStatus.className = "";
  contactStatus.textContent = "Sending your message...";
  try {
    const response = await fetch(`${API}/api/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, message: topic ? `Regarding: ${topic}\n\n${message}` : message }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`Contact request failed (${response.status})`);
    contactStatus.textContent = "Message sent. Thanks for reaching out — I'll be in touch.";
    contactStatus.className = "success";
    contactForm.reset();
  } catch (error) {
    console.warn("Portfolio contact:", error);
    contactStatus.textContent = "Your message couldn't be sent. Please try again or use the email link below.";
    contactStatus.className = "error";
  } finally {
    sendButton.disabled = false;
  }
});
contactForm.addEventListener("input", () => {
  if (sendButton.disabled) return;
  contactStatus.textContent = "";
  contactStatus.className = "";
});

function injectProfile(profile) {
  if (!profile) return;
  if (profile.name) {
    document.title = `${profile.name} — Cybersecurity Specialist`;
    document.querySelectorAll("[data-profile-name]").forEach(element => {
      element.textContent = profile.name;
    });
    document.querySelector(".portrait img").alt = profile.name;
    document.querySelector(".portrait figcaption strong").textContent = profile.name;
  }
  if (profile.role) document.getElementById("profile-role").textContent = profile.role;
  if (profile.bio) {
    const parsed = new DOMParser().parseFromString(profile.bio, "text/html");
    document.getElementById("profile-bio").textContent = parsed.body.textContent;
  }
  if (profile.stats?.years) document.getElementById("stat-years").textContent = profile.stats.years;
  if (typeof profile.email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email)) {
    document.querySelectorAll("[data-email]").forEach(link => {
      link.href = `mailto:${profile.email}`;
      link.textContent = profile.email;
    });
  }
  for (const platform of ["github", "linkedin", "twitter"]) {
    let url = webURL(profile[platform]);
    // The CMS still contains the retired GitHub username.
    if (platform === "github" && /^https?:\/\/github\.com\/codelearnwithosman\/?$/i.test(url)) {
      url = "https://github.com/1nt1m4cy";
    }
    if (url) document.querySelectorAll(`[data-social="${platform}"]`).forEach(link => { link.href = url; });
  }
  const cv = document.getElementById("cv-link");
  const cvURL = webURL(profile.cvUrl);
  cv.hidden = !cvURL;
  if (cvURL) cv.href = cvURL;
  const available = profile.available !== false;
  document.querySelectorAll("[data-availability]").forEach(element => {
    element.textContent = available ? "Available for opportunities" : "Not taking new engagements";
    element.closest(".availability").classList.toggle("unavailable", !available);
  });
}

function renderProjects(projects) {
  if (!Array.isArray(projects) || !projects.length) {
    if (showingCMSProjects) document.getElementById("project-list").innerHTML = defaultProjects;
    showingCMSProjects = false;
    return;
  }
  showingCMSProjects = true;
  document.getElementById("project-list").innerHTML = projects.map((project, index) => {
    const url = webURL(project.link);
    const tag = url ? "a" : "article";
    const attributes = url ? `href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer"` : "";
    const stack = Array.isArray(project.stack) ? project.stack : [];
    return `<${tag} ${attributes} class="project cms-project">
      <div class="project-info">
        <div class="project-meta eyebrow"><span>${String(index + 1).padStart(2, "0")} / ${escapeHTML(project.tag || "Project")}</span>${url ? '<span class="project-arrow" aria-hidden="true">↗</span>' : ""}</div>
        <h3>${escapeHTML(project.title)}</h3>
        <p>${escapeHTML(project.description)}</p>
        <div class="project-tags">${stack.map(item => `<span>${escapeHTML(item)}</span>`).join("")}</div>
        ${url ? '<span class="project-destination">Explore the project <span aria-hidden="true">↗</span></span>' : ""}
      </div>
    </${tag}>`;
  }).join("");
}

function renderCertificates(certificates) {
  document.querySelectorAll("[data-cms-certificate]").forEach(element => element.remove());
  if (!Array.isArray(certificates)) return;
  const list = document.getElementById("credential-list");
  const names = new Set(LOCAL_CERTIFICATES);
  for (const certificate of certificates) {
    const name = String(certificate.name || "").trim();
    if (!name || names.has(name.toLowerCase())) continue;
    names.add(name.toLowerCase());
    const image = webURL(certificate.imageUrl);
    const element = document.createElement(image ? "a" : "article");
    element.className = "credential";
    element.dataset.cmsCertificate = "";
    if (image) {
      element.href = image;
      element.dataset.image = image;
      element.dataset.issuer = certificate.issuer || "";
    }
    const detail = [certificate.date, certificate.inProgress ? "In progress" : ""].filter(Boolean).join(" / ");
    element.innerHTML = `${image ? `<span class="credential-preview"><img src="${escapeHTML(image)}" alt="" loading="lazy" width="400" height="280"><span class="preview-action" aria-hidden="true">View original ↗</span></span>` : ""}
      <span class="credential-issuer eyebrow">${escapeHTML(certificate.issuer)}</span>
      <span class="credential-title">${escapeHTML(name)}</span>
      <span class="credential-bottom"><span>${escapeHTML(detail || (image ? "View credential" : "Credential"))}</span>${image ? '<span aria-hidden="true">↗</span>' : ""}</span>`;
    list.insertBefore(element, list.querySelector(".credential-note"));
  }
}

// Keep the CMS editor's rich text without allowing active embedded content.
function articleHTML(html) {
  const fenced = String(html || "").replace(/```(\w*)\n([\s\S]*?)```/g, (_, language, code) =>
    `<pre data-lang="${escapeHTML(language)}"><code>${escapeHTML(code)}</code></pre>`);
  const source = new DOMParser().parseFromString(fenced, "text/html");
  const allowed = new Set(["P", "BR", "H1", "H2", "H3", "H4", "H5", "H6", "STRONG", "B", "EM", "I", "U", "S", "STRIKE", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE", "A", "IMG", "HR", "DIV", "SPAN", "FIGURE", "FIGCAPTION", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH"]);
  const blocked = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "SVG", "MATH", "TEMPLATE"]);
  function clean(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE || blocked.has(node.tagName)) return document.createDocumentFragment();
    const element = allowed.has(node.tagName) ? document.createElement(node.tagName.toLowerCase()) : document.createDocumentFragment();
    if (node.tagName === "A") {
      const href = webURL(node.getAttribute("href"));
      if (href) { element.href = href; element.target = "_blank"; element.rel = "noopener noreferrer"; }
    }
    if (node.tagName === "IMG") {
      const src = webURL(node.getAttribute("src"));
      if (!src) return document.createDocumentFragment();
      element.src = src;
      element.alt = node.getAttribute("alt") || "";
      element.loading = "lazy";
    }
    for (const child of node.childNodes) element.append(clean(child));
    return element;
  }
  const fragment = document.createDocumentFragment();
  for (const node of source.body.childNodes) fragment.append(clean(node));
  return fragment;
}

function openArticle(post) {
  const content = document.getElementById("article-content");
  const cover = webURL(post.coverImage);
  content.innerHTML = `${cover ? `<img class="article-cover" src="${escapeHTML(cover)}" alt="">` : ""}
    <p class="article-meta eyebrow">${escapeHTML(post.tag || "Field notes")}${post.date ? ` / ${escapeHTML(post.date)}` : ""} / ${readingTime(post.content)}</p>
    <h2 class="article-title" id="article-title">${escapeHTML(post.title)}</h2>
    ${post.excerpt ? `<p class="article-lead">${escapeHTML(post.excerpt)}</p>` : ""}
    <div class="article-body"></div>`;
  content.querySelector(".article-body").append(articleHTML(post.content));
  content.querySelectorAll("pre").forEach(pre => {
    const code = pre.textContent;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "Copy code";
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(code);
        button.textContent = "Copied";
      } catch (error) {
        console.warn("Portfolio clipboard:", error);
        button.textContent = "Couldn't copy — select the code";
      }
    });
    pre.append(button);
  });
  const dialog = document.getElementById("article-dialog");
  dialog.showModal();
  dialog.scrollTop = 0;
}

function renderPosts(posts) {
  const list = document.getElementById("post-list");
  const published = Array.isArray(posts) ? posts.filter(post => post.published !== false) : [];
  if (!published.length) {
    if (showingCMSPosts) list.innerHTML = defaultPosts;
    showingCMSPosts = false;
    return;
  }
  showingCMSPosts = true;
  list.replaceChildren();
  for (const [index, post] of published.entries()) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "note";
    button.innerHTML = `<span class="note-number" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>
      <span class="eyebrow note-category">${escapeHTML(post.tag || "Field notes")}${post.date ? `<br>${escapeHTML(post.date)}` : ""}<span class="note-format">${readingTime(post.content)}</span></span>
      <span class="note-copy"><strong>${escapeHTML(post.title)}</strong><span>${escapeHTML(post.excerpt)}</span></span>
      <span class="note-arrow" aria-hidden="true">↗</span>`;
    button.addEventListener("click", () => openArticle(post));
    list.append(button);
  }
}

function readingTime(content) {
  const text = new DOMParser().parseFromString(String(content || ""), "text/html").body.textContent.trim();
  const words = text ? text.split(/\s+/).length : 0;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

function renderContent(data) {
  injectProfile(data.profile);
  renderProjects(data.projects);
  renderCertificates(data.certs);
  renderPosts(data.posts);
}

function cachedContent() {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY));
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) return cached.data;
  } catch (error) {
    console.warn("Portfolio cache unavailable:", error);
  }
  return null;
}

async function loadContent() {
  const cached = cachedContent();
  if (cached) renderContent(cached);
  try {
    const response = await fetch(`${API}/api/all`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Content request failed (${response.status})`);
    const data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid portfolio content");
    renderContent(data);
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), data }));
    } catch (error) {
      console.warn("Portfolio cache unavailable:", error);
    }
  } catch (error) {
    console.warn("Portfolio content:", error);
    const message = cached
      ? "Showing saved content. The latest updates couldn't be loaded."
      : "Live updates are unavailable. You can still explore the selected work above.";
    document.getElementById("project-status").textContent = message;
    document.getElementById("post-status").textContent = cached
      ? message : "Live updates are unavailable. The published GitHub writeup is still available.";
  }
}

loadContent();
