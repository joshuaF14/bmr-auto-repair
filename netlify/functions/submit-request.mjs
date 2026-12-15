/* ============================================================
   POST /api/requests
   Recibe las solicitudes de los formularios de citas y empleo,
   las valida, las guarda en Supabase y avisa al taller por correo.
   ============================================================ */
import { createHash } from "node:crypto";
import { validateAppointment, validateMechanic } from "../lib/validate.mjs";
import { config as loadConfig, insertRow, countRecent, sendEmail } from "../lib/services.mjs";
import { appointmentEmail, mechanicEmail } from "../lib/email.mjs";

const MAX_BODY_BYTES = 10_000;
const RATE_LIMIT = { windowMinutes: 15, maxPerWindow: 3 }; // por formulario y por IP

const TYPES = {
  appointment: { table: "appointments", validate: validateAppointment, email: appointmentEmail },
  mechanic_application: { table: "mechanic_applications", validate: validateMechanic, email: mechanicEmail }
};

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });

function originAllowed(req, cfg) {
  const origin = (req.headers.get("origin") || "").replace(/\/+$/, "");
  if (!origin) return false;
  const self = new URL(req.url).origin;
  return origin === self || cfg.allowedOrigins.includes(origin);
}

export default async (req, context) => {
  if (req.method !== "POST") return json(405, { error: "method_not_allowed" });

  const cfg = loadConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseKey || !cfg.ipSalt) {
    console.error("Faltan variables de entorno: SUPABASE_URL, SUPABASE_SECRET_KEY o IP_HASH_SALT");
    return json(503, { error: "not_configured" });
  }

  if (!originAllowed(req, cfg)) return json(403, { error: "forbidden_origin" });
  if (!(req.headers.get("content-type") || "").includes("application/json")) return json(415, { error: "unsupported_media_type" });

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json(413, { error: "payload_too_large" });

  let payload;
  try { payload = JSON.parse(raw); } catch { return json(400, { error: "invalid_json" }); }

  const handler = TYPES[payload?.type];
  if (!handler || typeof payload.data !== "object" || payload.data === null) return json(400, { error: "invalid_type" });

  // Bots: el campo oculto viene lleno o enviaron demasiado rápido. Respondemos "ok" sin guardar nada.
  const meta = payload.meta || {};
  if (meta.hp || (typeof meta.elapsedMs === "number" && meta.elapsedMs < 2500)) return json(200, { ok: true });

  const { errors, row } = handler.validate(payload.data);
  if (Object.keys(errors).length) return json(422, { error: "validation_failed", fields: errors });

  const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || "unknown";
  const ipHash = createHash("sha256").update(`${cfg.ipSalt}:${ip}`).digest("hex").slice(0, 32);

  try {
    const since = new Date(Date.now() - RATE_LIMIT.windowMinutes * 60_000).toISOString();
    const recent = await countRecent(cfg, handler.table, ipHash, since);
    if (recent >= RATE_LIMIT.maxPerWindow) return json(429, { error: "too_many_requests" });

    const language = payload.language === "en" ? "en" : "es";
    const saved = await insertRow(cfg, handler.table, { ...row, language, ip_hash: ipHash });

    // Si el correo falla, la solicitud igual quedó guardada: no se lo mostramos como error al cliente.
    try {
      await sendEmail(cfg, handler.email({ ...row, language }));
    } catch (err) {
      console.error("No se pudo enviar el correo de aviso:", err.message);
    }

    return json(201, { ok: true, id: saved?.id });
  } catch (err) {
    console.error("Error guardando la solicitud:", err.message);
    return json(500, { error: "server_error" });
  }
};

export const config = { path: "/api/requests", method: ["POST"] };
