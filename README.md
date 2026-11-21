# MediTrack — Aplicación de consistencia transaccional

**Taller:** SOLID, Patrones de Diseño y ACID
**Estudiante:** Shadya Nicole Reyes Zambrano
**Base de datos asignada:** MediTrack (Patients, Doctors, Appointments, Prescriptions)
**Flujo de negocio:** Atención y prescripción

Aplicación web que registra la **atención médica de una cita y su receta** mediante una transacción real de PostgreSQL. Sirve para demostrar:

- las cuatro propiedades **ACID**;
- los cinco principios **SOLID**;
- los patrones **Proxy**, **Observer**, **Adapter** y **Circuit Breaker**.

---

## 1. Tecnología utilizada

| Capa | Tecnología |
|---|---|
| Lenguaje | TypeScript 7 sobre Node.js 24 |
| API web | Express 5 |
| Acceso a datos | `pg` (node-postgres), SQL nativo y transacciones explícitas (`BEGIN`/`COMMIT`/`ROLLBACK`) |
| Base de datos | PostgreSQL 17 |
| Interfaz | HTML + CSS + JavaScript, sin frameworks; la sirve la propia API |
| Servicio externo | **Rust 1.90** con axum 0.8, tokio y serde; simula el proveedor "FarmaRed" y se compila dentro de una imagen Docker multietapa |
| Contenedores | Docker + Docker Compose |

## 2. Requisitos

- **Docker Desktop** (o Docker Engine) con Docker Compose v2.
- Puertos libres: `3000` (app), `4000` (servicio externo) y `5433` (PostgreSQL). Se pueden cambiar en `.env`.
- *(Opcional)* **Node.js 18 o superior** en el equipo anfitrión, para ejecutar los scripts de prueba desde fuera del contenedor.
- No hace falta instalar Rust: el servicio externo se compila dentro de Docker (`rust:1.90-slim-bookworm`). Solo para ejecutarlo sin Docker se necesita Rust 1.90 o superior.

## 3. Base de datos utilizada

- **Fuente de referencia:** <https://github.com/dilnazgrewal/MediTrack>. El repositorio original define el modelo con SQLAlchemy (`models.py`) y **no incluye un script SQL**, así que el DDL se tradujo a PostgreSQL nativo en [`database/01_schema.sql`](database/01_schema.sql).
- **Datos de demostración:** [`database/02_seed.sql`](database/02_seed.sql).
- **Respaldo posterior a la demostración:** [`backup/BD_ReyesZambranoShadyaNicole.backup`](backup/) en formato custom de `pg_dump`, más una versión `.sql`.

### Tablas utilizadas

| Tabla | Rol en el proyecto |
|---|---|
| `patients` | **Entidad principal del CRUD** (crear, listar, editar, eliminación lógica con `is_active`). |
| `doctors` | Médico que atiende; se verifica que esté activo. |
| `appointments` | Cita que se atiende; se bloquea con `FOR UPDATE` y pasa de `scheduled` a `completed`. |
| `prescriptions` | Receta generada (una por cita: `UNIQUE appointment_id`). |
| `prescription_medicines` | Detalle de la receta (medicamento, dosis, cantidad). |
| `medicines` | Inventario que se descuenta (`CHECK stock_quantity >= 0`). |
| `departments` | Catálogo de los médicos (original). |
| `app_users`, `audit_log` | Soporte: usuarios de prueba para el Proxy y registro de auditoría. |

### Cambios al esquema original (documentados)

1. Se tradujo el modelo ORM de SQLAlchemy a DDL de PostgreSQL.
2. Se añadieron restricciones `CHECK`: stock ≥ 0, cantidad > 0, frecuencia y duración > 0, estados válidos, grupo sanguíneo y género válidos.
3. Se añadieron restricciones con nombre (`chk_*`, `uq_doctor_slot`) para identificarlas en los mensajes de error.
4. `appointments`: nuevas columnas `reason` y `completed_at`, más la regla `CHECK` que exige `completed_at` si y solo si la cita está completada.
5. `prescriptions`: nuevas columnas `diagnosis`, `created_by`, `dispatch_status` (`PENDIENTE`/`ENVIADA`) y `dispatch_reference`.
6. `prescription_medicines`: nueva columna `quantity` (unidades a dispensar).
7. `medicines`: nueva columna `is_discontinued` (mencionada en el README original pero ausente del modelo).
8. Tablas nuevas de soporte: `app_users` y `audit_log`.

## 4. Variables de entorno

Copie `.env.example` como `.env`. El archivo `.env` no se entrega.

| Variable | Ejemplo | Descripción |
|---|---|---|
| `POSTGRES_USER` | `meditrack` | Usuario de PostgreSQL |
| `POSTGRES_PASSWORD` | `cambie_esta_clave` | Contraseña de PostgreSQL (defínala usted) |
| `POSTGRES_DB` | `meditrack` | Nombre de la base |
| `APP_PORT` | `3000` | Puerto publicado de la aplicación |
| `POSTGRES_HOST_PORT` | `5433` | Puerto publicado de PostgreSQL |
| `EXTERNAL_HOST_PORT` | `4000` | Puerto publicado del servicio externo |
| `PHARMACY_PROVIDER` | `farmared` | `farmared` usa el Adapter y el servicio externo; `local` usa una farmacia interna (demuestra LSP) |
| `EXTERNAL_TIMEOUT_MS` | `2000` | Tiempo máximo de espera al servicio externo |
| `CB_FAILURE_THRESHOLD` | `3` | Fallos consecutivos que abren el circuito |
| `CB_OPEN_TIMEOUT_MS` | `15000` | Tiempo en estado OPEN antes de pasar a HALF-OPEN |

Dentro del contenedor, la app usa las variables estándar de PostgreSQL (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`). `docker-compose.yml` las arma a partir de `.env`.

## 5. Instalación y ejecución

```powershell
cd meditrack
Copy-Item .env.example .env        # en Linux/macOS: cp .env.example .env
docker compose up --build
```

Abra **<http://localhost:3000>**.

En el **primer** arranque, PostgreSQL ejecuta automáticamente `database/01_schema.sql` y `database/02_seed.sql`. Los datos se guardan en el volumen `meditrack_pgdata`.

| Acción | Comando |
|---|---|
| Ver logs (Proxy, transacciones, Observer, Circuit Breaker) | `docker compose logs -f app` |
| Ver logs del servicio externo | `docker compose logs -f external-service` |
| Detener sin borrar datos | `docker compose down` |
| Borrar todo, **incluidos los datos** | `docker compose down -v` |

## 6. Restaurar la base de datos

La carpeta `./backup` está montada en el contenedor de PostgreSQL como `/backup`.

### 6.1 Dentro del contenedor (recomendado)

Restaurar en una base nueva, para revisarla sin tocar la de la app:

```powershell
docker compose up -d postgres
docker compose exec postgres createdb -U meditrack meditrack_restore
docker compose exec postgres pg_restore -U meditrack -d meditrack_restore --no-owner /backup/BD_ReyesZambranoShadyaNicole.backup
docker compose exec postgres psql -U meditrack -d meditrack_restore -c "SELECT count(*) FROM prescriptions;"
```

Reemplazar la base que usa la aplicación por el contenido del backup:

```powershell
docker compose stop app
docker compose exec postgres pg_restore -U meditrack -d meditrack --clean --if-exists --no-owner /backup/BD_ReyesZambranoShadyaNicole.backup
docker compose start app
```

Con la versión SQL:

```powershell
docker compose exec postgres psql -U meditrack -d meditrack_restore -f /backup/BD_ReyesZambranoShadyaNicole.sql
```

### 6.2 Fuera del contenedor (PostgreSQL instalado en el equipo)

```powershell
createdb -h localhost -p 5433 -U meditrack meditrack_restore
pg_restore -h localhost -p 5433 -U meditrack -d meditrack_restore --no-owner backup\BD_ReyesZambranoShadyaNicole.backup
```

Para otro servidor PostgreSQL, cambie `-h`, `-p` y `-U`.

### 6.3 Generar nuevamente el respaldo

```powershell
docker compose exec postgres pg_dump -U meditrack -d meditrack -F c -f /backup/BD_ReyesZambranoShadyaNicole.backup
docker compose exec postgres pg_dump -U meditrack -d meditrack --no-owner -f /backup/BD_ReyesZambranoShadyaNicole.sql
```

## 7. Usuarios de prueba

La identidad se **simula** con la cabecera HTTP `X-User`. En la interfaz se elige en el selector superior. No se usan contraseñas.

| Usuario | Rol | ¿Puede registrar atenciones? |
|---|---|---|
| `dra.reyes` | DOCTOR | Sí |
| `dr.mendez` | DOCTOR | Sí |
| `admin` | ADMIN | Sí |
| `recepcion` | RECEPCIONISTA | **No**: el Proxy responde 403 |
| `intruso` / sin usuario | — | **No**: el Proxy responde 401 |

## 8. Operación principal: «Atención y prescripción»

```
Seleccionar cita programada
 → SELECT ... FOR UPDATE de la cita (bloqueo de fila)
 → Verificar estado 'scheduled', paciente activo y médico activo
 → INSERT prescriptions
 → por cada medicamento: INSERT prescription_medicines + UPDATE medicines (stock - cantidad, solo si alcanza)
 → UPDATE appointments → 'completed'
 → COMMIT
 → Evento PRESCRIPCION_REGISTRADA → observadores (auditoría, notificación, actividad, envío a farmacia)
```

Código: [`app/src/services/ClinicalCareService.ts`](app/src/services/ClinicalCareService.ts) y [`app/src/infrastructure/db/PgTransactionRunner.ts`](app/src/infrastructure/db/PgTransactionRunner.ts).

## 9. Pruebas y demostraciones

Todas las pruebas se pueden hacer desde la **interfaz web**, desde **scripts de consola** o con **psql**.

Los scripts solo necesitan Node 18 o superior. Se ejecutan desde la carpeta `app/` del equipo o dentro del contenedor:

```powershell
cd app
node scripts/acid-test.mjs              # COMMIT, ROLLBACK, consistencia, aislamiento, Proxy, Observer, Adapter
node scripts/concurrency-test.mjs       # dos clientes HTTP concurrentes
node scripts/circuit-breaker-test.mjs   # CLOSED → OPEN → HALF-OPEN → OPEN → HALF-OPEN → CLOSED
```

```powershell
docker compose exec app node scripts/acid-test.mjs
```

### 9.1 Operación normal (COMMIT)

- **Interfaz:** pestaña *Atención y prescripción* → elegir cita → *Registrar atención*. Alternativa: *Demostraciones ACID* → *Operación normal*.
- **Resultado:** traza `BEGIN … COMMIT ✔`, receta creada, stock descontado y cita en `completed`.

### 9.2 Provocar el error para demostrar ROLLBACK (Atomicidad)

- **Interfaz:** en *Atención y prescripción* marque **«Provocar ERROR SIMULADO a mitad de la transacción»** y registre. Alternativa: *Demostraciones ACID* → *Atomicidad*.
- **API:** envíe `"simulateFailure": true` en `POST /api/care`.
- **Qué ocurre:** se insertan la receta y su detalle y se descuenta el inventario. Luego se lanza `SimulatedFailureError` **antes** de cerrar la cita, y el `PgTransactionRunner` ejecuta `ROLLBACK`.
- **Evidencia:** la demo muestra el estado ANTES y DESPUÉS (total de recetas, detalles, stock y estado de la cita), que es **idéntico**. Todo se ejecuta o nada se ejecuta.

### 9.3 Consistencia

- **Interfaz:** *Demostraciones ACID* → *Consistencia*. Alternativa: *Auditoría y eventos* → *Invariantes*.
- **Qué hace:** intenta, cada vez en su propia transacción:
  - dejar stock negativo → `CHECK`;
  - crear una receta de una cita inexistente → `FOREIGN KEY`;
  - recetar un medicamento inexistente → `FOREIGN KEY`;
  - registrar una cantidad igual a 0 → `CHECK`;
  - crear una segunda receta para la misma cita → `UNIQUE`;
  - recetar más unidades que el stock → regla de negocio;
  - atender una cita ya completada → regla de negocio.
- **Resultado:** todos los intentos son rechazados y hacen ROLLBACK. Las 7 invariantes tienen 0 violaciones antes y después: estado válido → transacción → estado válido.

### 9.4 Prueba concurrente (Aislamiento)

**Opción A: script con dos clientes HTTP reales**

```powershell
cd app
node scripts/concurrency-test.mjs
```

- **Escenario 1:** `dra.reyes` y `dr.mendez` atienden **la misma cita** al mismo tiempo. Solo uno hace COMMIT; el otro espera el bloqueo, ve la cita `completed` y hace ROLLBACK.
- **Escenario 2:** queda **1 unidad de insulina** y dos médicos la recetan a la vez. Solo uno la obtiene; el otro recibe «stock insuficiente». El stock final es 0, nunca −1.

**Opción B: dos pestañas del navegador** (reto «abra dos clientes»)

1. Abra <http://localhost:3000> en dos pestañas y vaya a *Atención y prescripción*.
2. En ambas, elija **la misma cita** y escriba `8000` en **«Retener bloqueos»**.
3. Pestaña 1: usuario `dra.reyes`. Pestaña 2: usuario `dr.mendez`.
4. Pulse *Registrar atención* en ambas con menos de 8 segundos de diferencia.
5. La primera hace COMMIT. La segunda queda esperando y, al liberarse el bloqueo, hace ROLLBACK con «La cita ya está 'completed'».

**Opción C: interfaz.** *Demostraciones ACID* → *Misma cita* o *Última unidad de insulina*.

**Cómo se controló la concurrencia:**

- `SELECT ... FOR UPDATE OF a` bloquea la fila de la cita. La segunda transacción espera y, en `READ COMMITTED`, vuelve a leer la versión ya confirmada.
- `UPDATE medicines SET stock_quantity = stock_quantity - $2 WHERE medicine_id = $1 AND stock_quantity >= $2` es un descuento condicionado y atómico. Si otra transacción descontó antes, PostgreSQL reevalúa el `WHERE` y no actualiza ninguna fila.
- Hay redes de seguridad en la base: `CHECK (stock_quantity >= 0)` y `UNIQUE (appointment_id)` en `prescriptions`.

**Opción D: psql en dos terminales**

```powershell
docker compose exec postgres psql -U meditrack -d meditrack
```

```sql
-- Terminal 1
BEGIN;
UPDATE medicines SET stock_quantity = stock_quantity - 1 WHERE medicine_id = 6 AND stock_quantity >= 1;
-- (no confirmar todavía)

-- Terminal 2: queda BLOQUEADA esperando
UPDATE medicines SET stock_quantity = stock_quantity - 1 WHERE medicine_id = 6 AND stock_quantity >= 1;

-- Terminal 1
COMMIT;   -- la terminal 2 continúa y se aplica sobre el valor ya confirmado
```

### 9.5 Durabilidad

1. Haga una operación con COMMIT y anote el número de receta.
2. Reinicie la aplicación y la base:

   ```powershell
   docker compose restart app postgres
   ```

   o destruya y recree los contenedores (el volumen se conserva):

   ```powershell
   docker compose down
   docker compose up -d
   ```

3. Consulte de nuevo en *Demostraciones ACID* → *Durabilidad*, en *Recetas recientes* o con `GET /api/prescriptions`.
4. «App iniciada» y «PostgreSQL iniciado» muestran horas nuevas, pero los datos confirmados siguen ahí. Se guardan en el volumen `meditrack_pgdata` (WAL de PostgreSQL).

### 9.6 Proxy

- Registre una atención con `dra.reyes`. La respuesta muestra quién la ejecutó, su rol, la fecha y hora y la duración.
- Cambie el usuario a `recepcion` (403) o a `intruso` (401). El Proxy bloquea la operación **antes** de llegar al servicio real.
- *Auditoría y eventos* → `audit_log` muestra `ATENCION_SOLICITADA`, `ATENCION_COMPLETADA`, `ATENCION_FALLIDA` y `ACCESO_DENEGADO`.
- Un intento que terminó en ROLLBACK **sigue auditado**, porque la auditoría usa su propia conexión, fuera de la transacción de negocio.

### 9.7 Observer

Tras cada COMMIT se publica `PRESCRIPCION_REGISTRADA` y reaccionan **cuatro** observadores:

| Observador | Reacción |
|---|---|
| `AuditObserver` | Inserta el evento en `audit_log`. |
| `NotificationObserver` | Notifica al paciente por **consola** y **email simulado** (bandeja visible en la UI). |
| `ActivityLogObserver` | Escribe una línea JSON en `logs/activity.log`. |
| `PharmacyDispatchObserver` | Envía la receta a la farmacia externa (Circuit Breaker → Adapter → FarmaRed). |

### 9.8 Adapter

La aplicación usa `PharmacyGateway.sendPrescription(rx)`. El proveedor externo expone una interfaz distinta: `registrarOrdenDespacho(codigoReceta, documentoPaciente, lineas[], emitidaEpoch)`, con JSON en snake_case, fechas *epoch* y códigos propios.

`FarmaRedPharmacyAdapter` traduce entre ambas:

| MediTrack | FarmaRed |
|---|---|
| `12` | `"RX-000012"` |
| paciente `3` | `"PAC-0003"` |
| `items[]` | `lineas[{codigo_producto:"MED-007", unidades, indicacion}]` |
| `Date` | `epoch` |
| `DispatchReceipt` | `{estado, numero_guia, fecha_proceso}` |

La guía devuelta (`FR-…`) aparece en la columna *Despacho* de las recetas.

### 9.9 Circuit Breaker

**Interfaz:** pestaña *Servicio externo · Circuit Breaker*.

1. Pulse **Servicio CAÍDO (503)** y luego **Enviar 5 solicitudes**:
   - intentos 1 a 3: fallan y el contador llega a 3/3 → **OPEN**;
   - intentos 4 y 5: se rechazan **sin contactar** al servicio (el contador «Rechazadas (503)» del servicio externo no aumenta).
2. Espere 15 s: el estado pasa solo a **HALF-OPEN**.
3. Si el servicio sigue caído y envía 1 solicitud, la prueba falla y el estado vuelve a **OPEN**.
4. Pulse **Servicio ARRIBA**, espere el HALF-OPEN y envíe 1 solicitud: la prueba tiene éxito y el estado pasa a **CLOSED**.
5. Las recetas registradas mientras el circuito estaba abierto quedan `PENDIENTE`. **Reenviar recetas PENDIENTES** las envía al recuperarse el servicio.

**Fallo real:** `docker compose stop external-service` provoca timeouts de conexión. `docker compose start external-service` lo recupera.

**Script:**

```powershell
node scripts/circuit-breaker-test.mjs
```

## 10. Mapa de SOLID y patrones en el código

| Principio / patrón | Dónde | Explicación |
|---|---|---|
| **S** (Responsabilidad única) | `http/routes.ts`, `services/*`, `repositories/*`, `services/validation.ts`, `events/observers/*` | Controladores (HTTP), servicios (negocio), repositorios (SQL), validadores, observadores y canales de notificación están separados. |
| **O** (Abierto/Cerrado) | `events/EventBus.ts`, `container.ts` | Una nueva reacción se agrega registrando otro observador; un nuevo canal implementando `NotificationChannel`; un nuevo proveedor implementando `PharmacyGateway`. `ClinicalCareService` no cambia. |
| **L** (Sustitución de Liskov) | `contracts/pharmacy.ts`, `contracts/notifications.ts`, `contracts/care.ts` | `FarmaRedPharmacyAdapter`, `LocalPharmacyGateway` y `ResilientPharmacyGateway` son intercambiables. `ConsoleNotificationChannel` y `SimulatedEmailChannel` también. El Proxy sustituye al servicio real. |
| **I** (Segregación de interfaces) | `contracts/repositories.ts`, `contracts/events.ts` | Contratos pequeños: `PatientReader`/`PatientWriter`, `MedicineCatalog`/`MedicineStock`, `AppointmentCareLock`, `EventPublisher`/`EventSubscriptions`. |
| **D** (Inversión de dependencias) | `container.ts` | Los servicios dependen de interfaces (`TransactionRunner`, repositorios, `EventPublisher`, `PharmacyGateway`). Solo la raíz de composición conoce las clases concretas de PostgreSQL. |
| **Proxy** | `services/ClinicalCareServiceProxy.ts` | Cliente: `careRoutes`. Proxy: `ClinicalCareServiceProxy`. Servicio real: `ClinicalCareService`. |
| **Observer** | `events/EventBus.ts`, `events/observers/*` | Sujeto: `EventBus`. Evento: `PRESCRIPCION_REGISTRADA`. Cuatro observadores. |
| **Adapter** | `integration/farmared/FarmaRedPharmacyAdapter.ts` | Objetivo: `PharmacyGateway`. Adaptado: `FarmaRedApiClient`. Servicio: `external-service/`. |
| **Circuit Breaker** | `integration/CircuitBreaker.ts`, `integration/ResilientPharmacyGateway.ts` | Estados CLOSED, OPEN y HALF_OPEN; umbral y tiempo configurables. |

## 11. Estructura del proyecto

```
meditrack/
├── docker-compose.yml
├── .env.example
├── README.md
├── database/                  # 01_schema.sql, 02_seed.sql (init automático)
├── backup/                    # BD_ReyesZambranoShadyaNicole.backup / .sql
├── external-service/          # servicio externo simulado FarmaRed (Rust + axum)
│   ├── Dockerfile             # compilación multietapa (rust:1.90 → debian:bookworm-slim)
│   ├── Cargo.toml, Cargo.lock
│   └── src/main.rs
└── app/
    ├── Dockerfile
    ├── package.json, package-lock.json, tsconfig.json
    ├── public/                # interfaz web (index.html, app.js, styles.css)
    ├── scripts/               # pruebas por consola
    └── src/
        ├── server.ts          # arranque HTTP
        ├── container.ts       # raíz de composición (DIP)
        ├── config.ts
        ├── contracts/         # interfaces (ISP / DIP)
        ├── domain/            # tipos y errores controlados
        ├── infrastructure/db/ # pool y PgTransactionRunner (BEGIN/COMMIT/ROLLBACK)
        ├── repositories/      # SQL por tabla
        ├── services/          # negocio, Proxy, validadores, demos
        ├── events/            # Observer
        ├── notifications/     # canales de notificación
        ├── integration/       # Adapter + Circuit Breaker
        └── http/              # controladores y manejo de errores
```

## 12. API principal

| Método | Ruta | Descripción |
|---|---|---|
| GET/POST | `/api/patients` | Listar (`?includeInactive=true`) y registrar pacientes |
| GET/PUT/DELETE | `/api/patients/:id` | Consultar, editar, eliminación lógica |
| PATCH | `/api/patients/:id/reactivate` | Reactivar |
| GET/POST | `/api/appointments` | Listar (`?status=scheduled`) y agendar citas |
| PATCH | `/api/appointments/:id/cancel` | Cancelar cita |
| POST | `/api/care` | **Operación transaccional** (cabecera `X-User`; opciones `simulateFailure`, `holdMs`) |
| GET | `/api/prescriptions`, `/api/medicines`, `/api/doctors`, `/api/users` | Consultas |
| POST | `/api/demo/normal`, `/api/demo/atomicity`, `/api/demo/consistency`, `/api/demo/isolation` | Demostraciones ACID |
| GET | `/api/demo/invariants` | Verificación de invariantes |
| GET/POST | `/api/integration/circuit`, `/api/integration/test-call`, `/api/integration/retry-pending`, `/api/integration/external/mode` | Circuit Breaker y servicio externo |
| GET | `/api/health`, `/api/audit`, `/api/notifications`, `/api/activity`, `/api/observers` | Monitoreo |

## 13. Ejecución sin Docker (opcional)

Requiere PostgreSQL local con el esquema cargado.

```powershell
psql -U postgres -c "CREATE DATABASE meditrack"
psql -U postgres -d meditrack -f database/01_schema.sql
psql -U postgres -d meditrack -f database/02_seed.sql
cd external-service; cargo run --release     # en otra terminal (requiere Rust 1.90+)
cd app; npm install
$env:PGHOST="localhost"; $env:PGPORT="5432"; $env:PGUSER="postgres"; $env:PGPASSWORD="<su clave>"; $env:PGDATABASE="meditrack"
npm run dev
```

## 14. Solución de problemas

- **Puerto ocupado:** cambie `APP_PORT`, `POSTGRES_HOST_PORT` o `EXTERNAL_HOST_PORT` en `.env`.
- **Los scripts de `database/` no se ejecutaron:** solo corren cuando el volumen está vacío. Use `docker compose down -v` y `docker compose up --build` para empezar de cero, o restaure el backup (sección 6).
- **El circuito no cierra:** verifique que el servicio esté en modo `up` y espere a que el estado pase a HALF-OPEN antes de enviar la solicitud de prueba.
