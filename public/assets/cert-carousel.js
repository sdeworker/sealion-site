(() => {
  const carousel = document.querySelector("[data-cert-carousel]");
  if (!carousel) return;

  const track = carousel.querySelector("[data-cert-track]");
  const certificates = Array.from(track.querySelectorAll(".cert"));
  const controls = carousel.querySelector("[data-cert-controls]");
  const toggle = controls.querySelector("[data-cert-toggle]");
  const pageLabel = controls.querySelector("[data-cert-page]");
  const announcement = carousel.querySelector("[data-cert-announcement]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let autoplay = !reducedMotion.matches;
  let inView = !("IntersectionObserver" in window);
  let visibleCount = 1;
  let page = 0;
  let stops = [0];
  let timer;
  let scrollTimer;

  function updatePage(announce) {
    const label = pageLabel.dataset.format
      .replace("{page}", String(page + 1))
      .replace("{pages}", String(stops.length));
    pageLabel.textContent = label;
    carousel.dataset.page = String(page + 1);
    if (announce) announcement.textContent = label;
  }

  function scheduleAdvance() {
    window.clearTimeout(timer);
    const running = autoplay && !carousel.matches(":hover") && inView && !document.hidden && stops.length > 1;
    carousel.dataset.running = running ? "true" : "false";
    if (running) timer = window.setTimeout(() => moveTo(page + 1, false), 5000);
  }

  function updatePlayback() {
    carousel.dataset.autoplay = autoplay ? "on" : "off";
    toggle.setAttribute("aria-label", autoplay ? toggle.dataset.pauseLabel : toggle.dataset.resumeLabel);
    toggle.querySelector("[data-cert-toggle-text]").textContent =
      autoplay ? toggle.dataset.pauseText : toggle.dataset.resumeText;
    scheduleAdvance();
  }

  function moveTo(index, announce) {
    const next = (index + stops.length) % stops.length;
    const wrap = Math.abs(next - page) > 1;
    page = next;
    window.clearTimeout(scrollTimer);
    track.scrollTo({
      left: stops[page],
      behavior: reducedMotion.matches || wrap ? "instant" : "smooth"
    });
    updatePage(announce);
    scheduleAdvance();
  }

  function synchronizePage() {
    let nearest = 0;
    for (let index = 1; index < stops.length; index += 1) {
      if (Math.abs(stops[index] - track.scrollLeft) < Math.abs(stops[nearest] - track.scrollLeft)) {
        nearest = index;
      }
    }
    page = nearest;
    updatePage(false);
  }

  function measure() {
    const firstCertificate = page * visibleCount;
    visibleCount = Number.parseInt(getComputedStyle(carousel).getPropertyValue("--cert-visible"), 10) || 1;
    const firstLeft = certificates[0].getBoundingClientRect().left;
    const maximum = track.scrollWidth - track.clientWidth;
    stops = [];
    for (let index = 0; index < certificates.length; index += visibleCount) {
      stops.push(Math.min(maximum, certificates[index].getBoundingClientRect().left - firstLeft));
    }
    page = Math.min(Math.floor(firstCertificate / visibleCount), stops.length - 1);
    track.scrollTo({left: stops[page], behavior: "instant"});
    updatePage(false);
    scheduleAdvance();
  }

  controls.querySelector("[data-cert-prev]").addEventListener("click", () => moveTo(page - 1, true));
  controls.querySelector("[data-cert-next]").addEventListener("click", () => moveTo(page + 1, true));
  toggle.addEventListener("click", () => {
    autoplay = !autoplay;
    updatePlayback();
  });

  carousel.addEventListener("mouseenter", () => {
    track.scrollTo({left: track.scrollLeft, behavior: "instant"});
    synchronizePage();
    scheduleAdvance();
  });
  carousel.addEventListener("mouseleave", scheduleAdvance);
  carousel.addEventListener("focusin", (event) => {
    if (autoplay && event.target.matches(":focus-visible")) {
      autoplay = false;
      updatePlayback();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (!carousel.matches(":hover") && !carousel.contains(document.activeElement)) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (document.querySelector(".lb-overlay.open")) return;
    event.preventDefault();
    moveTo(page + (event.key === "ArrowRight" ? 1 : -1), true);
  });

  // Keep the requested page while the track animates. Reading an intermediate
  // scroll position can otherwise send a quick reverse keystroke to the last page.
  if ("onscrollend" in track) {
    track.addEventListener("scrollend", synchronizePage);
  } else {
    track.addEventListener("scroll", () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(synchronizePage, 300);
    }, {passive: true});
  }
  track.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") {
      autoplay = false;
      updatePlayback();
    }
  });

  reducedMotion.addEventListener("change", (event) => {
    if (event.matches) {
      autoplay = false;
      updatePlayback();
    }
  });
  document.addEventListener("visibilitychange", scheduleAdvance);
  window.addEventListener("resize", measure);

  carousel.classList.add("is-enhanced");
  carousel.tabIndex = 0;
  controls.hidden = false;
  carousel.querySelector("[data-cert-hint]").hidden = false;
  measure();
  updatePlayback();

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      inView = entries[0].isIntersecting;
      scheduleAdvance();
    }, {threshold: .1});
    observer.observe(carousel);
  }
})();
