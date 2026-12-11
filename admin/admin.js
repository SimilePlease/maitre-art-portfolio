(function () {
  "use strict";

  var LS_KEY = "maitre.studio.v1";
  var SESSION_KEY = "maitre.studio.session";
  var AUTH = {
    user: "maitre",
    passHash: "bee111eca90c948fa76c0147870d9d6e44c7a589a6805292637e9537f941292e"
  };
  var API = "https://api.github.com";
  var DATA_PATH = "data/paintings.json";
  var SITE_PATH = "data/site.json";
  var DEFAULT_REPO = {
    owner: "SimilePlease",
    repo: "maitre-art-portfolio",
    branch: "main",
    imageDir: "assets/paintings"
  };

  var cfg = null;
  var paintings = [];
  var paintingsSha = null;
  var siteData = {};
  var siteSha = null;
  var editingId = null;
  var pendingImage = null;
  var busy = false;

  var $ = function (id) { return document.getElementById(id); };

  function toast(msg, isErr) {
    var t = $("toast");
    t.textContent = msg;
    t.className = "toast show" + (isErr ? " err" : "");
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      t.classList.remove("show");
      setTimeout(function () { t.hidden = true; }, 350);
    }, 4200);
  }

  function setStatus(id, msg, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = msg || "";
    el.className = "status" + (kind ? " " + kind : "");
  }

  function slug(s) {
    return String(s || "art")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "art";
  }

  function b64encode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64decode(b64) {
    var bin = atob(String(b64).replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function gh(path, opts) {
    opts = opts || {};
    return fetch(API + path, {
      method: opts.method || "GET",
      headers: {
        Authorization: "Bearer " + cfg.token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json"
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store"
    }).then(function (r) {
      return r.text().then(function (txt) {
        var json = null;
        try { json = txt ? JSON.parse(txt) : null; } catch (e) { json = null; }
        if (!r.ok) {
          var msg = (json && json.message) || ("GitHub error " + r.status);
          var err = new Error(msg);
          err.status = r.status;
          throw err;
        }
        return json;
      });
    });
  }

  function getFile(path) {
    return gh("/repos/" + cfg.owner + "/" + cfg.repo + "/contents/" + path + "?ref=" + encodeURIComponent(cfg.branch))
      .then(function (res) {
        return { sha: res.sha, text: b64decode(res.content) };
      })
      .catch(function (e) {
        if (e.status === 404) return { sha: null, text: null };
        throw e;
      });
  }

  function putFile(path, text, sha, message) {
    var body = { message: message, content: b64encode(text), branch: cfg.branch };
    if (sha) body.sha = sha;
    return gh("/repos/" + cfg.owner + "/" + cfg.repo + "/contents/" + path, { method: "PUT", body: body });
  }

  function putBinary(path, base64, message) {
    return gh("/repos/" + cfg.owner + "/" + cfg.repo + "/contents/" + path, {
      method: "PUT",
      body: { message: message, content: base64, branch: cfg.branch }
    });
  }

  /* ---------- connection ---------- */

  function saveCfg() {
    localStorage.setItem(LS_KEY, JSON.stringify(cfg));
  }

  function loadCfg() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || !c.token) return null;
      return {
        owner: c.owner || DEFAULT_REPO.owner,
        repo: c.repo || DEFAULT_REPO.repo,
        branch: c.branch || DEFAULT_REPO.branch,
        imageDir: c.imageDir || DEFAULT_REPO.imageDir,
        token: c.token
      };
    } catch (e) { return null; }
  }

  function showApp() {
    $("loginView").hidden = true;
    $("connectView").hidden = true;
    $("appView").hidden = false;
    $("signOut").hidden = false;
    if (cfg) {
      $("repoPill").hidden = false;
      $("repoPill").textContent = cfg.owner + "/" + cfg.repo + " · " + cfg.branch;
      $("setupBanner").hidden = true;
    } else {
      $("repoPill").hidden = true;
      $("setupBanner").hidden = false;
    }
    loadAll();
  }

  function showConnect() {
    $("loginView").hidden = true;
    $("connectView").hidden = false;
    $("appView").hidden = true;
    $("signOut").hidden = true;
    $("repoPill").hidden = true;
  }

  function showLogin() {
    $("loginView").hidden = false;
    $("connectView").hidden = true;
    $("appView").hidden = true;
    $("signOut").hidden = true;
    $("repoPill").hidden = true;
  }

  function sha256(text) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("");
    });
  }

  $("loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var user = $("loginUser").value.trim();
    var pass = $("loginPass").value;
    setStatus("loginStatus", "Checking…");
    $("loginBtn").disabled = true;
    sha256(pass)
      .then(function (hash) {
        if (user === AUTH.user && hash === AUTH.passHash) {
          sessionStorage.setItem(SESSION_KEY, "1");
          $("loginPass").value = "";
          setStatus("loginStatus", "");
          showApp();
        } else {
          setStatus("loginStatus", "Wrong username or password.", "err");
        }
      })
      .catch(function () {
        setStatus("loginStatus", "Could not verify. Use HTTPS or localhost.", "err");
      })
      .finally(function () { $("loginBtn").disabled = false; });
  });

  $("setupBtn").addEventListener("click", function () {
    prefillConnect();
    showConnect();
    setStatus("connectStatus", "One-time setup: paste a token below to enable publishing.");
  });

  function prefillConnect() {
    var c = cfg || DEFAULT_REPO;
    if (!$("owner").value.trim()) $("owner").value = c.owner;
    if (!$("repo").value.trim()) $("repo").value = c.repo;
    if (!$("branch").value.trim()) $("branch").value = c.branch || "main";
    if (!$("imageDir").value.trim()) $("imageDir").value = c.imageDir || "assets/paintings";
  }

  $("connectForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var candidate = {
      owner: $("owner").value.trim(),
      repo: $("repo").value.trim(),
      branch: $("branch").value.trim() || "main",
      imageDir: $("imageDir").value.trim().replace(/^\/+|\/+$/g, "") || "assets/paintings",
      token: $("token").value.trim()
    };
    if (!candidate.token) return;
    setStatus("connectStatus", "Checking…");
    $("connectBtn").disabled = true;
    cfg = candidate;
    gh("/repos/" + cfg.owner + "/" + cfg.repo)
      .then(function (repo) {
        if (repo.permissions && repo.permissions.push === false) {
          throw new Error("This token cannot write to the repository.");
        }
        saveCfg();
        setStatus("connectStatus", "Connected", "ok");
        showApp();
      })
      .catch(function (err) {
        cfg = null;
        setStatus("connectStatus", err.message, "err");
      })
      .finally(function () { $("connectBtn").disabled = false; });
  });

  $("signOut").addEventListener("click", function () {
    sessionStorage.removeItem(SESSION_KEY);
    showLogin();
    $("loginPass").value = "";
    setStatus("loginStatus", "");
  });

  $("forgetBtn").addEventListener("click", function () {
    localStorage.removeItem(LS_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    cfg = null;
    showLogin();
    toast("This device has been disconnected.");
  });

  /* ---------- data ---------- */

  function loadAll() {
    if (!cfg) {
      renderList();
      loadAbout();
      fillSettingsForm();
      $("paintingsSub").textContent = "Paste a token in Settings → Repository settings to start publishing.";
      return;
    }
    $("paintingsSub").textContent = "Loading…";
    Promise.all([getFile(DATA_PATH), getFile(SITE_PATH)])
      .then(function (res) {
        var p = res[0], s = res[1];
        paintingsSha = p.sha;
        var parsed = p.text ? JSON.parse(p.text) : { paintings: [] };
        paintings = parsed.paintings || [];
        siteSha = s.sha;
        siteData = s.text ? JSON.parse(s.text) : {};
        renderList();
        loadAbout();
        fillSettingsForm();
      })
      .catch(function (err) {
        $("paintingsSub").textContent = "Could not load: " + err.message;
        loadAbout();
        toast(err.message, true);
      });
  }

  $("reloadBtn").addEventListener("click", loadAll);

  function renderList() {
    var list = $("paintingsList");
    list.innerHTML = "";
    $("paintingsEmpty").hidden = paintings.length > 0;
    $("paintingsSub").textContent = paintings.length
      ? paintings.length + (paintings.length === 1 ? " work" : " works") + " in " + DATA_PATH
      : "Nothing published yet";

    var collections = {};
    paintings.forEach(function (p) { if (p.collection) collections[p.collection] = 1; });

    paintings.forEach(function (p, i) {
      var el = document.createElement("div");
      el.className = "item" + (p.hidden ? " is-hidden" : "");
      el.innerHTML =
        '<div class="item-thumb"><img src="../' + p.image + '" alt="" loading="lazy"></div>' +
        '<div class="item-main">' +
          '<p class="item-title">' + (p.title || "Untitled") + "</p>" +
          '<p class="item-meta">' + [p.medium, p.dimensions, p.year].filter(Boolean).join(" · ") + "</p>" +
        "</div>" +
        '<div class="item-actions">' +
          '<span class="pill ' + (p.hidden ? "hidden" : (p.status || "")) + '">' +
            (p.hidden ? "Hidden" : (p.status || "studio")) + "</span>" +
          '<button class="icon-btn" data-act="up" data-i="' + i + '" aria-label="Move up">↑</button>' +
          '<button class="icon-btn" data-act="down" data-i="' + i + '" aria-label="Move down">↓</button>' +
          '<button class="icon-btn" data-act="edit" data-i="' + i + '" aria-label="Edit">✎</button>' +
          '<button class="icon-btn danger" data-act="del" data-i="' + i + '" aria-label="Delete">✕</button>' +
        "</div>";
      list.appendChild(el);
    });
  }

  $("paintingsList").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var i = +btn.dataset.i;
    var act = btn.dataset.act;
    if (act === "edit") return openDrawer(paintings[i]);
    if (act === "del") return removePainting(i);
    if (act === "up" && i > 0) {
      var a = paintings.splice(i, 1)[0];
      paintings.splice(i - 1, 0, a);
      return persist("Reorder art");
    }
    if (act === "down" && i < paintings.length - 1) {
      var b = paintings.splice(i, 1)[0];
      paintings.splice(i + 1, 0, b);
      return persist("Reorder art");
    }
  });

  function removePainting(i) {
    var p = paintings[i];
    if (!confirm("Remove \"" + (p.title || "this artwork") + "\" from the site?\n\nThe image file stays in the repository.")) return;
    paintings.splice(i, 1);
    persist("Remove art: " + (p.title || p.id));
  }

  function persist(message) {
    if (busy) return;
    busy = true;
    var payload = JSON.stringify({ updated: new Date().toISOString().slice(0, 10), paintings: paintings }, null, 2) + "\n";
    putFile(DATA_PATH, payload, paintingsSha, message)
      .then(function (res) {
        paintingsSha = res.content.sha;
        renderList();
        toast("Published. The site updates in about a minute.");
      })
      .catch(function (err) { toast(err.message, true); })
      .finally(function () { busy = false; });
  }

  /* ---------- select helpers ---------- */

  var MEDIUM_OPTS = [
    "Oil on canvas", "Oil on linen", "Oil on board",
    "Acrylic on canvas", "Acrylic on linen", "Acrylic on board",
    "Watercolour on paper", "Gouache on paper",
    "Charcoal on paper", "Ink on paper",
    "Mixed media on canvas", "Mixed media on paper"
  ];
  var COLLECTION_OPTS = [
    "Landscapes", "Interiors", "Figures", "Portraits",
    "Still Life", "Abstracts", "Studies"
  ];
  var MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

  function fillFixedSelect(selId, values, current, noneLabel) {
    var sel = $(selId);
    sel.innerHTML = "";
    var none = document.createElement("option");
    none.value = "";
    none.textContent = noneLabel;
    sel.appendChild(none);
    var list = values.slice();
    if (current && list.indexOf(current) === -1) list.push(current);
    list.forEach(function (v) {
      var el = document.createElement("option");
      el.value = v;
      el.textContent = v;
      sel.appendChild(el);
    });
    sel.value = current || "";
  }

  var monthCalSupported = (function () {
    var i = document.createElement("input");
    i.setAttribute("type", "month");
    return i.type === "month";
  })();

  function initMonthYear() {
    if (monthCalSupported) {
      $("fMonthCal").style.display = "";
      $("fMonthFallback").style.display = "none";
      return;
    }
    var m = $("fMonth"), y = $("fYear");
    MONTHS.forEach(function (name) {
      var o = document.createElement("option");
      o.value = name;
      o.textContent = name;
      m.appendChild(o);
    });
    var now = new Date().getFullYear();
    for (var yy = now + 1; yy >= 1950; yy--) {
      var o2 = document.createElement("option");
      o2.value = String(yy);
      o2.textContent = yy;
      y.appendChild(o2);
    }
  }

  function setMonthYear(value, defYear) {
    var month = "", year = "";
    if (!value) {
      var nowD = new Date();
      month = MONTHS[nowD.getMonth()];
      year = String(nowD.getFullYear());
    } else {
      var parts = String(value).trim().split(/\s+/);
      if (parts.length === 2) {
        var mi = MONTHS.map(function (m) { return m.slice(0, 3).toLowerCase(); })
          .indexOf(parts[0].slice(0, 3).toLowerCase());
        if (mi !== -1) month = MONTHS[mi];
        year = parts[1];
      } else {
        year = parts[0];
      }
    }
    if (!/^\d{4}$/.test(year)) year = defYear;
    if (monthCalSupported) {
      var mi2 = MONTHS.indexOf(month);
      $("fMonthCal").value = year
        ? year + "-" + String(mi2 === -1 ? 1 : mi2 + 1).padStart(2, "0")
        : "";
    } else {
      $("fMonth").value = month;
      $("fYear").value = year;
    }
  }

  function getMonthYear() {
    if (monthCalSupported) {
      var v = $("fMonthCal").value;
      if (!v) return "";
      var p = v.split("-");
      var mi = parseInt(p[1], 10) - 1;
      return (MONTHS[mi] ? MONTHS[mi] + " " : "") + p[0];
    }
    var m = $("fMonth").value, y = $("fYear").value;
    return m && y ? m + " " + y : (y || "");
  }

  initMonthYear();

  (function initShapeSelect() {
    var sel = $("fShape");
    ["", "Circular", "Square", "Rectangle", "Irregular"].forEach(function (v) {
      var o = document.createElement("option");
      o.value = v;
      o.textContent = v === "" ? "— Not set —" : v;
      sel.appendChild(o);
    });
  })();

  /* ---------- drawer ---------- */

  function openDrawer(painting) {
    editingId = painting ? painting.id : null;
    pendingImage = null;
    $("drawerTitle").textContent = painting ? "Edit painting" : "Add painting";
    $("savePaintingBtn").textContent = painting ? "Save changes" : "Publish";
    setStatus("paintingStatus", "");

    $("fTitle").value = painting ? painting.title || "" : "";
    setMonthYear(painting ? painting.year || "" : "", String(new Date().getFullYear()));
    fillFixedSelect("fMedium", MEDIUM_OPTS, painting ? painting.medium || "" : "", "— None —");
    $("fDimensions").value = painting ? painting.dimensions || "" : "";
    fillFixedSelect("fCollection", COLLECTION_OPTS, painting ? painting.collection || "" : "", "— Uncollected —");
    $("fStatus").value = painting ? painting.status || "available" : "available";
    $("fShape").value = painting ? painting.shape || "" : "";
    $("fDescription").value = painting ? painting.description || "" : "";
    $("fFeatured").checked = painting ? !!painting.featured : false;
    $("fWide").checked = painting ? !!painting.wide : false;
    $("fTall").checked = painting ? !!painting.tall : false;
    $("fHidden").checked = painting ? !!painting.hidden : false;

    var preview = $("preview");
    if (painting && painting.image) {
      preview.src = "../" + painting.image;
      preview.hidden = false;
      $("dropInner").hidden = true;
      $("imageHint").textContent = "Current image: " + painting.image + " — choose a new file to replace it.";
    } else {
      preview.hidden = true;
      preview.removeAttribute("src");
      $("dropInner").hidden = false;
      $("imageHint").textContent = "A photo is required for a new painting.";
    }

    $("drawer").hidden = false;
    requestAnimationFrame(function () { $("drawer").classList.add("open"); });
    document.body.style.overflow = "hidden";
    setTimeout(function () { $("fTitle").focus(); }, 380);
  }

  function closeDrawer() {
    $("drawer").classList.remove("open");
    document.body.style.overflow = "";
    setTimeout(function () { $("drawer").hidden = true; }, 400);
  }

  $("addBtn").addEventListener("click", function () { openDrawer(null); });
  $("drawerClose").addEventListener("click", closeDrawer);
  $("cancelPaintingBtn").addEventListener("click", closeDrawer);
  $("drawerBackdrop").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("drawer").hidden) closeDrawer();
  });

  /* ---------- image handling ---------- */

  var drop = $("drop");
  var fileInput = $("fileInput");

  drop.addEventListener("click", function () { fileInput.click(); });
  drop.addEventListener("dragover", function (e) {
    e.preventDefault();
    drop.classList.add("dragover");
  });
  drop.addEventListener("dragleave", function () { drop.classList.remove("dragover"); });
  drop.addEventListener("drop", function (e) {
    e.preventDefault();
    drop.classList.remove("dragover");
    if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener("change", function () {
    if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
  });

  var IMG_EXT_RE = /\.(jpe?g|png|gif|bmp|webp|avif|heic|heif|tif|tiff|svg)$/i;
  var HEIC_RE = /\.hei[cf]$/i;

  function isImageFile(file) {
    return /^image\//.test(file.type) || IMG_EXT_RE.test(file.name || "");
  }

  function extFromName(name) {
    var m = /\.([a-z0-9]+)$/i.exec(name || "");
    return m ? m[1].toLowerCase() : "jpg";
  }

  var heic2anyLoading = null;
  function loadHeic2any() {
    if (window.heic2any) return Promise.resolve();
    if (heic2anyLoading) return heic2anyLoading;
    heic2anyLoading = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
      s.onload = resolve;
      s.onerror = function () {
        heic2anyLoading = null;
        reject(new Error("no-heic-converter"));
      };
      document.head.appendChild(s);
    });
    return heic2anyLoading;
  }

  function decodeToImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error("decode-failed"));
      };
      img.src = url;
    });
  }

  var bgRemovalMod = null;
  function loadBgRemoval() {
    if (bgRemovalMod) return Promise.resolve(bgRemovalMod);
    var u = "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm";
    return (bgRemovalMod = import(u).then(function (m) { return m; })
      .catch(function (e) {
        bgRemovalMod = null;
        throw new Error("no-bg-model");
      }));
  }

  /* Returns { base64, ext, width, height, bytes, raw }. raw=true means the
     browser could not decode or convert the file and it is stored as-is.
     Pipeline: decode → downscale FIRST (≤ opts.max, default 1600) → then
     background removal on the small image, so the slow model never sees a
     full-resolution photo. Output is WebP with alpha when the background is
     removed (PNG fallback), JPEG otherwise. */
  function processImage(file, opts) {
    opts = opts || {};
    var MAX = opts.max || 1600;
    return new Promise(function (resolve, reject) {
      var canvasToBlob = function (canvas, type, q) {
        return new Promise(function (res, rej) {
          canvas.toBlob(function (b) { b ? res(b) : rej(new Error("encode-failed")); }, type, q);
        });
      };
      var blobToB64 = function (b) {
        return new Promise(function (res, rej) {
          var reader = new FileReader();
          reader.onload = function () { res({ b64: String(reader.result).split(",")[1], bytes: b.size }); };
          reader.onerror = function () { rej(new Error("Could not read image data.")); };
          reader.readAsDataURL(b);
        });
      };

      var finishRaw = function () {
        blobToB64(file)
          .then(function (r) {
            resolve({ base64: r.b64, ext: extFromName(file.name), width: 0, height: 0, bytes: r.bytes, raw: true });
          })
          .catch(function () { reject(new Error("Could not read that file.")); });
      };

      var downscale = function (blob) {
        return decodeToImage(blob).then(function (img) {
          var w = img.naturalWidth || img.width;
          var h = img.naturalHeight || img.height;
          if (!w || !h) throw new Error("empty-decode");
          var scale = Math.min(1, MAX / Math.max(w, h));
          var cw = Math.round(w * scale);
          var ch = Math.round(h * scale);
          var canvas = document.createElement("canvas");
          canvas.width = cw;
          canvas.height = ch;
          var ctx = canvas.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, cw, ch);
          ctx.drawImage(img, 0, 0, cw, ch);
          return canvasToBlob(canvas, "image/jpeg", 0.86).then(function (b) {
            return { blob: b, w: cw, h: ch };
          });
        });
      };

      var asResult = function (blob, w, h, ext) {
        return blobToB64(blob).then(function (r) {
          return { base64: r.b64, ext: ext, width: w, height: h, bytes: r.bytes, raw: false };
        });
      };

      var isHeic = HEIC_RE.test(file.name || "") || /^image\/hei[cf]$/i.test(file.type || "");
      var prep = isHeic
        ? loadHeic2any()
            .then(function () { return window.heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 }); })
            .then(function (out) { return Array.isArray(out) ? out[0] : out; })
            .catch(function () { return file; })
        : Promise.resolve(file);

      prep
        .then(function (blob) {
          return downscale(blob).catch(function () { return null; });
        })
        .then(function (r) {
          if (!r) return finishRaw();
          if (!opts.removeBg) return asResult(r.blob, r.w, r.h, "jpg").then(resolve);

          var stage = $("imageHint");
          if (stage) stage.textContent = "Removing background… (first use downloads a model)";
          return loadBgRemoval()
            .then(function (mod) { return mod.removeBackground(r.blob); })
            .then(function (cut) {
              var canvas = document.createElement("canvas");
              canvas.width = r.w;
              canvas.height = r.h;
              return decodeToImage(cut).then(function (img) {
                canvas.getContext("2d").drawImage(img, 0, 0, r.w, r.h);
                return canvasToBlob(canvas, "image/webp", 0.9).catch(function () {
                  return canvasToBlob(canvas, "image/png");
                });
              });
            })
            .then(function (out) {
              return asResult(out, r.w, r.h, out.type === "image/webp" ? "webp" : "png");
            })
            .then(resolve)
            .catch(function () {
              return asResult(r.blob, r.w, r.h, "jpg").then(resolve);
            });
        })
        .catch(function (e) {
          if (e && e.message === "empty-decode") return finishRaw();
          reject(e);
        });
    });
  }

  function handleFile(file) {
    if (!isImageFile(file)) {
      toast("That file is not an image.", true);
      return;
    }
    $("imageHint").textContent = "Preparing image…";
    var t0 = Date.now();
    var ticker = setInterval(function () {
      var s = Math.round((Date.now() - t0) / 1000);
      if ($("imageHint").textContent.indexOf("Removing") !== -1) {
        $("imageHint").textContent = "Removing background… " + s + "s (first use downloads a model)";
      }
    }, 1000);
    processImage(file, { removeBg: $("fRemoveBg").checked })
      .then(function (img) {
        clearInterval(ticker);
        pendingImage = {
          base64: img.base64,
          ext: img.ext,
          width: img.width,
          height: img.height,
          bytes: img.bytes
        };
        $("dropInner").hidden = !img.raw;
        if (img.raw) {
          $("preview").hidden = true;
          $("preview").removeAttribute("src");
          $("imageHint").textContent =
            "Stored as original " + img.ext.toUpperCase() +
            " (" + Math.round(img.bytes / 1024) + " KB). This format could not be " +
            "converted in this browser, so some visitors may not see it — " +
            "JPG, PNG or WebP is recommended.";
          toast("That format will be stored as-is. JPG or PNG is recommended.", true);
        } else {
          var mime = img.ext === "png" ? "image/png" : img.ext === "webp" ? "image/webp" : "image/jpeg";
          var dataUrl = "data:" + mime + ";base64," + img.base64;
          $("preview").src = dataUrl;
          $("preview").hidden = false;
          $("imageHint").textContent =
            img.width + " × " + img.height + " px · " +
            Math.round(img.bytes / 1024) + " KB after resizing" +
            (img.ext !== "jpg" ? " · background removed" : "") +
            " · ready in " + Math.round((Date.now() - t0) / 1000) + "s";
        }
      })
      .catch(function (err) {
        clearInterval(ticker);
        toast(err.message, true);
        $("imageHint").textContent = "";
      });
  }

  /* ---------- background upload status pill ---------- */

  var pillTimer = null;
  function pillShow(text, mode) {
    var pill = $("uploadPill");
    pill.textContent = text;
    pill.className = "upload-pill" + (mode ? " " + mode : "");
    pill.hidden = false;
  }
  function pillDone(text, ok) {
    pillShow(text, ok ? "ok" : "err");
    if (pillTimer) clearTimeout(pillTimer);
    pillTimer = setTimeout(function () { $("uploadPill").hidden = true; }, 8000);
  }
  function pillElapsed(start, prefix) {
    if (pillTimer) clearInterval(pillTimer);
    pillTimer = setInterval(function () {
      pillShow(prefix + " " + Math.round((Date.now() - start) / 1000) + "s…");
    }, 1000);
    pillShow(prefix + " 0s…");
  }

  /* ---------- save painting ---------- */

  $("paintingForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;

    var title = $("fTitle").value.trim();
    if (!title) {
      setStatus("paintingStatus", "A title is required.", "err");
      return;
    }
    var existing = editingId ? paintings.filter(function (p) { return p.id === editingId; })[0] : null;
    if (!existing && !pendingImage) {
      setStatus("paintingStatus", "Choose a photo for this artwork.", "err");
      return;
    }
    if (!cfg) {
      setStatus("paintingStatus", "One-time setup: publishing needs your GitHub token. Your photo stays loaded — it is in Settings \u2192 Repository settings.", "err");
      document.querySelector(".tab[data-tab='settings']").click();
      toast("One-time setup: add your GitHub token in Settings.", true);
      return;
    }

    busy = true;
    $("savePaintingBtn").disabled = true;
    var paintingTitle = title;
    var wasEditing = !!existing;
    var hadImage = !!pendingImage;

    /* Close immediately — the upload continues in the background, tracked
       by the status pill in the topbar. */
    closeDrawer();
    pillElapsed(Date.now(),
      (hadImage ? "Uploading \u201C" : "Saving \u201C") + paintingTitle + "\u201D");
    $("addBtn").disabled = true;

    var upload = pendingImage
      ? putBinary(
          cfg.imageDir + "/" + slug(title) + "-" + Date.now().toString(36) + "." + pendingImage.ext,
          pendingImage.base64,
          "Add image: " + title
        )
      : Promise.resolve(null);

    /* Snapshot the record synchronously — the drawer closes now and the
       background chain must not read fields she may already be retyping. */
    var record = {
      id: existing ? existing.id : "p-" + Date.now().toString(36),
      title: title,
      year: getMonthYear(),
      medium: $("fMedium").value,
      dimensions: $("fDimensions").value.trim(),
      collection: $("fCollection").value,
      status: $("fStatus").value,
      shape: $("fShape").value,
      featured: $("fFeatured").checked,
      wide: $("fWide").checked,
      tall: $("fTall").checked,
      hidden: $("fHidden").checked,
      description: $("fDescription").value.trim(),
      image: existing ? existing.image : null
    };
    var imagePathFromUpload = pendingImage
      ? cfg.imageDir + "/" + slug(title) + "-" + Date.now().toString(36) + "." + pendingImage.ext
      : null;

    busy = true;
    $("savePaintingBtn").disabled = true;

    /* Close immediately — the upload continues in the background. */
    closeDrawer();
    toast(hadImage
      ? "Uploading \u201C" + paintingTitle + "\u201D in the background\u2026"
      : "Saving \u201C" + paintingTitle + "\u201D in the background\u2026");
    $("addBtn").disabled = true;

    var upload = pendingImage
      ? putBinary(imagePathFromUpload, pendingImage.base64, "Add image: " + title)
      : Promise.resolve(null);

    upload
      .then(function (res) {
        if (res) record.image = res.content.path;

        if (existing) {
          var idx = paintings.indexOf(existing);
          paintings[idx] = record;
        } else {
          paintings.unshift(record);
        }

        var payload = JSON.stringify({ updated: new Date().toISOString().slice(0, 10), paintings: paintings }, null, 2) + "\n";
        return putFile(DATA_PATH, payload, paintingsSha, "Update art: " + title).then(function (r) {
          paintingsSha = r.content.sha;
        });
      })
      .then(function () {
        renderList();
        pillDone("\u2713 \u201C" + paintingTitle + "\u201D published — live site updates in about a minute", true);
      })
      .catch(function (err) {
        pillDone("\u2717 \u201C" + paintingTitle + "\u201D failed: " + err.message, false);
      })
      .finally(function () {
        busy = false;
        $("savePaintingBtn").disabled = false;
        $("addBtn").disabled = false;
      });
  });

  /* ---------- about photos ---------- */

  var aboutPhotos = [];
  var aboutBusy = false;

  function loadAbout() {
    var a = (siteData && siteData.about) || {};
    if (a.pools && a.pools.length) {
      aboutPhotos = [0, 1, 2].map(function (i) {
        return ((a.pools[i] || [])).filter(function (p) { return p && p.src; });
      });
    } else {
      var flat = (a.photos || []).filter(function (p) { return p && p.src; });
      aboutPhotos = [0, 1, 2].map(function (i) { return flat[i] ? [flat[i]] : []; });
    }
    renderAbout();
  }

  var MAX_PER_SLOT = 20;
  var SLOT_TEMPLATE = [
    { name: "Lead portrait", tip: "Portrait orientation, min 1200 × 1500 px. Add up to " + MAX_PER_SLOT + " photos — the slot cycles through them on the live site." },
    { name: "Square photo", tip: "Square crop, min 900 × 900 px. Add up to " + MAX_PER_SLOT + "; shown small, bottom row left." },
    { name: "Square photo", tip: "Square crop, min 900 × 900 px. Add up to " + MAX_PER_SLOT + "; shown small, bottom row right." }
  ];
  var pendingSlot = null;

  function renderAbout() {
    var host = $("photoSlots");
    if (!host) return;
    host.innerHTML = "";
    SLOT_TEMPLATE.forEach(function (tpl, i) {
      var pool = aboutPhotos[i] || [];
      var full = pool.length >= MAX_PER_SLOT;
      var slot = document.createElement("div");
      slot.className = "slot" + (pool.length ? "" : " slot--empty");
      slot.innerHTML =
        '<div class="slot-media">' +
          (pool.length
            ? '<img src="../' + pool[0].src + '" alt="" loading="lazy">'
            : '<span class="slot-num">' + (i + 1) + "</span>") +
          '<span class="slot-count">' + pool.length + " / " + MAX_PER_SLOT + "</span>" +
        "</div>" +
        '<div class="slot-info">' +
          "<strong>" + (i + 1) + " · " + tpl.name + "</strong>" +
          '<p class="slot-tip">' + tpl.tip + "</p>" +
          (pool.length ? renderPool(pool, i) : "") +
          '<div class="slot-actions">' +
            '<button class="btn btn-ghost btn-sm" data-act="add" data-slot="' + i + '"' +
              (full ? " disabled" : "") + ">" +
              (pool.length ? (full ? "Slot full" : "Add photos") : "Upload") + "</button>" +
          "</div>" +
        "</div>";
      host.appendChild(slot);
    });
  }

  function renderPool(pool, slot) {
    var out = '<div class="slot-pool">';
    pool.forEach(function (p, i) {
      out +=
        '<div class="pool-item">' +
          '<div class="pool-thumb"><img src="../' + p.src + '" alt="" loading="lazy">' +
            '<button class="pool-x" data-act="del-photo" data-slot="' + slot + '" data-i="' + i + '" aria-label="Remove">✕</button></div>' +
          '<input class="pool-caption" data-slot="' + slot + '" data-i="' + i + '" type="text" value="' +
            String(p.caption || "").replace(/"/g, "&quot;") + '" placeholder="Caption…">' +
        "</div>";
    });
    return out + "</div>";
  }

  function slotUpload(slot, fileList) {
    if (!cfg) {
      setStatus("aboutStatus", "Paste your token in Settings \u2192 Repository settings first.", "err");
      toast("Repository not set up yet \u2014 see Settings.", true);
      return;
    }
    var files = Array.prototype.slice.call(fileList || []).filter(isImageFile);
    if (!files.length) {
      setStatus("aboutStatus", "No image files in that selection.", "err");
      return;
    }
    aboutPhotos[slot] = aboutPhotos[slot] || [];
    var room = MAX_PER_SLOT - aboutPhotos[slot].length;
    if (room <= 0) {
      setStatus("aboutStatus", "Slot " + (slot + 1) + " is full (" + MAX_PER_SLOT + " photos). Remove one to add another.", "err");
      return;
    }
    if (files.length > room) {
      files = files.slice(0, room);
      toast("Slot holds " + MAX_PER_SLOT + " \u2014 added the first " + room + ".", true);
    }
    var chain = Promise.resolve();
    files.forEach(function (f, fi) {
      chain = chain.then(function () {
        setStatus("aboutStatus", "Processing photo " + (fi + 1) + " of " + files.length + "…");
        return resizeImage(f).then(function (img) {
          setStatus("aboutStatus", "Uploading photo " + (fi + 1) + " of " + files.length + "…");
          var name = "about-" + Date.now().toString(36) + "-" +
            Math.random().toString(36).slice(2, 6) + "." + img.ext;
          return putBinary("assets/about/" + name, img.base64, "Add about photo").then(function (res) {
            aboutPhotos[slot].push({
              src: res.content.path,
              alt: "Maitre Kudtarkar",
              caption: ""
            });
          });
        });
      });
    });
    chain
      .then(function () {
        renderAbout();
        persistAbout("Add " + files.length + " about photo(s)");
        setStatus("aboutStatus", "Added " + files.length + " photo(s) to slot " + (slot + 1) + ".", "ok");
      })
      .catch(function (err) {
        setStatus("aboutStatus", err.message, "err");
        toast(err.message, true);
        renderAbout();
      });
  }

  $("photoSlots").addEventListener("click", function (e) {
    var btn = e.target.closest("[data-act]");
    if (!btn) return;
    var slot = +btn.dataset.slot;
    if (btn.dataset.act === "add") {
      pendingSlot = slot;
      $("aboutFile").click();
    } else if (btn.dataset.act === "del-photo") {
      var i = +btn.dataset.i;
      if (!aboutPhotos[slot] || !aboutPhotos[slot][i]) return;
      if (!confirm("Remove this photo from slot " + (slot + 1) + "?\n\nThe image file stays in the repository.")) return;
      aboutPhotos[slot].splice(i, 1);
      renderAbout();
      persistAbout("Remove about photo");
    }
  });

  $("aboutFile").addEventListener("change", function () {
    var files = $("aboutFile").files;
    var slot = pendingSlot === null ? 0 : pendingSlot;
    pendingSlot = null;
    if (!files || !files.length) return;
    var list = Array.prototype.slice.call(files);
    $("aboutFile").value = "";
    slotUpload(slot, list);
  });

  function persistAbout(message) {
    if (aboutBusy) return;
    aboutBusy = true;
    siteData.about = siteData.about || {};
    siteData.about.pools = aboutPhotos;
    siteData.about.photos = aboutPhotos
      .map(function (pool) { return pool[0]; })
      .filter(Boolean);
    setStatus("aboutStatus", "Saving...");
    putFile(SITE_PATH, JSON.stringify(siteData, null, 2) + "\n", siteSha, message || "Update about photos")
      .then(function (r) {
        siteSha = r.content.sha;
        setStatus("aboutStatus", "Saved", "ok");
        toast("About photos published.");
      })
      .catch(function (err) {
        setStatus("aboutStatus", err.message, "err");
        toast(err.message, true);
      })
      .finally(function () { aboutBusy = false; });
  }

  function resizeImage(file) {
    if (!isImageFile(file)) return Promise.reject(new Error("That file is not an image."));
    return processImage(file, { removeBg: false, max: 1200 });
  }

  /* slot uploads are wired below renderAbout */


  $("aboutSave").addEventListener("click", function () {
    $("photoSlots").querySelectorAll(".pool-caption").forEach(function (inp) {
      var s = +inp.dataset.slot, i = +inp.dataset.i;
      if (aboutPhotos[s] && aboutPhotos[s][i]) aboutPhotos[s][i].caption = inp.value.trim();
    });
    persistAbout("Update about captions");
  });

  $("aboutReload").addEventListener("click", function () {
    getFile(SITE_PATH)
      .then(function (s) {
        siteSha = s.sha;
        siteData = s.text ? JSON.parse(s.text) : {};
        loadAbout();
        toast("Reloaded.");
      })
      .catch(function (err) { toast(err.message, true); });
  });

  $("repoBtn").addEventListener("click", function () {
    if (cfg) {
      $("owner").value = cfg.owner;
      $("repo").value = cfg.repo;
      $("branch").value = cfg.branch;
      $("imageDir").value = cfg.imageDir || "assets/paintings";
      $("token").value = cfg.token;
    } else {
      prefillConnect();
      $("token").value = "";
    }
    showConnect();
  });

  /* ---------- settings ---------- */

  function fillSettingsForm() {
    $("sEmail").value = siteData.contactEmail || "";
  }

  $("settingsForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    setStatus("settingsStatus", "Saving…");
    siteData.contactEmail = $("sEmail").value.trim();
    putFile(SITE_PATH, JSON.stringify(siteData, null, 2) + "\n", siteSha, "Update site settings")
      .then(function (r) {
        siteSha = r.content.sha;
        setStatus("settingsStatus", "Saved", "ok");
        toast("Settings published.");
      })
      .catch(function (err) {
        setStatus("settingsStatus", err.message, "err");
        toast(err.message, true);
      })
      .finally(function () { busy = false; });
  });

  /* ---------- tabs ---------- */

  document.querySelectorAll(".tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".tab").forEach(function (t) { t.classList.remove("active"); });
      tab.classList.add("active");
      ["paintings", "about", "settings"].forEach(function (name) {
        $("tab-" + name).hidden = name !== tab.dataset.tab;
      });
    });
  });

  /* ---------- boot ---------- */

  var saved = loadCfg();
  if (saved) {
    cfg = saved;
    $("owner").value = saved.owner;
    $("repo").value = saved.repo;
    $("branch").value = saved.branch;
    $("imageDir").value = saved.imageDir || "assets/paintings";
    $("token").value = saved.token;
  }
  if (sessionStorage.getItem(SESSION_KEY) === "1") {
    showApp();
  } else {
    showLogin();
  }
})();
