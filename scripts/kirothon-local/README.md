# Ensayo local de Kirothon

Desde la raíz, con Node 22.12+, curl y las dependencias instaladas (`npm ci`), ejecuta en dos terminales

```sh
npm run kirothon:local
```

```sh
PUBLIC_KIROTHON_FORM_URL=http://localhost:8787 npm run dev -- --background
```

1. Abre http://localhost:4321/kirothon, marca la confirmación de Meetup e inscribe un equipo de una persona con datos ficticios. Marca las dos casillas del formulario.
2. En Entrega usa el mismo equipo y correo del líder con https://github.com/octocat/Hello-World. Comprueba el commit. El aviso de la página muestra el horario oficial aunque el servidor local acepte entregas.
3. En http://localhost:4321/kirothon/staff entra con `ensayo-local`. Revisa la entrega, abre Calificar, escribe tu nombre, elige el equipo y Feria, puntúa los cinco criterios y pulsa Guardar. Abre Ranking para ver el total sobre 85.

El servidor ejecuta Code.gs y guarda las hojas en `/tmp/kirothon-local.json`. Para reiniciar desde cero, detén el servidor con Ctrl+C y borra ese archivo. Puedes definir `STAFF_KEY`, `SUBMIT_OPENS_AT` y `SUBMIT_DEADLINE` (ISO 8601 con zona, ventana abierta por defecto). Si agotas la cuota anónima de GitHub, inicia el servidor con `GITHUB_TOKEN` de solo lectura.

Para el evaluador, exporta en su terminal la URL y la clave del servidor activo.

```sh
export KIROTHON_FORM_URL=http://localhost:8787
export KIROTHON_STAFF_KEY=ensayo-local
```

Para la prueba automática deja libres los puertos 4321 y 8787 (`npx astro dev stop` y Ctrl+C). Playwright usa un JSON independiente y necesita acceso a GitHub.

```sh
npx playwright install chromium
npm run test:ensayo
```
