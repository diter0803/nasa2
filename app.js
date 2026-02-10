/* =========================
   NASA Certificate Browser
   app.js (FULL)
   ========================= */

/* ====== Global State ====== */
let all = [];
let filtered = [];
let localCerts = [];          // only browser-uploaded certs (persisted)
let activeChip = null;
let currentIndex = -1;

/* ====== LocalStorage ====== */
const LS_KEY = "localCerts_v1";

function loadLocalCerts() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn("localStorage 解析失败，忽略本地证书：", e);
    return [];
  }
}

function saveLocalCerts(list) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn("localStorage 写入失败：", e);
    alert("保存失败：浏览器存储空间可能已满（图片太大）。建议上传前压缩图片，或删除部分本地证书。");
  }
}

/* ====== DOM Helpers ====== */
const el = (id) => document.getElementById(id);

const grid = el("grid");
const searchInput = el("searchInput");
const sortSelect = el("sortSelect");
const emptyState = el("emptyState");
const clearBtn = el("clearBtn");

const statTotal = el("statTotal");
const statShown = el("statShown");
const chipBox = el("chipBox");

/* ====== Detail Modal ====== */
const modal = el("modal");
const modalBackdrop = el("modalBackdrop");
const closeBtn = el("closeBtn");
const prevBtn = el("prevBtn");
const nextBtn = el("nextBtn");

const mTitle = el("mTitle");
const mMeta = el("mMeta");
const mImg = el("mImg");
const mDate = el("mDate");
const mName = el("mName");
const mId = el("mId");
const mTopic = el("mTopic");
const mSource = el("mSource");
const mExplanation = el("mExplanation");
const mTags = el("mTags");
const mFile = el("mFile");

/* ====== Upload Modal (optional, if present in HTML) ====== */
const uploadBtn = el("uploadBtn");
const uploadModal = el("uploadModal");
const uploadClose = el("uploadClose");
const fileInput = el("fileInput");
const uTitle = el("uTitle");
const uDate = el("uDate");
const uName = el("uName");
const confirmUpload = el("confirmUpload");

/* ====== Utilities ====== */
function normalize(s) {
  return (s ?? "")
    .toString()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function parseDateISO(d) {
  // d: YYYY-MM-DD
  if (!d || typeof d !== "string") return new Date(0);
  const parts = d.split("-").map(Number);
  if (parts.length !== 3 || parts.some((x) => Number.isNaN(x))) return new Date(0);
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function formatDateCN(d) {
  const dt = parseDateISO(d);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  if (!Number.isFinite(y) || y <= 1970) return (d || "—");
  return `${y}-${m}-${day}`;
}

function isLocalCert(c) {
  return (c?.id || "").startsWith("LOCAL-");
}

function safeText(x) {
  if (x === null || x === undefined) return "—";
  const s = String(x).trim();
  return s ? s : "—";
}

/* ====== Chips (Quick Filter) ====== */
function buildChips() {
  // Build from tags frequency in current ALL list
  const tagCount = new Map();
  for (const c of all) {
    for (const t of (c.tags ?? [])) {
      tagCount.set(t, (tagCount.get(t) || 0) + 1);
    }
  }

  const top = [...tagCount.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([t]) => t);

  chipBox.innerHTML = "";

  // "全部：清空 chip"
  const allChip = document.createElement("div");
  allChip.className = "chip active";
  allChip.textContent = "全部";
  allChip.addEventListener("click", () => {
    activeChip = null;
    [...chipBox.querySelectorAll(".chip")].forEach((x) => x.classList.remove("active"));
    allChip.classList.add("active");
    applyFilters();
  });
  chipBox.appendChild(allChip);

  for (const label of top) {
    const div = document.createElement("div");
    div.className = "chip";
    div.textContent = label;
    div.addEventListener("click", () => {
      // toggle
      if (activeChip === label) {
        activeChip = null;
        [...chipBox.querySelectorAll(".chip")].forEach((x) => x.classList.remove("active"));
        allChip.classList.add("active");
      } else {
        activeChip = label;
        [...chipBox.querySelectorAll(".chip")].forEach((x) => x.classList.remove("active"));
        div.classList.add("active");
      }
      applyFilters();
    });
    chipBox.appendChild(div);
  }
}

/* ====== Sort ====== */
function applySort(arr) {
  const mode = sortSelect?.value || "date_desc";
  const copy = [...arr];

  if (mode === "date_desc") {
    copy.sort((a, b) => parseDateISO(b.date) - parseDateISO(a.date));
  } else if (mode === "date_asc") {
    copy.sort((a, b) => parseDateISO(a.date) - parseDateISO(b.date));
  } else if (mode === "title_asc") {
    copy.sort((a, b) => normalize(a.title).localeCompare(normalize(b.title)));
  } else if (mode === "name_asc") {
    copy.sort((a, b) => normalize(a.presented_to).localeCompare(normalize(b.presented_to)));
  }

  return copy;
}

/* ====== Filter ====== */
function matchesQuery(c, q) {
  if (!q) return true;
  const blob = normalize([
    c.title,
    c.date,
    c.presented_to,
    c.id,
    c.topic,
    c.source,
    (c.tags || []).join(" "),
    c.explanation,
  ].join(" | "));
  return blob.includes(q);
}

function matchesChip(c) {
  if (!activeChip) return true;
  return (c.tags || []).includes(activeChip);
}

function applyFilters() {
  const q = normalize(searchInput?.value || "");
  filtered = all.filter((c) => matchesQuery(c, q) && matchesChip(c));
  filtered = applySort(filtered);

  renderGrid();
  updateStats();
}

/* ====== Stats ====== */
function updateStats() {
  if (statTotal) statTotal.textContent = String(all.length);
  if (statShown) statShown.textContent = String(filtered.length);

  if (!emptyState) return;
  if (filtered.length === 0) emptyState.classList.remove("hidden");
  else emptyState.classList.add("hidden");
}

/* ====== Card Render ====== */
function cardTemplate(c, idx) {
  const div = document.createElement("div");
  div.className = "card";
  div.tabIndex = 0;

  div.addEventListener("click", () => openModal(idx));
  div.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openModal(idx);
    }
  });

  const thumb = document.createElement("div");
  thumb.className = "thumb";
  const img = document.createElement("img");
  img.src = c.image;
  img.alt = `${safeText(c.title)} - 证书缩略图`;
  img.loading = "lazy";
  thumb.appendChild(img);

  const body = document.createElement("div");
  body.className = "card-body";

  const title = document.createElement("div");
  title.className = "card-title";
  title.textContent = safeText(c.title);

  const meta = document.createElement("div");
  meta.className = "card-meta";
  meta.textContent = `${formatDateCN(c.date)} · Presented to: ${safeText(c.presented_to)}`;

  const badges = document.createElement("div");
  badges.className = "badge-row";

  const b1 = document.createElement("div");
  b1.className = "badge accent";
  b1.textContent = isLocalCert(c) ? "LOCAL" : "APOD CERT";

  const b2 = document.createElement("div");
  b2.className = "badge";
  b2.textContent = safeText(c.id);

  badges.appendChild(b1);
  badges.appendChild(b2);

  body.appendChild(title);
  body.appendChild(meta);
  body.appendChild(badges);

  div.appendChild(thumb);
  div.appendChild(body);

  return div;
}

function renderGrid() {
  grid.innerHTML = "";
  for (let i = 0; i < filtered.length; i++) {
    grid.appendChild(cardTemplate(filtered[i], i));
  }
}

/* ====== Detail Modal ====== */
function openModal(idx) {
  currentIndex = idx;
  const c = filtered[currentIndex];
  if (!c) return;

  mTitle.textContent = safeText(c.title);
  mMeta.textContent = `${formatDateCN(c.date)} · ${safeText(c.topic)}`;
  mImg.src = c.image;

  mDate.textContent = formatDateCN(c.date);
  mName.textContent = safeText(c.presented_to);
  mId.textContent = safeText(c.id);
  mTopic.textContent = safeText(c.topic);
  mSource.textContent = safeText(c.source);
  mExplanation.textContent = safeText(c.explanation);
  mFile.textContent = safeText(c.image);

  mTags.innerHTML = "";
  (c.tags || []).forEach((t) => {
    const span = document.createElement("span");
    span.className = "tag";
    span.textContent = t;
    mTags.appendChild(span);
  });

  // Add local actions (delete / export) inside tags block area (simple + safe)
  // Only for local certs
  if (isLocalCert(c)) {
    const btnRow = document.createElement("div");
    btnRow.style.marginTop = "10px";
    btnRow.style.display = "flex";
    btnRow.style.gap = "8px";
    btnRow.style.flexWrap = "wrap";

    const del = document.createElement("button");
    del.className = "btn";
    del.textContent = "删除该本地证书";
    del.addEventListener("click", () => {
      if (!confirm("确定要删除这张本地上传的证书吗？此操作不可撤销。")) return;
      deleteLocalCertById(c.id);
      closeModal();
    });

    const exp = document.createElement("button");
    exp.className = "btn";
    exp.textContent = "导出本地证书 JSON";
    exp.addEventListener("click", () => exportLocalCerts());

    btnRow.appendChild(del);
    btnRow.appendChild(exp);
    mTags.appendChild(btnRow);
  }

  modal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal() {
  modal.classList.add("hidden");
  document.body.style.overflow = "";
}

function showPrev() {
  if (filtered.length === 0) return;
  currentIndex = (currentIndex - 1 + filtered.length) % filtered.length;
  openModal(currentIndex);
}

function showNext() {
  if (filtered.length === 0) return;
  currentIndex = (currentIndex + 1) % filtered.length;
  openModal(currentIndex);
}

/* ====== Local Cert Actions ====== */
function deleteLocalCertById(id) {
  localCerts = localCerts.filter((c) => c.id !== id);
  saveLocalCerts(localCerts);

  // Rebuild all from local + base (re-fetch base to avoid duplicates)
  // (Simpler & safest)
  init(true).catch((e) => console.error(e));
}

function exportLocalCerts() {
  const data = JSON.stringify(localCerts, null, 2);
  const blob = new Blob([data], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "local-certs.json";
  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ====== Upload (Browser-only) ====== */
function openUploadModal() {
  if (!uploadModal) return;
  uploadModal.classList.remove("hidden");
}

function closeUploadModal() {
  if (!uploadModal) return;
  uploadModal.classList.add("hidden");
  if (fileInput) fileInput.value = "";
  if (uTitle) uTitle.value = "";
  if (uDate) uDate.value = "";
  if (uName) uName.value = "";
}

// Optional: simple downscale to reduce storage usage
async function fileToDataURLWithDownscale(file, maxWidth = 1600) {
  // If you don't want downscale, you can just use FileReader directly.
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  // If not an image dataURL, return as is
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) return dataUrl;

  const img = await new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = reject;
    im.src = dataUrl;
  });

  // No need to downscale
  if (img.width <= maxWidth) return dataUrl;

  const scale = maxWidth / img.width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // Use jpeg to save space (good for scanned certificates)
  return canvas.toDataURL("image/jpeg", 0.85);
}

async function handleConfirmUpload() {
  const file = fileInput?.files?.[0];
  if (!file) {
    alert("请选择证书图片");
    return;
  }

  const title = normalize(uTitle?.value) ? uTitle.value.trim() : "Untitled Certificate";
  const date = uDate?.value ? uDate.value : "2000-01-01";
  const name = normalize(uName?.value) ? uName.value.trim() : "Unknown";

  // Convert to base64 (with downscale to reduce storage)
  let dataUrl;
  try {
    dataUrl = await fileToDataURLWithDownscale(file, 1600);
  } catch (e) {
    console.error(e);
    alert("读取图片失败，请重试。");
    return;
  }

  const cert = {
    id: "LOCAL-" + Date.now(),
    date,
    title,
    presented_to: name,
    image: dataUrl, // base64 dataURL
    source: "Local Upload",
    topic: "User Uploaded Certificate",
    explanation: "This certificate was uploaded locally via browser.",
    tags: ["local", "upload"],
  };

  // Save to local list
  localCerts.unshift(cert);
  saveLocalCerts(localCerts);

  // Rebuild ALL = local + base (safest)
  await init(true);
  applyFilters();

  closeUploadModal();
}

/* ====== Init ====== */
async function init(silent = false) {
  try {
    // 1) Load local certs first (persisted)
    localCerts = loadLocalCerts();

    // 2) Load base certs from certificates.json
    const res = await fetch("certificates.json", { cache: "no-store" });
    if (!res.ok) {
      throw new Error("无法加载 certificates.json（HTTP " + res.status + "）");
    }
    const baseCerts = await res.json();
    if (!Array.isArray(baseCerts)) {
      throw new Error("certificates.json 格式错误：根元素必须是数组 []");
    }

    // 3) Merge (local first)
    all = [...localCerts, ...baseCerts];

    // 4) Render
    filtered = applySort(all);
    buildChips();
    renderGrid();
    updateStats();

    // 5) Bind events (bind once safe-guard)
    bindEventsOnce();

    return true;
  } catch (err) {
    console.error("初始化失败：", err);
    if (!silent) {
      alert("初始化失败：请检查 certificates.json 是否存在、路径是否正确，并确保用 http/https 打开（不要 file://）。");
    }
    return false;
  }
}

/* ====== Bind Events Once ====== */
let _eventsBound = false;

function bindEventsOnce() {
  if (_eventsBound) return;
  _eventsBound = true;

  // search/sort
  searchInput?.addEventListener("input", applyFilters);
  sortSelect?.addEventListener("change", applyFilters);
  clearBtn?.addEventListener("click", () => {
    searchInput.value = "";
    applyFilters();
  });

  // detail modal
  modalBackdrop?.addEventListener("click", closeModal);
  closeBtn?.addEventListener("click", closeModal);
  prevBtn?.addEventListener("click", showPrev);
  nextBtn?.addEventListener("click", showNext);

  // keyboard
  document.addEventListener("keydown", (e) => {
    // Upload modal close
    if (!uploadModal?.classList?.contains("hidden")) {
      if (e.key === "Escape") closeUploadModal();
      return;
    }

    // Detail modal navigation
    if (!modal?.classList?.contains("hidden")) {
      if (e.key === "Escape") closeModal();
      if (e.key === "ArrowLeft") showPrev();
      if (e.key === "ArrowRight") showNext();
    }
  });

  // upload
  if (uploadBtn && uploadModal) {
    uploadBtn.addEventListener("click", openUploadModal);
    uploadClose?.addEventListener("click", closeUploadModal);

    // click backdrop to close (optional)
    const backdrop = uploadModal.querySelector(".modal-backdrop");
    backdrop?.addEventListener("click", closeUploadModal);

    confirmUpload?.addEventListener("click", () => {
      handleConfirmUpload().catch((e) => {
        console.error(e);
        alert("上传失败：可能是图片过大或浏览器存储限制。");
      });
    });
  } else {
    // If upload elements not present, we just skip silently
  }
}

/* ====== Start ====== */
init().catch((e) => console.error(e));