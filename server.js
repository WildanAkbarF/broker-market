// ============================================================================
// BROKER MARKET — SERVER + DISCORD OAUTH2 + MODE TUHAN (ADMIN API)
// Jalankan dengan: node server.js
// ============================================================================

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function loadEnv() {
  const jsonPath = path.join(__dirname, "discord-config.json");
  if (fs.existsSync(jsonPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
      for (const [k, v] of Object.entries(cfg)) {
        if (v !== "" && v !== null && v !== undefined && !process.env[k]) {
          process.env[k] = String(v);
        }
      }
    } catch {}
  }

  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

const PORT = Number(process.env.PORT || 3000);
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || "";
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || "";
const EXPLICIT_REDIRECT_URI = process.env.DISCORD_REDIRECT_URI || "";

function getRedirectUri(req) {
  if (EXPLICIT_REDIRECT_URI) return EXPLICIT_REDIRECT_URI;
  const proto = req.headers["x-forwarded-proto"] || "http";
  const host = req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}/auth/discord/callback`;
}

function makeSessionCookie(req, value, maxAgeSeconds) {
  const isHttps = (req.headers["x-forwarded-proto"] || "").includes("https");
  const parts = [`broker_sid=${value}`, "HttpOnly", "Path=/", "SameSite=Lax"];
  if (typeof maxAgeSeconds === "number") parts.push(`Max-Age=${maxAgeSeconds}`);
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

// Kosongkan ADMIN_DISCORD_IDS agar akun Discord yang login otomatis jadi Admin,
// atau isi ID Discord (pisahkan koma) untuk mengunci akses admin khusus ID tertentu.
const ADMIN_DISCORD_IDS = (process.env.ADMIN_DISCORD_IDS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const DATA_FILE = path.join(__dirname, "market-data.json");
const FINANCE_FILE = path.join(__dirname, "finance-data.json");
const ORDERS_FILE = path.join(__dirname, "orders-data.json");
const UPLOADS_DIR = path.join(__dirname, "assets", "uploads");

const sessions = new Map(); // sessionId -> { id, username, displayName, avatarUrl, isAdmin }
const oauthStates = new Set();

const DEFAULT_MARKET_DATA = {
  brandName: "BROKER MARKET",
  logoPath: "./assets/broker-logo.jpg",
  searchPlaceholder: "Cari senjata, peluru, barham, atau barang disnaker...",
  footerDescription:
    "Marketplace modern & minimalis untuk semua kebutuhan transaksi Anda. Cepat, rapi, dan transparan.",
  copyright: "© 2026 BROKER MARKET. Seluruh hak cipta dilindungi.",
  paymentMethods: "Tunai  •  Transfer Bank  •  QRIS  •  Crypto",
  categories: [
    { id: "senjata", name: "Senjata", subtitle: "Pistol, SMG, Rifle & Melee", icon: "crosshair" },
    { id: "peluru", name: "Peluru", subtitle: "Ammo 9mm, 5.56, Shotgun", icon: "ammo" },
    { id: "barham", name: "Barham", subtitle: "Item khusus & paket terbatas", icon: "crate" },
    { id: "barang-disnaker", name: "Barang Disnaker", subtitle: "Bahan baku, alat & hasil kerja", icon: "briefcase" },
  ],
  products: [
    { id: "p-01", name: "Tactical Pistol 9mm Standard", category: "senjata", badge: "Official", price: 1499000, stock: 14, featured: true, tint: "#F3F5F8", icon: "crosshair", image: "" },
    { id: "p-02", name: "Box Peluru 9mm (Isi 50 Butir)", category: "peluru", badge: "Official", price: 250000, stock: 68, featured: true, tint: "#F4F7F5", icon: "ammo", image: "" },
    { id: "p-03", name: "Paket Barham Tier-1 Sealed Crate", category: "barham", badge: "Official", price: 890000, stock: 9, featured: true, tint: "#F8F6F2", icon: "crate", image: "" },
    { id: "p-04", name: "Set Peralatan Tambang & Besi Disnaker", category: "barang-disnaker", badge: "Official", price: 420000, stock: 32, featured: true, tint: "#F3F4F8", icon: "briefcase", image: "" },
    { id: "p-05", name: "Compact SMG Tactical Matte Black", category: "senjata", badge: "Official", price: 3450000, stock: 6, featured: false, tint: "#F6F5F3", icon: "crosshair", image: "" },
    { id: "p-06", name: "Assault Rifle 5.56 Modular Edition", category: "senjata", badge: "Official", price: 5800000, stock: 4, featured: false, tint: "#F2F4F7", icon: "crosshair", image: "" },
    { id: "p-07", name: "Box Peluru Rifle 5.56 (Isi 60 Butir)", category: "peluru", badge: "Official", price: 480000, stock: 54, featured: false, tint: "#F7F6F1", icon: "ammo", image: "" },
    { id: "p-08", name: "Shotgun Shells 12-Gauge Pack (Isi 25)", category: "peluru", badge: "Official", price: 390000, stock: 41, featured: false, tint: "#F3F6F5", icon: "ammo", image: "" },
    { id: "p-09", name: "Barham Lockpick Pro Kit (5 pcs)", category: "barham", badge: "Official", price: 315000, stock: 27, featured: false, tint: "#F7F3F5", icon: "crate", image: "" },
    { id: "p-10", name: "Barham Tactical Armor Vest Heavy", category: "barham", badge: "Official", price: 750000, stock: 19, featured: false, tint: "#F2F7F6", icon: "crate", image: "" },
    { id: "p-11", name: "Kayu Olahan Grade-A (Bundle 50x)", category: "barang-disnaker", badge: "Official", price: 185000, stock: 120, featured: false, tint: "#F5F5F4", icon: "briefcase", image: "" },
    { id: "p-12", name: "Besi Batangan & Kain Disnaker Pack", category: "barang-disnaker", badge: "Official", price: 275000, stock: 85, featured: false, tint: "#F4F6F8", icon: "briefcase", image: "" },
  ],
  footerColumns: [
    { title: "Kategori", links: ["Senjata", "Peluru", "Barham", "Barang Disnaker"] },
    { title: "Bantuan", links: ["Pusat Bantuan", "Cara Pemesanan", "Cek Stok", "Syarat & Ketentuan"] },
    { title: "Tentang Kami", links: ["Tentang BROKER MARKET", "Mitra Penjual", "Keamanan Transaksi", "Kontak"] },
  ],
};

function loadMarketData() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_MARKET_DATA, null, 2), "utf8");
    return JSON.parse(JSON.stringify(DEFAULT_MARKET_DATA));
  }
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_MARKET_DATA));
  }
}

function saveMarketData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

function loadFinanceData() {
  if (!fs.existsSync(FINANCE_FILE)) {
    const initial = { transactions: [] };
    fs.writeFileSync(FINANCE_FILE, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(FINANCE_FILE, "utf8"));
    return Array.isArray(parsed.transactions) ? parsed : { transactions: [] };
  } catch {
    return { transactions: [] };
  }
}

function saveFinanceData(data) {
  fs.writeFileSync(FINANCE_FILE, JSON.stringify(data, null, 2), "utf8");
}

function loadOrdersData() {
  if (!fs.existsSync(ORDERS_FILE)) {
    const initial = { orders: [] };
    fs.writeFileSync(ORDERS_FILE, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8"));
    return Array.isArray(parsed.orders) ? parsed : { orders: [] };
  } catch {
    return { orders: [] };
  }
}

function saveOrdersData(data) {
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(data, null, 2), "utf8");
}

function summarizeOrders(data) {
  const pendingCount = data.orders.filter((o) => o.status === "pending").length;
  return { orders: data.orders, pendingCount };
}

function summarizeFinance(data) {
  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of data.transactions) {
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === "income") totalIncome += amt;
    else if (tx.type === "expense") totalExpense += amt;
  }
  return {
    totalIncome,
    totalExpense,
    netBalance: totalIncome - totalExpense,
    transactions: data.transactions,
  };
}

function isUserAdmin(discordUserId, discordUsername) {
  if (ADMIN_DISCORD_IDS.length === 0) return true;
  const idStr = String(discordUserId);
  const uname = String(discordUsername || "").toLowerCase().replace(/^@/, "");
  return ADMIN_DISCORD_IDS.some((entry) => {
    const clean = entry.toLowerCase().replace(/^@/, "");
    return clean === idStr || (uname && clean === uname);
  });
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
};

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k) out[k] = decodeURIComponent(rest.join("="));
  }
  return out;
}

function getSessionUser(req) {
  const cookies = parseCookies(req);
  const sid = cookies.broker_sid;
  return sid ? sessions.get(sid) || null : null;
}

function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload terlalu besar"));
        req.destroy();
        return;
      }
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("JSON tidak valid"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  res.end(JSON.stringify(data));
}

function redirect(res, location, extraHeaders = {}) {
  res.writeHead(302, { Location: location, ...extraHeaders });
  res.end();
}

function isDiscordConfigured() {
  return Boolean(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET);
}

function serveStatic(reqPath, res) {
  const safePath = reqPath === "/" ? "/index.html" : reqPath;
  const fullPath = path.normalize(path.join(__dirname, safePath));

  if (
    !fullPath.startsWith(__dirname) ||
    path.basename(fullPath).startsWith(".env") ||
    path.basename(fullPath) === "discord-config.json" ||
    path.basename(fullPath) === "finance-data.json" ||
    path.basename(fullPath) === "orders-data.json" ||
    path.basename(fullPath) === "server.js"
  ) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }

  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

// Ensure initial market-data.json exists
loadMarketData();

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  // 1. Get live market data
  if (pathname === "/api/market" && req.method === "GET") {
    return sendJson(res, 200, loadMarketData());
  }

  // 2. Check current logged-in Discord user + admin role
  if (pathname === "/api/me" && req.method === "GET") {
    const user = getSessionUser(req);
    return sendJson(res, 200, {
      user,
      discordConfigured: isDiscordConfigured(),
      adminLocked: ADMIN_DISCORD_IDS.length > 0,
    });
  }

  // 3. Admin: Save entire market config (products, stock, prices, categories, settings)
  if (pathname === "/api/admin/market" && req.method === "PUT") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Akses ditolak. Login dengan akun Discord Admin." });
    }
    try {
      const nextData = await readJsonBody(req);
      if (!nextData || !Array.isArray(nextData.products) || !Array.isArray(nextData.categories)) {
        return sendJson(res, 400, { error: "Struktur data market tidak valid." });
      }
      saveMarketData(nextData);
      return sendJson(res, 200, { ok: true, data: nextData });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 4. Admin: Upload product image / logo directly from browser
  if (pathname === "/api/admin/upload" && req.method === "POST") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Akses ditolak." });
    }
    try {
      const { dataUrl } = await readJsonBody(req);
      const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i.exec(dataUrl || "");
      if (!match) {
        return sendJson(res, 400, { error: "Format gambar harus PNG, JPG, WebP, atau GIF." });
      }
      const ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
      const buffer = Buffer.from(match[2], "base64");
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      const filename = `img-${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
      return sendJson(res, 200, { ok: true, path: `./assets/uploads/${filename}` });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 5. Checkout: deduct real stock in market-data.json
  if (pathname === "/api/checkout" && req.method === "POST") {
    const user = getSessionUser(req);
    if (!user) {
      return sendJson(res, 401, { error: "Silakan login Discord terlebih dahulu." });
    }
    try {
      const { items, note } = await readJsonBody(req);
      if (!Array.isArray(items) || items.length === 0) {
        return sendJson(res, 400, { error: "Keranjang kosong." });
      }
      const market = loadMarketData();
      let checkoutTotal = 0;
      const summaryParts = [];
      const orderItems = [];
      for (const item of items) {
        const prod = market.products.find((p) => p.id === item.id);
        if (!prod) return sendJson(res, 404, { error: `Produk tidak ditemukan: ${item.id}` });
        const qty = Math.max(1, Number(item.qty) || 1);
        if (prod.stock < qty) {
          return sendJson(res, 400, { error: `Stok ${prod.name} tidak mencukupi (sisa ${prod.stock}).` });
        }
        prod.stock -= qty;
        const unitPrice = Number(prod.price) || 0;
        const subtotal = unitPrice * qty;
        checkoutTotal += subtotal;
        summaryParts.push(`${prod.name} x${qty}`);
        orderItems.push({ id: prod.id, name: prod.name, price: unitPrice, qty, subtotal });
      }
      saveMarketData(market);

      const orderId = `ORD-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const cleanNote = String(note || "").trim();

      // Simpan ke orders-data.json untuk dilihat Admin
      const ordersStore = loadOrdersData();
      const newOrder = {
        id: orderId,
        buyer: {
          id: user.id,
          username: user.username,
          displayName: user.displayName || user.username,
          avatarUrl: user.avatarUrl,
        },
        items: orderItems,
        total: checkoutTotal,
        note: cleanNote,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      ordersStore.orders.unshift(newOrder);
      saveOrdersData(ordersStore);

      // Catat otomatis sebagai Pemasukan di finance-data.json
      const fin = loadFinanceData();
      fin.transactions.unshift({
        id: `tx-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        type: "income",
        title: `Order ${orderId} — @${user.username}`,
        category: "Penjualan",
        amount: checkoutTotal,
        note: summaryParts.join(", "),
        createdAt: new Date().toISOString(),
        createdBy: `@${user.username}`,
      });
      saveFinanceData(fin);

      return sendJson(res, 200, { ok: true, order: newOrder, data: market });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 5c. Admin-Only Orders API (Lihat & Kelola Orderan Masuk)
  if (pathname === "/api/admin/orders" && req.method === "GET") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Khusus Admin." });
    }
    return sendJson(res, 200, summarizeOrders(loadOrdersData()));
  }

  if (pathname.startsWith("/api/admin/orders/") && req.method === "PATCH") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Khusus Admin." });
    }
    try {
      const orderId = decodeURIComponent(pathname.slice("/api/admin/orders/".length));
      const { status } = await readJsonBody(req);
      const allowed = ["pending", "diproses", "selesai", "dibatalkan"];
      if (!allowed.includes(status)) {
        return sendJson(res, 400, { error: "Status tidak valid." });
      }
      const ordersStore = loadOrdersData();
      const target = ordersStore.orders.find((o) => o.id === orderId);
      if (!target) return sendJson(res, 404, { error: "Order tidak ditemukan." });
      target.status = status;
      saveOrdersData(ordersStore);
      return sendJson(res, 200, summarizeOrders(ordersStore));
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (pathname.startsWith("/api/admin/orders/") && req.method === "DELETE") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Khusus Admin." });
    }
    const orderId = decodeURIComponent(pathname.slice("/api/admin/orders/".length));
    const ordersStore = loadOrdersData();
    ordersStore.orders = ordersStore.orders.filter((o) => o.id !== orderId);
    saveOrdersData(ordersStore);
    return sendJson(res, 200, summarizeOrders(ordersStore));
  }

  // 5b. Admin-Only Finance API (Pemasukan, Pengeluaran, Total Keuangan)
  if (pathname === "/api/admin/finance" && req.method === "GET") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Khusus Admin." });
    }
    return sendJson(res, 200, summarizeFinance(loadFinanceData()));
  }

  if (pathname === "/api/admin/finance" && req.method === "POST") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Khusus Admin." });
    }
    try {
      const body = await readJsonBody(req);
      const type = body.type === "expense" ? "expense" : "income";
      const title = String(body.title || "").trim();
      const category = String(body.category || (type === "income" ? "Penjualan" : "Operasional")).trim();
      const amount = Math.max(0, Number(body.amount) || 0);
      const note = String(body.note || "").trim();
      if (!title || amount <= 0) {
        return sendJson(res, 400, { error: "Isi keterangan dan nominal lebih dari 0." });
      }
      const fin = loadFinanceData();
      fin.transactions.unshift({
        id: `tx-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        type,
        title,
        category,
        amount,
        note,
        createdAt: new Date().toISOString(),
        createdBy: `@${user.username}`,
      });
      saveFinanceData(fin);
      return sendJson(res, 200, summarizeFinance(fin));
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (pathname.startsWith("/api/admin/finance/") && req.method === "DELETE") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) {
      return sendJson(res, 403, { error: "Khusus Admin." });
    }
    const txId = decodeURIComponent(pathname.slice("/api/admin/finance/".length));
    const fin = loadFinanceData();
    fin.transactions = fin.transactions.filter((t) => t.id !== txId);
    saveFinanceData(fin);
    return sendJson(res, 200, summarizeFinance(fin));
  }

  // 6. Start Discord OAuth2 flow
  if (pathname === "/auth/discord" && req.method === "GET") {
    if (!isDiscordConfigured()) {
      return redirect(res, "/?discord_setup=1");
    }
    const state = crypto.randomBytes(16).toString("hex");
    oauthStates.add(state);
    setTimeout(() => oauthStates.delete(state), 10 * 60 * 1000);

    const params = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      redirect_uri: getRedirectUri(req),
      response_type: "code",
      scope: "identify",
      state,
    });
    return redirect(res, `https://discord.com/api/oauth2/authorize?${params.toString()}`);
  }

  // 7. Discord OAuth2 Callback
  if (pathname === "/auth/discord/callback" && req.method === "GET") {
    const code = urlObj.searchParams.get("code");
    const state = urlObj.searchParams.get("state");
    if (!code || !state || !oauthStates.has(state)) {
      return redirect(res, "/?auth_error=invalid_state");
    }
    oauthStates.delete(state);

    try {
      const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: DISCORD_CLIENT_ID,
          client_secret: DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: getRedirectUri(req),
        }),
      });
      if (!tokenRes.ok) return redirect(res, "/?auth_error=token_failed");
      const tokenData = await tokenRes.json();

      const userRes = await fetch("https://discord.com/api/users/@me", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!userRes.ok) return redirect(res, "/?auth_error=user_failed");
      const discordUser = await userRes.json();

      const avatarUrl = discordUser.avatar
        ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png?size=128`
        : `https://cdn.discordapp.com/embed/avatars/${Number(BigInt(discordUser.id) >> 22n) % 6}.png`;

      const sid = crypto.randomBytes(24).toString("hex");
      sessions.set(sid, {
        id: discordUser.id,
        username: discordUser.username,
        displayName: discordUser.global_name || discordUser.username,
        avatarUrl,
        isAdmin: isUserAdmin(discordUser.id, discordUser.username),
      });

      return redirect(res, "/", {
        "Set-Cookie": makeSessionCookie(req, sid),
      });
    } catch {
      return redirect(res, "/?auth_error=network_error");
    }
  }

  // 8. Logout
  if (pathname === "/api/logout" && req.method === "POST") {
    const cookies = parseCookies(req);
    if (cookies.broker_sid) sessions.delete(cookies.broker_sid);
    return sendJson(
      res,
      200,
      { ok: true },
      { "Set-Cookie": makeSessionCookie(req, "", 0) }
    );
  }

  // 9. Static files
  serveStatic(pathname, res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`\n  BROKER MARKET berjalan di: http://localhost:${PORT}`);
  console.log(
    `  Discord OAuth2: ${
      isDiscordConfigured()
        ? "AKTIF"
        : "BELUM DIKONFIGURASI (isi DISCORD_CLIENT_ID & DISCORD_CLIENT_SECRET di .env)"
    }`
  );
  console.log(
    `  Mode Tuhan / Admin: ${
      ADMIN_DISCORD_IDS.length > 0
        ? `TERKUNCI ke Discord ID (${ADMIN_DISCORD_IDS.join(", ")})`
        : "TERBUKA untuk akun Discord yang login (isi ADMIN_DISCORD_IDS di .env untuk mengunci)"
    }\n`
  );
});
