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
    return String(s || "painting")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "painting";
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
    } else {
      $("repoPill").hidden = true;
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
      ? paintings.length + (paintings.length === 1 ? " painting" : " paintings") + " in " + DATA_PATH
      : "Nothing published yet";

    var collections = {};
    paintings.forEach(function (p) { if (p.collection) collections[p.collection] = 1; });
    $("collectionList").innerHTML = Object.keys(collections).sort()
      .map(function (c) { return "<option value=\"" + c.replace(/"/g, "&quot;") + "\">"; }).join("");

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
      return persist("Reorder paintings");
    }
    if (act === "down" && i < paintings.length - 1) {
      var b = paintings.splice(i, 1)[0];
      paintings.splice(i + 1, 0, b);
      return persist("Reorder paintings");
    }
  });

  function removePainting(i) {
    var p = paintings[i];
    if (!confirm("Remove \"" + (p.title || "this painting") + "\" from the site?\n\nThe image file stays in the repository.")) return;
    paintings.splice(i, 1);
    persist("Remove painting: " + (p.title || p.id));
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

  /* ---------- drawer ---------- */

  function openDrawer(painting) {
    editingId = painting ? painting.id : null;
    pendingImage = null;
    $("drawerTitle").textContent = painting ? "Edit painting" : "Add painting";
    $("savePaintingBtn").textContent = painting ? "Save changes" : "Publish";
    setStatus("paintingStatus", "");

    $("fTitle").value = painting ? painting.title || "" : "";
    $("fYear").value = painting ? painting.year || "" : String(new Date().getFullYear());
    $("fMedium").value = painting ? painting.medium || "" : "";
    $("fDimensions").value = painting ? painting.dimensions || "" : "";
    $("fCollection").value = painting ? painting.collection || "" : "";
    $("fStatus").value = painting ? painting.status || "available" : "available";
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

  /* Returns { base64, ext, width, height, bytes, raw }. raw=true means the
     browser could not decode or convert the file and it is stored as-is. */
  function processImage(file) {
    return new Promise(function (resolve, reject) {
      var finishRaw = function () {
        var reader = new FileReader();
        reader.onload = function () {
          resolve({
            base64: String(reader.result).split(",")[1],
            ext: extFromName(file.name),
            width: 0,
            height: 0,
            bytes: file.size,
            raw: true
          });
        };
        reader.onerror = function () { reject(new Error("Could not read that file.")); };
        reader.readAsDataURL(file);
      };

      var resize = function (img) {
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
        if (!w || !h) return finishRaw();
        var MAX = 1800;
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
        canvas.toBlob(function (blob) {
          if (!blob) return finishRaw();
          var reader = new FileReader();
          reader.onload = function () {
            resolve({
              base64: String(reader.result).split(",")[1],
              ext: "jpg",
              width: cw,
              height: ch,
              bytes: blob.size,
              raw: false
            });
          };
          reader.onerror = function () { reject(new Error("Could not read the converted image.")); };
          reader.readAsDataURL(blob);
        }, "image/jpeg", 0.86);
      };

      var tryDecode = function () {
        decodeToImage(file).then(resize).catch(finishRaw);
      };

      if (HEIC_RE.test(file.name || "") || /^image\/hei[cf]$/i.test(file.type || "")) {
        loadHeic2any()
          .then(function () {
            return window.heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
          })
          .then(function (out) {
            var blob = Array.isArray(out) ? out[0] : out;
            return decodeToImage(blob).then(resize).catch(finishRaw);
          })
          .catch(tryDecode);
      } else {
        tryDecode();
      }
    });
  }

  function handleFile(file) {
    if (!isImageFile(file)) {
      toast("That file is not an image.", true);
      return;
    }
    $("imageHint").textContent = "Preparing image…";
    processImage(file)
      .then(function (img) {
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
          var dataUrl = "data:image/jpeg;base64," + img.base64;
          $("preview").src = dataUrl;
          $("preview").hidden = false;
          $("imageHint").textContent =
            img.width + " × " + img.height + " px · " +
            Math.round(img.bytes / 1024) + " KB after resizing";
        }
      })
      .catch(function (err) {
        toast(err.message, true);
        $("imageHint").textContent = "";
      });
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
      setStatus("paintingStatus", "Choose a photo for this painting.", "err");
      return;
    }

    busy = true;
    $("savePaintingBtn").disabled = true;
    setStatus("paintingStatus", pendingImage ? "Uploading image…" : "Saving…");

    var upload = pendingImage
      ? putBinary(
          cfg.imageDir + "/" + slug(title) + "-" + Date.now().toString(36) + "." + pendingImage.ext,
          pendingImage.base64,
          "Add image: " + title
        )
      : Promise.resolve(null);

    upload
      .then(function (res) {
        var imagePath = existing ? existing.image : null;
        if (res) imagePath = res.content.path;
        setStatus("paintingStatus", "Publishing…");

        var record = {
          id: existing ? existing.id : "p-" + Date.now().toString(36),
          title: title,
          year: $("fYear").value.trim(),
          medium: $("fMedium").value.trim(),
          dimensions: $("fDimensions").value.trim(),
          collection: $("fCollection").value.trim(),
          status: $("fStatus").value,
          featured: $("fFeatured").checked,
          wide: $("fWide").checked,
          tall: $("fTall").checked,
          hidden: $("fHidden").checked,
          description: $("fDescription").value.trim(),
          image: imagePath
        };

        if (existing) {
          var idx = paintings.indexOf(existing);
          paintings[idx] = record;
        } else {
          paintings.unshift(record);
        }

        var payload = JSON.stringify({ updated: new Date().toISOString().slice(0, 10), paintings: paintings }, null, 2) + "\n";
        return putFile(DATA_PATH, payload, paintingsSha, "Update painting: " + title).then(function (r) {
          paintingsSha = r.content.sha;
        });
      })
      .then(function () {
        renderList();
        closeDrawer();
        toast("Published. The site updates in about a minute.");
      })
      .catch(function (err) {
        setStatus("paintingStatus", err.message, "err");
        toast(err.message, true);
      })
      .finally(function () {
        busy = false;
        $("savePaintingBtn").disabled = false;
      });
  });

  /* ---------- about photos ---------- */

  var aboutPhotos = [];
  var aboutBusy = false;

  function loadAbout() {
    aboutPhotos = ((siteData.about && siteData.about.photos) || []).slice();
    renderAbout();
  }

  function renderAbout() {
    var list = $("aboutList");
    list.innerHTML = "";
    $("aboutEmpty").hidden = aboutPhotos.length > 0;
    aboutPhotos.forEach(function (p, i) {
      var el = document.createElement("div");
      el.className = "item";
      el.innerHTML =
        '<div class="item-thumb"><img src="../' + p.src + '" alt="" loading="lazy"></div>' +
        '<div class="item-main">' +
          '<input class="caption-input" data-i="' + i + '" type="text" value="' +
            String(p.caption || "").replace(/"/g, "&quot;") + '" placeholder="Caption (optional)">' +
          '<p class="item-meta">' + (i === 0 ? "Large photo" : "Small photo") + "</p>" +
        "</div>" +
        '<div class="item-actions">' +
          '<button class="icon-btn" data-act="up" data-i="' + i + '" aria-label="Move up">↑</button>' +
          '<button class="icon-btn" data-act="down" data-i="' + i + '" aria-label="Move down">↓</button>' +
          '<button class="icon-btn danger" data-act="del" data-i="' + i + '" aria-label="Delete">✕</button>' +
        "</div>";
      list.appendChild(el);
    });
  }

  function persistAbout(message) {
    if (aboutBusy) return;
    aboutBusy = true;
    siteData.about = siteData.about || {};
    siteData.about.photos = aboutPhotos;
    setStatus("aboutStatus", "Saving…");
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
    return processImage(file);
  }

  $("aboutAdd").addEventListener("click", function () { $("aboutFile").click(); });

  $("aboutFile").addEventListener("change", function () {
    var files = Array.prototype.slice.call($("aboutFile").files || []);
    if (!files.length) return;
    setStatus("aboutStatus", "Uploading " + files.length + " photo(s)…");
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        return resizeImage(f).then(function (img) {
          var name = "about-" + Date.now().toString(36) + "-" +
            Math.random().toString(36).slice(2, 6) + "." + img.ext;
          return putBinary("assets/about/" + name, img.base64, "Add about photo").then(function (res) {
            aboutPhotos.push({ src: res.content.path, alt: "Maitre Kudtarkar", caption: "" });
          });
        });
      });
    });
    chain
      .then(function () {
        renderAbout();
        persistAbout("Add about photos");
      })
      .catch(function (err) {
        setStatus("aboutStatus", err.message, "err");
        toast(err.message, true);
      })
      .finally(function () { $("aboutFile").value = ""; });
  });

  $("aboutList").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var i = +btn.dataset.i;
    var act = btn.dataset.act;
    if (act === "del") {
      if (!confirm("Remove this photo from the About section?")) return;
      aboutPhotos.splice(i, 1);
      renderAbout();
      return persistAbout("Remove about photo");
    }
    if (act === "up" && i > 0) {
      var a = aboutPhotos.splice(i, 1)[0];
      aboutPhotos.splice(i - 1, 0, a);
      renderAbout();
      return persistAbout("Reorder about photos");
    }
    if (act === "down" && i < aboutPhotos.length - 1) {
      var b = aboutPhotos.splice(i, 1)[0];
      aboutPhotos.splice(i + 1, 0, b);
      renderAbout();
      return persistAbout("Reorder about photos");
    }
  });

  $("aboutSave").addEventListener("click", function () {
    $("aboutList").querySelectorAll(".caption-input").forEach(function (inp) {
      var i = +inp.dataset.i;
      if (aboutPhotos[i]) aboutPhotos[i].caption = inp.value.trim();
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
