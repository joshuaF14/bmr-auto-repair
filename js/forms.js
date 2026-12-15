/* ============================================================
   BMR Auto Repair — formularios (citas y empleo)
   ------------------------------------------------------------
   Aquí está toda la lógica: validación, horarios disponibles,
   protección contra bots y envío.

   Las solicitudes se mandan a /api/requests, que es la función
   netlify/functions/submit-request.mjs (la guarda en Supabase y
   avisa al taller por correo).
   Si pones endpoint en null, los formularios validan pero NO envían
   nada y muestran un aviso para que el cliente llame.
   ============================================================ */

const FORM_CONFIG = {
  // URL que recibe las solicitudes por POST en JSON (función de Netlify).
  endpoint: "/api/requests",

  // Si es true y no hay endpoint, se muestra un aviso arriba de cada formulario.
  showPendingNotice: true,

  timeoutMs: 15000,       // tiempo máximo de espera del servidor
  minFillSeconds: 3,      // si lo envían más rápido, probablemente es un bot
  cooldownSeconds: 60,    // espera entre dos envíos del mismo formulario

  // Citas
  slotMinutes: 30,        // cada cuánto se ofrecen horas (8:00, 8:30...)
  lastSlotBeforeCloseMin: 60, // la última hora es 1 h antes de cerrar
  minLeadMinutes: 60,     // para hoy, solo horas a partir de 1 h desde ahora
  maxDaysAhead: 60,       // cuántos días hacia adelante se puede pedir
  minVehicleYear: 1980
};

/* ---------- Utilidades ---------- */
const t = (key) => (TRANSLATIONS[currentLang] && TRANSLATIONS[currentLang][key]) || key;
const pageLoadedAt = Date.now();

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function phoneDigits(value) {
  let d = String(value || "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d;
}

function formatPhone(value) {
  const d = phoneDigits(value);
  if (d.length !== 10) return value;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/* Fecha y hora "de hoy" en Georgia, aunque el visitante esté en otra zona */
function shopToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIMEZONE }).format(new Date()); // AAAA-MM-DD
}

function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

function dayOfWeek(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
}

function minutesToLabel(totalMin) {
  const h24 = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  const h12 = ((h24 + 11) % 12) + 1;
  const suffix = h24 < 12 ? "a.m." : "p.m.";
  return `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
}

function minutesToValue(totalMin) {
  return `${String(Math.floor(totalMin / 60)).padStart(2, "0")}:${String(totalMin % 60).padStart(2, "0")}`;
}

/* Horas disponibles para un día según SCHEDULE (definido en main.js) */
function slotsFor(isoDate) {
  const range = SCHEDULE[dayOfWeek(isoDate)];
  if (!range) return [];
  const open = range[0] * 60;
  const last = range[1] * 60 - FORM_CONFIG.lastSlotBeforeCloseMin;
  let earliest = open;
  if (isoDate === shopToday()) {
    const now = shopNow();
    const nowMin = Math.floor(now.time * 60) + FORM_CONFIG.minLeadMinutes;
    earliest = Math.max(open, Math.ceil(nowMin / FORM_CONFIG.slotMinutes) * FORM_CONFIG.slotMinutes);
  }
  const slots = [];
  for (let m = earliest; m <= last; m += FORM_CONFIG.slotMinutes) slots.push(m);
  return slots;
}

/* ---------- Reglas de validación ----------
   Cada regla recibe el valor (y el formulario) y regresa
   una clave de error de translations.js, o null si está bien. */
const NAME_RE = /^[\p{L}][\p{L}\p{M}'’.\- ]{1,79}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const rules = {
  required: (v) => (cleanText(v) ? null : "err.required"),
  name: (v) => (!cleanText(v) ? "err.required" : NAME_RE.test(cleanText(v)) ? null : "err.name"),
  phone: (v) => (!cleanText(v) ? "err.required" : phoneDigits(v).length === 10 ? null : "err.phone"),
  optionalEmail: (v) => (!cleanText(v) || EMAIL_RE.test(cleanText(v)) ? null : "err.email"),
  maxLen: (max) => (v) => (String(v || "").length <= max ? null : "err.tooLong"),
  oneOf: (values) => (v) => (!v ? "err.required" : values.includes(v) ? null : "err.required"),
  vehicleYear: (v) => {
    const y = Number(v);
    const max = new Date().getFullYear() + 1;
    if (!v) return "err.required";
    return y >= FORM_CONFIG.minVehicleYear && y <= max ? null : "err.year";
  },
  preferredDate: (v) => {
    if (!v) return "err.dateRequired";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "err.dateRequired";
    const today = shopToday();
    if (v < today) return "err.datePast";
    if (v > addDays(today, FORM_CONFIG.maxDaysAhead)) return "err.dateTooFar";
    if (!SCHEDULE[dayOfWeek(v)]) return "err.dateClosed";
    if (slotsFor(v).length === 0) return "err.noSlotsDay";
    return null;
  },
  preferredTime: (v, form) => {
    if (!v) return "err.timeRequired";
    const date = form.elements.preferredDate.value;
    if (!date) return "err.timeRequired";
    const ok = slotsFor(date).some((m) => minutesToValue(m) === v);
    return ok ? null : "err.timeInvalid";
  },
  checked: (v) => (v ? null : "err.consent"),
  radioRequired: (v) => (v ? null : "err.choose"),
  atLeastOne: (v) => (Array.isArray(v) && v.length > 0 ? null : "err.specialties")
};

const SCHEMAS = {
  appointment: {
    name: [rules.name],
    phone: [rules.phone],
    email: [rules.optionalEmail, rules.maxLen(120)],
    contactPreference: [rules.oneOf(["call", "text", "whatsapp"])],
    vehicleYear: [rules.vehicleYear],
    vehicleMake: [rules.required, rules.maxLen(40)],
    vehicleModel: [rules.required, rules.maxLen(40)],
    service: [rules.oneOf(["emissions", "diagnostic", "brakes", "suspension", "tuneup", "rebuild", "electrical", "programming", "other"])],
    description: [rules.maxLen(600)],
    preferredDate: [rules.preferredDate],
    preferredTime: [rules.preferredTime],
    consent: [rules.checked]
  },
  mechanic_application: {
    name: [rules.name],
    phone: [rules.phone],
    email: [rules.optionalEmail, rules.maxLen(120)],
    city: [rules.required, rules.maxLen(60)],
    yearsExperience: [rules.oneOf(["0-1", "1-3", "3-5", "5-10", "10+"])],
    availability: [rules.oneOf(["full_time", "part_time", "flexible"])],
    ownTools: [rules.radioRequired],
    specialties: [rules.atLeastOne],
    languages: [rules.oneOf(["es", "en", "es_en"])],
    certifications: [rules.maxLen(120)],
    message: [rules.maxLen(600)],
    consent: [rules.checked]
  }
};

/* ---------- Lectura de datos ---------- */
function readValue(form, name) {
  const el = form.elements[name];
  if (!el) return "";
  if (el instanceof RadioNodeList) {
    const first = el[0];
    if (first && first.type === "checkbox") return Array.from(el).filter((i) => i.checked).map((i) => i.value);
    return el.value; // radio
  }
  if (el.type === "checkbox") {
    // grupo de una sola casilla con varias opciones
    const all = form.querySelectorAll(`input[name="${name}"]`);
    if (all.length > 1 || name === "specialties") return Array.from(all).filter((i) => i.checked).map((i) => i.value);
    return el.checked;
  }
  return el.value;
}

/* Lo que se enviaría al backend */
function buildPayload(form) {
  const type = form.dataset.formType;
  const data = {};
  Object.keys(SCHEMAS[type]).forEach((name) => {
    let value = readValue(form, name);
    if (typeof value === "string") value = cleanText(value);
    if (name === "phone") value = "+1" + phoneDigits(value);
    if (name === "vehicleYear") value = Number(value);
    data[name] = value;
  });
  return {
    type,                                  // "appointment" | "mechanic_application"
    source: "website",
    language: currentLang,
    submittedAt: new Date().toISOString(),
    data,
    meta: {
      hp: (form.querySelector(".hp-field input") || {}).value || "",
      elapsedMs: Date.now() - pageLoadedAt
    }
  };
}

/* ---------- Errores en pantalla ---------- */
function fieldContainer(form, name) {
  if (name === "consent") return form.querySelector(".consent-error");
  const el = form.querySelector(`[name="${name}"]`);
  return el ? el.closest(".field") : null;
}

function showError(form, name, errorKey) {
  const box = fieldContainer(form, name);
  if (!box) return;
  const msgEl = box.classList.contains("field-error") ? box : box.querySelector(".field-error");
  if (msgEl) {
    msgEl.textContent = errorKey ? t(errorKey) : "";
    msgEl.dataset.errorKey = errorKey || "";
  }
  if (box.classList.contains("field")) box.classList.toggle("invalid", !!errorKey);
  form.querySelectorAll(`[name="${name}"]`).forEach((input) => {
    input.setAttribute("aria-invalid", errorKey ? "true" : "false");
  });
}

function validateField(form, name) {
  const schema = SCHEMAS[form.dataset.formType];
  const value = readValue(form, name);
  let error = null;
  for (const rule of schema[name] || []) {
    error = rule(value, form);
    if (error) break;
  }
  showError(form, name, error);
  return !error;
}

function validateForm(form) {
  const schema = SCHEMAS[form.dataset.formType];
  let firstInvalid = null;
  Object.keys(schema).forEach((name) => {
    if (!validateField(form, name) && !firstInvalid) firstInvalid = name;
  });
  return firstInvalid;
}

/* ---------- Avisos arriba del formulario ---------- */
function setNotice(form, kind, key) {
  const box = form.querySelector("[data-form-notice]");
  if (!box) return;
  if (!kind) {
    box.hidden = true;
    box.dataset.key = "";
    return;
  }
  box.hidden = false;
  box.className = `form-notice ${kind}`;
  box.dataset.key = key;
  box.dataset.kind = kind;
  renderNotice(box);
}

function renderNotice(box) {
  const key = box.dataset.key;
  if (!key) return;
  box.innerHTML = "";
  const p = document.createElement("p");
  p.textContent = t(key);
  box.appendChild(p);
  if (box.dataset.kind !== "success") {
    const calls = document.createElement("p");
    calls.className = "notice-calls";
    [["David", "+17708261107", "770-826-1107"], ["Alex", "+16789335583", "678-933-5583"]].forEach(([n, tel, label]) => {
      const a = document.createElement("a");
      a.href = `tel:${tel}`;
      a.textContent = `${n} · ${label}`;
      calls.appendChild(a);
    });
    box.appendChild(calls);
  }
}

/* ---------- Envío ---------- */
async function sendRequest(payload) {
  if (!FORM_CONFIG.endpoint) {
    // Todavía no hay destino. Se deja en la consola para pruebas.
    console.info("[BMR] Solicitud lista (sin destino configurado):", payload);
    return { status: "not_configured" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FORM_CONFIG.timeoutMs);
  try {
    const res = await fetch(FORM_CONFIG.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    if (res.ok) return { status: "ok" };
    let body = {};
    try { body = await res.json(); } catch (e) { /* sin cuerpo */ }
    if (res.status === 503 && body.error === "not_configured") return { status: "not_configured" };
    if (res.status === 429) return { status: "rate_limited" };
    if (res.status === 422) return { status: "invalid", fields: body.fields || {} };
    throw new Error(`HTTP ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}

function inCooldown(type) {
  try {
    const last = Number(localStorage.getItem(`bmr-sent-${type}`) || 0);
    return Date.now() - last < FORM_CONFIG.cooldownSeconds * 1000;
  } catch (e) { return false; }
}

function markSent(type) {
  try { localStorage.setItem(`bmr-sent-${type}`, String(Date.now())); } catch (e) { /* sin almacenamiento */ }
}

function setSubmitting(form, on) {
  const btn = form.querySelector(".form-submit");
  const label = btn.querySelector("span");
  btn.disabled = on;
  btn.classList.toggle("loading", on);
  if (on) {
    btn.dataset.prevKey = label.getAttribute("data-i18n");
    label.setAttribute("data-i18n", "form.sending");
  } else if (btn.dataset.prevKey) {
    label.setAttribute("data-i18n", btn.dataset.prevKey);
  }
  label.textContent = t(label.getAttribute("data-i18n"));
}

async function handleSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const type = form.dataset.formType;
  form.dataset.submitted = "true";

  // Bots: llenan el campo oculto o envían en menos de unos segundos
  const honeypot = form.querySelector('.hp-field input');
  const tooFast = (Date.now() - pageLoadedAt) / 1000 < FORM_CONFIG.minFillSeconds;
  if ((honeypot && honeypot.value) || tooFast) {
    setNotice(form, "success", `form.success.${type}`);
    return;
  }

  const firstInvalid = validateForm(form);
  if (firstInvalid) {
    setNotice(form, "error", "err.fixBelow");
    const el = form.querySelector(`[name="${firstInvalid}"]`);
    if (el) el.focus({ preventScroll: false });
    return;
  }

  if (inCooldown(type)) {
    setNotice(form, "error", "form.wait");
    return;
  }

  setSubmitting(form, true);
  try {
    const result = await sendRequest(buildPayload(form));
    if (result.status === "not_configured") {
      setNotice(form, "warning", "form.pending");
    } else if (result.status === "rate_limited") {
      setNotice(form, "error", "form.wait");
    } else if (result.status === "invalid") {
      Object.keys(result.fields).forEach((name) => showError(form, name, "err.server"));
      setNotice(form, "error", "err.fixBelow");
    } else {
      markSent(type);
      form.reset();
      delete form.dataset.submitted;
      resetDynamicFields(form);
      setNotice(form, "success", `form.success.${type}`);
    }
  } catch (err) {
    console.error("[BMR] Error al enviar:", err);
    setNotice(form, "error", "form.error");
  } finally {
    setSubmitting(form, false);
    form.querySelector("[data-form-notice]").scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

/* ---------- Campos que se llenan solos ---------- */
function fillYears(form) {
  const select = form.querySelector("[data-year-select]");
  if (!select || select.options.length > 1) return;
  const max = new Date().getFullYear() + 1;
  for (let y = max; y >= FORM_CONFIG.minVehicleYear; y--) {
    const opt = document.createElement("option");
    opt.value = String(y);
    opt.textContent = String(y);
    select.appendChild(opt);
  }
}

function setupDate(form) {
  const date = form.elements.preferredDate;
  if (!date) return;
  const today = shopToday();
  date.min = today;
  date.max = addDays(today, FORM_CONFIG.maxDaysAhead);
}

function renderTimeOptions(form) {
  const date = form.elements.preferredDate;
  const select = form.elements.preferredTime;
  if (!date || !select) return;
  const previous = select.value;
  select.innerHTML = "";

  const placeholder = document.createElement("option");
  placeholder.value = "";

  const dateError = date.value ? rules.preferredDate(date.value) : "pick";
  if (dateError) {
    placeholder.textContent = t(dateError === "pick" ? "opt.pickDateFirst" : "opt.noSlots");
    select.appendChild(placeholder);
    select.disabled = true;
    return;
  }

  placeholder.textContent = t("opt.select");
  select.appendChild(placeholder);
  slotsFor(date.value).forEach((m) => {
    const opt = document.createElement("option");
    opt.value = minutesToValue(m);
    opt.textContent = minutesToLabel(m);
    select.appendChild(opt);
  });
  select.disabled = false;
  if ([...select.options].some((o) => o.value === previous)) select.value = previous;
}

function updateCounters(form) {
  form.querySelectorAll("[data-count-for]").forEach((span) => {
    const field = document.getElementById(span.dataset.countFor);
    if (field) span.textContent = String(field.value.length);
  });
}

function resetDynamicFields(form) {
  renderTimeOptions(form);
  updateCounters(form);
  form.querySelectorAll(".field.invalid").forEach((f) => f.classList.remove("invalid"));
  form.querySelectorAll(".field-error").forEach((e) => { e.textContent = ""; e.dataset.errorKey = ""; });
}

/* Al cambiar de idioma: traducir errores, avisos y horas */
function retranslate(form) {
  form.querySelectorAll(".field-error").forEach((e) => {
    if (e.dataset.errorKey) e.textContent = t(e.dataset.errorKey);
  });
  const notice = form.querySelector("[data-form-notice]");
  if (notice && !notice.hidden) renderNotice(notice);
  renderTimeOptions(form);
}

/* ---------- Inicio ---------- */
function initForm(form) {
  if (!SCHEMAS[form.dataset.formType]) return;
  fillYears(form);
  setupDate(form);
  renderTimeOptions(form);
  updateCounters(form);

  if (!FORM_CONFIG.endpoint && FORM_CONFIG.showPendingNotice) {
    setNotice(form, "info", "form.pendingBanner");
  }

  form.addEventListener("submit", handleSubmit);

  // Validación en vivo después del primer intento de envío
  const revalidate = (e) => {
    const name = e.target.name;
    if (!name || name === "website") return;
    if (e.target.dataset.counted !== undefined || e.target.tagName === "TEXTAREA") updateCounters(form);
    if (name === "preferredDate") renderTimeOptions(form);
    if (form.dataset.submitted && SCHEMAS[form.dataset.formType][name]) {
      validateField(form, name);
      if (name === "preferredDate") validateField(form, "preferredTime");
    }
  };
  form.addEventListener("input", revalidate);
  form.addEventListener("change", revalidate);

  // Teléfono con formato (770) 000-0000 al salir del campo
  form.querySelectorAll('input[type="tel"]').forEach((input) => {
    input.addEventListener("blur", () => { input.value = formatPhone(input.value); });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const forms = document.querySelectorAll("form.bmr-form");
  forms.forEach(initForm);
  document.addEventListener("bmr:langchange", () => forms.forEach(retranslate));
  // Las horas de "hoy" cambian con el tiempo
  setInterval(() => forms.forEach((f) => { setupDate(f); renderTimeOptions(f); }), 5 * 60 * 1000);
});
