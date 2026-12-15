/* Función programada: hace una consulta pequeña a Supabase una vez al día
   para que el proyecto gratuito no se pause por falta de actividad. */
import { config as loadConfig, pingDatabase } from "../lib/services.mjs";

export default async () => {
  const cfg = loadConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseKey) {
    console.warn("keep-alive: Supabase no está configurado todavía.");
    return;
  }
  try {
    await pingDatabase(cfg);
    console.log("keep-alive: Supabase respondió bien.");
  } catch (err) {
    console.error("keep-alive: falló la consulta a Supabase:", err.message);
  }
};

export const config = { schedule: "@daily" };
