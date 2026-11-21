# ---------- etapa 1: compilación del binario Rust ----------
FROM rust:1.90-slim-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
# Capa de dependencias en caché: se compila un main vacío con las mismas dependencias
RUN mkdir src && echo "fn main() {}" > src/main.rs && cargo build --release --locked && rm -rf src
COPY src ./src
RUN touch src/main.rs && cargo build --release --locked

# ---------- etapa 2: imagen de ejecución mínima ----------
FROM debian:bookworm-slim
COPY --from=build /src/target/release/farmared /usr/local/bin/farmared
ENV PORT=4000
EXPOSE 4000
USER nobody
CMD ["farmared"]
