const STORAGE_THEME = "isekai-theme";
const STORAGE_FONT = "isekai-font-size";
const STORAGE_LAST = "isekai-last-chapter";
const STORAGE_BOOKMARK = "isekai-bookmark";

const $ = (sel) => document.querySelector(sel);

const els = {
  main: $("#main"),
  topbarTitle: $("#topbarTitle"),
  backBtn: $("#backBtn"),
  themeBtn: $("#themeBtn"),
  gotoBookmarkBtn: $("#gotoBookmarkBtn"),
  bottombar: $("#bottombar"),
  readerTools: $("#readerTools"),
  prevBtn: $("#prevBtn"),
  nextBtn: $("#nextBtn"),
  tocBtn: $("#tocBtn"),
  fontDownBtn: $("#fontDownBtn"),
  fontUpBtn: $("#fontUpBtn"),
  bookmarkBtn: $("#bookmarkBtn"),
  overlay: $("#overlay"),
  drawer: $("#drawer"),
  drawerTitle: $("#drawerTitle"),
  drawerBody: $("#drawerBody"),
  closeDrawerBtn: $("#closeDrawerBtn"),
};

let library = null;
let currentRoute = { view: "home", vol: null, chapterId: null };
let contentCache = new Map();

const KIND_LABELS = {
  prologue: "Mở đầu",
  chapter: "Chương",
  side: "Ngoại truyện",
  intro: "Giới thiệu",
};

function loadTheme() {
  const saved = localStorage.getItem(STORAGE_THEME);
  const theme = saved || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(STORAGE_THEME, next);
}

function loadFontSize() {
  const size = parseFloat(localStorage.getItem(STORAGE_FONT) || "1.05");
  document.documentElement.style.setProperty("--font-size", `${size}rem`);
  return size;
}

function setFontSize(size) {
  const clamped = Math.min(1.4, Math.max(0.85, size));
  document.documentElement.style.setProperty("--font-size", `${clamped}rem`);
  localStorage.setItem(STORAGE_FONT, String(clamped));
  return clamped;
}

function getFontSize() {
  return parseFloat(localStorage.getItem(STORAGE_FONT) || "1.05");
}

function getStoredChapter(storageKey) {
  const id = localStorage.getItem(storageKey);
  if (!id || !library?.chapters.some((c) => c.id === id)) return null;
  return library.chapters.find((c) => c.id === id);
}

function updateGotoBookmarkBtn() {
  const bookmark = getStoredChapter(STORAGE_BOOKMARK);
  const onBookmark = currentRoute.view === "read" && currentRoute.chapterId === bookmark?.id;
  els.gotoBookmarkBtn.hidden = !bookmark || onBookmark;
}

function updateReaderBookmarkBtn() {
  const bookmark = getStoredChapter(STORAGE_BOOKMARK);
  const onBookmark = bookmark && currentRoute.chapterId === bookmark.id;
  els.bookmarkBtn.textContent = onBookmark ? "★" : "🔖";
  els.bookmarkBtn.setAttribute("aria-label", onBookmark ? "Bỏ đánh dấu" : "Đánh dấu");
}

let uiBound = false;

function bindUi() {
  if (uiBound) return;
  uiBound = true;

  window.addEventListener("hashchange", () => render());

  els.backBtn.addEventListener("click", () => {
    if (currentRoute.view === "read") {
      navigate({ view: "vol", vol: currentRoute.vol, chapterId: null });
    } else {
      navigate({ view: "home", vol: null, chapterId: null });
    }
  });

  els.themeBtn.addEventListener("click", toggleTheme);
  els.tocBtn.addEventListener("click", openDrawer);
  els.closeDrawerBtn.addEventListener("click", closeDrawer);
  els.overlay.addEventListener("click", closeDrawer);

  els.fontDownBtn.addEventListener("click", () => {
    setFontSize(getFontSize() - 0.05);
  });

  els.fontUpBtn.addEventListener("click", () => {
    setFontSize(getFontSize() + 0.05);
  });

  els.gotoBookmarkBtn.addEventListener("click", () => {
    const bookmark = getStoredChapter(STORAGE_BOOKMARK);
    if (bookmark) {
      navigate({ view: "read", vol: bookmark.vol, chapterId: bookmark.id });
    }
  });

  els.bookmarkBtn.addEventListener("click", () => {
    if (!currentRoute.chapterId) return;
    const bookmark = getStoredChapter(STORAGE_BOOKMARK);
    if (bookmark?.id === currentRoute.chapterId) {
      localStorage.removeItem(STORAGE_BOOKMARK);
    } else {
      localStorage.setItem(STORAGE_BOOKMARK, currentRoute.chapterId);
    }
    updateReaderBookmarkBtn();
    updateGotoBookmarkBtn();
    els.bookmarkBtn.textContent = "✓";
    setTimeout(updateReaderBookmarkBtn, 1200);
  });
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, "").trim();
  if (!raw) return { view: "home", vol: null, chapterId: null };
  const parts = raw.split("/");
  if (parts[0] === "vol" && parts[1] && !parts[2]) {
    return { view: "vol", vol: parts[1], chapterId: null };
  }
  if (parts[0] === "read" && parts[1]) {
    const ch = library?.chapters.find((c) => c.id === parts[1]);
    return { view: "read", vol: ch?.vol || null, chapterId: parts[1] };
  }
  return { view: "home", vol: null, chapterId: null };
}

function navigate(route, replace = false) {
  let hash = "#/";
  if (route.view === "vol" && route.vol) hash = `#/vol/${route.vol}`;
  if (route.view === "read" && route.chapterId) hash = `#/read/${route.chapterId}`;
  if (replace) location.replace(hash);
  else location.hash = hash.slice(1);
}

function chaptersForVol(vol) {
  return library.chapters.filter((c) => c.vol === vol).sort((a, b) => a.sort - b.sort);
}

function chapterIndex(chapterId) {
  return library.chapters.findIndex((c) => c.id === chapterId);
}

function imageFigure(src) {
  return `<figure class="illus"><img loading="lazy" decoding="async" src="public/${escapeHtml(src)}" alt="Minh họa"></figure>`;
}

function renderWithImages(text, images = []) {
  const lines = text.split("\n");
  const imagesByStart = images.filter((i) => i.placement === "start");
  const imagesByPart = new Map();
  const imagesByPara = new Map();

  for (const img of images) {
    if (img.afterPart != null) {
      if (!imagesByPart.has(img.afterPart)) imagesByPart.set(img.afterPart, []);
      imagesByPart.get(img.afterPart).push(img);
    } else if (img.afterParagraph != null) {
      if (!imagesByPara.has(img.afterParagraph)) imagesByPara.set(img.afterParagraph, []);
      imagesByPara.get(img.afterParagraph).push(img);
    }
  }

  const parts = [];
  for (const img of imagesByStart) parts.push(imageFigure(img.src));

  let buf = [];
  let unitIdx = 0;

  function flushParagraph() {
    const joined = buf.join(" ").trim();
    if (joined) parts.push(`<p>${escapeHtml(joined)}</p>`);
    buf = [];
  }

  function maybeInsertAfterUnit() {
    const imgs = imagesByPara.get(unitIdx);
    if (imgs) for (const img of imgs) parts.push(imageFigure(img.src));
  }

  for (const line of lines) {
    const t = line.trim();
    if (!t || t === "." || t === "。") {
      flushParagraph();
      continue;
    }
    if (/^Phần\s+(\d+)/i.test(t)) {
      flushParagraph();
      parts.push(`<h3>${escapeHtml(t)}</h3>`);
      unitIdx += 1;
      maybeInsertAfterUnit();
      const partNum = parseInt(t.match(/^Phần\s+(\d+)/i)[1], 10);
      const partImgs = imagesByPart.get(partNum);
      if (partImgs) for (const img of partImgs) parts.push(imageFigure(img.src));
      continue;
    }
    if (t === "──" || t.startsWith("──")) {
      flushParagraph();
      parts.push(`<p class="scene-break">${escapeHtml(t)}</p>`);
      unitIdx += 1;
      maybeInsertAfterUnit();
      continue;
    }
    buf.push(t);
    unitIdx += 1;
    maybeInsertAfterUnit();
  }
  flushParagraph();
  return parts.join("\n");
}

function textToHtml(text) {
  return renderWithImages(text, []);
}

function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function fetchChapterContent(chapter) {
  if (contentCache.has(chapter.id)) return contentCache.get(chapter.id);
  const res = await fetch(`public/${chapter.path}`);
  if (!res.ok) throw new Error(`Không tải được: ${chapter.path}`);
  const text = await res.text();
  const html = renderWithImages(text, chapter.images || []);
  contentCache.set(chapter.id, html);
  return html;
}

function renderHome() {
  els.topbarTitle.textContent = library.title;
  els.backBtn.hidden = true;
  els.bottombar.hidden = true;
  els.readerTools.hidden = true;
  updateGotoBookmarkBtn();

  const last = getStoredChapter(STORAGE_LAST);
  const bookmark = getStoredChapter(STORAGE_BOOKMARK);
  const resumeParts = [];
  if (last) {
    resumeParts.push(`<button type="button" class="resume-btn" data-id="${last.id}">Tiếp tục đọc · ${escapeHtml(last.title)}</button>`);
  }
  if (bookmark && bookmark.id !== last?.id) {
    resumeParts.push(`<button type="button" class="resume-btn resume-btn-bookmark" data-id="${bookmark.id}">🔖 Về đánh dấu · ${escapeHtml(bookmark.title)}</button>`);
  }
  const resumeHtml = resumeParts.length
    ? `<div class="resume-actions">${resumeParts.join("")}</div>`
    : "";

  const cards = library.volumes.map((v) => `
    <a class="vol-card" href="#/vol/${v.id}">
      <span class="vol-card-label">${escapeHtml(v.label)}</span>
      <span class="vol-card-title">${escapeHtml(v.label)}</span>
      <span class="vol-badge">${v.chapterCount} mục</span>
    </a>
  `).join("");

  els.main.innerHTML = `
    <section class="hero">
      <h1>${escapeHtml(library.title)}</h1>
      <p>${escapeHtml(library.subtitle)} · ${library.volumes.length} tập</p>
      ${resumeHtml}
    </section>
    <div class="vol-grid">${cards}</div>
  `;

  els.main.querySelectorAll(".resume-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ch = library.chapters.find((c) => c.id === btn.dataset.id);
      if (ch) navigate({ view: "read", vol: ch.vol, chapterId: ch.id });
    });
  });
}

function renderVol(volId) {
  const vol = library.volumes.find((v) => v.id === volId);
  const chapters = chaptersForVol(volId);
  els.topbarTitle.textContent = vol ? vol.label : volId;
  els.backBtn.hidden = false;
  els.bottombar.hidden = true;
  els.readerTools.hidden = true;
  updateGotoBookmarkBtn();

  const items = chapters.map((ch) => `
    <li>
      <button type="button" class="chapter-item" data-id="${ch.id}">
        <span class="chapter-item-kind">${KIND_LABELS[ch.kind] || ch.kind}</span>
        ${escapeHtml(ch.title)}
      </button>
    </li>
  `).join("");

  els.main.innerHTML = `<ul class="chapter-list">${items}</ul>`;
  els.main.querySelectorAll(".chapter-item").forEach((btn) => {
    btn.addEventListener("click", () => navigate({ view: "read", vol: volId, chapterId: btn.dataset.id }));
  });
}

async function renderReader(chapterId) {
  const chapter = library.chapters.find((c) => c.id === chapterId);
  if (!chapter) {
    els.main.innerHTML = `<p class="reader-error">Không tìm thấy chương.</p>`;
    return;
  }

  const vol = library.volumes.find((v) => v.id === chapter.vol);
  els.topbarTitle.textContent = `${vol?.label || chapter.vol} · ${chapter.title}`;
  els.backBtn.hidden = false;
  els.bottombar.hidden = false;
  els.readerTools.hidden = false;
  updateGotoBookmarkBtn();
  updateReaderBookmarkBtn();

  const volChapters = chaptersForVol(chapter.vol);
  const volIdx = volChapters.findIndex((c) => c.id === chapterId);
  const prev = volIdx > 0 ? volChapters[volIdx - 1] : null;
  const next = volIdx < volChapters.length - 1 ? volChapters[volIdx + 1] : null;

  els.prevBtn.disabled = !prev;
  els.nextBtn.disabled = !next;
  els.prevBtn.onclick = prev ? () => navigate({ view: "read", vol: prev.vol, chapterId: prev.id }) : null;
  els.nextBtn.onclick = next ? () => navigate({ view: "read", vol: next.vol, chapterId: next.id }) : null;

  els.main.innerHTML = `
    <article class="reader-body">
      <p class="reader-loading">Đang tải…</p>
    </article>
  `;

  try {
    const html = await fetchChapterContent(chapter);
    els.main.querySelector(".reader-body").innerHTML = html;
    localStorage.setItem(STORAGE_LAST, chapterId);
    window.scrollTo({ top: 0, behavior: "instant" });
  } catch (err) {
    els.main.innerHTML = `<p class="reader-error">${escapeHtml(err.message)}</p>`;
  }
}

function renderDrawer(activeId = null) {
  els.drawerBody.innerHTML = library.volumes.map((vol) => {
    const chapters = chaptersForVol(vol.id);
    const chHtml = chapters.map((ch) => `
      <button type="button" class="drawer-chapter${ch.id === activeId ? " active" : ""}" data-id="${ch.id}">
        ${escapeHtml(ch.title)}
      </button>
    `).join("");
    return `<div class="drawer-vol"><h3>${escapeHtml(vol.label)}</h3>${chHtml}</div>`;
  }).join("");

  els.drawerBody.querySelectorAll(".drawer-chapter").forEach((btn) => {
    btn.addEventListener("click", () => {
      const ch = library.chapters.find((c) => c.id === btn.dataset.id);
      closeDrawer();
      navigate({ view: "read", vol: ch.vol, chapterId: ch.id });
    });
  });
}

function openDrawer() {
  const activeId = currentRoute.view === "read" ? currentRoute.chapterId : null;
  renderDrawer(activeId);
  els.drawerTitle.textContent = "Mục lục";
  els.overlay.hidden = false;
  els.drawer.classList.add("open");
  els.drawer.setAttribute("aria-hidden", "false");
}

function closeDrawer() {
  els.overlay.hidden = true;
  els.drawer.classList.remove("open");
  els.drawer.setAttribute("aria-hidden", "true");
}

async function render() {
  currentRoute = parseHash();

  if (currentRoute.view === "home") renderHome();
  else if (currentRoute.view === "vol") renderVol(currentRoute.vol);
  else if (currentRoute.view === "read") await renderReader(currentRoute.chapterId);
}

async function init() {
  loadTheme();
  loadFontSize();
  bindUi();

  const res = await fetch("public/library.json");
  if (!res.ok) throw new Error("Không tải được library.json");
  library = await res.json();

  if (!location.hash || location.hash === "#" || location.hash === "#/") {
    const last = localStorage.getItem(STORAGE_LAST);
    if (last && library.chapters.some((c) => c.id === last)) {
      const ch = library.chapters.find((c) => c.id === last);
      history.replaceState(null, "", `#/read/${last}`);
      currentRoute = { view: "read", vol: ch.vol, chapterId: last };
      await render();
      return;
    }
  }

  await render();
}

init().catch((err) => {
  els.main.innerHTML = `<p class="reader-error">${escapeHtml(err.message)}</p>`;
});
