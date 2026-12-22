// Signals the inline <head> failsafe that scripts loaded (keeps .anim reveal styles active)
window.__icmrReady = true;

// Variable declarations
let vid1, vid2;
let isVid1Active = true;
let currentFile = "";
let isFirstLoad = true;

// Pre-define your loop filenames
const loops = {
  night: "night.mp4",
  day: "day.mp4",
  golden: "golden-hour.mp4",
};

// ---------------------------------------------------------------------------
// attemptPlay — plays a video and, if autoplay is blocked, queues a retry
// on the first user gesture instead of logging an error.
// ---------------------------------------------------------------------------
function attemptPlay(videoElement) {
  if (!videoElement) return;

  // Ensure the video has started loading metadata
  if (videoElement.readyState === 0 && videoElement.src) {
    videoElement.load();
  }

  let played = false;
  const doPlay = () => {
    if (played) return;
    played = true;
    videoElement.play().catch(() => {
      // Autoplay blocked — retry once on the first user gesture
      const resume = () => {
        videoElement.play().catch(() => { });
      };
      document.addEventListener("click", resume, { once: true });
      document.addEventListener("touchstart", resume, { once: true });
      document.addEventListener("keydown", resume, { once: true });
    });
  };

  // If not enough data is buffered, wait for it; otherwise play now
  if (videoElement.readyState < 2) {
    videoElement.addEventListener("loadeddata", doPlay, { once: true });
    // Safety timeout: try playing anyway after 2s even without loadeddata
    setTimeout(doPlay, 2000);
  } else {
    doPlay();
  }
}

// ---------------------------------------------------------------------------
// getSingaporeNow — returns { now, sgDateString } using the device clock.
// new Date() is always correct UTC on any device; Intl handles SGT conversion.
// ---------------------------------------------------------------------------
function getSingaporeNow() {
  const now = new Date();
  const sgDateString = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Singapore",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return { now, sgDateString };
}

// ---------------------------------------------------------------------------
// syncBackground — determines the right video for the current Singapore time.
// Uses the sunrise-sunset API for precise twilight windows; falls back to
// a simple hour-based rule if the API is unavailable.
// ---------------------------------------------------------------------------
// Sunrise/sunset only changes per day: fetch once per Singapore date, not every minute.
let sunCache = null;

async function syncBackground() {
  const { now, sgDateString } = getSingaporeNow();

  try {
    if (!sunCache || sunCache.date !== sgDateString) {
      const sunRes = await fetch(
        `https://api.sunrise-sunset.org/json?lat=1.2897&lng=103.8501&date=${sgDateString}&formatted=0`,
      );
      if (!sunRes.ok) throw new Error("Sunrise API non-OK");
      sunCache = { date: sgDateString, data: await sunRes.json() };
    }
    const sunData = sunCache.data;
    const sunrise = new Date(sunData.results.sunrise);
    const sunset = new Date(sunData.results.sunset);

    const isGolden =
      (now >= new Date(sunrise.getTime() - 25 * 60000) &&
        now < new Date(sunrise.getTime() + 25 * 60000)) ||
      (now >= new Date(sunset.getTime() - 25 * 60000) &&
        now < new Date(sunset.getTime() + 25 * 60000));

    const isDay =
      now >= new Date(sunrise.getTime() + 25 * 60000) &&
      now < new Date(sunset.getTime() - 25 * 60000);

    const target = isGolden ? loops.golden : isDay ? loops.day : loops.night;
    if (target !== currentFile) crossfade(target);
  } catch {
    // Sunrise API unavailable — use approximate Singapore sunrise/sunset hours
    const sgHour = parseFloat(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Singapore",
        hour: "numeric",
        hour12: false,
      }).format(now),
    );

    const isGolden = (sgHour >= 6.0 && sgHour < 7.0) || (sgHour >= 18.5 && sgHour < 19.5);
    const isDay = sgHour >= 7.0 && sgHour < 18.5;
    const target = isGolden ? loops.golden : isDay ? loops.day : loops.night;
    if (target !== currentFile) crossfade(target);
  }
}

// ---------------------------------------------------------------------------
// crossfade — swaps the active background video with a smooth opacity blend.
// ---------------------------------------------------------------------------
function crossfade(targetFile) {
  if (!vid1 || !vid2) return;

  // If the target is already playing on the active element, do nothing
  const currentSrc = (isVid1Active ? vid1 : vid2).src;
  if (currentSrc.endsWith(targetFile) && currentFile === targetFile) return;

  currentFile = targetFile;
  const active = isVid1Active ? vid1 : vid2;
  const inactive = isVid1Active ? vid2 : vid1;

  // Skip the src assignment if this video already has the right file loaded
  if (!inactive.src.endsWith(targetFile)) {
    inactive.src = `media/${targetFile}`;
    inactive.muted = true;
  }
  // Always ensure the video loops (may have been unset)
  inactive.loop = true;

  // Wait for the hardware to actually paint pixels before fading in
  inactive.addEventListener(
    "playing",
    () => {
      if (isFirstLoad) {
        // First load: snap immediately with no transition flash
        inactive.style.transition = "none";
        active.style.transition = "none";

        inactive.style.opacity = 1;
        active.style.opacity = 0;

        void inactive.offsetHeight; // Force reflow

        inactive.style.transition = "opacity 2s ease-in-out";
        active.style.transition = "opacity 2s ease-in-out";

        isFirstLoad = false;
      } else {
        inactive.style.opacity = 1;
        active.style.opacity = 0;
      }

      isVid1Active = !isVid1Active;
    },
    { once: true },
  );

  attemptPlay(inactive);
}

// ---------------------------------------------------------------------------
// getTimeOfDayVideo — synchronously determines the correct video file
// based on Singapore time using a simple hour-based rule (no API needed).
// ---------------------------------------------------------------------------
function getTimeOfDayVideo() {
  const sgHour = parseFloat(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Singapore",
      hour: "numeric",
      hour12: false,
    }).format(new Date()),
  );

  const isGolden = (sgHour >= 6.0 && sgHour < 7.0) || (sgHour >= 18.5 && sgHour < 19.5);
  const isDay = sgHour >= 7.0 && sgHour < 18.5;
  return isGolden ? loops.golden : isDay ? loops.day : loops.night;
}

// ---------------------------------------------------------------------------
// DOMContentLoaded — wire everything up after the DOM is ready
// ---------------------------------------------------------------------------
document.addEventListener("DOMContentLoaded", () => {
  // Initialize background video elements
  vid1 = document.getElementById("vid1");
  vid2 = document.getElementById("vid2");
  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const videoToggle = document.getElementById("hero-video-toggle");
  let bgVideoPaused = prefersReducedMotion;

  const updateVideoToggle = () => {
    if (!videoToggle) return;
    videoToggle.setAttribute("aria-pressed", bgVideoPaused ? "true" : "false");
    videoToggle.setAttribute("aria-label", bgVideoPaused ? "Play background video" : "Pause background video");
    videoToggle.textContent = bgVideoPaused ? "Play video" : "Pause video";
  };

  // --- Set the correct background video immediately (synchronous) ---
  if (vid1) {
    const initialVideo = getTimeOfDayVideo();
    currentFile = initialVideo;
    vid1.src = `media/${initialVideo}`;
    vid1.muted = true;
    vid1.loop = true;
    vid1.load();
    vid1.style.opacity = 1;
    isFirstLoad = false;

    if (prefersReducedMotion) {
      vid1.removeAttribute("autoplay");
      vid1.pause();
    } else {
      // Play as soon as enough data is buffered
      const startPlayback = () => {
        if (bgVideoPaused) return;
        vid1.play().catch(() => {
          // Autoplay blocked — retry on first user gesture
          const resume = () => { if (!bgVideoPaused) vid1.play().catch(() => {}); };
          document.addEventListener("click", resume, { once: true });
          document.addEventListener("touchstart", resume, { once: true });
          document.addEventListener("keydown", resume, { once: true });
        });
      };

      if (vid1.readyState >= 2) {
        startPlayback();
      } else {
        vid1.addEventListener("loadeddata", startPlayback, { once: true });
        // Safety: try playing after a short delay even if loadeddata hasn't fired
        setTimeout(startPlayback, 1500);
      }
    }

    if (videoToggle) {
      updateVideoToggle();
      videoToggle.addEventListener("click", () => {
        bgVideoPaused = !bgVideoPaused;
        const introV = document.getElementById("intro-loop-video");
        if (bgVideoPaused) {
          vid1.pause();
          if (vid2) vid2.pause();
          if (introV) introV.pause();
        } else {
          const active = isVid1Active ? vid1 : (vid2 || vid1);
          active.play().catch(() => {});
          if (introV) introV.play().catch(() => {});
        }
        updateVideoToggle();
      });
    }
  }

  // --- INTRO VIDEO FADE-LOOP ---
  const introVideo = document.getElementById("intro-loop-video");
  if (introVideo) {
    if (prefersReducedMotion) {
      introVideo.removeAttribute("autoplay");
      introVideo.pause();
    } else {
    introVideo.playbackRate = 0.75; // slow the logo animation to half speed

    const FADE_DURATION = 800; // ms — must match CSS transition duration
    const FADE_BEFORE_END = 0.9; // seconds before video end to start fade-out
    let isFading = false;

    introVideo.addEventListener("timeupdate", () => {
      if (!isFading && !bgVideoPaused && introVideo.duration > 0) {
        const remaining = introVideo.duration - introVideo.currentTime;
        if (remaining <= FADE_BEFORE_END) {
          isFading = true;
          introVideo.style.opacity = "0";

          setTimeout(() => {
            introVideo.currentTime = 0;
            if (!bgVideoPaused) attemptPlay(introVideo);
            // Double rAF ensures the first frame is painted before fade-in
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                introVideo.style.opacity = "1";
                isFading = false;
              });
            });
          }, FADE_DURATION);
        }
      }
    });

    // Kick off playback (will queue a retry on first gesture if blocked)
    attemptPlay(introVideo);
    }
  }

  // --- HAMBURGER MENU & BACKDROP OVERLAY LOGIC ---
  const hamburger = document.getElementById("hamburger");
  const navLinks = document.getElementById("nav-links");

  if (hamburger && navLinks) {
    // Ensure a backdrop overlay element exists for tap-outside-to-close behavior
    let navOverlay = document.getElementById("nav-overlay");
    if (!navOverlay) {
      navOverlay = document.createElement("div");
      navOverlay.id = "nav-overlay";
      navOverlay.className = "nav-overlay";
      document.body.appendChild(navOverlay);
    }

    const closeMenu = () => {
      navLinks.classList.remove("active");
      hamburger.classList.remove("active");
      navOverlay.classList.remove("active");
      document.body.classList.remove("menu-open");
      hamburger.setAttribute("aria-expanded", "false");
      hamburger.setAttribute("aria-label", "Open menu");
    };

    const openMenu = () => {
      navLinks.classList.add("active");
      hamburger.classList.add("active");
      navOverlay.classList.add("active");
      document.body.classList.add("menu-open");
      hamburger.setAttribute("aria-expanded", "true");
      hamburger.setAttribute("aria-label", "Close menu");
    };

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && navLinks.classList.contains("active")) {
        closeMenu();
        hamburger.focus();
      }
    });

    hamburger.addEventListener("click", (e) => {
      e.stopPropagation();
      if (navLinks.classList.contains("active")) {
        closeMenu();
      } else {
        openMenu();
      }
    });

    // Close sidebar when tapping on the backdrop overlay
    navOverlay.addEventListener("click", closeMenu);
    navOverlay.addEventListener("touchmove", (e) => {
      e.preventDefault();
    }, { passive: false });

    // Close sidebar when tapping on any non-sidebar area in the document
    document.addEventListener("click", (e) => {
      if (
        navLinks.classList.contains("active") &&
        !navLinks.contains(e.target) &&
        !hamburger.contains(e.target)
      ) {
        closeMenu();
      }
    });

    // Close sidebar when clicking any page link (excluding dropdown toggle)
    navLinks.querySelectorAll("a:not(.dropdown-toggle)").forEach((link) => {
      link.addEventListener("click", closeMenu);
    });

    // Handle Dropdown Toggle Click (mobile & click toggle)
    const closeDropdowns = () => {
      navLinks.querySelectorAll("li.dropdown.open").forEach((li) => {
        li.classList.remove("open");
        const t = li.querySelector(".dropdown-toggle");
        if (t) t.setAttribute("aria-expanded", "false");
      });
    };

    const dropdownToggles = navLinks.querySelectorAll(".dropdown-toggle");
    dropdownToggles.forEach((toggle) => {
      toggle.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const parentLi = toggle.closest("li.dropdown");
        if (parentLi) {
          // Only one dropdown open at a time
          navLinks.querySelectorAll("li.dropdown.open").forEach((li) => {
            if (li !== parentLi) {
              li.classList.remove("open");
              const t = li.querySelector(".dropdown-toggle");
              if (t) t.setAttribute("aria-expanded", "false");
            }
          });
          const isOpen = parentLi.classList.toggle("open");
          toggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
        }
      });
    });

    // Touch devices on the desktop nav (e.g. iPad landscape) open dropdowns by tap:
    // close them when tapping anywhere outside, or on Escape.
    document.addEventListener("click", (e) => {
      if (!e.target.closest || !e.target.closest("li.dropdown")) closeDropdowns();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeDropdowns();
    });

    // Automatically highlight active page link and parent dropdown
    const currentPath = window.location.pathname.toLowerCase();
    navLinks.querySelectorAll("a[href]").forEach((link) => {
      const href = link.getAttribute("href");
      if (!href || href.startsWith("javascript:")) return;
      const hrefLower = href.toLowerCase();
      if (
        (hrefLower === "/" && (currentPath === "/" || currentPath.endsWith("/index.html") || currentPath === "")) ||
        (hrefLower !== "/" && (currentPath.includes(hrefLower) || currentPath.endsWith(hrefLower + ".html")))
      ) {
        link.classList.add("active");
        const parentDropdown = link.closest("li.dropdown");
        if (parentDropdown) {
          const toggle = parentDropdown.querySelector(".dropdown-toggle");
          if (toggle) toggle.classList.add("active");
        }
      }
    });
  }

  // --- DYNAMIC NAVBAR OVERFLOW DETECTION ---
  const navContainer = document.querySelector(".nav-container");
  const navbarBrand = document.querySelector(".navbar-brand");
  const navLinksUl = document.getElementById("nav-links");

  if (navContainer && navbarBrand && navLinksUl) {
    const checkNavOverflow = () => {
      const wasOverflow = document.body.classList.contains("is-mobile-nav");
      document.body.classList.remove("is-mobile-nav");

      const brandWidth = navbarBrand.getBoundingClientRect().width;
      const linksWidth = navLinksUl.scrollWidth;
      const containerWidth = navContainer.getBoundingClientRect().width;

      // Calculate total required width with a 40px margin buffer
      const requiredWidth = brandWidth + linksWidth + 40;

      if (containerWidth < requiredWidth) {
        document.body.classList.add("is-mobile-nav");
      } else {
        document.body.classList.remove("is-mobile-nav");
      }
    };

    checkNavOverflow();
    window.addEventListener("resize", checkNavOverflow);
  }

  // --- LOADING SCREEN (first visit per session only) ---
  // Waits for the hero video that will actually be shown (not all three loops),
  // then lifts the curtain and plays the hero entrance animation.
  const loadingScreen = document.getElementById("loading-screen");

  if (loadingScreen) {
    const progressText = document.getElementById("loading-percentage");
    const progressBar = document.getElementById("loading-bar-fill");
    const bgVideo = document.getElementById("bg-video");
    const imageAssets = ["media/merlion-logo.svg", "media/icmr27-logo.svg"];
    const totalSteps = imageAssets.length + 1; // + hero video
    let doneSteps = 0;
    let isDismissing = false;

    const setProgress = (pct) => {
      if (progressText) progressText.textContent = pct + "%";
      if (progressBar) progressBar.style.width = pct + "%";
    };

    const dismissLoadingScreen = () => {
      if (isDismissing) return;
      isDismissing = true;
      setProgress(100);
      try { sessionStorage.setItem("icmr-intro-seen", "1"); } catch (e) { }

      loadingScreen.classList.add("is-leaving");
      setTimeout(() => {
        if (bgVideo) bgVideo.pause();
        loadingScreen.remove();
      }, 900);
      setTimeout(onIntroDone, 350);
    };

    const step = () => {
      if (isDismissing) return;
      doneSteps++;
      setProgress(Math.min(99, Math.floor((doneSteps / totalSteps) * 100)));
      if (doneSteps >= totalSteps) setTimeout(dismissLoadingScreen, 300);
    };

    imageAssets.forEach((src) => {
      const img = new Image();
      img.onload = img.onerror = step;
      img.src = src;
    });

    if (!vid1 || vid1.readyState >= 3) {
      step();
    } else {
      let videoDone = false;
      const videoStep = () => { if (!videoDone) { videoDone = true; step(); } };
      vid1.addEventListener("canplay", videoStep, { once: true });
      vid1.addEventListener("error", videoStep, { once: true });
    }

    // Hard failsafe: never hold visitors longer than 6 seconds
    setTimeout(dismissLoadingScreen, 6000);
  } else {
    onIntroDone();
  }

  // Deadlines: countdown on the homepage, statuses on pages with date tables
  initDeadlines();

  // Sync video background (API-based refinement), then refresh every minute
  syncBackground();
  setInterval(syncBackground, 60000);

  // Initialize Calendar Dropdowns
  initCalendarDropdowns();
});

function initCalendarDropdowns() {
  const closeAllCalMenus = () => {
    document.querySelectorAll(".cal-menu.show").forEach((m) => {
      m.classList.remove("show");
      const prev = m.previousElementSibling;
      if (prev) {
        prev.classList.remove("active");
        prev.setAttribute("aria-expanded", "false");
      }
    });
  };

  document.querySelectorAll(".cal-dropdown").forEach((dropdown) => {
    const btn = dropdown.querySelector(".cal-btn");
    const menu = dropdown.querySelector(".cal-menu");
    if (!btn || !menu) return;

    btn.setAttribute("aria-haspopup", "true");
    btn.setAttribute("aria-expanded", "false");
    if (!btn.hasAttribute("type")) btn.setAttribute("type", "button");

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      document.querySelectorAll(".cal-menu.show").forEach((m) => {
        if (m !== menu) {
          m.classList.remove("show");
          const prev = m.previousElementSibling;
          if (prev) {
            prev.classList.remove("active");
            prev.setAttribute("aria-expanded", "false");
          }
        }
      });
      const isOpen = menu.classList.toggle("show");
      btn.classList.toggle("active", isOpen);
      btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    });

    const title = btn.dataset.title || "ICMR 2027 Event";
    const startDate = btn.dataset.start;
    const endDate = btn.dataset.end;
    const type = btn.dataset.type || "aoe";

    let isoStart, isoEnd, desc, dStartObj, dEndObj;

    if (type === "aoe") {
      dEndObj = new Date(startDate + "T23:59:59-12:00");
      dStartObj = new Date(dEndObj.getTime() - 3600 * 1000);
      isoStart = dStartObj.toISOString().replace(/-|:|\.\d\d\d/g, "");
      isoEnd = dEndObj.toISOString().replace(/-|:|\.\d\d\d/g, "");
      desc = `Deadline for ${title} (11:59:59 PM Anywhere on Earth). https://www.icmr2027.org`;
    } else {
      dStartObj = new Date(startDate + "T09:00:00+08:00");
      dEndObj = new Date((endDate || startDate) + "T18:00:00+08:00");
      isoStart = dStartObj.toISOString().replace(/-|:|\.\d\d\d/g, "");
      isoEnd = dEndObj.toISOString().replace(/-|:|\.\d\d\d/g, "");
      desc = `ICMR 2027 Conference in Singapore. https://www.icmr2027.org`;
    }

    const gcalLink = menu.querySelector(".cal-gcal");
    if (gcalLink) {
      gcalLink.href = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${isoStart}/${isoEnd}&details=${encodeURIComponent(desc)}&location=${encodeURIComponent("Singapore / AoE")}`;
    }

    const outlookLink = menu.querySelector(".cal-outlook");
    if (outlookLink) {
      outlookLink.href = `https://outlook.live.com/calendar/0/deeplink/compose?path=/calendar/action/compose&rru=addevent&subject=${encodeURIComponent(title)}&startdt=${dStartObj.toISOString()}&enddt=${dEndObj.toISOString()}&body=${encodeURIComponent(desc)}&location=${encodeURIComponent("Singapore / AoE")}`;
    }

    const icsLink = menu.querySelector(".cal-ics");
    if (icsLink) {
      icsLink.addEventListener("click", (e) => {
        e.preventDefault();
        const icsContent = [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//ICMR 2027//EN",
          "BEGIN:VEVENT",
          `SUMMARY:${title}`,
          `DESCRIPTION:${desc}`,
          `DTSTART:${isoStart}`,
          `DTEND:${isoEnd}`,
          "LOCATION:Singapore / AoE",
          "END:VEVENT",
          "END:VCALENDAR"
        ].join("\r\n");

        const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
        const a = document.createElement("a");
        a.href = window.URL.createObjectURL(blob);
        a.download = `${title.toLowerCase().replace(/[^a-z0-9]/g, "-")}.ics`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      });
    }
  });

  document.addEventListener("click", closeAllCalMenus);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllCalMenus();
  });
}


// ===========================================================================
// MOTION — anime.js powered entrances and scroll reveals.
// Everything is opt-in via the .anim class set in <head>; reduced-motion users
// and browsers where anime.js failed to load simply see static content.
// ===========================================================================
const A = window.anime;
const canAnimate =
  document.documentElement.classList.contains("anim") &&
  !!A && typeof A.animate === "function" && "IntersectionObserver" in window;
if (!canAnimate) document.documentElement.classList.remove("anim");

// Must stay in sync with the matching ".anim :is(...)" rule in styles.css
const REVEAL_SELECTOR = [
  ".bracket-heading",
  ".section-body > p",
  ".section-video",
  ".cfc-content-block > p",
  ".cfc-content-block > h3",
  ".cfc-list",
  ".track-card",
  ".news-item",
  ".partner-logo",
  ".member-card",
  ".dates-table tr",
  ".dates-note",
  ".grant-card",
  ".sponsorship-table-wrapper",
].join(",");

// Inline styles are cleared afterwards so CSS hover transforms and dropdown
// stacking keep working (a leftover transform would trap .cal-menu z-index).
function clearMotionStyles(el) {
  el.style.opacity = "";
  el.style.transform = "";
  el.classList.add("is-revealed");
}

function revealGroup(elements, { y = 28, delay = 0, step = 70, duration = 800 } = {}) {
  if (!elements.length) return;
  A.animate(elements, {
    opacity: [0, 1],
    translateY: [y, 0],
    duration,
    delay: A.stagger(step, { start: delay }),
    ease: "outQuart",
    onComplete: () => elements.forEach(clearMotionStyles),
  });
}

function initScrollReveal() {
  if (!canAnimate) return;
  const targets = document.querySelectorAll(REVEAL_SELECTOR);
  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries.filter((e) => e.isIntersecting).map((e) => e.target);
      visible.forEach((el) => observer.unobserve(el));
      // Keep document order so groups cascade top-to-bottom
      visible.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      revealGroup(visible);
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  targets.forEach((el) => observer.observe(el));
}

let introHasRun = false;
function onIntroDone() {
  if (introHasRun) return;
  introHasRun = true;
  if (!canAnimate) return;

  const heroItems = Array.from(document.querySelectorAll("[data-hero], .hero-page .banner-text, .call-illo-wrap"))
    .filter((el) => !el.hidden);
  revealGroup(heroItems, { y: 36, delay: 120, step: 110, duration: 1000 });

  const cue = document.querySelector(".scroll-cue");
  if (cue) A.animate(cue, { opacity: [0, 1], duration: 800, delay: 1200, ease: "outQuad", onComplete: () => clearMotionStyles(cue) });
}

document.addEventListener("DOMContentLoaded", initScrollReveal);

// ===========================================================================
// DEADLINES — date.html is the single source of truth. Every row whose
// calendar button has data-type="aoe" is a deadline at 23:59:59 AoE (UTC-12).
// ===========================================================================
const CONFERENCE = {
  title: "ICMR 2027 in Singapore",
  label: "Conference begins",
  start: new Date("2027-06-07T09:00:00+08:00"),
  dateText: "7–10 June 2027 · Singapore",
};

const aoeDeadline = (isoDate) => new Date(isoDate + "T23:59:59-12:00");

function collectDeadlines(doc) {
  const out = [];
  doc.querySelectorAll(".dates-table tr").forEach((tr) => {
    const btn = tr.querySelector('.cal-btn[data-type="aoe"][data-start]');
    const th = tr.querySelector("th");
    if (!btn || !th) return;
    out.push({ title: th.textContent.trim(), iso: btn.dataset.start, due: aoeDeadline(btn.dataset.start) });
  });
  return out.sort((a, b) => a.due - b.due);
}

const fmtDay = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtLocal = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const prettyTitle = (t) => t.replace(/\s+Deadline$/i, "").replace(/\s*\(.*\)$/, "");

function initDeadlines() {
  if (document.querySelector(".dates-table")) {
    initCallFacts(); // before markDateRows, which appends badges to the row labels
    markDateRows();
  }

  const card = document.getElementById("next-deadline");
  const trackCards = document.querySelectorAll(".track-card[data-deadline]");
  if (!card && !trackCards.length) return;

  const source = document.querySelector('.cal-btn[data-type="aoe"]')
    ? Promise.resolve(document)
    : fetch("date", { cache: "no-cache" })
      .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
      .then((html) => new DOMParser().parseFromString(html, "text/html"));

  source
    .then((doc) => {
      const deadlines = collectDeadlines(doc);
      updateTrackCards(trackCards, deadlines);
      if (card) startCountdown(card, deadlines);
    })
    .catch(() => {
      // Dates page unreachable: still count down to the conference itself
      if (card) startCountdown(card, []);
    });
}

function updateTrackCards(cards, deadlines) {
  const now = new Date();
  cards.forEach((cardEl) => {
    const match = deadlines.find((d) => d.title === cardEl.dataset.deadline);
    if (!match) return;
    const dateEl = cardEl.querySelector(".track-due-date");
    if (dateEl) dateEl.textContent = fmtDay.format(new Date(match.iso + "T00:00:00Z"));
    if (match.due < now) {
      cardEl.classList.add("is-closed");
      const label = cardEl.querySelector(".track-due-label");
      if (label) label.textContent = "Closed";
    }
  });
}

function startCountdown(card, deadlines) {
  const els = {
    label: card.querySelector(".deadline-label"),
    name: card.querySelector("#nd-name"),
    date: card.querySelector("#nd-date"),
    days: card.querySelector("#nd-days"),
    hours: card.querySelector("#nd-hours"),
    mins: card.querySelector("#nd-mins"),
    secs: card.querySelector("#nd-secs"),
  };
  let target = null;
  let countingUp = false;
  const last = {};

  const pickTarget = () => {
    const now = new Date();
    const upcoming = deadlines.filter((d) => d.due > now);
    if (upcoming.length) {
      const first = upcoming[0];
      const sameDay = upcoming.filter((d) => d.iso === first.iso);
      els.label.lastChild.textContent = sameDay.length > 1 ? "Next deadlines" : "Next deadline";
      els.name.textContent = sameDay.map((d) => prettyTitle(d.title)).join(" & ");
      els.date.innerHTML = "";
      const main = document.createElement("strong");
      main.textContent = fmtDay.format(new Date(first.iso + "T00:00:00Z")) + " · 23:59 AoE";
      const local = document.createElement("span");
      local.textContent = "Your time: " + fmtLocal.format(first.due);
      els.date.append(main, local);
      return first.due;
    }
    if (CONFERENCE.start > now) {
      els.label.lastChild.textContent = CONFERENCE.label;
      els.name.textContent = CONFERENCE.title;
      els.date.textContent = CONFERENCE.dateText;
      return CONFERENCE.start;
    }
    return null;
  };

  const pad = (n) => String(n).padStart(2, "0");

  const setUnit = (key, value) => {
    if (last[key] === value) return;
    last[key] = value;
    if (key === "days" && countingUp) return;
    els[key].textContent = value;
    if (canAnimate && key !== "days") {
      A.animate(els[key], { translateY: ["-35%", "0%"], opacity: [0.2, 1], duration: 420, ease: "outQuart" });
    }
  };

  const tick = () => {
    const ms = target - Date.now();
    if (ms <= 0) {
      target = pickTarget();
      if (!target) { card.hidden = true; clearInterval(timer); }
      return;
    }
    const s = Math.floor(ms / 1000);
    setUnit("days", String(Math.floor(s / 86400)));
    setUnit("hours", pad(Math.floor((s % 86400) / 3600)));
    setUnit("mins", pad(Math.floor((s % 3600) / 60)));
    setUnit("secs", pad(s % 60));
  };

  target = pickTarget();
  if (!target) return;
  card.hidden = false;

  // If the hero entrance already ran, the card missed it: reveal it now
  if (canAnimate && introHasRun) revealGroup([card], { y: 36, duration: 900 });

  tick();
  const timer = setInterval(tick, 1000);

  // Days count up from zero once, for a bit of life on first view
  if (canAnimate) {
    countingUp = true;
    const counter = { v: 0 };
    A.animate(counter, {
      v: Number(last.days),
      duration: 1400,
      delay: 500,
      ease: "outExpo",
      onUpdate: () => { els.days.textContent = Math.round(counter.v); },
      onComplete: () => { countingUp = false; els.days.textContent = last.days; },
    });
  }
}

// Reads every dated row of the page's .dates-table(s).
// AoE calendar buttons give the exact date; otherwise the cell text is parsed.
function readDateRows() {
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const rows = [];
  document.querySelectorAll(".dates-table tr").forEach((tr) => {
    const td = tr.querySelector("td");
    const th = tr.querySelector("th");
    if (!td || !th) return;
    const btn = td.querySelector(".cal-btn[data-start]");
    let iso = btn && btn.dataset.type === "aoe" ? btn.dataset.start : null;
    if (!iso) {
      // e.g. "02 Jan 2027" or a range "07-10 Jun 2027" (uses the last day)
      const m = td.textContent.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/);
      if (!m || !(m[2].toLowerCase() in MONTHS)) return;
      iso = `${m[3]}-${pad2(MONTHS[m[2].toLowerCase()] + 1)}-${pad2(m[1])}`;
    }
    rows.push({ tr, th, label: th.textContent.trim(), iso, due: aoeDeadline(iso), isDeadline: !!btn });
  });
  return rows;
}

const daysLeftText = (due, now) => {
  const days = Math.floor((due - now) / 86400000);
  return days < 1 ? "under a day left" : `${days} day${days === 1 ? "" : "s"} left`;
};

// Dates tables: mark passed rows and highlight what's next, as a timeline
function markDateRows() {
  const now = new Date();
  const rows = readDateRows();
  const upcoming = rows.filter((r) => r.due > now).sort((a, b) => a.due - b.due);
  const nextIso = upcoming.length ? upcoming[0].iso : null;

  rows.forEach((r) => {
    let badge = null;
    if (r.due <= now) {
      r.tr.classList.add("is-past");
      badge = "Passed";
    } else if (r.iso === nextIso) {
      r.tr.classList.add("is-next");
      // Floor, to agree with the homepage countdown's "days" figure
      badge = "Next · " + daysLeftText(r.due, now);
    }
    if (badge) {
      const span = document.createElement("span");
      span.className = "date-badge";
      span.textContent = badge;
      r.th.appendChild(span);
    }
  });
}

// Call pages: key-date chips in the banner, built from the page's own table
function initCallFacts() {
  // Narrow screens: make sure the current track's tab is visible in the scrollable strip
  const tabs = document.querySelector(".call-tabs .container");
  const currentTab = tabs && tabs.querySelector('[aria-current="page"]');
  if (currentTab && tabs.scrollWidth > tabs.clientWidth) {
    const tabBox = currentTab.getBoundingClientRect();
    const stripBox = tabs.getBoundingClientRect();
    tabs.scrollLeft += tabBox.left - stripBox.left - (stripBox.width - tabBox.width) / 2;
  }

  const list = document.querySelector(".call-facts");
  if (!list) return;
  const now = new Date();
  const rows = readDateRows();
  const deadline = rows.find((r) => r.isDeadline);
  const facts = [];

  if (deadline) {
    const closed = deadline.due <= now;
    facts.push({
      label: "Submission deadline",
      value: fmtDay.format(new Date(deadline.iso + "T00:00:00Z")),
      meta: closed ? "Closed" : "23:59 AoE · " + daysLeftText(deadline.due, now),
      cls: closed ? "is-past" : "is-primary",
    });
  }
  rows
    .filter((r) => r !== deadline && /notification/i.test(r.label))
    .slice(0, 1)
    .forEach((r) => facts.push({ label: "Notification", value: fmtDay.format(new Date(r.iso + "T00:00:00Z")) }));
  facts.push({ label: "Conference", value: "7–10 Jun 2027", meta: "Singapore" });

  facts.forEach((f) => {
    const li = document.createElement("li");
    li.className = "call-fact" + (f.cls ? " " + f.cls : "");
    [["cf-label", f.label], ["cf-value", f.value], ["cf-meta", f.meta]].forEach(([cls, text]) => {
      if (!text) return;
      const span = document.createElement("span");
      span.className = cls;
      span.textContent = text;
      li.appendChild(span);
    });
    list.appendChild(li);
  });
  list.hidden = false;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}
