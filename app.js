const STORAGE_KEY = "nibbl_state_v1";
const SCAN_HISTORY_KEY = "nibbl_scan_history_v1";
const API_BASE = "https://nibbl-app.onrender.com";

const DOGS = [
  { id: "bailey", name: "Bailey", slots: ["morning", "noon", "evening"] },
  { id: "bruno", name: "Bruno", slots: ["morning", "noon", "evening"] },
];

const FOOD_TYPES = [
  { id: "dog_food", label: "Dog Food" },
  { id: "leftovers", label: "Leftovers" },
  { id: "skipped", label: "Skipped" },
];

const SAFETY_GUIDE = [
  {
    name: "Plain cooked rice",
    status: "safe",
    note: "Easy on digestion in small amounts.",
  },
  {
    name: "Plain boiled chicken (no bones)",
    status: "safe",
    note: "Remove skin, seasoning, and all bones.",
  },
  {
    name: "Fish / tinapa with bones",
    status: "caution",
    note: "Choking hazard; salty or processed fish is risky.",
  },
  {
    name: "Bread / biscuits",
    status: "caution",
    note: "Check for sugar, raisins, or artificial sweeteners.",
  },
  {
    name: "Onion & garlic",
    status: "toxic",
    note: "Damages red blood cells in dogs and cats.",
  },
  {
    name: "Tomato sauce / gravy",
    status: "toxic",
    note: "May contain garlic, onion, salt, and spices.",
  },
  {
    name: "Chocolate & caffeine",
    status: "toxic",
    note: "Keep strictly out of reach.",
  },
];

let safetyGuideItems = [...SAFETY_GUIDE];

async function loadSafetyGuide() {
  try {
    const res = await fetch("./safety-data.json");
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data) && data.length) {
      safetyGuideItems = data;
      renderSafetyList(document.getElementById("safety-search")?.value || "");
    }
  } catch (_) {
    // Fallback silently to built-in SAFETY_GUIDE
  }
}

const ACTION_TIPS = {
  safe: {
    dog: "Safe in small, plain portions. Watch for tummy upset if it is new.",
    cat: "Generally okay if plain and unseasoned; keep portions small.",
  },
  caution: {
    dog: "Hold off until you confirm ingredients, sodium, and no bones/sweeteners.",
    cat: "Avoid feeding unless vet-approved; check for fish bones, salt, or additives.",
  },
  toxic: {
    dog: "Do not feed. Remove access immediately and call a vet if eaten.",
    cat: "Do not feed. Keep away from bowls and contact a vet if ingested.",
  },
  unknown: {
    dog: "Do not feed yet. Read the full pouch label or use the offline guide.",
    cat: "Do not feed yet. Verify ingredients on the label before serving.",
  },
};

let previewObjectUrl = null;
let currentPetMode = "dog";

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return { logger: "Me", logs: [], water: {} };
}

let state = loadState();

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadScanHistory() {
  try {
    const raw = localStorage.getItem(SCAN_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
}

let scanHistory = loadScanHistory();

function saveScanHistory() {
  localStorage.setItem(
    SCAN_HISTORY_KEY,
    JSON.stringify(scanHistory.slice(0, 20)),
  );
}

function escapeHtml(text = "") {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function polishScanReason(reason) {
  if (!reason) return "No additional scan details were provided.";
  return reason
    .replace(/\boften contains\b/gi, "may contain")
    .replace(/\bcan contain\b/gi, "may contain");
}

function renderHeader() {
  const today = getTodayStr();
  const properCount = state.logs.filter(
    (l) => l.date === today && l.foodType === "dog_food",
  ).length;
  const totalSlots = DOGS.reduce((sum, d) => sum + d.slots.length, 0);
  const summaryEl = document.getElementById("today-summary");
  if (summaryEl)
    summaryEl.textContent = `${properCount} / ${totalSlots} proper`;
}

function setMealLog(dogId, slot, foodType) {
  const today = getTodayStr();
  const idx = state.logs.findIndex(
    (l) => l.date === today && l.dogId === dogId && l.slot === slot,
  );
  const entry = {
    date: today,
    dogId,
    slot,
    foodType,
    by: state.logger || "Me",
    time: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };

  if (idx >= 0) state.logs[idx] = entry;
  else state.logs.unshift(entry);

  saveState();
  renderAll();
}

function renderMeals() {
  const container = document.getElementById("meals-list");
  if (!container) return;
  const today = getTodayStr();

  container.innerHTML = DOGS.map((dog) =>
    dog.slots
      .map((slot) => {
        const current = state.logs.find(
          (l) => l.date === today && l.dogId === dog.id && l.slot === slot,
        );
        const buttons = FOOD_TYPES.map((ft) => {
          const selected = current?.foodType === ft.id ? "is-selected" : "";
          return `<button type="button" class="chip-btn ${selected}" data-dog="${dog.id}" data-slot="${slot}" data-food="${ft.id}">${ft.label}</button>`;
        }).join("");

        return `
        <div class="slot-row">
          <div class="row-between">
            <span class="slot-title">${dog.name} · ${slot}</span>
            <span class="muted">${current ? `${current.by} (${current.time})` : "Not logged"}</span>
          </div>
          <div class="row-gap">${buttons}</div>
        </div>
      `;
      })
      .join(""),
  ).join("");

  container.querySelectorAll(".chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setMealLog(btn.dataset.dog, btn.dataset.slot, btn.dataset.food);
    });
  });
}

function renderWater() {
  const container = document.getElementById("water-list");
  if (!container) return;
  const today = getTodayStr();
  const dayWater = state.water[today] || {};

  container.innerHTML = DOGS.map((dog) => {
    const count = dayWater[dog.id] || 0;
    return `
      <div class="row-between slot-row">
        <div>
          <strong>${dog.name}</strong>
          <div class="muted">${count} refill${count === 1 ? "" : "s"} today</div>
        </div>
        <button type="button" class="chip-btn" data-water-dog="${dog.id}">+ Refill</button>
      </div>
    `;
  }).join("");

  container.querySelectorAll("[data-water-dog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dogId = btn.dataset.waterDog;
      if (!state.water[today]) state.water[today] = {};
      state.water[today][dogId] = (state.water[today][dogId] || 0) + 1;
      saveState();
      renderWater();
    });
  });
}

function renderSafetyList(query = "") {
  const listEl = document.getElementById("safety-list");
  if (!listEl) return;
  const q = query.trim().toLowerCase();

  const items = safetyGuideItems.filter(
    (item) =>
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.note.toLowerCase().includes(q),
  );

  listEl.innerHTML = items
    .map(
      (item) => `
    <div class="safety-item">
      <div>
        <strong>${escapeHtml(item.name)}</strong>
        <div class="muted">${escapeHtml(item.note)}</div>
      </div>
      <span class="status-badge status-${item.status}">${item.status.toUpperCase()}</span>
    </div>
  `,
    )
    .join("");
}

function renderScanHistory() {
  const safetyCard = document.querySelector("#view-safety .scan-card");
  if (!safetyCard) return;

  let section = document.getElementById("scan-history-section");
  if (!section) {
    section = document.createElement("div");
    section.id = "scan-history-section";
    section.className = "mt-12";
    safetyCard.appendChild(section);
  }

  if (!scanHistory.length) {
    section.innerHTML = `
      <div class="row-between">
        <h3 class="section-title" style="margin:0;">Scan History</h3>
      </div>
      <p class="muted">No recent scans saved yet.</p>
    `;
    return;
  }

  const rows = scanHistory
    .slice(0, 8)
    .map(
      (item) => `
      <div class="slot-row">
        <div class="row-between">
          <strong>${escapeHtml(item.item_detected || "Unknown item")}</strong>
          <span class="status-badge status-${escapeHtml(item.status || "unknown")}">${escapeHtml((item.status || "unknown").toUpperCase())}</span>
        </div>
        <div class="muted">${escapeHtml((item.pet || "dog").toUpperCase())} · ${escapeHtml(item.time || "")}</div>
      </div>
    `,
    )
    .join("");

  section.innerHTML = `
    <div class="row-between">
      <h3 class="section-title" style="margin:0;">Scan History</h3>
      <button id="clear-scan-history-btn" type="button" class="chip-btn">Clear</button>
    </div>
    <div class="stack mt-12">${rows}</div>
  `;

  document
    .getElementById("clear-scan-history-btn")
    ?.addEventListener("click", () => {
      scanHistory = [];
      saveScanHistory();
      renderScanHistory();
    });
}

function renderHistory() {
  const listEl = document.getElementById("history-list");
  const alertEl = document.getElementById("streak-alert");
  if (!listEl) return;

  const nonProperStreak = state.logs
    .slice(0, 2)
    .filter(
      (l) => l.foodType === "leftovers" || l.foodType === "skipped",
    ).length;

  if (alertEl) {
    if (nonProperStreak >= 2) {
      alertEl.hidden = false;
      alertEl.textContent = "2 recent non-proper meals";
    } else {
      alertEl.hidden = true;
    }
  }

  if (!state.logs.length) {
    listEl.innerHTML = `<p class="muted">No meal logs yet.</p>`;
    return;
  }

  listEl.innerHTML = state.logs
    .slice(0, 30)
    .map(
      (log) => `
    <div class="slot-row">
      <div class="row-between">
        <strong>${escapeHtml(log.dogId.toUpperCase())} · ${escapeHtml(log.slot)}</strong>
        <span class="muted">${escapeHtml(log.date)} ${escapeHtml(log.time || "")}</span>
      </div>
      <div class="muted">Status: ${escapeHtml(log.foodType)} · By: ${escapeHtml(log.by || "Me")}</div>
    </div>
  `,
    )
    .join("");
}

function ensurePetToggle() {
  const scanCard = document.querySelector("#view-safety .scan-card");
  const scanBtn = scanCard?.querySelector(".scan-btn");
  if (!scanCard || !scanBtn || document.getElementById("pet-mode-toggle"))
    return;

  const wrap = document.createElement("div");
  wrap.id = "pet-mode-toggle";
  wrap.className = "row-gap";
  wrap.style.marginBottom = "10px";
  wrap.innerHTML = `
    <button type="button" class="chip-btn is-selected" data-pet="dog">Dog Mode</button>
    <button type="button" class="chip-btn" data-pet="cat">Cat Mode</button>
  `;

  scanCard.insertBefore(wrap, scanBtn);

  wrap.querySelectorAll("[data-pet]").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentPetMode = btn.dataset.pet;
      wrap.querySelectorAll("[data-pet]").forEach((b) => {
        b.classList.toggle("is-selected", b === btn);
      });
      if (scanHistory[0] && !document.getElementById("scan-result")?.hidden) {
        renderScanResult(scanHistory[0]);
      }
    });
  });
}

function renderScanResult(data) {
  const box = document.getElementById("scan-result");
  if (!box) return;

  const status = (data.status || "unknown").toLowerCase();
  const labelMap = {
    safe: "SAFE",
    caution: "CAUTION",
    toxic: "TOXIC",
    unknown: "UNKNOWN",
  };

  const reasonText = polishScanReason(data.reason);
  const actionTip =
    ACTION_TIPS[status]?.[currentPetMode] || ACTION_TIPS.unknown.dog;
  const warningHtml = data.check_label_warning
    ? `<p class="scan-warning">Verify the actual pouch or packaging label before feeding.</p>`
    : "";

  box.hidden = false;
  box.innerHTML = `
    <div class="scan-header">
      <strong>${escapeHtml(data.item_detected || "Unknown item")}</strong>
      <span class="status-badge status-${escapeHtml(status)}">${labelMap[status] || "UNKNOWN"}</span>
    </div>
    <p class="scan-reason">${escapeHtml(reasonText)}</p>
    <div class="slot-row mt-12">
      <div class="slot-title">What to do (${currentPetMode === "cat" ? "Cat" : "Dog"})</div>
      <div class="muted">${escapeHtml(actionTip)}</div>
    </div>
    ${warningHtml}
  `;
}

function setPreviewImage(file) {
  const wrap = document.getElementById("scan-preview-wrap");
  const img = document.getElementById("scan-preview-img");
  if (!wrap || !img || !file) return;

  if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
  previewObjectUrl = URL.createObjectURL(file);
  img.src = previewObjectUrl;
  wrap.hidden = false;
  wrap.classList.add("is-scanning");
}

function clearPreviewImage() {
  const wrap = document.getElementById("scan-preview-wrap");
  const img = document.getElementById("scan-preview-img");
  const box = document.getElementById("scan-result");
  const statusEl = document.getElementById("scan-status-msg");

  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  if (img) img.removeAttribute("src");
  if (wrap) {
    wrap.classList.remove("is-scanning");
    wrap.hidden = true;
  }
  if (box) box.hidden = true;
  if (statusEl) {
    statusEl.textContent =
      "Upload a photo of food or a pouch label to check safety.";
  }
}

async function handleFoodScan(file) {
  const statusEl = document.getElementById("scan-status-msg");
  const box = document.getElementById("scan-result");
  const wrap = document.getElementById("scan-preview-wrap");
  if (!file) return;

  setPreviewImage(file);

  if (statusEl) {
    statusEl.textContent =
      "Scanning image... (first scan may take ~30-50s if waking up)";
  }
  if (box) box.hidden = true;

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch(`${API_BASE}/scan-food`, {
      method: "POST",
      body: formData,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    const record = {
      ...data,
      pet: currentPetMode,
      time: new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    scanHistory.unshift(record);
    saveScanHistory();
    renderScanHistory();

    renderScanResult(record);
    if (statusEl) statusEl.textContent = "Scan complete.";
  } catch (_) {
    if (statusEl) {
      statusEl.textContent =
        "Unable to reach the scan server. Use the offline safety guide below.";
    }
  } finally {
    wrap?.classList.remove("is-scanning");
  }
}

function initTabs() {
  const navBtns = document.querySelectorAll(".nav-btn");
  const panels = document.querySelectorAll(".tab-panel");

  navBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.target;
      navBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      panels.forEach((p) =>
        p.classList.toggle("is-active", p.dataset.tab === target),
      );
    });
  });
}

function initBackup() {
  const exportBtn = document.getElementById("export-btn");
  const importInput = document.getElementById("import-file-input");
  const clearBtn = document.getElementById("clear-btn");

  exportBtn?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nibbl-backup-${getTodayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  importInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed.logs)) {
        state = {
          logger: parsed.logger || "Me",
          logs: parsed.logs,
          water: parsed.water || {},
        };
        saveState();
        renderAll();
      }
    } catch (_) {}
    e.target.value = "";
  });

  clearBtn?.addEventListener("click", () => {
    state.logs = [];
    state.water = {};
    saveState();
    renderAll();
  });
}

function renderAll() {
  renderHeader();
  renderMeals();
  renderWater();
  renderHistory();
  renderScanHistory();
}

document.addEventListener("DOMContentLoaded", () => {
  const loggerSelect = document.getElementById("logger-select");
  if (loggerSelect) {
    loggerSelect.value = state.logger || "Me";
    loggerSelect.addEventListener("change", (e) => {
      state.logger = e.target.value;
      saveState();
    });
  }

  ensurePetToggle();

  const scanInput = document.getElementById("scan-file-input");
  scanInput?.addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    handleFoodScan(file);
    e.target.value = "";
  });

  document
    .getElementById("retake-scan-btn")
    ?.addEventListener("click", clearPreviewImage);

  const searchInput = document.getElementById("safety-search");
  searchInput?.addEventListener("input", (e) =>
    renderSafetyList(e.target.value),
  );

  initTabs();
  initBackup();
  loadSafetyGuide();
  renderSafetyList();
  renderAll();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
});
