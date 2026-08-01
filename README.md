# Isekai Tensei Soudouki — Web Reader

Mobile-first static reader for the Vietnamese translation. Chapter text is built from `../text/vi/` and lazy-loaded in the browser.

## Local preview

Serve the `reader/` folder (required for `fetch()` — do not open `index.html` as `file://`):

```bash
cd isekai-tensei-soudouki
python reader/build.py
cd reader && python3 -m http.server 8080
# open http://localhost:8080
```

## Rebuild content after translation

```bash
cd isekai-tensei-soudouki
python reader/build.py
```

This regenerates `public/library.json`, `public/content/volNN/*.txt`, and copies referenced images into `public/images/volNN/` from `../images/`.

## Deploy to Vercel

Live: **https://isekai-tensei-soudouki.vercel.app**

Static site — no build step on Vercel (run `build.py` locally before push).

```bash
python reader/build.py
cd reader
git add -A
git commit -m "Update reader content"
git push origin main   # triggers Vercel production deploy
```

### First-time setup

```bash
cd reader
git init
gh repo create isekai-tensei-reader --public --source=. --remote=origin
git add -A && git commit -m "Initial reader"
git push -u origin main
```

Then import the GitHub repo in [Vercel](https://vercel.com) → Production deploy.

Optional CLI:

```bash
npx vercel link
npx vercel --prod
```

## Project layout

| Path | Role |
|------|------|
| `index.html` | App shell |
| `styles.css` | Mobile-first styles |
| `app.js` | Router, lazy fetch, reader UI |
| `build.py` | Generates `public/` from `../text/vi/` |
| `public/library.json` | Volume + chapter metadata |
| `public/content/` | Chapter bodies (plain text) |
| `public/images/` | Chapter illustrations (from `../images/`) |
| `vercel.json` | Static hosting + cache headers |

## Routes

- `#/` — home (volume grid)
- `#/vol/vol11` — chapter list for a volume
- `#/read/vol11-ch02` — reader view
