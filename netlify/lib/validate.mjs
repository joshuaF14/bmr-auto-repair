/* Validación en el servidor.
   Repite las reglas de js/forms.js: nunca hay que confiar en lo que manda el navegador. */

export const SHOP_TIMEZONE = "America/New_York";

// 0 = domingo ... 6 = sábado. [abre, cierra] en horas. Igual que js/main.js
export const SCHEDULE = { 0: null, 1: [8, 18], 2: [8, 18], 3: [8, 18], 4: [8, 18], 5: [8, 18], 6: [8, 16] };
const SLOT_MINUTES = 30;
const LAST_SLOT_BEFORE_CLOSE_MIN = 60;
const MAX_DAYS_AHEAD = 60;

const NAME_RE = /^[\p{L}][\p{L}\p{M}'’.\- ]{1,79}$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+1[0-9]{10}$/;

const SERVICES = ["emissions", "diagnostic", "brakes", "suspension", "tuneup", "rebuild", "electrical", "programming", "other"];
const SKILLS = ["brakes", "suspension", "tuneup", "engine", "transmission", "differential", "electrical", "diagnostic", "programming", "emissions"];

const clean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const cleanMultiline = (v) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim() : "");
const optional = (v) => (v === "" ? null : v);

function shopNowParts() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: SHOP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(new Date()).map((p) => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

function addDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function dayOfWeek(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function isRealDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function validateCommon(d, errors) {
  const name = clean(d.name);
  if (!NAME_RE.test(name)) errors.name = "invalid";
  const phone = clean(d.phone);
  if (!PHONE_RE.test(phone)) errors.phone = "invalid";
  const email = clean(d.email);
  if (email && (email.length > 120 || !EMAIL_RE.test(email))) errors.email = "invalid";
  if (d.consent !== true) errors.consent = "required";
  return { name, phone, email: optional(email) };
}

export function validateAppointment(d) {
  const errors = {};
  const common = validateCommon(d, errors);

  const contact_preference = clean(d.contactPreference);
  if (!["call", "text", "whatsapp"].includes(contact_preference)) errors.contactPreference = "invalid";

  const vehicle_year = Number(d.vehicleYear);
  const maxYear = new Date().getFullYear() + 1;
  if (!Number.isInteger(vehicle_year) || vehicle_year < 1980 || vehicle_year > maxYear) errors.vehicleYear = "invalid";

  const vehicle_make = clean(d.vehicleMake);
  if (!vehicle_make || vehicle_make.length > 40) errors.vehicleMake = "invalid";
  const vehicle_model = clean(d.vehicleModel);
  if (!vehicle_model || vehicle_model.length > 40) errors.vehicleModel = "invalid";

  const service = clean(d.service);
  if (!SERVICES.includes(service)) errors.service = "invalid";

  const description = cleanMultiline(d.description);
  if (description.length > 600) errors.description = "too_long";

  const preferred_date = clean(d.preferredDate);
  const preferred_time = clean(d.preferredTime);
  const now = shopNowParts();
  if (!isRealDate(preferred_date)) {
    errors.preferredDate = "invalid";
  } else if (preferred_date < now.date || preferred_date > addDays(now.date, MAX_DAYS_AHEAD)) {
    errors.preferredDate = "out_of_range";
  } else {
    const range = SCHEDULE[dayOfWeek(preferred_date)];
    if (!range) {
      errors.preferredDate = "closed";
    } else {
      const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(preferred_time);
      const mins = m ? Number(m[1]) * 60 + Number(m[2]) : -1;
      const open = range[0] * 60;
      const last = range[1] * 60 - LAST_SLOT_BEFORE_CLOSE_MIN;
      const onGrid = mins >= open && mins <= last && (mins - open) % SLOT_MINUTES === 0;
      const notPast = preferred_date > now.date || mins > now.minutes;
      if (!onGrid || !notPast) errors.preferredTime = "invalid";
    }
  }

  return {
    errors,
    row: {
      ...common, contact_preference, vehicle_year, vehicle_make, vehicle_model,
      service, description: optional(description), preferred_date, preferred_time
    }
  };
}

export function validateMechanic(d) {
  const errors = {};
  const common = validateCommon(d, errors);

  const city = clean(d.city);
  if (!city || city.length > 60) errors.city = "invalid";

  const years_experience = clean(d.yearsExperience);
  if (!["0-1", "1-3", "3-5", "5-10", "10+"].includes(years_experience)) errors.yearsExperience = "invalid";
  const availability = clean(d.availability);
  if (!["full_time", "part_time", "flexible"].includes(availability)) errors.availability = "invalid";
  const own_tools = clean(d.ownTools);
  if (!["complete", "partial", "none"].includes(own_tools)) errors.ownTools = "invalid";

  const specialties = Array.isArray(d.specialties) ? [...new Set(d.specialties.map(clean))] : [];
  if (specialties.length < 1 || specialties.length > SKILLS.length || !specialties.every((s) => SKILLS.includes(s))) {
    errors.specialties = "invalid";
  }

  const languages = clean(d.languages);
  if (!["es", "en", "es_en"].includes(languages)) errors.languages = "invalid";

  const certifications = clean(d.certifications);
  if (certifications.length > 120) errors.certifications = "too_long";
  const message = cleanMultiline(d.message);
  if (message.length > 600) errors.message = "too_long";

  return {
    errors,
    row: {
      ...common, city, years_experience, availability, own_tools, specialties, languages,
      certifications: optional(certifications), message: optional(message)
    }
  };
}
