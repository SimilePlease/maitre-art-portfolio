(function () {
  "use strict";

  var DATA_URL = "data/paintings.json";
  var SITE_URL = "data/site.json";
  var state = { all: [], filtered: [], collection: "All", availableOnly: false, index: 0 };
  var grid = document.getElementById("grid");
  var emptyState = document.getElementById("emptyState");
  var galleryNote = document.getElementById("galleryNote");
  var collectionFilters = document.getElementById("collectionFilters");
  var availableOnly = document.getElementById("availableOnly");
  var lightbox = document.getElementById("lightbox");
  var lbImage = document.getElementById("lbImage");
  var lbTitle = document.getElementById("lbTitle");
  var lbMeta = document.getElementById("lbMeta");
  var lbDesc = document.getElementById("lbDesc");
  var lbStatus = document.getElementById("lbStatus");
  var lbEnquire = document.getElementById("lbEnquire");
  var lastFocus = null;

  var CONTACT_EMAIL = "kudtarkar.parag@gmail.com";
  var DONATE_URL = "";
  var CHARITY = "Red Cross";

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function statusLabel(s) {
    if (s === "sold") return "Sold";
    if (s === "reserved") return "Reserved";
    if (s === "available") return "Available";
    return "In the studio";
  }

  function metaLine(p) {
    return [p.medium, p.dimensions, p.year].filter(Boolean).join(" · ");
  }

  function render() {
    var list = state.all.filter(function (p) {
      if (p.hidden) return false;
      if (state.collection !== "All" && (p.collection || "Uncollected") !== state.collection) return false;
      if (state.availableOnly && p.status !== "available") return false;
      return true;
    });
    state.filtered = list;

    grid.innerHTML = "";
    list.forEach(function (p, i) {
      var card = document.createElement("article");
      card.className = "card" + (p.wide ? " wide" : "") + (p.tall ? " tall" : "");
      card.style.animationDelay = Math.min(i * 55, 600) + "ms";
      card.innerHTML =
        '<div class="card-media" data-index="' + i + '" role="button" tabindex="0" aria-label="View ' + esc(p.title) + '">' +
          '<img src="' + esc(p.image) + '" alt="' + esc(p.title) + (p.year ? ", " + esc(p.year) : "") + '" loading="lazy" decoding="async">' +
          '<span class="card-index">' + String(i + 1).padStart(2, "0") + "</span>" +
          '<span class="card-view">View work</span>' +
        "</div>" +
        '<div class="card-body">' +
          "<div>" +
            '<h3 class="card-title">' + esc(p.title) + "</h3>" +
            '<p class="card-meta">' + esc(metaLine(p)) + "</p>" +
          "</div>" +
          '<div class="card-side">' +
            '<span class="badge ' + esc(p.status || "") + '">' + esc(statusLabel(p.status)) + "</span>" +
            (DONATE_URL
              ? '<a class="card-donate" href="' + esc(DONATE_URL) + '" target="_blank" rel="noopener noreferrer" ' +
                'aria-label="Donate to ' + esc(CHARITY) + '">Donate</a>'
              : "") +
          "</div>" +
        "</div>";
      grid.appendChild(card);
    });

    emptyState.hidden = list.length > 0;
    galleryNote.textContent = list.length
      ? list.length + (list.length === 1 ? " work" : " works") +
        (state.collection !== "All" ? " in " + state.collection : "")
      : "Nothing here yet";

    grid.querySelectorAll(".card-media").forEach(function (el) {
      el.addEventListener("click", function () { openLightbox(+el.dataset.index); });
      el.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openLightbox(+el.dataset.index);
        }
      });
    });
  }

  function buildFilters() {
    var collections = [];
    state.all.forEach(function (p) {
      if (p.hidden) return;
      var c = p.collection || "Uncollected";
      if (collections.indexOf(c) === -1) collections.push(c);
    });
    collections.sort();

    collectionFilters.innerHTML = "";
    ["All"].concat(collections).forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (c === state.collection ? " active" : "");
      b.textContent = c;
      b.setAttribute("aria-pressed", c === state.collection ? "true" : "false");
      b.addEventListener("click", function () {
        state.collection = c;
        collectionFilters.querySelectorAll(".chip").forEach(function (x) {
          x.classList.toggle("active", x === b);
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        render();
      });
      collectionFilters.appendChild(b);
    });
  }

  function openLightbox(i) {
    if (!state.filtered.length) return;
    state.index = (i + state.filtered.length) % state.filtered.length;
    var p = state.filtered[state.index];

    lbImage.src = p.image;
    lbImage.alt = p.title + (p.year ? ", " + p.year : "");
    lbTitle.textContent = p.title;
    lbMeta.textContent = metaLine(p);
    lbDesc.textContent = p.description || "";
    lbDesc.hidden = !p.description;
    lbStatus.textContent = statusLabel(p.status);
    lbStatus.className = "badge " + (p.status || "");
    lbEnquire.href = "mailto:" + CONTACT_EMAIL +
      "?subject=" + encodeURIComponent("Enquiry: " + p.title) +
      "&body=" + encodeURIComponent("Hello Maitre,\n\nI would like to know more about \"" + p.title + "\"" + (p.year ? " (" + p.year + ")" : "") + ".\n\n");
    var lbd = document.getElementById("lbDonate");
    if (lbd) {
      lbd.hidden = !DONATE_URL;
      if (DONATE_URL) {
        lbd.href = DONATE_URL;
        lbd.textContent = "Donate to " + CHARITY;
      }
    }

    lastFocus = document.activeElement;
    lightbox.hidden = false;
    requestAnimationFrame(function () { lightbox.classList.add("open"); });
    document.body.classList.add("locked");
    document.getElementById("lbClose").focus();
  }

  function closeLightbox() {
    lightbox.classList.remove("open");
    document.body.classList.remove("locked");
    setTimeout(function () { lightbox.hidden = true; }, 300);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function step(dir) {
    state.index = (state.index + dir + state.filtered.length) % state.filtered.length;
    var p = state.filtered[state.index];
    lbImage.style.animation = "none";
    void lbImage.offsetWidth;
    lbImage.style.animation = "";
    lbImage.src = p.image;
    lbImage.alt = p.title;
    lbTitle.textContent = p.title;
    lbMeta.textContent = metaLine(p);
    lbDesc.textContent = p.description || "";
    lbDesc.hidden = !p.description;
    lbStatus.textContent = statusLabel(p.status);
    lbStatus.className = "badge " + (p.status || "");
    lbEnquire.href = "mailto:" + CONTACT_EMAIL +
      "?subject=" + encodeURIComponent("Enquiry: " + p.title) +
      "&body=" + encodeURIComponent("Hello Maitre,\n\nI would like to know more about \"" + p.title + "\"" + (p.year ? " (" + p.year + ")" : "") + ".\n\n");
    var lbd = document.getElementById("lbDonate");
    if (lbd) {
      lbd.hidden = !DONATE_URL;
      if (DONATE_URL) {
        lbd.href = DONATE_URL;
        lbd.textContent = "Donate to " + CHARITY;
      }
    }
  }

  document.getElementById("lbClose").addEventListener("click", closeLightbox);
  document.getElementById("lbPrev").addEventListener("click", function () { step(-1); });
  document.getElementById("lbNext").addEventListener("click", function () { step(1); });
  lightbox.addEventListener("click", function (e) {
    if (e.target === lightbox) closeLightbox();
  });

  document.addEventListener("keydown", function (e) {
    if (lightbox.hidden) return;
    if (e.key === "Escape") closeLightbox();
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
    else if (e.key === "Tab") {
      var f = lightbox.querySelectorAll("button, a[href]");
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  var touchX = null;
  lightbox.addEventListener("touchstart", function (e) { touchX = e.changedTouches[0].clientX; }, { passive: true });
  lightbox.addEventListener("touchend", function (e) {
    if (touchX === null) return;
    var dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 55) step(dx < 0 ? 1 : -1);
    touchX = null;
  }, { passive: true });

  availableOnly.addEventListener("change", function () {
    state.availableOnly = availableOnly.checked;
    render();
  });

  function fillHero(list) {
    var featured = list.filter(function (p) { return p.featured && !p.hidden; });
    var pool = (featured.length >= 2 ? featured : list.filter(function (p) { return !p.hidden; })).slice(0, 2);
    var frames = document.querySelectorAll(".hero-frame img");
    frames.forEach(function (img, i) {
      if (pool[i]) {
        img.src = pool[i].image;
        img.alt = "";
      }
    });
    var about = document.getElementById("aboutImage");
    if (about && pool[0]) {
      about.src = pool[0].image;
      about.alt = "A painting by Maitre Kudtarkar";
    }
  }

  function fillStats(list) {
    var visible = list.filter(function (p) { return !p.hidden; });
    var cols = {};
    visible.forEach(function (p) { cols[p.collection || "Uncollected"] = 1; });
    document.getElementById("statWorks").textContent = visible.length;
    document.getElementById("statCollections").textContent = Object.keys(cols).length;
    document.getElementById("statAvailable").textContent = visible.filter(function (p) { return p.status === "available"; }).length;
  }

  function fillGiving(site) {
    var d = (site && site.donation) || {};
    var section = document.getElementById("giving");
    if (!section) return;
    if (d.enabled === false) {
      section.hidden = true;
      return;
    }
    var pct = Math.max(0, Math.min(100, Number(d.sharePercent) || 0));
    var charity = d.charityName || "Red Cross";

    document.getElementById("givingShare").textContent = pct + "%";
    document.getElementById("givingCharity").textContent = charity;
    document.getElementById("meterPercent").textContent = pct + "%";
    document.getElementById("meterArtist").textContent = (100 - pct) + "%";
    document.getElementById("meterCharity").textContent = charity;
    document.getElementById("meterCharityPct").textContent = pct + "%";
    if (d.note) document.getElementById("givingNote").textContent = d.note;

    var ring = document.getElementById("ringFill");
    if (ring) {
      var circumference = 2 * Math.PI * 86;
      ring.style.strokeDasharray = circumference;
      ring.style.strokeDashoffset = circumference;
      var paint = function () {
        ring.style.strokeDashoffset = circumference * (1 - pct / 100);
      };
      if ("IntersectionObserver" in window) {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { paint(); io.disconnect(); }
          });
        }, { threshold: 0.4 });
        io.observe(ring);
      } else {
        paint();
      }
    }

    var donate = document.getElementById("donateButton");
    if (donate) {
      if (d.donateUrl) {
        donate.href = d.donateUrl;
        donate.target = "_blank";
        donate.rel = "noopener noreferrer";
        donate.textContent = "Donate to the " + charity;
      } else {
        donate.href = "mailto:" + (site.contactEmail || CONTACT_EMAIL) +
          "?subject=" + encodeURIComponent("Donation to " + charity);
        donate.textContent = "Ask about donating";
      }
    }
  }

  function initParallax() {
    var art = document.getElementById("heroArt");
    if (!art) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var imgs = art.querySelectorAll(".hero-frame img");
    if (!imgs.length) return;
    var ticking = false;
    function update() {
      var y = window.scrollY;
      if (y < 1000) {
        var shift = Math.min(y * 0.05, 26).toFixed(1);
        imgs.forEach(function (img) {
          img.style.transform = "translate3d(0," + shift + "px,0) scale(1.1)";
        });
      }
      ticking = false;
    }
    window.addEventListener("scroll", function () {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    }, { passive: true });
  }

  function initReveal() {
    var els = document.querySelectorAll(".reveal");
    if (!("IntersectionObserver" in window)) {
      els.forEach(function (el) { el.classList.add("in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.15, rootMargin: "0px 0px -60px 0px" });
    els.forEach(function (el) { io.observe(el); });
  }

  function initHeader() {
    var header = document.getElementById("siteHeader");
    var onScroll = function () {
      header.classList.toggle("scrolled", window.scrollY > 12);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    var toggle = document.getElementById("navToggle");
    var mobileNav = document.getElementById("mobileNav");
    toggle.addEventListener("click", function () {
      var open = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", open ? "false" : "true");
      toggle.setAttribute("aria-label", open ? "Open menu" : "Close menu");
      mobileNav.hidden = open;
    });
    mobileNav.querySelectorAll("a").forEach(function (a) {
      a.addEventListener("click", function () {
        toggle.setAttribute("aria-expanded", "false");
        mobileNav.hidden = true;
      });
    });
  }

  function load() {
    var bust = "?v=" + Date.now();
    Promise.all([
      fetch(DATA_URL + bust, { cache: "no-store" }).then(function (r) {
        if (!r.ok) throw new Error("paintings HTTP " + r.status);
        return r.json();
      }),
      fetch(SITE_URL + bust, { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .catch(function () { return {}; })
    ])
      .then(function (res) {
        var data = res[0] || {};
        var site = res[1] || {};
        state.all = (data.paintings || []).slice();
        var don = site.donation || {};
        DONATE_URL = don.enabled === false ? "" : (don.donateUrl || "");
        CHARITY = don.charityName || "Red Cross";
        buildFilters();
        render();
        fillHero(state.all);
        fillStats(state.all);
        fillGiving(site);
        if (site.contactEmail) {
          CONTACT_EMAIL = site.contactEmail;
          var mb = document.getElementById("mailButton");
          if (mb) mb.href = "mailto:" + site.contactEmail;
        }
      })
      .catch(function (err) {
        console.error("Could not load paintings:", err);
        galleryNote.textContent = "Gallery unavailable";
        emptyState.hidden = false;
        emptyState.textContent = "The gallery could not be loaded. Please refresh, or write to the studio directly.";
      });
  }

  document.getElementById("year").textContent = new Date().getFullYear();
  initHeader();
  initParallax();
  initReveal();
  load();
})();
