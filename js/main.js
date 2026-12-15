/* ============================================================
   BMR Auto Repair — lógica de la página
   ============================================================ */

/* Horario del taller (hora de Georgia). Formato 24 h.
   0 = domingo, 1 = lunes ... 6 = sábado. null = cerrado. */
const SCHEDULE = {
  0: null,
  1: [8, 18],
  2: [8, 18],
  3: [8, 18],
  4: [8, 18],
  5: [8, 18],
  6: [8, 16]
};
const SHOP_TIMEZONE = "America/New_York";

let currentLang = "es";

/* ---------- Idioma ---------- */
function setLanguage(lang) {
  if (!TRANSLATIONS[lang]) lang = "es";
  currentLang = lang;
  const dict = TRANSLATIONS[lang];

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key] !== undefined) el.textContent = dict[key];
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (dict[key] !== undefined) el.setAttribute("placeholder", dict[key]);
  });

  document.documentElement.lang = lang;
  document.querySelectorAll(".lang-switch button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === lang);
  });

  try { localStorage.setItem("bmr-lang", lang); } catch (e) { /* sin almacenamiento */ }
  updateOpenStatus();
  // Avisa a otros scripts (por ejemplo js/forms.js) que cambió el idioma
  document.dispatchEvent(new CustomEvent("bmr:langchange", { detail: { lang } }));
}

function initialLanguage() {
  try {
    const saved = localStorage.getItem("bmr-lang");
    if (saved) return saved;
  } catch (e) { /* sin almacenamiento */ }
  // Si el navegador está en inglés, empieza en inglés; si no, en español.
  return (navigator.language || "es").toLowerCase().startsWith("en") ? "en" : "es";
}

/* ---------- Abierto / cerrado y día de hoy ---------- */
function shopNow() {
  // Obtiene el día y la hora actuales en Georgia, aunque el visitante esté en otro lugar.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SHOP_TIMEZONE, weekday: "short", hour: "numeric", minute: "numeric", hour12: false
  }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t).value;
  const days = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = parseInt(get("hour"), 10) % 24;
  return { day: days[get("weekday")], time: hour + parseInt(get("minute"), 10) / 60 };
}

function updateOpenStatus() {
  const { day, time } = shopNow();
  const range = SCHEDULE[day];
  const open = !!range && time >= range[0] && time < range[1];

  const badge = document.getElementById("openStatus");
  if (badge) {
    badge.textContent = TRANSLATIONS[currentLang][open ? "status.open" : "status.closed"];
    badge.classList.toggle("open", open);
    badge.classList.toggle("closed", !open);
  }

  document.querySelectorAll(".hours-table tr").forEach((tr) => {
    tr.classList.toggle("today", Number(tr.dataset.day) === day);
  });
}

/* ---------- Menú en celular ---------- */
function initMenu() {
  const toggle = document.getElementById("menuToggle");
  const links = document.getElementById("navLinks");
  toggle.addEventListener("click", () => {
    const open = links.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open);
  });
  links.querySelectorAll("a").forEach((a) =>
    a.addEventListener("click", () => {
      links.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
    })
  );
}

/* ---------- Inicio ---------- */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".lang-switch button").forEach((btn) =>
    btn.addEventListener("click", () => setLanguage(btn.dataset.lang))
  );
  initMenu();
  document.getElementById("year").textContent = new Date().getFullYear();
  setLanguage(initialLanguage());
  setInterval(updateOpenStatus, 60 * 1000); // actualiza cada minuto
});
