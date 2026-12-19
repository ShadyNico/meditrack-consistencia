# ---------- stage 1: build the Rust binary ----------
FROM rust:1.90-slim-bookworm AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
# Cached dependency layer: an empty main is built with the same dependencies
RUN mkdir src && echo "fn main() {}" > src/main.rs && cargo build --release --locked && rm -rf src
COPY src ./src
RUN touch src/main.rs && cargo build --release --locked

# ---------- stage 2: minimal runtime image ----------
FROM debian:bookworm-slim
COPY --from=build /src/target/release/farmared /usr/local/bin/farmared
ENV PORT=4000
EXPOSE 4000
USER nobody
CMD ["farmared"]
