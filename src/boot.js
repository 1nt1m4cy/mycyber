// Runs before first paint (render-blocking, a few bytes, cached immutably). It marks
// that JavaScript is on, so CMS-driven sections can wait for live content, and it hides
// the prerendered home page on full-page writeup links until the reader takes over.
(function (root) {
  root.classList.add("js");
  if (/[?&]read=/.test(location.search)) root.classList.add("js-read");
})(document.documentElement);
