const cards = document.querySelectorAll(".shelf-slot");
const shelfBySlot = new Map(Array.from(cards, (card) => [card.dataset.slot, card.closest(".shelf-row").dataset.shelf]));
const slots = [...shelfBySlot.keys()];
const restrictions = JSON.parse(document.getElementById("shelf-restrictions").textContent);
const products = new Map();
let catalogReady = false;
const storageKey = "fuelme:fitnes-polica:v2";
const status = document.getElementById("shelf-status");
const progress = document.getElementById("shelf-progress");
const exportButton = document.getElementById("shelf-export");
const form = document.getElementById("shelf-mail-form");
let sending = false;
let state = {};
let storageAvailable = true;
function shelfAllows(shelf, product) {
  const rule = restrictions[shelf];
  if (product.isCan && rule?.denyCans) return false;
  return !rule?.allow || rule.allow.includes(product.category);
}
function productAllowed(slot, id) {
  const product = products.get(id);
  return Boolean(product && shelfAllows(shelfBySlot.get(slot), product));
}
function validateState(value) {
  const valid = {};
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const slot of slots) {
      const saved = value[slot];
      if (typeof saved === "string" && productAllowed(slot, saved)) valid[slot] = saved;
    }
  }
  return valid;
}
function updateStatus() {
  if (!catalogReady) return;
  const filled = slots.filter((slot) => productAllowed(slot, state[slot])).length;
  exportButton.disabled = sending || filled !== slots.length;
  progress.textContent = `Izbranih ${filled} od ${slots.length} mest. ${filled !== slots.length ? "Za pošiljanje izpolni vsa mesta." : "Razpored je pripravljen za pošiljanje."}`;
  status.textContent = storageAvailable ? "Shranjeno lokalno v tem brskalniku. Razpored se ne deli z drugimi napravami." : "Shranjevanje v brskalniku ni na voljo. Spremembe veljajo le do ponovnega nalaganja strani.";
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!catalogReady || sending || !form.reportValidity()) return;
  if (slots.some((slot) => !productAllowed(slot, state[slot]))) {
    updateStatus();
    return;
  }
  const fields = new FormData(form);
  sending = true;
  cards.forEach((card) => {
    card.querySelector("select").disabled = true;
  });
  resetButton.disabled = true;
  updateStatus();
  exportButton.textContent = "Pošiljanje …";
  status.textContent = "Pošiljam razpored z Excel prilogo …";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45e3);
  try {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }
    const response = await fetch(form.action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        gym: fields.get("gym"),
        email: fields.get("email"),
        selections: slots.map((slot) => ({ id: slot, productId: state[slot] }))
      })
    });
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error("Pošiljanje na strežniku trenutno ni na voljo. Izbira je ohranjena.");
    }
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      const errors = {
        invalid_fields: "Preveri ime fitnesa, e-naslov in vseh 34 izbranih mest.",
        catalog_unavailable: "Seznama izdelkov na strežniku ni mogoče prebrati. Poskusi znova pozneje.",
        catalog_changed: "Seznam izdelkov se je spremenil. Osveži stran in ponovno izberi manjkajoče izdelke.",
        shelf_product_not_allowed: "Izbrani izdelek ni več dovoljen na tej polici. Osveži stran in izberi drug izdelek.",
        rate_limited: "Počakaj eno minuto pred ponovnim pošiljanjem.",
        smtp_config_missing: "Pošiljanje e-pošte še ni nastavljeno na strežniku.",
        smtp_config_invalid: "Nastavitev pošte na strežniku je neveljavna."
      };
      throw new Error(errors[result.code] ?? "Pošiljanje ni uspelo. Izbira je ohranjena; poskusi znova pozneje.");
    }
    status.textContent = "Razpored z Excel prilogo je bil uspešno poslan ekipi FuelMe.";
  } catch (error) {
    status.textContent = error instanceof Error && error.name !== "AbortError" && error.name !== "TypeError" ? error.message : "Povezava s strežnikom ni uspela ali je potekla. Izbira je ohranjena; pred ponovnim pošiljanjem preveri prejem.";
  } finally {
    clearTimeout(timeout);
    sending = false;
    cards.forEach((card) => {
      card.querySelector("select").disabled = false;
    });
    resetButton.disabled = false;
    exportButton.disabled = slots.some((slot) => !productAllowed(slot, state[slot]));
    exportButton.textContent = "Pošlji Excel po e-pošti";
  }
});
function updateSlot(card) {
  const product = products.get(state[card.dataset.slot] ?? "");
  let image = card.querySelector("img");
  if (product?.image) {
    if (!image) {
      image = document.createElement("img");
      image.loading = "lazy";
      card.querySelector(".shelf-media").append(image);
    }
    image.src = product.image;
    image.alt = product.name;
    image.width = 320;
    image.height = 320;
  } else {
    image?.remove();
  }
  card.classList.toggle("is-empty", !product);
  const placeholder = card.querySelector(".shelf-empty");
  placeholder.hidden = Boolean(product?.image);
  placeholder.textContent = product ? "Slika ni na voljo" : "Prazno mesto";
  card.querySelector(".shelf-new").hidden = !product?.novo;
  card.querySelector(".shelf-name").textContent = product?.name ?? "Ni izbranega izdelka";
  const price = card.querySelector(".shelf-price");
  price.hidden = !product || product.price === null;
  const format = (value) => value.toFixed(2).replace(".", ",");
  price.textContent = product && product.price !== null ? `€ ${format(product.price)}` : "";
  card.querySelector("select").value = product?.id ?? "";
}
const resetButton = document.getElementById("shelf-reset");
resetButton.disabled = false;
resetButton.addEventListener("click", () => {
  state = {};
  cards.forEach(updateSlot);
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
  updateStatus();
});
cards.forEach((card) => {
  updateSlot(card);
  const select = card.querySelector("select");
  select.addEventListener("change", () => {
    const slot = card.dataset.slot;
    if (productAllowed(slot, select.value)) state[slot] = select.value;
    else delete state[slot];
    updateSlot(card);
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      storageAvailable = true;
    } catch {
      storageAvailable = false;
    }
    updateStatus();
  });
});
window.addEventListener("storage", (event) => {
  if (!catalogReady || sending) return;
  if (event.key !== storageKey && event.key !== null) return;
  try {
    state = event.newValue ? validateState(JSON.parse(event.newValue)) : {};
    cards.forEach(updateSlot);
    updateStatus();
  } catch {
  }
});
async function loadCatalog() {
  const retry = document.getElementById("shelf-retry");
  retry.hidden = true;
  status.textContent = "Nalaganje izdelkov …";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1e4);
  try {
    const response = await fetch("/izdelki.json", { cache: "no-store", signal: controller.signal });
    if (!response.ok) throw new Error("catalog_unavailable");
    const catalog = await response.json();
    if (!Array.isArray(catalog.products) || catalog.products.length === 0) throw new Error("catalog_invalid");
    const loaded = new Map();
    for (const entry of catalog.products) {
      if (!entry || typeof entry.id !== "string" || !/^P[0-9]{3,6}$/.test(entry.id) || loaded.has(entry.id) || typeof entry.name !== "string" || !entry.name.trim()) throw new Error("catalog_invalid");
      if (typeof entry.shelfCategory !== "string" || !entry.shelfCategory || typeof entry.isCan !== "boolean") throw new Error("catalog_invalid");
      if (entry.price != null && (typeof entry.price !== "number" || !Number.isFinite(entry.price) || entry.price < 0)) throw new Error("catalog_invalid");
      if (entry.image != null && (typeof entry.image !== "string" || !/^img\/P[0-9]{3,6}\.webp\?v=[0-9]{1,9}$/.test(entry.image) || !entry.image.startsWith(`img/${entry.id}.webp?`))) throw new Error("catalog_invalid");
      loaded.set(entry.id, {
        id: entry.id,
        name: entry.name,
        category: entry.shelfCategory,
        isCan: entry.isCan,
        price: entry.price ?? null,
        image: entry.image == null ? null : "/" + entry.image,
        novo: entry.novo === true
      });
    }
    products.clear();
    loaded.forEach((product, id) => products.set(id, product));
    let removed = false;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved !== null) {
        try {
          const previous = JSON.parse(saved);
          state = validateState(previous);
          removed = previous && typeof previous === "object" && Object.keys(previous).length > Object.keys(state).length;
        } catch {
          state = {};
        }
      }
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      storageAvailable = false;
    }
    const optionsByShelf = new Map();
    document.querySelectorAll(".shelf-row").forEach((row) => {
      const options = document.createDocumentFragment();
      options.append(new Option("— prazno —", ""));
      products.forEach((product) => {
        if (shelfAllows(row.dataset.shelf, product)) {
          options.append(new Option(product.name, product.id));
        }
      });
      optionsByShelf.set(row.dataset.shelf, options);
    });
    cards.forEach((card) => {
      const select = card.querySelector("select");
      select.replaceChildren(optionsByShelf.get(shelfBySlot.get(card.dataset.slot)).cloneNode(true));
      updateSlot(card);
      select.disabled = false;
    });
    catalogReady = true;
    updateStatus();
    if (removed) status.textContent = "Nekatere izbire niso več dovoljene ali na voljo. Na praznih mestih izberi druge izdelke.";
  } catch {
    catalogReady = false;
    exportButton.disabled = true;
    cards.forEach((card) => {
      card.querySelector("select").disabled = true;
    });
    status.textContent = "Seznama izdelkov ni mogoče naložiti. Poskusi znova; shranjeni izbor ostaja ohranjen.";
    retry.hidden = false;
  } finally {
    clearTimeout(timeout);
  }
}
document.getElementById("shelf-retry").addEventListener("click", loadCatalog);
loadCatalog();
