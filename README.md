# VetVisitas: sistema de seguimiento para visitadores de veterinarias

Aplicación web hecha con **HTML, CSS, JavaScript (sin frameworks), PHP 8 y MySQL**.

## Módulos

| Panel | Qué hace |
|---|---|
| **Inicio** | Indicadores del mes (visitas, % de aceptación, pedidos, monto), visitas de mañana, resumen de alertas, veterinarias por zona y drogas más aceptadas. |
| **Mapa y búsqueda** | Mapa de Google. Se puede buscar por texto ("veterinarias en Palermo"), por cercanía al centro del mapa o a tu ubicación, e ir a una dirección con autocompletado. Al hacer clic en una veterinaria se abre un panel lateral con dirección, teléfono, web, calificación, horarios y botones "Ver en Google Maps" y "Cómo llegar". Desde ahí se guarda como **ficha**, eligiendo la zona (se sugiere sola según la ubicación). Las fichas guardadas aparecen con el color de su zona. |
| **Veterinarias** | Listado con filtros (zona, estado, potencial, búsqueda). En rojo, las que superaron su frecuencia de visita. Se puede crear una ficha a mano, sin mapa. |
| **Ficha** | Datos del local, contacto, clasificación, historial completo de visitas con las drogas tratadas en cada una. Botones para registrar visita, programar, editar o eliminar. |
| **Agenda** | Vista semanal. Botón **Recorrido** que abre en Google Maps la ruta del día con todas las visitas pendientes. Desde cada visita se carga el resultado. |
| **Alertas** | Arriba de todo, **las visitas agendadas cuyo día ya llegó y no registraste** (con botones para registrarla, marcar que no se hizo o reprogramarla; también avisa en Inicio); visitas que quedan hoy y las de mañana; **seguimientos "¿qué pasó?"** (a los 7 días de una visita sin novedades, o en la fecha de seguimiento que elijas); veterinarias que hace mucho no visitás. La campanita muestra el total. |
| **Drogas** | Catálogo con principio activo, laboratorio, especies, presentación, vía, indicaciones, dosis, contraindicaciones, efectos adversos, período de retiro, **argumentos de venta**, competidores, precio y link al prospecto. Al abrir una se ve como ficha de lectura para usarla delante del veterinario. |
| **Ajustes** | Cambiar contraseña. Si sos admin, crear zonas y usuarios (visitadores). |

### Campos de una visita
- **Planificación:** fecha y hora, tipo de contacto (presencial, telefónica, WhatsApp, email, videollamada), objetivo.
- **¿Qué pasó?:** Programada / Visitada / No visitada / Cancelada.
  - *No visitada:* motivo (cerrado, no estaba el veterinario, no me atendieron, pidió reprogramar…).
  - *Visitada:* quién atendió y cargo, duración, **resultado** (Aceptó / No aceptó / Lo va a pensar / Sin propuesta), nivel de interés (1 a 5 estrellas), **drogas tratadas** (presentada, le propuse, aceptó, rechazó, dejé muestra, con cantidad y comentario), comentarios, objeciones, productos de la competencia que usa, muestras y material entregado, si hizo pedido y monto.
- **Seguimiento:** próximo paso, fecha de seguimiento y la opción de programar automáticamente la próxima visita.

### Campos de una ficha de veterinaria
Nombre, dirección, barrio/localidad, teléfono, WhatsApp, email, web, ubicación, calificación y horarios de Google, **zona**, tipo (pequeños/grandes animales, mixta, hospital, pet shop), **potencial A/B/C**, **estado** (prospecto, cliente activo, inactivo, perdido), **frecuencia de visita** en días, mejor día/horario para visitar, cantidad de veterinarios, distribuidor al que le compra, contacto principal (nombre, cargo, teléfono, email), notas y visitador asignado.

## Instalación

Requisitos: PHP 8.0+ con `pdo_mysql`, MySQL 5.7+ o MariaDB 10.3+. Sirve XAMPP, Laragon o cualquier hosting con PHP.

1. Copiá la carpeta `sistema-vet` al servidor (por ejemplo `htdocs/sistema-vet` en XAMPP).
2. Creá la base de datos e importá los scripts, en este orden (o desde phpMyAdmin → Importar):
   ```bash
   mysql -u root -p < sql/schema.sql
   mysql -u root -p < sql/seed.sql      # zonas, usuario admin, drogas y fichas de ejemplo
   ```
   ⚠️ `schema.sql` **borra y recrea** las tablas. No lo vuelvas a correr cuando tengas datos reales.
3. Copiá `config/config.example.php` como `config/config.php` y completá usuario y contraseña de MySQL y la API key de Google.
4. Entrá a `http://localhost/sistema-vet/` con el PIN de 4 números (se guarda hasheado en la tabla `ajustes`). Después de 5 PIN incorrectos seguidos, esa IP queda bloqueada 15 minutos.
5. Borrá las veterinarias de ejemplo (las que dicen "Demo") y las drogas "(ejemplo)" cuando cargues las reales.

## Mapa (Leaflet + OpenStreetMap)

El mapa usa **Leaflet 1.9.4** (incluido en `assets/vendor/leaflet/`, sin CDN) con mapas de **OpenStreetMap**. No necesita API key ni tarjeta.
- **Búsqueda de lugares y direcciones**: con Nominatim (OpenStreetMap).
- **Veterinarias de la zona**: se buscan con Overpass (`amenity=veterinary`) alrededor del centro del mapa.
- **Agregar a mano**: botón para crear una veterinaria tocando el punto en el mapa.

El botón "Recorrido" de la agenda usa un link común de Google Maps. Las claves `google_maps_api_key` y `google_map_id` de `config.php` ya no se usan.

## Estructura

```
sistema-vet/
├── index.php            App (una sola página, navegación por #)
├── login.php / logout.php
├── config/config.example.php
├── includes/            bootstrap.php (PDO, sesión), api.php (helpers JSON)
├── api/                 veterinarias, visitas, drogas, alertas, dashboard, catalogos
├── assets/css/app.css
├── assets/js/           util.js, map.js, views.js, forms.js, app.js
└── sql/                 schema.sql, seed.sql
```

## Usuarios y permisos
- **Admin:** ve todo, asigna veterinarias a visitadores y administra drogas, zonas y usuarios.
- **Visitador:** ve y carga solo sus veterinarias y sus visitas. Consulta el catálogo de drogas.

## Reglas de las alertas (configurables)
- `dias_seguimiento` en `config.php` (por defecto 7): días después de una visita para preguntarte "¿qué pasó?". La alerta se apaga si registrás una nueva visita o novedad, si programás otra visita o si la marcás como resuelta.
- La frecuencia de cada veterinaria (por defecto 30 días) define cuándo aparece en "Hace mucho que no las visitás".

## Seguridad incluida
Ingreso por PIN de 4 números guardado con `password_hash` y bloqueo por intentos fallidos, sesiones con cookie httpOnly, token CSRF en todas las modificaciones, consultas preparadas (PDO) y escape de HTML en el frontend.

## Publicación automática (InfinityFree)

Cada push a `main` dispara la GitHub Action `.github/workflows/deploy-infinityfree.yml`, que sube por FTP los archivos cambiados a `/htdocs/` del hosting.

- Necesita tres secrets en el repo (*Settings → Secrets and variables → Actions*): `FTP_SERVER`, `FTP_USERNAME` y `FTP_PASSWORD`.
- No sube `config/config.php` (queda el del servidor, con los datos reales de la base), ni `sql/`, `docs/`, `README.md` ni `.github/`.
- `sql/hosting/` tiene el esquema y los datos iniciales preparados para importar desde phpMyAdmin en el hosting.
- Las capturas de pantalla están en `docs/capturas/`.
