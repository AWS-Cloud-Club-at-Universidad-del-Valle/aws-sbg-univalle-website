# Registro, entregas y jurado del Kirothon

> **Estado (2026-11-25): ya está conectado.** Hoja «Kirothon · Inscripciones de equipos» en la carpeta de Drive de la Kirothon (pestaña **Equipos**), con el script ligado «Kirothon · Registro de equipos» publicado como app web. La URL `/exec` está en la variable de repositorio `PUBLIC_KIROTHON_FORM_URL` de GitHub. Si cambias el código, publica una **nueva versión** de la misma implementación (Implementar → Gestionar implementaciones → Editar → Nueva versión) para conservar la URL.

## Actualizar la implementación existente

1. Desde la hoja de inscripciones abre **Extensiones → Apps Script**, reemplaza el contenido de `Code.gs` por [Code.gs](Code.gs) y guarda. El script crea **Entregas**, **Calificaciones**, **Informes**, **Usuarios** y **Finalistas** con sus encabezados al recibir la primera escritura de cada tipo. Conserva **Equipos** y el orden de sus columnas.
2. En **Configuración del proyecto → Propiedades de la secuencia de comandos** guarda las propiedades indicadas abajo. Conserva `SPREADSHEET_ID` si ya se usa.
3. Ejecuta `setup` desde el editor con la cuenta que publica la aplicación y acepta los permisos de Sheets y de solicitudes externas para GitHub.
4. Ve a **Implementar → Gestionar implementaciones**, selecciona la aplicación web actual y pulsa **Editar → Versión → Nueva versión → Implementar**. Conserva **Ejecutar como Yo** y acceso **Cualquiera**. La URL `/exec` se mantiene y no necesitas cambiar `PUBLIC_KIROTHON_FORM_URL`.
5. Comprueba en el panel que una clave errónea devuelve solo el error y que la correcta muestra los equipos y el horario. Para probar entregas fuera del horario del evento, usa una copia de la hoja con su propia implementación y ajusta allí la ventana.

| Propiedad | Valor |
| --- | --- |
| `STAFF_KEY` | Clave larga, aleatoria y exclusiva del evento. Resérvala para el administrador maestro y el evaluador. Si antes la compartiste con jurados, rótala y actualiza el evaluador. |
| `SESSION_SECRET` | Se genera al iniciar sesión por primera vez. Rotarla invalida todas las sesiones. |
| `GITHUB_TOKEN` | Opcional. Token de solo lectura para repositorios públicos si necesitas más cuota de la API. Sin token se consulta GitHub de forma anónima. |
| `SUBMIT_OPENS_AT` | Opcional. Por defecto `2026-12-19T14:35:00-05:00`. |
| `SUBMIT_DEADLINE` | Opcional. Por defecto `2026-12-19T17:30:00-05:00`. |

Usa fechas ISO 8601 con zona horaria. Ambos extremos están incluidos y se toma la hora de recepción, antes de consultar GitHub. Los mensajes de apertura y cierre indican el horario oficial de Bogotá aunque cambies las propiedades. Guarda los secretos únicamente en las propiedades del script y evita incluirlos en el repositorio, en variables `PUBLIC_*` o en la URL.

El mismo endpoint recibe JSON por POST con `Content-Type: text/plain;charset=utf-8`. Sin `action` o con `register` inscribe equipos. Con `submit` reemplaza la entrega anterior y aumenta el contador.

## Panel y contrato de staff

Entra en `/kirothon/staff` con la llave maestra, abre Usuarios y crea el primer admin. Entrega cada contraseña temporal por un canal privado. El botón de copiar solo está disponible hasta cerrar el diálogo. Cada persona puede cambiar su contraseña desde el panel. El usuario reservado `maestro` se administra en las propiedades del script.

Envía `{"action":"staff","op":"dashboard","token":"<token>"}` con los campos adicionales que correspondan. La llave maestra en `key` sustituye al token en cualquier operación. Las respuestas incluyen `ok` y, ante un fallo, `error`. Si llega `expired:true`, vuelve al login.

| op | Campos y respuesta |
| --- | --- |
| login | Sin token. Envía `usuario,password` o `key`. Devuelve `token` firmado por 12 horas. Cinco fallos en 15 minutos bloquean el acceso temporalmente. |
| users.list | Devuelve `users` sin salt ni hash. Todas las operaciones users requieren admin. |
| users.create | `usuario,nombre,rol,modulos`. Devuelve `password` una sola vez. |
| users.update | `usuario` y los cambios en `nombre,rol,modulos,activo`. Debe quedar un admin activo. |
| users.reset | `usuario`. Devuelve una nueva `password` una sola vez. |
| password.change | `actual,nueva` de al menos 10 caracteres para la nueva. |
| dashboard | Devuelve `user,now,window` y las colecciones permitidas. |
| report | Admin o evaluador con `key`. Envía `team,commit,report`. Reemplaza el informe del equipo. |
| finalists.swap | Admin. Envía `sale,entra` con nombres de equipos elegibles. |
| finalists.reset | Admin. Vuelve a la selección automática. |
| score | Jurado o admin. Envía `team,round:"final",scores` con las siete notas enteras de 1 a 5. Reemplaza la nota del usuario autenticado para ese finalista. |

El rol staff admite `modulos` como lista de cadenas o CSV con inscripciones, entregas, informes y ranking. El jurado tiene finalistas y jurado. Ve la clasificación del agente y solo recibe entregas e informes de finalistas y sus propios votos. Admin tiene todos los módulos, incluido usuarios.

**Usuarios** guarda usuario, nombre, rol, modulos (CSV), salt, hash, activo, creado y actualizado. **Finalistas** conserva op, sale, entra, usuario y fecha. Cada consulta reconstruye el top automático y aplica en orden las correcciones aún válidas desde el último reset.

### Elegibilidad y puntuación

El evaluador debe enviar `report.suggested[id].score` para solucion (20), usoKiro (15), proceso (15), calidad (15), creatividad (15) y validacion (5). Cada nota aporta nota × peso / 5. Se ignora agentTotal. Un informe incompleto o de otro commit deja al equipo sin informe (`total:null`). Regenera los informes anteriores que carezcan de usoKiro. El servidor devuelve `agentRanking`, `finalists` con origen en `origin` y `provisional` hasta SUBMIT_DEADLINE.

El jurado añade pitch (15). El servidor promedia las planillas válidas de los finalistas en `ranking.final`. En ambas clasificaciones desempata por solución, uso de Kiro y finalmente fecha de entrega más temprana. Las calificaciones históricas de otras rondas o con criterios incompletos quedan fuera del cálculo.

Para usoKiro, verifica que Kiro fuera la herramienta principal. Asigna 1 si falta `.kiro`, 2 si solo es decorativa y 3 si hay specs completas en `.kiro/specs/<feature>/` con requirements.md, design.md y tasks.md con tareas marcadas. Para 4 exige además dos usos reales entre reglas en `.kiro/steering/*.md`, automatizaciones en `.kiro/hooks/`, servidores en `.kiro/settings/mcp.json` y powers documentados en README o .kiro. Para 5 verifica la coherencia con el código y la explicación de cada función en el README.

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
