# Registro, entregas y jurado del Kirothon

> **Estado (2026-11-25): ya está conectado.** Hoja «Kirothon · Inscripciones de equipos» en la carpeta de Drive de la Kirothon (pestaña **Equipos**), con el script ligado «Kirothon · Registro de equipos» publicado como app web. La URL `/exec` está en la variable de repositorio `PUBLIC_KIROTHON_FORM_URL` de GitHub. Si cambias el código, publica una **nueva versión** de la misma implementación (Implementar → Gestionar implementaciones → Editar → Nueva versión) para conservar la URL.

## Actualizar la implementación existente

1. Desde la hoja de inscripciones abre **Extensiones → Apps Script**, reemplaza el contenido de `Code.gs` por [Code.gs](Code.gs) y guarda. El script crea **Entregas**, **Calificaciones** e **Informes** con sus encabezados al recibir la primera escritura de cada tipo. Conserva **Equipos** y el orden de sus columnas.
2. En **Configuración del proyecto → Propiedades de la secuencia de comandos** guarda las propiedades indicadas abajo. Conserva `SPREADSHEET_ID` si ya se usa.
3. Ejecuta `setup` desde el editor con la cuenta que publica la aplicación y acepta los permisos de Sheets y de solicitudes externas para GitHub.
4. Ve a **Implementar → Gestionar implementaciones**, selecciona la aplicación web actual y pulsa **Editar → Versión → Nueva versión → Implementar**. Conserva **Ejecutar como Yo** y acceso **Cualquiera**. La URL `/exec` se mantiene y no necesitas cambiar `PUBLIC_KIROTHON_FORM_URL`.
5. Comprueba en el panel que una clave errónea devuelve solo el error y que la correcta muestra los equipos y el horario. Para probar entregas fuera del horario del evento, usa una copia de la hoja con su propia implementación y ajusta allí la ventana.

| Propiedad | Valor |
| --- | --- |
| `STAFF_KEY` | Clave larga, aleatoria y exclusiva del evento. Compártela en privado con el jurado y el agente. Sin ella se rechazan todas las operaciones de staff. |
| `GITHUB_TOKEN` | Opcional. Token de solo lectura para repositorios públicos si necesitas más cuota de la API. Sin token se consulta GitHub de forma anónima. |
| `SUBMIT_OPENS_AT` | Opcional. Por defecto `2026-12-19T14:35:00-05:00`. |
| `SUBMIT_DEADLINE` | Opcional. Por defecto `2026-12-19T17:30:00-05:00`. |

Usa fechas ISO 8601 con zona horaria. Ambos extremos están incluidos y se toma la hora de recepción, antes de consultar GitHub. Los mensajes de apertura y cierre indican el horario oficial de Bogotá aunque cambies las propiedades. Guarda los secretos únicamente en las propiedades del script y evita incluirlos en el repositorio, en variables `PUBLIC_*` o en la URL.

El mismo endpoint recibe JSON por POST con `Content-Type: text/plain;charset=utf-8`. Sin `action` o con `register` inscribe equipos. Con `submit` reemplaza la entrega anterior y aumenta el contador. Con `staff` requiere `key` en el cuerpo y admite `op` igual a `dashboard`, `score` o `report`. Para corregir una nota usa exactamente el mismo nombre de jurado, ronda y equipo. Los informes se reemplazan por equipo y no afectan el ranking.

## Montarlo desde cero

1. Crea una hoja de cálculo en Google Sheets. Copia el ID de su URL, entre `/d/` y `/edit`.
2. En la hoja, abre **Extensiones → Apps Script**. Pega el contenido de [Code.gs](Code.gs) y guarda.
3. Ejecuta una vez la función `setup` desde el editor: pide la autorización y crea la pestaña **Equipos** con sus encabezados. Si el script está ligado a la hoja no hace falta nada más; si es un proyecto independiente, agrega en **Configuración del proyecto → Propiedades de la secuencia de comandos** la propiedad `SPREADSHEET_ID` con el ID que copiaste.
4. Selecciona **Implementar → Nueva implementación → Aplicación web**. En **Ejecutar como**, selecciona **Yo**. En **Quién tiene acceso**, selecciona **Cualquiera** para permitir envíos sin iniciar sesión. Autoriza el acceso a la hoja y copia la URL de la aplicación web terminada en `/exec`.
5. En el archivo `.env` del sitio, agrega `PUBLIC_KIROTHON_FORM_URL=<URL terminada en /exec>` y reconstruye el sitio. Astro incorpora esta URL pública al generar el HTML.
6. En GitHub, ve a **Settings → Secrets and variables → Actions → Variables** (o a un Environment si quieres una URL distinta por entorno) y crea `PUBLIC_KIROTHON_FORM_URL` con la URL del Apps Script para ese entorno. En [deploy.yml](../../.github/workflows/deploy.yml), el paso **Build site** pasa `${{ vars.PUBLIC_KIROTHON_FORM_URL }}` a `npm run build` mediante `env`. Vuelve a desplegar para aplicar el cambio.
7. Prueba una inscripción con datos de prueba en el entorno de desarrollo. Verifica que aparezca una sola fila y que un segundo envío con el mismo equipo o correo muestre el mensaje de rechazo.

Mantén la hoja de respuestas con acceso restringido a la organización del evento. La columna **Fecha** usa la hora de recepción del servidor.

## Pruebas locales

```sh
npm ci
npm run test:apps-script
npm run build
npx playwright test e2e/kirothon.spec.ts e2e/layout.spec.ts
```

Las pruebas de Apps Script ejecutan `Code.gs` en Node con servicios simulados, sin credenciales ni escrituras reales. Playwright configura un endpoint de prueba e intercepta los envíos. Si necesitas ver el sitio localmente, ejecuta `npm run dev -- --background`.
