/* Conexión con Supabase (base de datos) y Resend (correo).
   Se usa fetch directo, sin librerías, para que la función sea ligera. */

const env = (name) => (globalThis.Netlify?.env?.get?.(name) ?? process.env[name] ?? "").trim();

export function config() {
  return {
    supabaseUrl: env("SUPABASE_URL").replace(/\/+$/, ""),
    // Llave secreta nueva (sb_secret_...). Se acepta el nombre viejo por compatibilidad.
    supabaseKey: env("SUPABASE_SECRET_KEY") || env("SUPABASE_SERVICE_ROLE_KEY"),
    resendKey: env("RESEND_API_KEY"),
    notifyTo: env("NOTIFY_EMAIL_TO").split(",").map((s) => s.trim()).filter(Boolean),
    notifyFrom: env("NOTIFY_EMAIL_FROM") || "BMR Website <onboarding@resend.dev>",
    ipSalt: env("IP_HASH_SALT"),
    allowedOrigins: env("ALLOWED_ORIGINS").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean)
  };
}

function supabaseHeaders(cfg, extra = {}) {
  // Las llaves nuevas (sb_secret_...) van SOLO en el header apikey: no son JWT.
  // Las llaves viejas (service_role, un JWT) también necesitan Authorization.
  const isNewKey = cfg.supabaseKey.startsWith("sb_");
  return {
    apikey: cfg.supabaseKey,
    ...(isNewKey ? {} : { Authorization: `Bearer ${cfg.supabaseKey}` }),
    "Content-Type": "application/json",
    ...extra
  };
}

export async function insertRow(cfg, table, row) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${table}`, {
    method: "POST",
    headers: supabaseHeaders(cfg, { Prefer: "return=representation" }),
    body: JSON.stringify(row)
  });
  if (!res.ok) throw new Error(`Supabase insert ${table} failed: ${res.status} ${await res.text()}`);
  const [saved] = await res.json();
  return saved;
}

/* Cuántos registros mandó esta misma huella de IP desde `sinceIso` */
export async function countRecent(cfg, table, ipHash, sinceIso) {
  const url = `${cfg.supabaseUrl}/rest/v1/${table}?select=id&ip_hash=eq.${encodeURIComponent(ipHash)}&created_at=gte.${encodeURIComponent(sinceIso)}`;
  const res = await fetch(url, { method: "HEAD", headers: supabaseHeaders(cfg, { Prefer: "count=exact" }) });
  if (!res.ok) throw new Error(`Supabase count failed: ${res.status}`);
  const range = res.headers.get("content-range") || "*/0"; // ej. "0-2/3"
  return Number(range.split("/")[1]) || 0;
}

export async function pingDatabase(cfg) {
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/appointments?select=id&limit=1`, { headers: supabaseHeaders(cfg) });
  if (!res.ok) throw new Error(`Supabase ping failed: ${res.status}`);
  return true;
}

export async function sendEmail(cfg, { subject, html, text, replyTo }) {
  if (!cfg.resendKey || cfg.notifyTo.length === 0) return { skipped: true };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: cfg.notifyFrom,
      to: cfg.notifyTo,
      subject,
      html,
      text,
      ...(replyTo ? { reply_to: replyTo } : {})
    })
  });
  if (!res.ok) throw new Error(`Resend failed: ${res.status} ${await res.text()}`);
  return res.json();
}
