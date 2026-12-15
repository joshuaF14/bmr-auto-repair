/* Correos de aviso para el taller (siempre en español). */

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const SERVICE_LABELS = {
  emissions: "Reparación de emisiones", diagnostic: "Diagnóstico computarizado", brakes: "Frenos",
  suspension: "Suspensión", tuneup: "Afinación (Tune Up)", rebuild: "Transmisión, motor o diferencial",
  electrical: "Sistema eléctrico", programming: "Programación de llaves / módulos / PCM", other: "Otro / no está seguro"
};
const CONTACT_LABELS = { call: "Llamada", text: "Mensaje de texto", whatsapp: "WhatsApp" };
const YEARS_LABELS = { "0-1": "Menos de 1 año", "1-3": "1 a 3 años", "3-5": "3 a 5 años", "5-10": "5 a 10 años", "10+": "Más de 10 años" };
const AVAIL_LABELS = { full_time: "Tiempo completo", part_time: "Medio tiempo", flexible: "Flexible" };
const TOOLS_LABELS = { complete: "Sí, completa", partial: "Sí, parte", none: "No" };
const LANG_LABELS = { es: "Español", en: "Inglés", es_en: "Español e inglés" };
const SKILL_LABELS = {
  brakes: "Frenos", suspension: "Suspensión", tuneup: "Afinación", engine: "Motor", transmission: "Transmisión",
  differential: "Diferenciales", electrical: "Eléctrico", diagnostic: "Diagnóstico", programming: "Programación", emissions: "Emisiones"
};

const prettyPhone = (p) => `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}`;

function prettyDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("es-US", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

function prettyTime(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "a.m." : "p.m."}`;
}

function layout(title, rows, footer) {
  const body = rows
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `<tr><td style="padding:8px 12px;color:#5d6778;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:8px 12px;color:#1b2230;font-weight:600">${v}</td></tr>`)
    .join("");
  return `<!doctype html><html><body style="margin:0;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:0 auto;padding:24px">
    <div style="background:#07090e;color:#f0cf7e;padding:18px 22px;border-radius:12px 12px 0 0;font-size:18px;font-weight:700">${esc(title)}</div>
    <table style="width:100%;background:#fff;border-collapse:collapse;border-radius:0 0 12px 12px">${body}</table>
    <p style="color:#5d6778;font-size:12px;margin-top:14px">${footer}</p>
  </div></body></html>`;
}

const phoneLink = (p) => `<a href="tel:${esc(p)}" style="color:#1e8fe1">${esc(prettyPhone(p))}</a>`;

export function appointmentEmail(row) {
  const when = `${prettyDate(row.preferred_date)}, ${prettyTime(row.preferred_time.slice(0, 5))}`;
  const car = `${row.vehicle_year} ${row.vehicle_make} ${row.vehicle_model}`;
  const subject = `Nueva cita: ${row.name} – ${car} (${when})`;
  const html = layout("Nueva solicitud de cita", [
    ["Cliente", esc(row.name)],
    ["Teléfono", phoneLink(row.phone)],
    ["Contactar por", esc(CONTACT_LABELS[row.contact_preference])],
    ["Correo", row.email ? esc(row.email) : null],
    ["Vehículo", esc(car)],
    ["Servicio", esc(SERVICE_LABELS[row.service])],
    ["Problema", row.description ? esc(row.description).replace(/\n/g, "<br>") : null],
    ["Prefiere", esc(when)],
    ["Idioma", row.language === "en" ? "Inglés" : "Español"]
  ], "Recuerda llamar al cliente para confirmar la cita. Esta solicitud quedó guardada en la base de datos.");
  const text = `Nueva cita\n${row.name} - ${prettyPhone(row.phone)}\n${car}\n${SERVICE_LABELS[row.service]}\nPrefiere: ${when}\n${row.description || ""}`;
  return { subject, html, text, replyTo: row.email || undefined };
}

export function mechanicEmail(row) {
  const subject = `Solicitud de empleo: ${row.name} (${YEARS_LABELS[row.years_experience]})`;
  const html = layout("Nueva solicitud de empleo – mecánico", [
    ["Nombre", esc(row.name)],
    ["Teléfono", phoneLink(row.phone)],
    ["Correo", row.email ? esc(row.email) : null],
    ["Ciudad", esc(row.city)],
    ["Experiencia", esc(YEARS_LABELS[row.years_experience])],
    ["Disponibilidad", esc(AVAIL_LABELS[row.availability])],
    ["Herramienta propia", esc(TOOLS_LABELS[row.own_tools])],
    ["Sabe de", esc(row.specialties.map((s) => SKILL_LABELS[s]).join(", "))],
    ["Idiomas", esc(LANG_LABELS[row.languages])],
    ["Certificaciones", row.certifications ? esc(row.certifications) : null],
    ["Mensaje", row.message ? esc(row.message).replace(/\n/g, "<br>") : null]
  ], "Esta solicitud quedó guardada en la base de datos.");
  const text = `Solicitud de empleo\n${row.name} - ${prettyPhone(row.phone)}\n${row.city}\n${YEARS_LABELS[row.years_experience]}`;
  return { subject, html, text, replyTo: row.email || undefined };
}
