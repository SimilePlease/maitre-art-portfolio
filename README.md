# Maitre Kudtarkar — Paintings

A static portfolio site for the painter Maitre Kudtarkar, hosted on GitHub Pages at
**https://maitre.kudtarkar.life**.

No build step, no server, no database. The gallery is driven by one JSON file that the
artist edits herself through a private admin page at `/admin/`.

---

## What is in here

```
index.html                 homepage: hero, gallery, about
404.html                   custom not-found page
CNAME                      custom domain for GitHub Pages
sitemap.xml, robots.txt    search engine basics
data/paintings.json        every painting: title, medium, size, year, note, status, image
data/site.json             contact email + donation settings
assets/css/style.css       all site styling
assets/js/main.js          gallery rendering, filters, lightbox, giving meter
assets/paintings/          the image files
assets/about/              photographs of the artist for the About section
admin/                     the artist's private publishing panel
.github/workflows/deploy.yml   deploys to GitHub Pages on every push to main
```

## Signing in

Open `https://maitre.kudtarkar.life/admin/` and sign in with the static credentials in the
`AUTH` block at the top of `admin/admin.js`:

| | |
| --- | --- |
| Username | `maitre` |
| Password | `studio2026` |

**Change these before the site is public.** The password is stored as a SHA-256 hash, so
replace `passHash` with the hash of your new password:

```bash
node -e "console.log(require('crypto').createHash('sha256').update('your-new-password').digest('hex'))"
```

This is a client-side gate only. Anyone who reads `admin/admin.js` can see the hash, so it
keeps casual visitors out but is not real access control. The GitHub token below is what
actually protects the repository.

## Publishing a painting

1. Open `https://maitre.kudtarkar.life/admin/`.
2. Sign in, then connect once with a GitHub fine-grained token (see below).
3. **Add painting** → drop a photo → fill in title, year, medium, dimensions,
   collection, status and a short note → **Publish**.
4. GitHub Pages rebuilds in about a minute.

Images are resized in the browser to a maximum of 1800 px on the long edge and
re-encoded as JPEG, so a phone photo of 8 MB lands in the repository at a few
hundred KB. Nothing is uploaded anywhere except the repository itself.

### The token

GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens**
→ Generate new token.

- Repository access: **Only select repositories** → this repository.
- Permissions: **Contents → Read and write**.

Paste it into the admin page. It is stored in that browser's `localStorage` only and is
never sent anywhere except `api.github.com`. Use **Forget this device** on a shared
computer. Rotate the token if the device is lost.

## About photos

The About section shows up to three photographs of Maitre beside the artist statement — the
first is the large lead image, the next two are squares. Manage them from the admin
**About photos** tab: add (multiple at once), reorder, edit captions, delete. They are stored
in `data/site.json` under `about.photos` and the files go to `assets/about/`.

## Donations

The standalone Giving section has been removed from the homepage. Every painting card and
every lightbox still carries its own donate button, driven by `data/site.json`:

| Field | Meaning |
| --- | --- |
| `enabled` | set to `false` to hide the donate buttons entirely |
| `sharePercent` | share of each sale forwarded to charity (currently 50) |
| `charityName` | name shown on the buttons (currently Red Cross) |
| `charityUrl` | the charity's website |
| `donateUrl` | where the donate buttons point |
| `note` | retained for reference; not currently displayed |

**Before going live, confirm two things:** that `donateUrl` is the donation page of the
Red Cross society she actually intends to support, and that the 50% commitment is one she
is able to honour and document.

## Hosting

The repository deploys through GitHub Actions (`.github/workflows/deploy.yml`).

1. Push this repository to GitHub.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
3. **Settings → Pages → Custom domain:** `maitre.kudtarkar.life`, then **Save**.
4. At the DNS provider add a `CNAME` record for `maitre` pointing at
   `<your-github-username>.github.io`.
5. Wait for the certificate to be issued, then tick **Enforce HTTPS**.

HTTPS is provided by GitHub Pages automatically once the domain resolves; the
certificate is issued by Let's Encrypt and renewed without intervention.

## Local preview

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080. Opening `index.html` directly from disk will not work,
because the gallery is fetched over HTTP.

## Placeholder content

The six paintings in `data/paintings.json` are generated abstract placeholders, and the
artist statement on the homepage is draft copy. Replace both with real work and real
words before the site is shared publicly.
