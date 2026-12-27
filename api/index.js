// ============================================================================
// BROKER MARKET — VERCEL SERVERLESS HANDLER (Discord OAuth2 + Mode Tuhan API)
// Menggunakan signed HttpOnly cookies (stateless) agar stabil di Vercel Gratis
// ============================================================================

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || "";
const DISCORD_CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET || "";
const EXPLICIT_REDIRECT_URI = process.env.DISCORD_REDIRECT_URI || "";
const SESSION_SECRET = process.env.SESSION_SECRET || DISCORD_CLIENT_SECRET || "broker-market-secret";

const ADMIN_DISCORD_IDS = (process.env.ADMIN_DISCORD_IDS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const REPO_MARKET_FILE = path.join(process.cwd(), "market-data.json");
const DATA_DIR = "/tmp/broker-market-data";
const MARKET_FILE = path.join(DATA_DIR, "market-data.json");
const FINANCE_FILE = path.join(DATA_DIR, "finance-data.json");
const ORDERS_FILE = path.join(DATA_DIR, "orders-data.json");

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadMarketData() {
  ensureDir();
  if (!fs.existsSync(MARKET_FILE)) {
    if (fs.existsSync(REPO_MARKET_FILE)) {
      fs.copyFileSync(REPO_MARKET_FILE, MARKET_FILE);
    } else {
      fs.writeFileSync(MARKET_FILE, JSON.stringify({ brandName: "BROKER MARKET", categories: [], products: [] }), "utf8");
    }
  }
  return JSON.parse(fs.readFileSync(MARKET_FILE, "utf8"));
}

function saveMarketData(data) {
  ensureDir();
  fs.writeFileSync(MARKET_FILE, JSON.stringify(data, null, 2), "utf8");
}

function loadFinanceData() {
  ensureDir();
  if (!fs.existsSync(FINANCE_FILE)) {
    fs.writeFileSync(FINANCE_FILE, JSON.stringify({ transactions: [] }), "utf8");
  }
  return JSON.parse(fs.readFileSync(FINANCE_FILE, "utf8"));
}

function saveFinanceData(data) {
  ensureDir();
  fs.writeFileSync(FINANCE_FILE, JSON.stringify(data, null, 2), "utf8");
}

function summarizeFinance(data) {
  let totalIncome = 0;
  let totalExpense = 0;
  for (const tx of data.transactions || []) {
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === "income") totalIncome += amt;
    else if (tx.type === "expense") totalExpense += amt;
  }
  return { totalIncome, totalExpense, netBalance: totalIncome - totalExpense, transactions: data.transactions || [] };
}

function loadOrdersData() {
  ensureDir();
  if (!fs.existsSync(ORDERS_FILE)) {
    fs.writeFileSync(ORDERS_FILE, JSON.stringify({ orders: [] }), "utf8");
  }
  return JSON.parse(fs.readFileSync(ORDERS_FILE, "utf8"));
}

function saveOrdersData(data) {
  ensureDir();
  fs.writeFileSync(ORDERS_FILE, JSON.stringify(data, null, 2), "utf8");
}

function summarizeOrders(data) {
  const orders = data.orders || [];
  return { orders, pendingCount: orders.filter((o) => o.status === "pending").length };
}

function signToken(payloadObj) {
  const b64 = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(b64).digest("base64url");
  return `${b64}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [b64, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(b64).digest("base64url");
  if (sig !== expected) return null;
  try {
    return JSON.parse(Buffer.from(b64, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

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
  const data = verifyToken(cookies.broker_user);
  if (!data || !data.id) return null;
  return { ...data, isAdmin: isUserAdmin(data.id, data.username) };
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

function getRedirectUri(req) {
  if (EXPLICIT_REDIRECT_URI) return EXPLICIT_REDIRECT_URI;
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  return `${proto}://${host}/auth/discord/callback`;
}

function makeCookie(name, value, maxAgeSeconds) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "HttpOnly", "Path=/", "SameSite=Lax", "Secure"];
  if (typeof maxAgeSeconds === "number") parts.push(`Max-Age=${maxAgeSeconds}`);
  return parts.join("; ");
}

function sendJson(res, status, data, cookies) {
  const headers = { "Content-Type": "application/json; charset=utf-8" };
  if (cookies) headers["Set-Cookie"] = cookies;
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

function redirect(res, location, cookies) {
  const headers = { Location: location };
  if (cookies) headers["Set-Cookie"] = cookies;
  res.writeHead(302, headers);
  res.end();
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => (raw += c.toString("utf8")));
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

module.exports = async (req, res) => {
  const urlObj = new URL(req.url, `https://${req.headers.host || "localhost"}`);
  const pathname = urlObj.pathname;

  // 1. Market data
  if (pathname === "/api/market" && req.method === "GET") {
    return sendJson(res, 200, loadMarketData());
  }

  // 2. Session info
  if (pathname === "/api/me" && req.method === "GET") {
    return sendJson(res, 200, {
      user: getSessionUser(req),
      discordConfigured: Boolean(DISCORD_CLIENT_ID && DISCORD_CLIENT_SECRET),
      adminLocked: ADMIN_DISCORD_IDS.length > 0,
    });
  }

  // 3. Admin save market
  if (pathname === "/api/admin/market" && req.method === "PUT") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    try {
      const nextData = await readJsonBody(req);
      saveMarketData(nextData);
      return sendJson(res, 200, { ok: true, data: nextData });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 4. Admin upload image (returns base64 dataUrl on Vercel serverless)
  if (pathname === "/api/admin/upload" && req.method === "POST") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    try {
      const { dataUrl } = await readJsonBody(req);
      if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(dataUrl || "")) {
        return sendJson(res, 400, { error: "Format gambar harus PNG, JPG, WebP, atau GIF." });
      }
      return sendJson(res, 200, { ok: true, path: dataUrl });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // 5. Checkout
  if (pathname === "/api/checkout" && req.method === "POST") {
    const user = getSessionUser(req);
    if (!user) return sendJson(res, 401, { error: "Silakan login Discord terlebih dahulu." });
    try {
      const { items, note } = await readJsonBody(req);
      if (!Array.isArray(items) || items.length === 0) return sendJson(res, 400, { error: "Keranjang kosong." });
      const market = loadMarketData();
      let checkoutTotal = 0;
      const summaryParts = [];
      const orderItems = [];
      for (const item of items) {
        const prod = market.products.find((p) => p.id === item.id);
        if (!prod) return sendJson(res, 404, { error: `Produk tidak ditemukan: ${item.id}` });
        const qty = Math.max(1, Number(item.qty) || 1);
        if (prod.stock < qty) return sendJson(res, 400, { error: `Stok ${prod.name} tidak mencukupi.` });
        prod.stock -= qty;
        const unitPrice = Number(prod.price) || 0;
        const subtotal = unitPrice * qty;
        checkoutTotal += subtotal;
        summaryParts.push(`${prod.name} x${qty}`);
        orderItems.push({ id: prod.id, name: prod.name, price: unitPrice, qty, subtotal });
      }
      saveMarketData(market);

      const orderId = `ORD-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const ordersStore = loadOrdersData();
      const newOrder = {
        id: orderId,
        buyer: { id: user.id, username: user.username, displayName: user.displayName, avatarUrl: user.avatarUrl },
        items: orderItems,
        total: checkoutTotal,
        note: String(note || "").trim(),
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      ordersStore.orders.unshift(newOrder);
      saveOrdersData(ordersStore);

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

  // 6. Admin Finance
  if (pathname === "/api/admin/finance" && req.method === "GET") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    return sendJson(res, 200, summarizeFinance(loadFinanceData()));
  }

  if (pathname === "/api/admin/finance" && req.method === "POST") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    try {
      const body = await readJsonBody(req);
      const type = body.type === "expense" ? "expense" : "income";
      const title = String(body.title || "").trim();
      const amount = Math.max(0, Number(body.amount) || 0);
      if (!title || amount <= 0) return sendJson(res, 400, { error: "Isi keterangan dan nominal > 0." });
      const fin = loadFinanceData();
      fin.transactions.unshift({
        id: `tx-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
        type,
        title,
        category: String(body.category || "Lainnya"),
        amount,
        note: String(body.note || "").trim(),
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
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    const txId = decodeURIComponent(pathname.slice("/api/admin/finance/".length));
    const fin = loadFinanceData();
    fin.transactions = (fin.transactions || []).filter((t) => t.id !== txId);
    saveFinanceData(fin);
    return sendJson(res, 200, summarizeFinance(fin));
  }

  // 7. Admin Orders
  if (pathname === "/api/admin/orders" && req.method === "GET") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    return sendJson(res, 200, summarizeOrders(loadOrdersData()));
  }

  if (pathname.startsWith("/api/admin/orders/") && req.method === "PATCH") {
    const user = getSessionUser(req);
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    try {
      const orderId = decodeURIComponent(pathname.slice("/api/admin/orders/".length));
      const { status } = await readJsonBody(req);
      const ordersStore = loadOrdersData();
      const target = (ordersStore.orders || []).find((o) => o.id === orderId);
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
    if (!user || !user.isAdmin) return sendJson(res, 403, { error: "Khusus Admin." });
    const orderId = decodeURIComponent(pathname.slice("/api/admin/orders/".length));
    const ordersStore = loadOrdersData();
    ordersStore.orders = (ordersStore.orders || []).filter((o) => o.id !== orderId);
    saveOrdersData(ordersStore);
    return sendJson(res, 200, summarizeOrders(ordersStore));
  }

  // 8. Discord OAuth2 Start
  if (pathname === "/auth/discord" && req.method === "GET") {
    if (!DISCORD_CLIENT_ID || !DISCORD_CLIENT_SECRET) {
      return redirect(res, "/?discord_setup=1");
    }
    const state = crypto.randomBytes(16).toString("hex");
    const stateCookie = makeCookie("broker_oauth_state", signToken({ state, exp: Date.now() + 600000 }), 600);
    const params = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID,
      redirect_uri: getRedirectUri(req),
      response_type: "code",
      scope: "identify",
      state,
    });
    return redirect(res, `https://discord.com/api/oauth2/authorize?${params.toString()}`, stateCookie);
  }

  // 9. Discord OAuth2 Callback
  if (pathname === "/auth/discord/callback" && req.method === "GET") {
    const code = urlObj.searchParams.get("code");
    const state = urlObj.searchParams.get("state");
    const cookies = parseCookies(req);
    const saved = verifyToken(cookies.broker_oauth_state);
    if (!code || !state || !saved || saved.state !== state || Date.now() > saved.exp) {
      return redirect(res, "/?auth_error=invalid_state");
    }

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

      const userToken = signToken({
        id: discordUser.id,
        username: discordUser.username,
        displayName: discordUser.global_name || discordUser.username,
        avatarUrl,
      });

      return redirect(res, "/", [
        makeCookie("broker_user", userToken, 60 * 60 * 24 * 7),
        makeCookie("broker_oauth_state", "", 0),
      ]);
    } catch {
      return redirect(res, "/?auth_error=network_error");
    }
  }

  // 10. Logout
  if (pathname === "/api/logout" && req.method === "POST") {
    return sendJson(res, 200, { ok: true }, makeCookie("broker_user", "", 0));
  }

  return sendJson(res, 404, { error: "Not Found" });
};
