# Croma

App de Windows (Tauri v2 + React) para controlar luzes DMX pelo Lumikit PRO 2, via Art-Net.

- `crates/nucleo`: cálculo do DMX, Art-Net e rede.
- `crates/sonda`: programa de terminal para testar o Lumikit. Veja o [roteiro da igreja](docs/roteiro-igreja.md).
- `src-tauri` e `src`: o app.

## Rodar

Precisa de Node 24, Rust stable (MSVC) e Visual Studio Build Tools com "Desenvolvimento para desktop com C++".

```bash
npm install
```

```bash
npm run tauri dev
```

Gerar a sonda, em `target/release/sonda.exe`:

```bash
cargo build --release
```

Conferir tudo, como no CI:

```bash
npm run check
```

## Atualização automática

Cada versão nova na `main` gera o instalador e publica uma release. O app instalado procura a última release sozinho, sem login, então isso só funciona com o repositório público.

O instalador é assinado com os secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. A chave pública fica em `src-tauri/tauri.conf.json`.

## Licença

[MIT](LICENSE).
