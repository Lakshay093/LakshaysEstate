const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { URL } = require("node:url");

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, "data");
const DATA_FILE = path.join(DATA_DIR, "store.json");
const PORT = Number(process.env.PORT) || 3000;
const sessions = new Map();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

function readStore() {
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function writeStore(store) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2));
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders
  });
  res.end(JSON.stringify(payload));
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function parseCookies(req) {
  return Object.fromEntries(
    (req.headers.cookie || "")
      .split(";")
      .map((part) => part.trim().split("="))
      .filter(([key]) => key)
      .map(([key, value]) => [key, decodeURIComponent(value || "")])
  );
}

function currentUser(req, store) {
  const token = parseCookies(req).estate_session;
  const session = token && sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (token) sessions.delete(token);
    return null;
  }
  return store.users.find((user) => user.id === session.userId) || null;
}

function publicUser(user) {
  return user
    ? {
        id: user.id,
        name: user.name,
        email: user.email,
        favorites: user.favorites || []
      }
    : null;
}

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  sessions.set(token, {
    userId,
    expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7
  });
  return {
    "Set-Cookie": `estate_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800`
  };
}

function clearSession(req) {
  const token = parseCookies(req).estate_session;
  if (token) sessions.delete(token);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function validPassword(password, user) {
  const attempted = Buffer.from(hashPassword(password, user.passwordSalt).hash, "hex");
  const saved = Buffer.from(user.passwordHash, "hex");
  return attempted.length === saved.length && crypto.timingSafeEqual(attempted, saved);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error("Request body is too large.");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Invalid JSON body.");
  }
}

function cleanText(value, max = 200) {
  return String(value || "").trim().slice(0, max);
}

function listingMatches(listing, params) {
  const location = cleanText(params.get("location")).toLowerCase();
  const type = cleanText(params.get("type")).toLowerCase();
  const offer = cleanText(params.get("offer")).toLowerCase();
  const bhk = Number(params.get("bhk")) || 0;
  const maxPrice = Number(params.get("maxPrice")) || 0;
  const query = cleanText(params.get("q")).toLowerCase();

  return (
    (!location || listing.location.toLowerCase().includes(location)) &&
    (!type || type === "all" || listing.type === type) &&
    (!offer || offer === "all" || listing.offer === offer) &&
    (!bhk || listing.bedrooms >= bhk) &&
    (!maxPrice || listing.price <= maxPrice) &&
    (!query ||
      [listing.title, listing.location, listing.type, listing.offer]
        .join(" ")
        .toLowerCase()
        .includes(query))
  );
}

async function handleApi(req, res, url) {
  const store = readStore();
  const user = currentUser(req, store);
  const parts = url.pathname.split("/").filter(Boolean);

  if (req.method === "GET" && url.pathname === "/api/health") {
    return sendJson(res, 200, { status: "ok", service: "Lakshays Estate API" });
  }

  if (req.method === "GET" && url.pathname === "/api/stats") {
    return sendJson(res, 200, {
      listings: store.listings.length,
      cities: new Set(store.listings.map((listing) => listing.city)).size,
      verifiedAgents: new Set(store.listings.map((listing) => listing.agent.name)).size,
      averageRating: 4.9
    });
  }

  if (req.method === "GET" && url.pathname === "/api/auth/me") {
    return sendJson(res, 200, { user: publicUser(user) });
  }

  if (req.method === "POST" && url.pathname === "/api/auth/register") {
    const body = await readBody(req);
    const name = cleanText(body.name, 80);
    const email = cleanText(body.email, 120).toLowerCase();
    const password = String(body.password || "");

    if (name.length < 2) return sendError(res, 400, "Please enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return sendError(res, 400, "Please enter a valid email address.");
    }
    if (password.length < 8) {
      return sendError(res, 400, "Password must be at least 8 characters.");
    }
    if (store.users.some((item) => item.email === email)) {
      return sendError(res, 409, "An account with this email already exists.");
    }

    const passwordData = hashPassword(password);
    const newUser = {
      id: crypto.randomUUID(),
      name,
      email,
      passwordSalt: passwordData.salt,
      passwordHash: passwordData.hash,
      favorites: [],
      createdAt: new Date().toISOString()
    };
    store.users.push(newUser);
    writeStore(store);
    return sendJson(res, 201, { user: publicUser(newUser) }, createSession(res, newUser.id));
  }

  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    const body = await readBody(req);
    const email = cleanText(body.email, 120).toLowerCase();
    const account = store.users.find((item) => item.email === email);
    if (!account || !validPassword(String(body.password || ""), account)) {
      return sendError(res, 401, "Email or password is incorrect.");
    }
    return sendJson(res, 200, { user: publicUser(account) }, createSession(res, account.id));
  }

  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    clearSession(req);
    return sendJson(
      res,
      200,
      { message: "Signed out." },
      { "Set-Cookie": "estate_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" }
    );
  }

  if (req.method === "GET" && url.pathname === "/api/listings") {
    let listings = store.listings.filter((listing) => listingMatches(listing, url.searchParams));
    const sort = url.searchParams.get("sort");
    if (sort === "price-asc") listings.sort((a, b) => a.price - b.price);
    if (sort === "price-desc") listings.sort((a, b) => b.price - a.price);
    if (sort === "newest") {
      listings.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }
    return sendJson(res, 200, {
      listings,
      count: listings.length,
      favorites: user?.favorites || []
    });
  }

  if (req.method === "GET" && parts[1] === "listings" && parts[2]) {
    const listing = store.listings.find((item) => item.id === parts[2]);
    if (!listing) return sendError(res, 404, "Property not found.");
    return sendJson(res, 200, {
      listing,
      isFavorite: Boolean(user?.favorites?.includes(listing.id))
    });
  }

  if (req.method === "POST" && url.pathname === "/api/listings") {
    if (!user) return sendError(res, 401, "Please sign in to post a property.");
    const body = await readBody(req);
    const required = ["title", "location", "city", "type", "offer", "price", "bedrooms", "bathrooms", "area"];
    if (required.some((field) => !String(body[field] || "").trim())) {
      return sendError(res, 400, "Please complete all required property details.");
    }

    const imageIndex = (store.listings.length % 6) + 1;
    const newListing = {
      id: crypto.randomUUID(),
      title: cleanText(body.title, 120),
      location: cleanText(body.location, 160),
      city: cleanText(body.city, 80),
      type: cleanText(body.type, 30).toLowerCase(),
      offer: cleanText(body.offer, 30).toLowerCase(),
      price: Math.max(1, Number(body.price)),
      bedrooms: Math.max(0, Number(body.bedrooms)),
      bathrooms: Math.max(0, Number(body.bathrooms)),
      area: Math.max(1, Number(body.area)),
      status: cleanText(body.status || "Ready to move", 60),
      furnishing: cleanText(body.furnishing || "Semi-furnished", 60),
      description: cleanText(body.description, 1500),
      featured: false,
      verified: false,
      createdAt: new Date().toISOString(),
      images: [
        `images/house-img-${imageIndex}.${imageIndex === 3 ? "jpg" : "webp"}`,
        `images/hall-img-${imageIndex}.webp`,
        `images/kitchen-img-${imageIndex}.webp`,
        `images/bathroom-img-${imageIndex}.${[4, 6].includes(imageIndex) ? "jpg" : "webp"}`
      ],
      amenities: Array.isArray(body.amenities)
        ? body.amenities.map((item) => cleanText(item, 50)).slice(0, 12)
        : ["Parking", "Water supply", "Power backup"],
      agent: {
        name: user.name,
        phone: cleanText(body.phone, 20),
        email: user.email
      }
    };
    store.listings.unshift(newListing);
    writeStore(store);
    return sendJson(res, 201, { listing: newListing });
  }

  if (req.method === "POST" && parts[1] === "favorites" && parts[2]) {
    if (!user) return sendError(res, 401, "Please sign in to save properties.");
    if (!store.listings.some((item) => item.id === parts[2])) {
      return sendError(res, 404, "Property not found.");
    }
    user.favorites ||= [];
    const existing = user.favorites.indexOf(parts[2]);
    if (existing >= 0) user.favorites.splice(existing, 1);
    else user.favorites.push(parts[2]);
    writeStore(store);
    return sendJson(res, 200, {
      saved: existing < 0,
      favorites: user.favorites
    });
  }

  if (req.method === "GET" && url.pathname === "/api/favorites") {
    if (!user) return sendError(res, 401, "Please sign in to view saved properties.");
    const favoriteSet = new Set(user.favorites || []);
    return sendJson(res, 200, {
      listings: store.listings.filter((listing) => favoriteSet.has(listing.id)),
      favorites: user.favorites || []
    });
  }

  if (req.method === "POST" && url.pathname === "/api/contact") {
    const body = await readBody(req);
    const submission = {
      id: crypto.randomUUID(),
      name: cleanText(body.name, 80),
      email: cleanText(body.email, 120).toLowerCase(),
      phone: cleanText(body.phone, 20),
      message: cleanText(body.message, 1200),
      createdAt: new Date().toISOString()
    };
    if (!submission.name || !submission.email || submission.message.length < 10) {
      return sendError(res, 400, "Please provide your name, email, and a helpful message.");
    }
    store.contacts.push(submission);
    writeStore(store);
    return sendJson(res, 201, { message: "Thanks — our property team will get back to you shortly." });
  }

  if (req.method === "POST" && url.pathname === "/api/inquiries") {
    const body = await readBody(req);
    const listing = store.listings.find((item) => item.id === body.listingId);
    if (!listing) return sendError(res, 404, "Property not found.");
    const inquiry = {
      id: crypto.randomUUID(),
      listingId: listing.id,
      listingTitle: listing.title,
      name: cleanText(body.name || user?.name, 80),
      email: cleanText(body.email || user?.email, 120).toLowerCase(),
      phone: cleanText(body.phone, 20),
      message: cleanText(body.message, 800),
      createdAt: new Date().toISOString()
    };
    if (!inquiry.name || !inquiry.email || !inquiry.phone) {
      return sendError(res, 400, "Please provide your name, email, and phone number.");
    }
    store.inquiries.push(inquiry);
    writeStore(store);
    return sendJson(res, 201, { message: `Your request was sent to ${listing.agent.name}.` });
  }

  return sendError(res, 404, "API route not found.");
}

function serveStatic(res, pathname) {
  let requested = pathname === "/" ? "/home.html" : pathname;
  try {
    requested = decodeURIComponent(requested);
  } catch {
    res.writeHead(400);
    return res.end("Bad request");
  }

  const filePath = path.resolve(ROOT, `.${requested}`);
  if (!filePath.startsWith(ROOT) || filePath.startsWith(DATA_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      return res.end("<h1>404</h1><p>Page not found.</p>");
    }
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(filePath).toLowerCase()] || "application/octet-stream",
      "Cache-Control": filePath.endsWith(".html") ? "no-cache" : "public, max-age=3600"
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  try {
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
    } else if (req.method === "GET" || req.method === "HEAD") {
      serveStatic(res, url.pathname);
    } else {
      sendError(res, 405, "Method not allowed.");
    }
  } catch (error) {
    console.error(error);
    sendError(res, 500, error.message || "Something went wrong.");
  }
});

server.listen(PORT, () => {
  console.log(`Lakshays Estate is running at http://localhost:${PORT}`);
});

module.exports = { server };
