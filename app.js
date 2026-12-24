const STORAGE_KEY = "gajian-dulu-state-v1";
const DEFAULT_DATA = {
  wishlist: [],
  cashflow: [],
  checkoutHistory: [],
  dailyFallback: 0
};

let state = loadState();
let currentFilter = "all";
let currentTxType = "in";
let currentPriority = "tinggi";
let editingWishlistId = null;
let savingWishlistId = null;
let pendingPhotoData = "";
let pendingConfirmAction = null;

function cloneSafe(value) {
  return JSON.parse(JSON.stringify(value));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneSafe(DEFAULT_DATA);
    const parsed = JSON.parse(raw);
    return {
      wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
      cashflow: Array.isArray(parsed.cashflow) ? parsed.cashflow : [],
      checkoutHistory: Array.isArray(parsed.checkoutHistory) ? parsed.checkoutHistory : [],
      dailyFallback: Number.isFinite(Number(parsed.dailyFallback)) ? Number(parsed.dailyFallback) : 0
    };
  } catch {
    return cloneSafe(DEFAULT_DATA);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatRp(num) {
  const n = Number(num);
  return "Rp " + (Number.isFinite(n) ? Math.round(n) : 0).toLocaleString("id-ID");
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = msg;
  toast.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    toast.hidden = true;
  }, 2200);
}

function askConfirm(message, onConfirm) {
  pendingConfirmAction = onConfirm;
  document.getElementById("confirmMessage").textContent = message;
  document.getElementById("confirmModal").hidden = false;
}

function getCashTotals() {
  let totalIn = 0;
  let totalOut = 0;
  for (const tx of state.cashflow) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === "in") totalIn += amt;
    else totalOut += amt;
  }
  return { totalIn, totalOut, net: totalIn - totalOut };
}

function getItemStatus(item, netCash) {
  const remaining = Math.max(0, (Number(item.target) || 0) - (Number(item.saved) || 0));
  if (remaining === 0) return { key: "boleh", label: "Boleh CO" };
  if (netCash >= remaining) return { key: "boleh", label: "Boleh CO" };
  if ((Number(item.saved) || 0) > 0) return { key: "nanggung", label: "Nanggung" };
  return { key: "tahan", label: "Tahan Dulu" };
}

function renderAll() {
  const { totalIn, totalOut, net } = getCashTotals();

  let totalSaved = 0;
  let totalTarget = 0;
  let readyCount = 0;

  for (const item of state.wishlist) {
    totalSaved += Number(item.saved) || 0;
    totalTarget += Number(item.target) || 0;
    if (getItemStatus(item, net).key === "boleh") readyCount++;
  }

  const pct = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;

  document.getElementById("totalSavedDisplay").textContent = formatRp(totalSaved);
  document.getElementById("totalTargetDisplay").textContent = formatRp(totalTarget);
  document.getElementById("overallProgress").style.width = pct + "%";
  document.getElementById("overallPercent").textContent = `${pct}% terkumpul`;
  document.getElementById("walletCashDisplay").textContent = formatRp(net);

  const tipEl = document.getElementById("cashflowTip");
  if (state.cashflow.length === 0) {
    tipEl.textContent = "Belum ada data kas. Catat pemasukan pertamamu di tab Cash.";
  } else if (net > 0) {
    tipEl.textContent = `Sisa kas aman ${formatRp(net)}. Bisa alokasikan sebagian ke wishlist prioritas.`;
  } else {
    tipEl.textContent = "Sisa kas tipis/minus. Tahan checkout dulu sampai kas pulih.";
  }

  renderWishlist(net);
  renderCashflow(totalIn, totalOut, net);
  renderHistory();
  renderStats(readyCount, net);
}

function renderWishlist(netCash) {
  const wrap = document.getElementById("wishlistContainer");
  wrap.innerHTML = "";

  const filtered = state.wishlist.filter((item) => {
    if (currentFilter === "all") return true;
    return getItemStatus(item, netCash).key === currentFilter;
  });

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "card muted";
    empty.textContent = "Belum ada wishlist di filter ini. Tekan tombol + untuk menambah.";
    wrap.appendChild(empty);
    return;
  }

  for (const item of filtered) {
    const status = getItemStatus(item, netCash);
    const pct = item.target > 0 ? Math.min(100, Math.round((item.saved / item.target) * 100)) : 0;

    const card = document.createElement("div");
    card.className = "wl-card";

    const top = document.createElement("div");
    top.className = "wl-top";

    if (item.photo && item.photo.startsWith("data:image/")) {
      const img = document.createElement("img");
      img.className = "wl-img";
      img.src = item.photo;
      img.alt = item.title;
      top.appendChild(img);
    }

    const info = document.createElement("div");
    info.className = "wl-info";

    const title = document.createElement("div");
    title.className = "wl-title";
    title.textContent = item.title;

    const badge = document.createElement("span");
    badge.className = `wl-badge ${status.key}`;
    badge.textContent = `${status.label} • ${item.priority === "tinggi" ? "Tinggi" : "Santai"}`;

    info.append(title, badge);
    top.appendChild(info);

    const progText = document.createElement("div");
    progText.className = "wl-progress-text";
    const left = document.createElement("span");
    left.textContent = `${formatRp(item.saved)} / ${formatRp(item.target)}`;
    const right = document.createElement("span");
    right.textContent = `${pct}%`;
    progText.append(left, right);

    const bar = document.createElement("div");
    bar.className = "wl-bar";
    const fill = document.createElement("div");
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);

    const actions = document.createElement("div");
    actions.className = "wl-actions";

    const btnSave = document.createElement("button");
    btnSave.className = "btn-primary-sm";
    btnSave.textContent = "+ Nabung";
    btnSave.addEventListener("click", () => openSaveModal(item));

    const btnCo = document.createElement("button");
    btnCo.className = "btn-ghost";
    btnCo.textContent = "Checkout";
    btnCo.addEventListener("click", () => {
      askConfirm(`Selesaikan checkout "${item.title}"?`, () => {
        state.checkoutHistory.unshift({
          id: "h-" + Date.now(),
          title: item.title,
          target: item.target,
          date: new Date().toLocaleDateString("id-ID")
        });
        state.wishlist = state.wishlist.filter((w) => w.id !== item.id);
        saveState();
        renderAll();
        showToast("Berhasil dipindah ke Riwayat Checkout.");
      });
    });

    const btnEdit = document.createElement("button");
    btnEdit.className = "btn-ghost";
    btnEdit.textContent = "Edit";
    btnEdit.addEventListener("click", () => openWishlistModal(item));

    const btnDel = document.createElement("button");
    btnDel.className = "btn-danger-sm";
    btnDel.textContent = "Hapus";
    btnDel.addEventListener("click", () => {
      askConfirm(`Hapus wishlist "${item.title}"?`, () => {
        state.wishlist = state.wishlist.filter((w) => w.id !== item.id);
        saveState();
        renderAll();
        showToast("Wishlist dihapus.");
      });
    });

    actions.append(btnSave, btnCo, btnEdit, btnDel);
    card.append(top, progText, bar, actions);
    wrap.appendChild(card);
  }
}

function renderCashflow(totalIn, totalOut, net) {
  document.getElementById("totalInDisplay").textContent = formatRp(totalIn);
  document.getElementById("totalOutDisplay").textContent = formatRp(totalOut);
  document.getElementById("netCashDisplay").textContent = formatRp(net);

  const list = document.getElementById("cashflowList");
  list.innerHTML = "";
  if (state.cashflow.length === 0) {
    const empty = document.createElement("div");
    empty.className = "muted";
    empty.textContent = "Belum ada transaksi.";
    list.appendChild(empty);
    return;
  }

  for (const tx of state.cashflow) {
    const row = document.createElement("div");
    row.className = "tx-item";
    const note = document.createElement("span");
    note.textContent = tx.note || (tx.type === "in" ? "Pemasukan" : "Pengeluaran");
    const amt = document.createElement("span");
    amt.className = tx.type;
    amt.textContent = `${tx.type === "in" ? "+" : "-"} ${formatRp(tx.amount)}`;
    row.append(note, amt);
    list.appendChild(row);
  }
}

function renderHistory() {
  const total = state.checkoutHistory.reduce((s, h) => s + (Number(h.target) || 0), 0);
  document.getElementById("historyTotalDisplay").textContent = formatRp(total);
  document.getElementById("historyCountDisplay").textContent = `${state.checkoutHistory.length} item selesai di-CO`;

  const list = document.getElementById("historyList");
  list.innerHTML = "";
  if (state.checkoutHistory.length === 0) {
    const empty = document.createElement("div");
    empty.className = "card muted";
    empty.textContent = "Belum ada barang yang di-checkout.";
    list.appendChild(empty);
    return;
  }

  for (const h of state.checkoutHistory) {
    const row = document.createElement("div");
    row.className = "card tx-item";
    const left = document.createElement("span");
    left.textContent = `${h.title} (${h.date || "-"})`;
    const right = document.createElement("strong");
    right.textContent = formatRp(h.target);
    row.append(left, right);
    list.appendChild(row);
  }
}

function renderStats(readyCount, net) {
  document.getElementById("statActiveCount").textContent = String(state.wishlist.length);
  document.getElementById("statReadyCount").textContent = String(readyCount);

  const safeDaily = Math.max(0, Math.floor(net / 30));
  document.getElementById("safeDailyDisplay").textContent = `${formatRp(safeDaily)} / hari`;
  const input = document.getElementById("dailyFallbackInput");
  if (document.activeElement !== input) {
    input.value = state.dailyFallback > 0 ? state.dailyFallback : "";
  }

  const perDay = safeDaily > 0 ? safeDaily : state.dailyFallback;
  const estList = document.getElementById("estimateList");
  estList.innerHTML = "";

  if (state.wishlist.length === 0) {
    const p = document.createElement("p");
    p.className = "muted";
    p.textContent = "Tambahkan wishlist untuk melihat estimasi hari.";
    estList.appendChild(p);
    return;
  }

  for (const item of state.wishlist) {
    const rem = Math.max(0, item.target - item.saved);
    const row = document.createElement("div");
    row.className = "tx-item";
    const name = document.createElement("span");
    name.textContent = item.title;
    const est = document.createElement("strong");
    est.textContent = rem === 0 ? "Siap CO!" : perDay > 0 ? `${Math.ceil(rem / perDay)} hari lagi` : "Isi fallback harian";
    row.append(name, est);
    estList.appendChild(row);
  }
}

function openWishlistModal(item = null) {
  editingWishlistId = item ? item.id : null;
  document.getElementById("wishlistModalTitle").textContent = item ? "Edit Wishlist" : "Tambah Wishlist";
  document.getElementById("wlTitle").value = item ? item.title : "";
  document.getElementById("wlTarget").value = item ? item.target : "";
  currentPriority = item ? item.priority : "tinggi";
  document.querySelectorAll(".priority-toggle .pill").forEach((b) => {
    b.classList.toggle("active", b.dataset.priority === currentPriority);
  });

  pendingPhotoData = item?.photo || "";
  const wrap = document.getElementById("photoPreviewWrap");
  const img = document.getElementById("photoPreview");
  if (pendingPhotoData) {
    img.src = pendingPhotoData;
    wrap.hidden = false;
  } else {
    img.removeAttribute("src");
    wrap.hidden = true;
  }

  document.getElementById("wishlistModal").hidden = false;
}

function openSaveModal(item) {
  savingWishlistId = item.id;
  document.getElementById("saveModalTargetName").textContent = item.title;
  document.getElementById("saveAmountInput").value = "";
  document.getElementById("deductCashCheck").checked = true;
  document.getElementById("saveModal").hidden = false;
}

function initEvents() {
  const bottomNav = document.getElementById("bottomNav");
  const tabOrder = ["board", "cash", null, "history", "stats"];

  document.querySelectorAll(".nav-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab;
      const idx = tabOrder.indexOf(tab);
      if (bottomNav && idx >= 0) {
        bottomNav.style.setProperty("--active-index", String(idx));
      }
      document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
      document.getElementById(`view-${tab}`).classList.add("active");
    });
  });

  document.querySelectorAll("#filterPills .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#filterPills .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentFilter = btn.dataset.filter;
      renderAll();
    });
  });

  document.querySelectorAll(".type-toggle .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".type-toggle .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentTxType = btn.dataset.txType;
    });
  });

  document.getElementById("saveTxBtn").addEventListener("click", () => {
    const amount = Number(document.getElementById("txAmount").value);
    const note = document.getElementById("txNote").value.trim();
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast("Masukkan nominal lebih dari 0.");
      return;
    }
    state.cashflow.unshift({
      id: "t-" + Date.now(),
      type: currentTxType,
      amount,
      note
    });
    document.getElementById("txAmount").value = "";
    document.getElementById("txNote").value = "";
    saveState();
    renderAll();
    showToast("Transaksi disimpan.");
  });

  document.getElementById("resetCashBtn").addEventListener("click", () => {
    askConfirm("Reset semua catatan arus kas?", () => {
      state.cashflow = [];
      saveState();
      renderAll();
      showToast("Arus kas di-reset.");
    });
  });

  document.getElementById("clearHistoryBtn").addEventListener("click", () => {
    askConfirm("Hapus semua riwayat checkout?", () => {
      state.checkoutHistory = [];
      saveState();
      renderAll();
      showToast("Riwayat dihapus.");
    });
  });

  document.getElementById("dailyFallbackInput").addEventListener("input", (e) => {
    const v = Number(e.target.value);
    state.dailyFallback = Number.isFinite(v) && v >= 0 ? v : 0;
    saveState();
    renderStats(
      state.wishlist.filter((i) => getItemStatus(i, getCashTotals().net).key === "boleh").length,
      getCashTotals().net
    );
  });

  document.getElementById("openAddModalBtn").addEventListener("click", () => openWishlistModal());
  document.getElementById("closeWishlistModalBtn").addEventListener("click", () => {
    document.getElementById("wishlistModal").hidden = true;
  });

  document.querySelectorAll(".priority-toggle .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".priority-toggle .pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentPriority = btn.dataset.priority;
    });
  });

  document.getElementById("photoInput").addEventListener("change", (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      pendingPhotoData = String(reader.result || "");
      const img = document.getElementById("photoPreview");
      img.src = pendingPhotoData;
      document.getElementById("photoPreviewWrap").hidden = false;
    };
    reader.readAsDataURL(file);
  });

  document.getElementById("removePhotoBtn").addEventListener("click", () => {
    pendingPhotoData = "";
    document.getElementById("photoPreview").removeAttribute("src");
    document.getElementById("photoPreviewWrap").hidden = true;
  });

  document.getElementById("saveWishlistBtn").addEventListener("click", () => {
    const title = document.getElementById("wlTitle").value.trim();
    const target = Number(document.getElementById("wlTarget").value);
    if (!title || !Number.isFinite(target) || target <= 0) {
      showToast("Isi nama barang & target harga valid.");
      return;
    }

    if (editingWishlistId) {
      const idx = state.wishlist.findIndex((w) => w.id === editingWishlistId);
      if (idx >= 0) {
        state.wishlist[idx] = {
          ...state.wishlist[idx],
          title,
          target,
          priority: currentPriority,
          photo: pendingPhotoData
        };
      }
    } else {
      state.wishlist.unshift({
        id: "w-" + Date.now(),
        title,
        target,
        saved: 0,
        priority: currentPriority,
        photo: pendingPhotoData
      });
    }

    document.getElementById("wishlistModal").hidden = true;
    saveState();
    renderAll();
    showToast("Wishlist disimpan.");
  });

  document.querySelectorAll(".quick-amounts .pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.getElementById("saveAmountInput").value = btn.dataset.add;
    });
  });

  document.getElementById("closeSaveModalBtn").addEventListener("click", () => {
    document.getElementById("saveModal").hidden = true;
  });

  document.getElementById("confirmSaveBtn").addEventListener("click", () => {
    const amount = Number(document.getElementById("saveAmountInput").value);
    if (!Number.isFinite(amount) || amount <= 0) {
      showToast("Masukkan nominal tabungan valid.");
      return;
    }
    const item = state.wishlist.find((w) => w.id === savingWishlistId);
    if (!item) return;

    item.saved = (Number(item.saved) || 0) + amount;
    if (document.getElementById("deductCashCheck").checked) {
      state.cashflow.unshift({
        id: "t-" + Date.now(),
        type: "out",
        amount,
        note: `Nabung: ${item.title}`.slice(0, 80)
      });
    }

    document.getElementById("saveModal").hidden = true;
    saveState();
    renderAll();
    showToast("Tabungan ditambahkan!");
  });

  document.getElementById("confirmCancelBtn").addEventListener("click", () => {
    pendingConfirmAction = null;
    document.getElementById("confirmModal").hidden = true;
  });

  document.getElementById("confirmOkBtn").addEventListener("click", () => {
    const fn = pendingConfirmAction;
    pendingConfirmAction = null;
    document.getElementById("confirmModal").hidden = true;
    if (typeof fn === "function") fn();
  });
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

initEvents();
renderAll();
