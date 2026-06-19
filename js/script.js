const state = {
  user: null,
  favorites: [],
  toastTimer: null
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong.");
    error.status = response.status;
    throw error;
  }
  return data;
}

function formatPrice(price, offer) {
  const amount = Number(price);
  if (offer === "rent") {
    return `${new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0
    }).format(amount)} / month`;
  }
  const compactNumber = (value) =>
    new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
  if (amount >= 10_000_000) return `₹${compactNumber(amount / 10_000_000)} Cr`;
  if (amount >= 100_000) return `₹${compactNumber(amount / 100_000)} L`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(amount);
}

function toast(message) {
  let element = $(".toast");
  if (!element) {
    element = document.createElement("div");
    element.className = "toast";
    document.body.appendChild(element);
  }
  element.textContent = message;
  element.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => element.classList.remove("show"), 3200);
}

function brandMarkup() {
  return `
    <span class="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <path d="M3 11.5 12 4l9 7.5M6 10v9h12v-9M9.5 19v-5h5v5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </span>
    Lakshays <span>Estate</span>
  `;
}

async function loadSession() {
  try {
    const data = await api("/api/auth/me");
    state.user = data.user;
    state.favorites = data.user?.favorites || [];
  } catch {
    state.user = null;
    state.favorites = [];
  }
}

function renderShell() {
  const page = document.body.dataset.page || "";
  const header = $("#site-header");
  const footer = $("#site-footer");
  const active = (name) => (page === name ? "active" : "");

  if (header) {
    const accountMarkup = state.user
      ? `
        <span class="nav-link user-chip" title="${escapeHtml(state.user.email)}">Hi, ${escapeHtml(state.user.name.split(" ")[0])}</span>
        <button class="btn btn-light btn-small" id="logout-button" type="button">Sign out</button>
      `
      : `
        <a class="nav-link" href="login.html">Sign in</a>
        <a class="btn btn-small" href="register.html">Join free</a>
      `;

    header.innerHTML = `
      <div class="container nav-wrap">
        <a class="brand" href="home.html" aria-label="Lakshays Estate home">${brandMarkup()}</a>
        <nav class="nav-links" id="main-nav" aria-label="Primary navigation">
          <a class="${active("home")}" href="home.html">Home</a>
          <a class="${active("listings")}" href="listings.html">Explore</a>
          <a class="${active("about")}" href="about.html">Our story</a>
          <a class="${active("contact")}" href="contact.html">Contact</a>
          <a class="${active("post")}" href="post-property.html">List a property</a>
        </nav>
        <div class="nav-actions">
          <a class="nav-link saved-link" href="saved.html" aria-label="Saved properties">
            ♡ Saved
            ${state.favorites.length ? `<span class="saved-count">${state.favorites.length}</span>` : ""}
          </a>
          ${accountMarkup}
          <button class="menu-toggle" id="menu-toggle" aria-expanded="false" aria-controls="main-nav" type="button">☰</button>
        </div>
      </div>
    `;

    $("#menu-toggle")?.addEventListener("click", (event) => {
      const menu = $("#main-nav");
      const open = menu.classList.toggle("open");
      event.currentTarget.setAttribute("aria-expanded", String(open));
      event.currentTarget.textContent = open ? "×" : "☰";
      document.body.classList.toggle("nav-open", open);
    });

    $("#logout-button")?.addEventListener("click", async () => {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
      window.location.href = "home.html";
    });
  }

  if (footer) {
    footer.innerHTML = `
      <div class="container footer-grid">
        <div class="footer-brand">
          <a class="brand" href="home.html">${brandMarkup()}</a>
          <p>Thoughtfully selected homes and straightforward guidance across Chandigarh Tricity.</p>
        </div>
        <div class="footer-column">
          <h3>Explore</h3>
          <a href="listings.html">All properties</a>
          <a href="listings.html?offer=sale">Homes for sale</a>
          <a href="listings.html?offer=rent">Homes for rent</a>
          <a href="saved.html">Saved homes</a>
        </div>
        <div class="footer-column">
          <h3>Company</h3>
          <a href="about.html">Our story</a>
          <a href="contact.html">Contact</a>
          <a href="post-property.html">List a property</a>
        </div>
        <div class="footer-column">
          <h3>Reach us</h3>
          <a href="tel:+917018321518">+91 70183 21518</a>
          <a href="mailto:lakshay092@gmail.com">lakshay092@gmail.com</a>
          <a href="contact.html">Kharar, Punjab</a>
        </div>
      </div>
      <div class="container footer-bottom">
        <span>© ${new Date().getFullYear()} Lakshays Estate. Built with care.</span>
        <span>Privacy · Terms · Fair housing</span>
      </div>
    `;
  }
}

function listingCard(listing, favoriteIds = state.favorites) {
  const saved = favoriteIds.includes(listing.id);
  return `
    <article class="property-card">
      <div class="property-media">
        <img src="${escapeHtml(listing.images[0])}" alt="${escapeHtml(listing.title)}" loading="lazy">
        <div class="tag-row">
          <span class="tag">${escapeHtml(listing.type)}</span>
          ${listing.featured ? '<span class="tag tag-accent">Featured</span>' : ""}
        </div>
        <button class="favorite-btn ${saved ? "saved" : ""}" type="button" data-favorite="${escapeHtml(listing.id)}" aria-label="${saved ? "Remove from" : "Add to"} saved properties">${saved ? "♥" : "♡"}</button>
        <a class="property-link" href="view_property.html?id=${encodeURIComponent(listing.id)}" aria-label="View ${escapeHtml(listing.title)}"></a>
      </div>
      <div class="property-body">
        <div class="property-price">${formatPrice(listing.price, listing.offer)}</div>
        <h3>${escapeHtml(listing.title)}</h3>
        <p class="property-location">${escapeHtml(listing.location)}</p>
        <div class="property-meta">
          ${listing.bedrooms ? `<span class="beds">${listing.bedrooms} beds</span>` : ""}
          <span class="baths">${listing.bathrooms} baths</span>
          <span class="area">${Number(listing.area).toLocaleString("en-IN")} sq ft</span>
        </div>
      </div>
    </article>
  `;
}

function bindFavorites(root = document) {
  $$("[data-favorite]", root).forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      try {
        const result = await api(`/api/favorites/${encodeURIComponent(button.dataset.favorite)}`, {
          method: "POST",
          body: "{}"
        });
        state.favorites = result.favorites;
        button.classList.toggle("saved", result.saved);
        button.textContent = button.classList.contains("favorite-detail")
          ? result.saved
            ? "♥ Saved"
            : "♡ Save property"
          : result.saved
            ? "♥"
            : "♡";
        button.setAttribute("aria-label", `${result.saved ? "Remove from" : "Add to"} saved properties`);
        renderShell();
        toast(result.saved ? "Property saved." : "Property removed from saved homes.");
      } catch (error) {
        if (error.status === 401) {
          sessionStorage.setItem("returnTo", window.location.href);
          window.location.href = "login.html";
          return;
        }
        toast(error.message);
      }
    });
  });
}

function renderEmpty(container, title, message, link = "listings.html", label = "Explore properties") {
  container.innerHTML = `
    <div class="empty-state">
      <span>⌂</span>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
      <a class="btn btn-small" href="${link}">${escapeHtml(label)}</a>
    </div>
  `;
}

function setStatus(form, message, type = "") {
  const status = $(".form-status", form);
  if (!status) return;
  status.textContent = message;
  status.className = `form-status ${type}`;
}

function formDataObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function initHome() {
  const grid = $("#featured-listings");
  try {
    const [listingData, stats] = await Promise.all([
      api("/api/listings?sort=newest"),
      api("/api/stats")
    ]);
    state.favorites = listingData.favorites || state.favorites;
    grid.innerHTML = listingData.listings.slice(0, 3).map((item) => listingCard(item)).join("");
    bindFavorites(grid);
    renderShell();

    const values = {
      "#stat-listings": `${stats.listings}+`,
      "#stat-cities": stats.cities,
      "#stat-agents": stats.verifiedAgents,
      "#stat-rating": stats.averageRating
    };
    Object.entries(values).forEach(([selector, value]) => {
      if ($(selector)) $(selector).textContent = value;
    });
  } catch (error) {
    renderEmpty(grid, "Properties are taking a breather", error.message);
  }

  $("#hero-search")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const params = new URLSearchParams(formDataObject(event.currentTarget));
    [...params].forEach(([key, value]) => !value && params.delete(key));
    window.location.href = `listings.html?${params}`;
  });
}

async function initListings() {
  const form = $("#listing-filters");
  const grid = $("#listing-results");
  const params = new URLSearchParams(window.location.search);

  [...form.elements].forEach((element) => {
    if (element.name && params.has(element.name)) element.value = params.get(element.name);
  });
  if ($("#sort") && params.has("sort")) $("#sort").value = params.get("sort");

  async function loadListings(pushUrl = false) {
    const formParams = new URLSearchParams(formDataObject(form));
    const sort = $("#sort")?.value;
    if (sort) formParams.set("sort", sort);
    [...formParams].forEach(([key, value]) => !value && formParams.delete(key));
    if (pushUrl) history.replaceState({}, "", `${location.pathname}?${formParams}`);

    grid.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
    try {
      const data = await api(`/api/listings?${formParams}`);
      state.favorites = data.favorites || state.favorites;
      $("#result-count").textContent = `${data.count} ${data.count === 1 ? "property" : "properties"} found`;
      if (!data.listings.length) {
        renderEmpty(grid, "No exact matches yet", "Try widening your location, budget, or property type.");
      } else {
        grid.innerHTML = data.listings.map((item) => listingCard(item)).join("");
        bindFavorites(grid);
      }
      renderShell();
    } catch (error) {
      renderEmpty(grid, "We couldn't load the listings", error.message);
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    loadListings(true);
  });
  $("#sort")?.addEventListener("change", () => loadListings(true));
  $("#reset-filters")?.addEventListener("click", () => {
    form.reset();
    $("#sort").value = "newest";
    loadListings(true);
  });
  await loadListings(false);
}

async function initProperty() {
  const id = new URLSearchParams(location.search).get("id") || "kharar-skyline-residence";
  const root = $("#property-detail");
  try {
    const { listing, isFavorite } = await api(`/api/listings/${encodeURIComponent(id)}`);
    if (isFavorite && !state.favorites.includes(id)) state.favorites.push(id);
    document.title = `${listing.title} | Lakshays Estate`;
    root.innerHTML = `
      <div>
        <div class="gallery">
          <img class="gallery-main" id="gallery-main" src="${escapeHtml(listing.images[0])}" alt="${escapeHtml(listing.title)}">
          <div class="gallery-thumbs">
            ${listing.images
              .map(
                (image, index) => `
                  <button class="gallery-thumb ${index === 0 ? "active" : ""}" type="button" data-image="${escapeHtml(image)}">
                    <img src="${escapeHtml(image)}" alt="${escapeHtml(listing.title)} view ${index + 1}">
                  </button>
                `
              )
              .join("")}
          </div>
        </div>
        <div class="detail-copy">
          <div class="detail-title-row">
            <div>
              <p class="eyebrow">${escapeHtml(listing.offer)} · ${escapeHtml(listing.type)}</p>
              <h1>${escapeHtml(listing.title)}</h1>
              <p class="detail-location">${escapeHtml(listing.location)}</p>
            </div>
            <div class="detail-price">${formatPrice(listing.price, listing.offer)}</div>
          </div>
          <div class="detail-meta">
            <div><strong>${listing.bedrooms || "Studio"}</strong><span>Bedrooms</span></div>
            <div><strong>${listing.bathrooms}</strong><span>Bathrooms</span></div>
            <div><strong>${Number(listing.area).toLocaleString("en-IN")}</strong><span>Square feet</span></div>
            <div><strong>${escapeHtml(listing.status)}</strong><span>Status</span></div>
          </div>
          <div class="detail-section">
            <h3>About this home</h3>
            <p>${escapeHtml(listing.description)}</p>
          </div>
          <div class="detail-section">
            <h3>Amenities</h3>
            <div class="amenity-grid">${listing.amenities.map((item) => `<span class="amenity">${escapeHtml(item)}</span>`).join("")}</div>
          </div>
        </div>
      </div>
      <aside class="inquiry-card">
        <div class="agent">
          <div class="agent-avatar">${escapeHtml(listing.agent.name[0])}</div>
          <div>
            <strong>${escapeHtml(listing.agent.name)}</strong>
            <span class="verified">${listing.verified ? "✓ Verified property advisor" : "Property owner"}</span>
          </div>
        </div>
        <form class="form-stack" id="inquiry-form">
          <input type="hidden" name="listingId" value="${escapeHtml(listing.id)}">
          <div class="field">
            <label for="inquiry-name">Your name</label>
            <input id="inquiry-name" name="name" value="${escapeHtml(state.user?.name || "")}" required>
          </div>
          <div class="field">
            <label for="inquiry-email">Email address</label>
            <input id="inquiry-email" name="email" type="email" value="${escapeHtml(state.user?.email || "")}" required>
          </div>
          <div class="field">
            <label for="inquiry-phone">Phone number</label>
            <input id="inquiry-phone" name="phone" type="tel" required>
          </div>
          <div class="field">
            <label for="inquiry-message">Message</label>
            <textarea id="inquiry-message" name="message">I'm interested in ${escapeHtml(listing.title)}. Please share more details.</textarea>
          </div>
          <p class="form-status" aria-live="polite"></p>
          <button class="btn btn-block" type="submit">Request a viewing</button>
          <button class="btn btn-light btn-block favorite-detail" data-favorite="${escapeHtml(listing.id)}" type="button">${isFavorite ? "♥ Saved" : "♡ Save property"}</button>
        </form>
      </aside>
    `;

    $$(".gallery-thumb", root).forEach((button) => {
      button.addEventListener("click", () => {
        $("#gallery-main").src = button.dataset.image;
        $$(".gallery-thumb", root).forEach((item) => item.classList.remove("active"));
        button.classList.add("active");
      });
    });

    bindFavorites(root);
    $("#inquiry-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const button = $('button[type="submit"]', form);
      button.disabled = true;
      button.textContent = "Sending…";
      try {
        const data = await api("/api/inquiries", {
          method: "POST",
          body: JSON.stringify(formDataObject(form))
        });
        setStatus(form, data.message, "success");
        button.textContent = "Request sent ✓";
      } catch (error) {
        setStatus(form, error.message, "error");
        button.disabled = false;
        button.textContent = "Request a viewing";
      }
    });
  } catch (error) {
    renderEmpty(root, "Property not found", error.message);
  }
}

function initAuth(type) {
  const form = $("#auth-form");
  if (!form) return;

  if (state.user) {
    window.location.href = "home.html";
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = formDataObject(form);
    if (type === "register" && values.password !== values.confirmPassword) {
      setStatus(form, "Passwords do not match.", "error");
      return;
    }
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    button.textContent = type === "login" ? "Signing in…" : "Creating account…";
    try {
      await api(`/api/auth/${type}`, {
        method: "POST",
        body: JSON.stringify(values)
      });
      const returnTo = sessionStorage.getItem("returnTo") || "home.html";
      sessionStorage.removeItem("returnTo");
      window.location.href = returnTo;
    } catch (error) {
      setStatus(form, error.message, "error");
      button.disabled = false;
      button.textContent = type === "login" ? "Sign in" : "Create my account";
    }
  });
}

async function initSaved() {
  const grid = $("#saved-listings");
  if (!state.user) {
    renderEmpty(grid, "Sign in to see your shortlist", "Your saved homes will stay together here.", "login.html", "Sign in");
    return;
  }
  try {
    const data = await api("/api/favorites");
    state.favorites = data.favorites;
    if (!data.listings.length) {
      renderEmpty(grid, "Your shortlist is waiting", "Tap the heart on any property to save it here.");
    } else {
      grid.innerHTML = data.listings.map((item) => listingCard(item, data.favorites)).join("");
      bindFavorites(grid);
    }
  } catch (error) {
    renderEmpty(grid, "We couldn't load your shortlist", error.message);
  }
}

function initContact() {
  const form = $("#contact-form");
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    button.textContent = "Sending…";
    try {
      const data = await api("/api/contact", {
        method: "POST",
        body: JSON.stringify(formDataObject(form))
      });
      form.reset();
      setStatus(form, data.message, "success");
      button.textContent = "Message sent ✓";
    } catch (error) {
      setStatus(form, error.message, "error");
      button.disabled = false;
      button.textContent = "Send message";
    }
  });

  $$(".faq-item button").forEach((button) => {
    button.addEventListener("click", () => {
      const item = button.closest(".faq-item");
      item.classList.toggle("open");
      button.querySelector("span:last-child").textContent = item.classList.contains("open") ? "−" : "+";
    });
  });
}

function initPostProperty() {
  const form = $("#post-property-form");
  if (!form) return;
  if (!state.user) {
    sessionStorage.setItem("returnTo", location.href);
    window.location.href = "login.html";
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = formDataObject(form);
    values.amenities = $$('input[name="amenities"]:checked', form).map((input) => input.value);
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    button.textContent = "Publishing…";
    try {
      const data = await api("/api/listings", {
        method: "POST",
        body: JSON.stringify(values)
      });
      window.location.href = `view_property.html?id=${encodeURIComponent(data.listing.id)}`;
    } catch (error) {
      setStatus(form, error.message, "error");
      button.disabled = false;
      button.textContent = "Publish property";
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  await loadSession();
  renderShell();

  const page = document.body.dataset.page;
  const initializers = {
    home: initHome,
    listings: initListings,
    property: initProperty,
    login: () => initAuth("login"),
    register: () => initAuth("register"),
    saved: initSaved,
    contact: initContact,
    post: initPostProperty
  };

  if (initializers[page]) await initializers[page]();
});
