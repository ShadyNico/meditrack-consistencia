//! =====================================================================
//!  FarmaRed — servicio externo SIMULADO de despacho de recetas (Rust).
//!
//!  Expone una API con una interfaz DIFERENTE a la de MediTrack, por eso
//!  la aplicación necesita un Adapter (FarmaRedPharmacyAdapter).
//!
//!  Modos de operación (para demostrar el Circuit Breaker):
//!    up   → responde 201 con estado ACEPTADA
//!    down → responde 503 (servicio no disponible)
//!    slow → tarda 5 s (supera el timeout de 2 s de la aplicación)
//!
//!  Endpoints:
//!    POST /farmared/v2/ordenes-despacho
//!    GET  /admin/mode
//!    POST /admin/mode   {"mode":"up"|"down"|"slow"}
//!    GET  /health
//! =====================================================================

use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};

// ---------------------------------------------------------------------
// Estado compartido entre solicitudes (seguro para concurrencia)
// ---------------------------------------------------------------------
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Mode {
    Up = 0,
    Down = 1,
    Slow = 2,
}

impl Mode {
    fn parse(text: &str) -> Option<Mode> {
        match text {
            "up" => Some(Mode::Up),
            "down" => Some(Mode::Down),
            "slow" => Some(Mode::Slow),
            _ => None,
        }
    }

    fn from_u8(value: u8) -> Mode {
        match value {
            1 => Mode::Down,
            2 => Mode::Slow,
            _ => Mode::Up,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Mode::Up => "up",
            Mode::Down => "down",
            Mode::Slow => "slow",
        }
    }
}

struct AppState {
    mode: AtomicU8,
    processed: AtomicU64,
    rejected: AtomicU64,
}

impl AppState {
    fn mode(&self) -> Mode {
        Mode::from_u8(self.mode.load(Ordering::SeqCst))
    }

    fn set_mode(&self, mode: Mode) {
        self.mode.store(mode as u8, Ordering::SeqCst);
    }

    fn counters(&self) -> Value {
        json!({
            "mode": self.mode().as_str(),
            "processed": self.processed.load(Ordering::SeqCst),
            "rejected": self.rejected.load(Ordering::SeqCst),
            "runtime": "rust"
        })
    }
}

type Shared = Arc<AppState>;

// ---------------------------------------------------------------------
// Contrato propio de FarmaRed (snake_case, fechas epoch, códigos propios)
// ---------------------------------------------------------------------
#[derive(Deserialize)]
struct Linea {
    codigo_producto: String,
    unidades: i64,
    indicacion: String,
}

#[derive(Deserialize)]
struct OrdenDespacho {
    codigo_receta: String,
    documento_paciente: String,
    lineas: Vec<Linea>,
    emitida_epoch: i64,
}

impl OrdenDespacho {
    fn validar(&self) -> Result<(), String> {
        if self.codigo_receta.trim().is_empty() || self.documento_paciente.trim().is_empty() {
            return Err("codigo_receta y documento_paciente son obligatorios".into());
        }
        if self.lineas.is_empty() {
            return Err("la orden debe tener al menos una línea".into());
        }
        if self.emitida_epoch <= 0 {
            return Err("emitida_epoch inválido".into());
        }
        for linea in &self.lineas {
            if linea.codigo_producto.trim().is_empty() || linea.indicacion.trim().is_empty() || linea.unidades <= 0 {
                return Err(format!("línea inválida para el producto '{}'", linea.codigo_producto));
            }
        }
        Ok(())
    }
}

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
fn log(state: &AppState, message: &str) {
    let now = chrono::Utc::now().format("%Y-%m-%dT%H:%M:%S%.3fZ");
    println!("[FarmaRed-rs {now}] [modo={}] {message}", state.mode().as_str());
}

fn epoch_millis() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

fn base36(mut value: u128) -> String {
    const DIGITS: &[u8] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    if value == 0 {
        return "0".into();
    }
    let mut out = Vec::new();
    while value > 0 {
        out.push(DIGITS[(value % 36) as usize]);
        value /= 36;
    }
    out.reverse();
    String::from_utf8(out).unwrap_or_default()
}

fn reply(status: StatusCode, body: Value) -> Response {
    (status, Json(body)).into_response()
}

// ---------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------
async fn registrar_orden(State(state): State<Shared>, body: Option<Json<Value>>) -> Response {
    match state.mode() {
        Mode::Down => {
            state.rejected.fetch_add(1, Ordering::SeqCst);
            log(&state, "✖ solicitud rechazada: servicio NO DISPONIBLE (503)");
            return reply(
                StatusCode::SERVICE_UNAVAILABLE,
                json!({ "error": "SERVICIO_NO_DISPONIBLE", "mensaje": "FarmaRed está en mantenimiento" }),
            );
        }
        Mode::Slow => {
            log(&state, "… respuesta lenta (5 s)");
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
        Mode::Up => {}
    }

    let Some(Json(raw)) = body else {
        return reply(StatusCode::BAD_REQUEST, json!({ "error": "JSON_INVALIDO" }));
    };
    let orden: OrdenDespacho = match serde_json::from_value(raw) {
        Ok(orden) => orden,
        Err(err) => {
            log(&state, &format!("✖ formato inválido: {err}"));
            return reply(
                StatusCode::UNPROCESSABLE_ENTITY,
                json!({ "estado": "RECHAZADA", "mensaje": format!("Formato de orden inválido: {err}") }),
            );
        }
    };
    if let Err(motivo) = orden.validar() {
        log(&state, &format!("✖ orden {} rechazada: {motivo}", orden.codigo_receta));
        return reply(StatusCode::UNPROCESSABLE_ENTITY, json!({ "estado": "RECHAZADA", "mensaje": motivo }));
    }

    let numero = state.processed.fetch_add(1, Ordering::SeqCst) + 1;
    let guia = format!("FR-{}-{}", base36(epoch_millis()), numero);
    let unidades: i64 = orden.lineas.iter().map(|l| l.unidades).sum();
    log(
        &state,
        &format!(
            "✔ orden {} ({} líneas, {} unidades, paciente {}) ACEPTADA → guía {}",
            orden.codigo_receta,
            orden.lineas.len(),
            unidades,
            orden.documento_paciente,
            guia
        ),
    );
    let fecha_proceso = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    reply(
        StatusCode::CREATED,
        json!({ "estado": "ACEPTADA", "numero_guia": guia, "fecha_proceso": fecha_proceso }),
    )
}

async fn get_mode(State(state): State<Shared>) -> Json<Value> {
    Json(state.counters())
}

#[derive(Deserialize)]
struct ModeRequest {
    mode: String,
}

async fn set_mode(State(state): State<Shared>, body: Option<Json<ModeRequest>>) -> Response {
    let Some(Json(request)) = body else {
        return reply(StatusCode::BAD_REQUEST, json!({ "error": "mode debe ser up, down o slow" }));
    };
    match Mode::parse(&request.mode) {
        Some(mode) => {
            state.set_mode(mode);
            log(&state, &format!("modo cambiado a \"{}\"", mode.as_str()));
            reply(StatusCode::OK, state.counters())
        }
        None => reply(StatusCode::BAD_REQUEST, json!({ "error": "mode debe ser up, down o slow" })),
    }
}

async fn health(State(state): State<Shared>) -> Json<Value> {
    Json(json!({ "status": "ok", "mode": state.mode().as_str(), "runtime": "rust" }))
}

async fn not_found() -> Response {
    reply(StatusCode::NOT_FOUND, json!({ "error": "NO_ENCONTRADO" }))
}

async fn shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        _ = ctrl_c => {},
        _ = terminate => {},
    }
}

#[tokio::main]
async fn main() {
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(4000);
    let initial = std::env::var("INITIAL_MODE").ok().and_then(|m| Mode::parse(&m)).unwrap_or(Mode::Up);
    let state: Shared = Arc::new(AppState {
        mode: AtomicU8::new(initial as u8),
        processed: AtomicU64::new(0),
        rejected: AtomicU64::new(0),
    });

    let app = Router::new()
        .route("/farmared/v2/ordenes-despacho", post(registrar_orden))
        .route("/admin/mode", get(get_mode).post(set_mode))
        .route("/health", get(health))
        .fallback(not_found)
        .with_state(state.clone());

    let listener = tokio::net::TcpListener::bind(("0.0.0.0", port))
        .await
        .expect("no se pudo abrir el puerto del servicio");
    log(&state, &format!("servicio externo (Rust + axum) escuchando en el puerto {port}"));
    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("error del servidor HTTP");
}
