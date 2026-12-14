// Runs before first paint (render-blocking, a few bytes, cached immutably). It marks
// that JavaScript is on, so CMS-driven sections show skeletons while they wait for live
// content, and it hides the prerendered home page on full-page writeup links until the
// reader takes over. If the app never starts, .js-late releases the build snapshot.
(function (root) {
  root.classList.add("js");
  if (/[?&]read=/.test(location.search)) root.classList.add("js-read");
  setTimeout(function () {
    root.classList.add("js-late");
  }, 6000);
})(document.documentElement);
