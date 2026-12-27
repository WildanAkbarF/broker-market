// ============================================================================
// BROKER MARKET — INTERACTIVE APP + DISCORD LOGIN + MODE TUHAN (ADMIN PANEL)
// ============================================================================

let CONFIG = window.MARKET_CONFIG;

const state = {
  activeCategory: "all",
  searchQuery: "",
  wishlist: new Set(),
  cart: new Map(),
  user: null,
  discordConfigured: false,
  adminDraft: null,
  finance: { totalIncome: 0, totalExpense: 0, netBalance: 0, transactions: [] },
  financeFilter: "all",
  orders: [],
  pendingOrderCount: 0,
  orderFilter: "all",
};

const ICONS = {
  crosshair: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="7" stroke="#111318" stroke-width="1.8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="#111318" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="12" r="2" fill="#0F9D68"/></svg>`,
  ammo: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M9 10V6c0-1.7 1.3-3 3-3s3 1.3 3 3v4H9z" stroke="#111318" stroke-width="1.8" stroke-linejoin="round"/><rect x="8.5" y="10" width="7" height="9" rx="1" stroke="#111318" stroke-width="1.8"/><path d="M7.5 19h9v2h-9v-2z" fill="#0F9D68"/></svg>`,
  crate: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" stroke="#111318" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" stroke="#111318" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="2" fill="#0F9D68"/></svg>`,
  briefcase: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none"><rect x="3" y="8" width="18" height="12" rx="2.5" stroke="#111318" stroke-width="1.8"/><path d="M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" stroke="#111318" stroke-width="1.8"/><path d="M3 13h18" stroke="#111318" stroke-width="1.8"/><rect x="10.5" y="11.5" width="3" height="3" rx="0.8" fill="#0F9D68"/></svg>`,
  verified: `<svg width="12" height="12" viewBox="0 0 24 24" fill="#0F9D68"><path d="M12 2l2.4 2.4 3.4-.5.9 3.3 2.9 1.8-1.4 3.1 1.4 3.1-2.9 1.8-.9 3.3-3.4-.5L12 22l-2.4-2.4-3.4.5-.9-3.3-2.9-1.8 1.4-3.1-1.4-3.1 2.9-1.8.9-3.3 3.4.5L12 2z"/><path d="M9 12l2 2 4-4" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`,
  heart: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};

function formatRupiah(amount) {
  return "Rp" + Number(amount || 0).toLocaleString("id-ID");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 2600);
}

function renderAuthUI() {
  const loginBtn = document.getElementById("discord-login-btn");
  const userPill = document.getElementById("discord-user-pill");
  const adminBtn = document.getElementById("admin-open-btn");
  const avatarEl = document.getElementById("discord-avatar");
  const nameEl = document.getElementById("discord-username");
  const tagEl = document.getElementById("discord-tag");

  if (state.user) {
    loginBtn.classList.add("hidden");
    userPill.classList.remove("hidden");
    adminBtn.classList.toggle("hidden", !state.user.isAdmin);
    avatarEl.src = state.user.avatarUrl;
    nameEl.textContent = state.user.displayName || state.user.username;
    tagEl.textContent = state.user.isAdmin ? `⚡ Admin • @${state.user.username}` : `@${state.user.username}`;
  } else {
    loginBtn.classList.remove("hidden");
    userPill.classList.add("hidden");
    adminBtn.classList.add("hidden");
  }
}

async function fetchMarketData() {
  try {
    const res = await fetch("/api/market");
    if (res.ok) CONFIG = await res.json();
  } catch {}
  renderAll();
}

async function fetchSession() {
  try {
    const res = await fetch("/api/me");
    if (!res.ok) throw new Error("No backend");
    const data = await res.json();
    state.user = data.user || null;
    state.discordConfigured = Boolean(data.discordConfigured);
  } catch {
    state.user = null;
    state.discordConfigured = false;
  }
  renderAuthUI();
  if (state.user && state.user.isAdmin) {
    fetchOrdersData();
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get("discord_setup") === "1") {
    alert("Isi DISCORD_CLIENT_ID dan DISCORD_CLIENT_SECRET di file .env lalu restart node server.js.");
    window.history.replaceState({}, "", "/");
  } else if (params.get("auth_error")) {
    alert("Login Discord gagal (" + params.get("auth_error") + "). Pastikan Redirect URI sudah http://localhost:3000/auth/discord/callback.");
    window.history.replaceState({}, "", "/");
  }
}

function createProductCardHTML(product) {
  const isWished = state.wishlist.has(product.id);
  const lowStock = product.stock <= 10;
  const outOfStock = product.stock <= 0;
  const visual = product.image
    ? `<img src="${product.image}" alt="${product.name}" />`
    : `<div style="transform: scale(2.4); opacity: 0.9;">${ICONS[product.icon] || ICONS.crate}</div>`;

  return `
    <article class="product-card" data-id="${product.id}">
      <div class="card-image-slot" style="background: ${product.tint || "#F7F8FA"}">
        ${visual}
        <button class="card-wishlist-btn ${isWished ? "active" : ""}" type="button" data-wishlist="${product.id}" title="Simpan ke Wishlist">
          ${ICONS.heart}
        </button>
      </div>
      <div class="card-body">
        ${product.badge ? `<span class="badge-official">${ICONS.verified} ${product.badge}</span>` : ""}
        <h3 class="card-title">${product.name}</h3>
        <div class="card-price">${formatRupiah(product.price)}</div>
        <div class="card-footer-row">
          <span class="stock-meta">
            <span class="stock-dot ${lowStock ? "low" : ""}"></span>
            ${outOfStock ? "Stok Habis" : `Stok: ${product.stock}`}
          </span>
          <button class="btn-add-cart" type="button" data-add-cart="${product.id}" ${outOfStock ? "disabled" : ""}>
            ${outOfStock ? "Habis" : "+ Keranjang"}
          </button>
        </div>
      </div>
    </article>
  `;
}

function renderBrand() {
  document.title = `${CONFIG.brandName} — Desktop Marketplace`;
  document.getElementById("header-brand-name").textContent = CONFIG.brandName;
  document.getElementById("header-logo").src = CONFIG.logoPath;
  document.getElementById("search-input").placeholder = CONFIG.searchPlaceholder;
  document.getElementById("footer-copyright").textContent = CONFIG.copyright;
  document.getElementById("footer-payments").textContent = CONFIG.paymentMethods;
}

function renderCategories() {
  const grid = document.getElementById("category-grid");
  grid.innerHTML = CONFIG.categories
    .map(
      (cat) => `
      <button type="button" class="category-card ${state.activeCategory === cat.id ? "active" : ""}" data-category="${cat.id}">
        <span class="category-icon-box">${ICONS[cat.icon] || ICONS.crate}</span>
        <span>
          <div class="category-title">${cat.name}</div>
          <div class="category-sub">${cat.subtitle}</div>
        </span>
      </button>
    `
    )
    .join("");
}

function renderFilterPills() {
  const container = document.getElementById("filter-pills");
  const items = [{ id: "all", name: "Semua" }, ...CONFIG.categories];
  container.innerHTML = items
    .map(
      (item) => `
      <button type="button" class="filter-pill ${state.activeCategory === item.id ? "active" : ""}" data-filter="${item.id}">
        ${item.name}
      </button>
    `
    )
    .join("");
}

function renderProducts() {
  const flashGrid = document.getElementById("flash-grid");
  const catalogGrid = document.getElementById("catalog-grid");
  const emptyState = document.getElementById("empty-state");

  flashGrid.innerHTML = CONFIG.products.filter((p) => p.featured).map(createProductCardHTML).join("");

  const q = state.searchQuery.trim().toLowerCase();
  const filtered = CONFIG.products.filter((p) => {
    const matchCat = state.activeCategory === "all" || p.category === state.activeCategory;
    const matchQuery = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  catalogGrid.innerHTML = filtered.map(createProductCardHTML).join("");
  emptyState.classList.toggle("hidden", filtered.length > 0);
}

function renderFooter() {
  const footerTop = document.getElementById("footer-top");
  const colsHtml = (CONFIG.footerColumns || [])
    .map(
      (col) => `
      <div class="footer-col">
        <h4>${col.title}</h4>
        <ul>${col.links.map((l) => `<li><a href="#">${l}</a></li>`).join("")}</ul>
      </div>
    `
    )
    .join("");

  footerTop.innerHTML = `
    <div>
      <div class="footer-brand-row">
        <img src="${CONFIG.logoPath}" alt="${CONFIG.brandName}" class="footer-brand-logo" />
        <strong>${CONFIG.brandName}</strong>
      </div>
      <p class="footer-desc">${CONFIG.footerDescription}</p>
    </div>
    ${colsHtml}
  `;
}

function renderCart() {
  const countEl = document.getElementById("cart-count");
  const itemsEl = document.getElementById("cart-items");
  const totalEl = document.getElementById("cart-total");

  let totalQty = 0;
  let totalPrice = 0;
  const rows = [];

  for (const [id, qty] of state.cart.entries()) {
    const product = CONFIG.products.find((p) => p.id === id);
    if (!product) continue;
    totalQty += qty;
    totalPrice += product.price * qty;
    rows.push(`
      <div class="cart-item">
        <div class="cart-item-info">
          <span class="cart-item-title">${product.name}</span>
          <span class="cart-item-price">${formatRupiah(product.price)}</span>
        </div>
        <div class="qty-control">
          <button class="qty-btn" type="button" data-qty-dec="${id}">-</button>
          <span>${qty}</span>
          <button class="qty-btn" type="button" data-qty-inc="${id}">+</button>
        </div>
      </div>
    `);
  }

  countEl.textContent = String(totalQty);
  totalEl.textContent = formatRupiah(totalPrice);
  itemsEl.innerHTML = rows.length > 0 ? rows.join("") : `<div class="empty-state">Keranjang masih kosong.</div>`;
}

function renderAll() {
  renderBrand();
  renderCategories();
  renderFilterPills();
  renderProducts();
  renderFooter();
  renderCart();
}

function setCategory(catId) {
  state.activeCategory = catId;
  renderCategories();
  renderFilterPills();
  renderProducts();
}

function toggleCart(open) {
  document.getElementById("cart-backdrop").classList.toggle("hidden", !open);
  document.getElementById("cart-drawer").classList.toggle("hidden", !open);
}

// ============================================================================
// MODE TUHAN / ADMIN PANEL LOGIC
// ============================================================================

async function uploadImageFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const res = await fetch("/api/admin/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Upload gagal");
  return data.path;
}

function openAdminPanel() {
  if (!state.user || !state.user.isAdmin) return;
  state.adminDraft = JSON.parse(JSON.stringify(CONFIG));
  document.getElementById("admin-my-discord-id").textContent = state.user.id;
  renderAdminPanel();
  fetchOrdersData();
  fetchFinanceData();
  document.getElementById("admin-overlay").classList.remove("hidden");
}

async function fetchOrdersData() {
  if (!state.user || !state.user.isAdmin) return;
  try {
    const res = await fetch("/api/admin/orders");
    if (!res.ok) return;
    const data = await res.json();
    state.orders = data.orders || [];
    state.pendingOrderCount = Number(data.pendingCount || 0);
    renderOrdersBadge();
    renderOrdersPanel();
  } catch {}
}

function renderOrdersBadge() {
  const badge = document.getElementById("admin-order-badge");
  const tabCount = document.getElementById("admin-tab-order-count");
  if (tabCount) tabCount.textContent = String(state.orders.length);
  if (badge) {
    badge.textContent = String(state.pendingOrderCount);
    badge.classList.toggle("hidden", state.pendingOrderCount <= 0);
  }
}

function renderOrdersPanel() {
  const list = state.orders.filter((o) => state.orderFilter === "all" || o.status === state.orderFilter);
  const countEl = document.getElementById("ord-list-count");
  if (countEl) countEl.textContent = String(list.length);

  const tbody = document.getElementById("admin-orders-tbody");
  if (!tbody) return;
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#8c95a4;padding:28px;">Belum ada orderan masuk.</td></tr>`;
    return;
  }

  tbody.innerHTML = list
    .map(
      (ord) => `
      <tr>
        <td style="white-space:nowrap;">
          <strong>${ord.id}</strong>
          <div class="tx-note">${formatDateTime(ord.createdAt)}</div>
        </td>
        <td>
          <div class="order-buyer">
            <img src="${ord.buyer?.avatarUrl || ""}" alt="" />
            <div>
              <strong>${ord.buyer?.displayName || ord.buyer?.username || "-"}</strong>
              <div class="tx-note">@${ord.buyer?.username || "-"}</div>
            </div>
          </div>
        </td>
        <td>
          <div class="order-items-list">
            ${(ord.items || []).map((i) => `<span>• ${i.name} <strong>x${i.qty}</strong></span>`).join("")}
            ${ord.note ? `<div class="tx-note">Catatan: ${ord.note}</div>` : ""}
          </div>
        </td>
        <td class="tx-amount-in">${formatRupiah(ord.total)}</td>
        <td>
          <select class="order-status-select ${ord.status}" data-ord-status="${ord.id}">
            <option value="pending" ${ord.status === "pending" ? "selected" : ""}>Menunggu</option>
            <option value="diproses" ${ord.status === "diproses" ? "selected" : ""}>Diproses</option>
            <option value="selesai" ${ord.status === "selesai" ? "selected" : ""}>Selesai</option>
            <option value="dibatalkan" ${ord.status === "dibatalkan" ? "selected" : ""}>Dibatalkan</option>
          </select>
        </td>
        <td>
          <button type="button" class="btn-danger-sm" data-ord-delete="${ord.id}">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");
}

async function fetchFinanceData() {
  if (!state.user || !state.user.isAdmin) return;
  try {
    const res = await fetch("/api/admin/finance");
    if (!res.ok) return;
    state.finance = await res.json();
    renderFinancePanel();
  } catch {}
}

function formatDateTime(iso) {
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso || "-";
  }
}

function renderFinancePanel() {
  const f = state.finance || { totalIncome: 0, totalExpense: 0, netBalance: 0, transactions: [] };
  document.getElementById("fin-total-income").textContent = `+${formatRupiah(f.totalIncome)}`;
  document.getElementById("fin-total-expense").textContent = `-${formatRupiah(f.totalExpense)}`;
  const balPrefix = f.netBalance < 0 ? "-" : "";
  document.getElementById("fin-net-balance").textContent = `${balPrefix}${formatRupiah(Math.abs(f.netBalance))}`;

  const list = f.transactions.filter((tx) => state.financeFilter === "all" || tx.type === state.financeFilter);
  document.getElementById("fin-tx-count").textContent = String(list.length);

  const tbody = document.getElementById("admin-finance-tbody");
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#8c95a4;padding:24px;">Belum ada catatan transaksi keuangan.</td></tr>`;
    return;
  }

  tbody.innerHTML = list
    .map(
      (tx) => `
      <tr>
        <td style="white-space:nowrap;color:#5c6470;">${formatDateTime(tx.createdAt)}</td>
        <td><span class="tx-badge ${tx.type}">${tx.type === "income" ? "Pemasukan" : "Pengeluaran"}</span></td>
        <td>
          <strong>${tx.title}</strong>
          ${tx.note ? `<div class="tx-note">${tx.note}</div>` : ""}
        </td>
        <td>${tx.category || "-"}</td>
        <td class="${tx.type === "income" ? "tx-amount-in" : "tx-amount-out"}">
          ${tx.type === "income" ? "+" : "-"}${formatRupiah(tx.amount)}
        </td>
        <td><button type="button" class="btn-danger-sm" data-fin-delete="${tx.id}">Hapus</button></td>
      </tr>
    `
    )
    .join("");
}

function closeAdminPanel() {
  document.getElementById("admin-overlay").classList.add("hidden");
}

function renderAdminPanel() {
  const d = state.adminDraft;
  if (!d) return;

  // Category select for Add Product form
  const catSelect = document.getElementById("new-prod-category");
  catSelect.innerHTML = d.categories.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");

  // Products table
  document.getElementById("admin-prod-count").textContent = String(d.products.length);
  const prodTbody = document.getElementById("admin-products-tbody");
  prodTbody.innerHTML = d.products
    .map(
      (p, idx) => `
      <tr data-prod-idx="${idx}">
        <td>
          <div class="admin-thumb-wrap">
            ${p.image ? `<img src="${p.image}" class="admin-thumb" alt="" />` : `<div class="admin-thumb" style="display:flex;align-items:center;justify-content:center;font-size:10px;color:#8c95a4;">SVG</div>`}
            <label class="upload-mini-btn">
              Ubah
              <input type="file" accept="image/*" data-prod-upload="${idx}" style="display:none;" />
            </label>
          </div>
        </td>
        <td><input type="text" value="${p.name.replace(/"/g, "&quot;")}" data-prod-field="name" data-idx="${idx}" /></td>
        <td>
          <select data-prod-field="category" data-idx="${idx}">
            ${d.categories
              .map((c) => `<option value="${c.id}" ${c.id === p.category ? "selected" : ""}>${c.name}</option>`)
              .join("")}
          </select>
        </td>
        <td style="width:140px;"><input type="number" min="0" step="1000" value="${p.price}" data-prod-field="price" data-idx="${idx}" /></td>
        <td style="width:92px;"><input type="number" min="0" value="${p.stock}" data-prod-field="stock" data-idx="${idx}" /></td>
        <td style="text-align:center;">
          <input type="checkbox" ${p.featured ? "checked" : ""} data-prod-field="featured" data-idx="${idx}" />
        </td>
        <td>
          <button type="button" class="btn-danger-sm" data-prod-delete="${idx}">Hapus</button>
        </td>
      </tr>
    `
    )
    .join("");

  // Categories table
  const catTbody = document.getElementById("admin-categories-tbody");
  catTbody.innerHTML = d.categories
    .map(
      (c, idx) => `
      <tr>
        <td><code>${c.id}</code></td>
        <td><input type="text" value="${c.name.replace(/"/g, "&quot;")}" data-cat-field="name" data-idx="${idx}" /></td>
        <td><input type="text" value="${c.subtitle.replace(/"/g, "&quot;")}" data-cat-field="subtitle" data-idx="${idx}" /></td>
        <td>
          <select data-cat-field="icon" data-idx="${idx}">
            <option value="crosshair" ${c.icon === "crosshair" ? "selected" : ""}>Target / Senjata</option>
            <option value="ammo" ${c.icon === "ammo" ? "selected" : ""}>Peluru / Ammo</option>
            <option value="crate" ${c.icon === "crate" ? "selected" : ""}>Paket / Barham</option>
            <option value="briefcase" ${c.icon === "briefcase" ? "selected" : ""}>Tas / Disnaker</option>
          </select>
        </td>
        <td><button type="button" class="btn-danger-sm" data-cat-delete="${idx}">Hapus</button></td>
      </tr>
    `
    )
    .join("");

  // Settings form
  document.getElementById("set-brand-name").value = d.brandName || "";
  document.getElementById("set-search-placeholder").value = d.searchPlaceholder || "";
  document.getElementById("set-payments").value = d.paymentMethods || "";
  document.getElementById("set-footer-desc").value = d.footerDescription || "";
  document.getElementById("set-copyright").value = d.copyright || "";
}

async function saveAdminDraft() {
  const d = state.adminDraft;
  d.brandName = document.getElementById("set-brand-name").value.trim() || "BROKER MARKET";
  d.searchPlaceholder = document.getElementById("set-search-placeholder").value.trim();
  d.paymentMethods = document.getElementById("set-payments").value.trim();
  d.footerDescription = document.getElementById("set-footer-desc").value.trim();
  d.copyright = document.getElementById("set-copyright").value.trim();

  const res = await fetch("/api/admin/market", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(d),
  });
  const result = await res.json();
  if (!res.ok) {
    alert(result.error || "Gagal menyimpan perubahan.");
    return;
  }
  CONFIG = result.data;
  renderAll();
  showToast("Perubahan berhasil disimpan permanen!");
}

// Admin Panel Event Listeners
document.getElementById("admin-open-btn").addEventListener("click", openAdminPanel);
document.getElementById("admin-close-btn").addEventListener("click", closeAdminPanel);
document.getElementById("admin-save-btn").addEventListener("click", saveAdminDraft);

document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.getAttribute("data-admin-tab");
    document.querySelectorAll("[data-admin-tab]").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".admin-panel").forEach((p) => p.classList.add("hidden"));
    document.getElementById(`admin-tab-${tab}`).classList.remove("hidden");
  });
});

document.getElementById("admin-add-product-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = state.adminDraft;
  const name = document.getElementById("new-prod-name").value.trim();
  const category = document.getElementById("new-prod-category").value;
  const price = Math.max(0, Number(document.getElementById("new-prod-price").value) || 0);
  const stock = Math.max(0, Number(document.getElementById("new-prod-stock").value) || 0);
  const badge = document.getElementById("new-prod-badge").value.trim();
  const featured = document.getElementById("new-prod-featured").checked;
  const fileInput = document.getElementById("new-prod-image-file");

  let imagePath = "";
  if (fileInput.files && fileInput.files[0]) {
    try {
      imagePath = await uploadImageFile(fileInput.files[0]);
    } catch (err) {
      alert(err.message);
      return;
    }
  }

  const catObj = d.categories.find((c) => c.id === category);
  d.products.unshift({
    id: `p-${Date.now()}`,
    name,
    category,
    badge,
    price,
    stock,
    featured,
    tint: "#F4F6F8",
    icon: catObj ? catObj.icon : "crate",
    image: imagePath,
  });

  e.target.reset();
  document.getElementById("new-prod-stock").value = "10";
  document.getElementById("new-prod-badge").value = "Official";
  renderAdminPanel();
  showToast("Produk ditambahkan — klik Simpan Semua untuk menyimpan.");
});

document.getElementById("admin-add-cat-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("new-cat-name").value.trim();
  const subtitle = document.getElementById("new-cat-sub").value.trim();
  const icon = document.getElementById("new-cat-icon").value;
  const id = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!id) return;
  state.adminDraft.categories.push({ id, name, subtitle, icon });
  e.target.reset();
  renderAdminPanel();
  showToast("Kategori ditambahkan — klik Simpan Semua.");
});

document.getElementById("set-logo-file").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    state.adminDraft.logoPath = await uploadImageFile(file);
    showToast("Logo baru diunggah — klik Simpan Semua.");
  } catch (err) {
    alert(err.message);
  }
});

document.getElementById("admin-overlay").addEventListener("input", (e) => {
  const idx = Number(e.target.getAttribute("data-idx"));
  const pField = e.target.getAttribute("data-prod-field");
  if (pField && state.adminDraft?.products[idx]) {
    const val =
      pField === "price" || pField === "stock"
        ? Math.max(0, Number(e.target.value) || 0)
        : e.target.value;
    state.adminDraft.products[idx][pField] = val;
    if (pField === "category") {
      const cat = state.adminDraft.categories.find((c) => c.id === val);
      if (cat) state.adminDraft.products[idx].icon = cat.icon;
    }
    return;
  }
  const cField = e.target.getAttribute("data-cat-field");
  if (cField && state.adminDraft?.categories[idx]) {
    state.adminDraft.categories[idx][cField] = e.target.value;
  }
});

document.getElementById("admin-overlay").addEventListener("change", async (e) => {
  const ordStatusId = e.target.getAttribute("data-ord-status");
  if (ordStatusId) {
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(ordStatusId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: e.target.value }),
    });
    if (res.ok) {
      const data = await res.json();
      state.orders = data.orders || [];
      state.pendingOrderCount = Number(data.pendingCount || 0);
      renderOrdersBadge();
      renderOrdersPanel();
      showToast("Status order diperbarui!");
    }
    return;
  }
  const idx = Number(e.target.getAttribute("data-idx"));
  const pField = e.target.getAttribute("data-prod-field");
  if (pField === "featured" && state.adminDraft?.products[idx]) {
    state.adminDraft.products[idx].featured = e.target.checked;
    return;
  }
  const uploadIdx = e.target.getAttribute("data-prod-upload");
  if (uploadIdx !== null && e.target.files?.[0]) {
    try {
      const path = await uploadImageFile(e.target.files[0]);
      state.adminDraft.products[Number(uploadIdx)].image = path;
      renderAdminPanel();
      showToast("Foto produk diperbarui — klik Simpan Semua.");
    } catch (err) {
      alert(err.message);
    }
  }
});

document.getElementById("admin-add-finance-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    type: document.getElementById("fin-type").value,
    title: document.getElementById("fin-title").value.trim(),
    category: document.getElementById("fin-category").value,
    amount: Number(document.getElementById("fin-amount").value) || 0,
    note: document.getElementById("fin-note").value.trim(),
  };
  const res = await fetch("/api/admin/finance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.error || "Gagal mencatat transaksi.");
    return;
  }
  state.finance = data;
  e.target.reset();
  renderFinancePanel();
  showToast("Transaksi keuangan tercatat!");
});

document.getElementById("admin-refresh-orders").addEventListener("click", async () => {
  await fetchOrdersData();
  await fetchFinanceData();
  showToast("Daftar orderan diperbarui.");
});

document.getElementById("admin-overlay").addEventListener("click", async (e) => {
  const ordFilter = e.target.getAttribute("data-ord-filter");
  if (ordFilter) {
    state.orderFilter = ordFilter;
    document.querySelectorAll("[data-ord-filter]").forEach((b) =>
      b.classList.toggle("active", b.getAttribute("data-ord-filter") === ordFilter)
    );
    renderOrdersPanel();
    return;
  }
  const delOrd = e.target.getAttribute("data-ord-delete");
  if (delOrd) {
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(delOrd)}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      state.orders = data.orders || [];
      state.pendingOrderCount = Number(data.pendingCount || 0);
      renderOrdersBadge();
      renderOrdersPanel();
      showToast("Order dihapus.");
    }
    return;
  }
  const finFilter = e.target.getAttribute("data-fin-filter");
  if (finFilter) {
    state.financeFilter = finFilter;
    document.querySelectorAll("[data-fin-filter]").forEach((b) =>
      b.classList.toggle("active", b.getAttribute("data-fin-filter") === finFilter)
    );
    renderFinancePanel();
    return;
  }
  const delFin = e.target.getAttribute("data-fin-delete");
  if (delFin) {
    const res = await fetch(`/api/admin/finance/${encodeURIComponent(delFin)}`, { method: "DELETE" });
    if (res.ok) {
      state.finance = await res.json();
      renderFinancePanel();
      showToast("Transaksi dihapus.");
    }
    return;
  }
  const delProd = e.target.getAttribute("data-prod-delete");
  if (delProd !== null) {
    state.adminDraft.products.splice(Number(delProd), 1);
    renderAdminPanel();
    return;
  }
  const delCat = e.target.getAttribute("data-cat-delete");
  if (delCat !== null) {
    state.adminDraft.categories.splice(Number(delCat), 1);
    renderAdminPanel();
  }
});

// ============================================================================
// DISCORD AUTH & STOREFRONT EVENTS
// ============================================================================

document.getElementById("discord-login-btn").addEventListener("click", () => {
  const isLocalFile = window.location.protocol === "file:";
  const isLiveServer =
    (window.location.hostname === "127.0.0.1" || window.location.hostname === "localhost") &&
    window.location.port === "5500";
  if (isLocalFile || isLiveServer) {
    window.location.href = "http://localhost:3000/auth/discord";
  } else {
    window.location.href = "/auth/discord";
  }
});

document.getElementById("discord-logout-btn").addEventListener("click", async () => {
  try {
    await fetch("/api/logout", { method: "POST" });
  } catch {}
  state.user = null;
  renderAuthUI();
  if (state.user && state.user.isAdmin) {
    fetchOrdersData();
  }
});

document.addEventListener("click", (e) => {
  const catBtn = e.target.closest("[data-category]");
  if (catBtn) {
    const id = catBtn.getAttribute("data-category");
    setCategory(state.activeCategory === id ? "all" : id);
    document.getElementById("catalog-section").scrollIntoView({ behavior: "smooth" });
    return;
  }
  const filterBtn = e.target.closest("[data-filter]");
  if (filterBtn) return setCategory(filterBtn.getAttribute("data-filter"));

  const wishBtn = e.target.closest("[data-wishlist]");
  if (wishBtn) {
    const id = wishBtn.getAttribute("data-wishlist");
    if (state.wishlist.has(id)) state.wishlist.delete(id);
    else state.wishlist.add(id);
    return renderProducts();
  }

  const addBtn = e.target.closest("[data-add-cart]");
  if (addBtn) {
    const id = addBtn.getAttribute("data-add-cart");
    const product = CONFIG.products.find((p) => p.id === id);
    const current = state.cart.get(id) || 0;
    if (product && current < product.stock) {
      state.cart.set(id, current + 1);
      renderCart();
    }
    return;
  }

  const decBtn = e.target.closest("[data-qty-dec]");
  if (decBtn) {
    const id = decBtn.getAttribute("data-qty-dec");
    const cur = state.cart.get(id) || 0;
    if (cur <= 1) state.cart.delete(id);
    else state.cart.set(id, cur - 1);
    return renderCart();
  }

  const incBtn = e.target.closest("[data-qty-inc]");
  if (incBtn) {
    const id = incBtn.getAttribute("data-qty-inc");
    const product = CONFIG.products.find((p) => p.id === id);
    const cur = state.cart.get(id) || 0;
    if (product && cur < product.stock) {
      state.cart.set(id, cur + 1);
      renderCart();
    }
  }
});

document.getElementById("search-input").addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  renderProducts();
});
document.getElementById("reset-filter-link").addEventListener("click", () => setCategory("all"));
document.getElementById("btn-all-categories").addEventListener("click", () => {
  setCategory("all");
  document.getElementById("kategori-section").scrollIntoView({ behavior: "smooth" });
});
document.getElementById("flash-all-btn").addEventListener("click", () => {
  setCategory("all");
  document.getElementById("catalog-section").scrollIntoView({ behavior: "smooth" });
});
document.getElementById("cart-open-btn").addEventListener("click", () => toggleCart(true));
document.getElementById("cart-close-btn").addEventListener("click", () => toggleCart(false));
document.getElementById("cart-backdrop").addEventListener("click", () => toggleCart(false));

document.getElementById("checkout-btn").addEventListener("click", async () => {
  if (state.cart.size === 0) return;
  if (!state.user) {
    toggleCart(false);
    document.getElementById("discord-login-btn").click();
    return;
  }
  const items = [...state.cart.entries()].map(([id, qty]) => ({ id, qty }));
  const noteInput = document.getElementById("checkout-note");
  const note = noteInput ? noteInput.value.trim() : "";
  const res = await fetch("/api/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items, note }),
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.error || "Checkout gagal.");
    return;
  }
  CONFIG = data.data;
  state.cart.clear();
  if (noteInput) noteInput.value = "";
  renderAll();
  toggleCart(false);
  if (state.user.isAdmin) fetchOrdersData();
  showToast(`Order ${data.order?.id || ""} berhasil dibuat atas nama @${state.user.username}!`);
});

// Init
fetchMarketData();
fetchSession();
