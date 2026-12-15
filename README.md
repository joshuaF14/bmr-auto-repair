# BMR Auto Repair — Página web

Página de una sola sección (one-page) en HTML, CSS y JavaScript puro. No necesita instalar nada.

## Estructura

```
bmr-auto-web/
├── index.html          → contenido y estructura de la página
├── css/styles.css      → diseño y colores
├── js/translations.js  → TODOS los textos en español e inglés
├── js/main.js          → botón de idioma, horario "Abierto/Cerrado", menú del celular
├── js/forms.js         → lógica de los formularios de citas y empleo (navegador)
├── netlify/functions/
│   ├── submit-request.mjs → POST /api/requests: valida, guarda en Supabase y avisa por correo
│   └── keep-alive.mjs     → consulta diaria para que Supabase gratis no se pause
├── netlify/lib/        → validación del servidor, Supabase/Resend y plantillas de correo
├── supabase/schema.sql → tablas appointments y mechanic_applications
├── netlify.toml        → configuración de Netlify
└── .env.example        → variables que necesita el backend
└── assets/
    ├── logo.png        → logo con fondo transparente
    └── favicon.png     → ícono de la pestaña
```

## Cómo verla en Visual Studio Code

1. Abre la carpeta `bmr-auto-web` en VS Code (File → Open Folder).
2. Instala la extensión **Live Server** (de Ritwick Dey).
3. Clic derecho en `index.html` → **Open with Live Server**. Cada vez que guardes, la página se actualiza sola.

También puedes abrir `index.html` con doble clic en el navegador.

## Cambios comunes

- **Cambiar un texto:** búscalo en `js/translations.js` y cámbialo en `es` y en `en`.
- **Cambiar colores:** edita las variables al inicio de `css/styles.css` (`--gold`, `--black`, `--blue`, etc.).
- **Cambiar el horario:** edita la tabla en `index.html` (lo que se ve) y `SCHEDULE` en `js/main.js` (lo que calcula "Abierto ahora").
- **Agregar un servicio:** copia un bloque `<article class="service-card">` en `index.html`, ponle claves nuevas en `data-i18n` y agrega esos textos en `js/translations.js`.
- **Cambiar teléfonos:** busca `tel:+1770...` y `tel:+1678...` en `index.html`.

## Publicarla en Netlify (gratis)

> **Importante:** desde que la página tiene backend (formularios), publícala con **GitHub** o con la
> **CLI de Netlify**. "Arrastrar y soltar" (Netlify Drop) sube solo los archivos y **no crea las funciones**,
> así que los formularios no funcionarían.

**Opción rápida (arrastrar y soltar, solo para la versión sin formularios):**
1. Crea una cuenta en netlify.com y activa la verificación en dos pasos (User settings → Security).
2. Entra a app.netlify.com/drop y arrastra la carpeta `bmr-auto-web` completa.
3. En **Site configuration → Change site name** ponle un nombre, por ejemplo `bmr-auto-repair` → queda en `bmr-auto-repair.netlify.app`.
4. Para actualizarla: en la página del sitio ve a **Deploys** y arrastra la carpeta otra vez.

**Opción con GitHub (se actualiza sola):** sube la carpeta a un repositorio de GitHub, en Netlify elige
**Add new site → Import an existing project → GitHub**, selecciona el repositorio y deja el "Publish directory" en blanco
(o `.`). Cada vez que hagas push, Netlify publica los cambios.

El archivo `_headers` agrega encabezados de seguridad automáticamente. Si algún día agregas contenido de otro
sitio (un video, un chat), hay que permitir ese dominio ahí.

**Dominio propio:** en **Domain management → Add a domain**. Activa la renovación automática y el bloqueo
del dominio donde lo compres.


## Backend de los formularios

```
Formulario (js/forms.js) ──POST /api/requests──▶ Netlify Function (submit-request.mjs)
                                                   ├─ valida otra vez todo
                                                   ├─ limita a 3 envíos cada 15 min por IP
                                                   ├─ guarda en Supabase (appointments / mechanic_applications)
                                                   └─ manda aviso por correo con Resend
```

Si el correo falla, la solicitud igual queda guardada. Si Supabase no está configurado, la función responde
`503 not_configured` y el formulario le muestra al cliente los teléfonos para llamar.

### Paso 1 — Supabase (base de datos)
1. Crea una cuenta en supabase.com y un proyecto nuevo (región: East US). Guarda la contraseña de la base de datos.
2. Ve a **SQL Editor → New query**, pega todo `supabase/schema.sql` y dale **Run**.
3. Ve a **Project Settings → API Keys** y copia la **Project URL** y una **secret key** (`sb_secret_...`).
   Es secreta: solo va en Netlify, nunca en el código del sitio. La *publishable key* (`sb_publishable_...`) **no** sirve
   para la función. Si tu proyecto solo muestra las llaves viejas, la `service_role` también funciona.

### Paso 2 — Resend (correos de aviso)
1. Crea una cuenta en resend.com **con el correo bmrauto01@gmail.com** (o el correo que recibirá los avisos).
2. **API Keys → Create API Key** (permiso "Sending access") y cópiala.
3. Mientras no haya dominio propio, el remitente es `onboarding@resend.dev`, que solo puede mandar al correo
   de la cuenta de Resend. Cuando compren el dominio, verifícalo en Resend (**Domains**) y cambia
   `NOTIFY_EMAIL_FROM` a algo como `BMR Website <citas@tudominio.com>`.

### Paso 3 — Netlify
1. Sube el proyecto a un repositorio de GitHub (el `.gitignore` ya evita subir `.env`).
2. En Netlify: **Add new site → Import an existing project → GitHub** y elige el repositorio.
   Netlify lee `netlify.toml` solo. Si ya tienes el sitio creado, ve a **Site configuration → Build & deploy → Link repository**.
3. **Site configuration → Environment variables** y agrega las variables de `.env.example`:
   `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `IP_HASH_SALT`, `RESEND_API_KEY`, `NOTIFY_EMAIL_TO`,
   `NOTIFY_EMAIL_FROM`, `ALLOWED_ORIGINS`.
4. Vuelve a publicar (**Deploys → Trigger deploy**). Prueba los dos formularios y revisa que lleguen a
   Supabase (**Table Editor**) y al correo.

### Probar en tu computadora
```bash
npm install -g netlify-cli
cp .env.example .env      # y llena los valores
netlify dev               # abre http://localhost:8888 con las funciones funcionando
```
Con Live Server los formularios no pueden enviar, porque Live Server no ejecuta las funciones.

### Ver las solicitudes
Por ahora: Supabase → **Table Editor** → `appointments` o `mechanic_applications`, y el correo de aviso.
La columna `status` sirve para marcar el avance (por ejemplo `new` → `contacted` → `confirmed`).
El siguiente paso es el **panel del taller** con login para David y Alex.

### Formato de la solicitud (`POST /api/requests`)
```json
{
  "type": "appointment",
  "language": "es",
  "data": {
    "name": "Ana López", "phone": "+16785550000", "email": "", "contactPreference": "call",
    "vehicleYear": 2020, "vehicleMake": "BMW", "vehicleModel": "X5",
    "service": "diagnostic", "description": "",
    "preferredDate": "2026-12-21", "preferredTime": "14:30", "consent": true
  },
  "meta": { "hp": "", "elapsedMs": 23000 }
}
```
Para empleo, `type` es `"mechanic_application"` y `data` trae `name`, `phone`, `email`, `city`,
`yearsExperience`, `availability`, `ownTools`, `specialties` (lista), `languages`, `certifications`,
`message`, `consent`.

Respuestas: `201` guardado · `422` datos inválidos (`fields` dice cuáles) · `429` demasiados envíos ·
`403` origen no permitido · `503` falta configurar el backend.

### Si cambias el horario del taller
Hay que cambiarlo en **tres** lugares: la tabla de `index.html`, `SCHEDULE` en `js/main.js` y `SCHEDULE`
en `netlify/lib/validate.mjs`.
