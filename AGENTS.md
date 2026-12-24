# Croma — regras do projeto

Instruções para qualquer assistente de IA (Codex, Cursor, Copilot, Gemini, Claude...). O `CLAUDE.md` e o `GEMINI.md` só apontam para este arquivo: edite aqui.

App desktop (Tauri v2) que controla luzes DMX pelo Lumikit PRO 2, via Art-Net. Front em React + TypeScript (`src/`), backend em Rust (`src-tauri/`) e núcleo sem tela em Rust (`crates/`). Quem contribui aqui nem sempre é dev: siga estas regras à risca, explique o que fez em português simples e não pule etapas.

## Toda mudança no app precisa de três coisas

Uma mudança só está pronta quando tem **teste**, **versão nova** e **resumo no CHANGELOG**. O CI bloqueia o merge se faltar qualquer um.

### 1. Teste

- Front: arquivo `*.test.ts` ou `*.test.tsx` ao lado do código, com Vitest + Testing Library. Exemplos: `src/lib/changelog.test.ts` (lógica) e `src/components/UpdatePanel.test.tsx` (tela).
- Rust: `#[cfg(test)] mod tests` no próprio arquivo. Exemplo: `crates/nucleo/src/mixer.rs`.
- Teste o comportamento que o usuário vê ou a regra que importa, não detalhes internos. Bug corrigido ganha um teste que falharia sem a correção.
- Funções do `src/lib/api.ts` chamam o Rust e não rodam no teste: use `vi.mock("../lib/api", ...)`.

### 2. Versão

A versão vive **só** no `package.json` (o `tauri.conf.json` lê de lá). Suba uma vez por PR, a partir da versão da `main`:

- Correção ou ajuste pequeno: `npm version patch --no-git-tag-version` (0.5.0 → 0.5.1)
- Recurso novo: `npm version minor --no-git-tag-version` (0.5.0 → 0.6.0)
- Mudança grande que quebra o uso atual: `npm version major --no-git-tag-version`, só com aprovação de um mantenedor.

Se outro PR entrou na `main` antes com a mesma versão, atualize a branch e suba de novo. Mudanças só em documentação (README, AGENTS.md) não precisam de versão.

### 3. Resumo no CHANGELOG.md

É o texto que aparece nas novidades do app quando o update chega. Adicione a seção da versão nova **no topo**, logo abaixo da introdução:

```markdown
## [0.6.0] - 2026-11-20

- Novo tipo de dispositivo: barra de LED.
- O fader do Geral agora responde mais rápido.
```

- Cabeçalho exatamente `## [X.Y.Z] - AAAA-MM-DD`, com a mesma versão do `package.json`.
- Um item `- ` por mudança, de 1 linha, para quem **usa** o app: o que ele ganha ou o que mudou na tela. Nada de nome de arquivo, função ou termo técnico.
- Nunca edite seções de versões já lançadas.

## Antes de dizer que terminou

Rode e confira que passa:

```bash
npm run check
```

Ele faz o mesmo que o CI: confere versão e CHANGELOG, faz o build e roda todos os testes (front e Rust). Se falhar, corrija e rode de novo; não entregue com o check vermelho. Para ver o app rodando: `npm run tauri dev`.

## Como a versão chega nas pessoas

1. Abra um PR para a `main`. O workflow `CI` roda o `npm run check`.
2. Depois do merge, o workflow `Release` vê a versão nova, cria a release com o texto do CHANGELOG, gera o instalador e publica.
3. Os apps instalados baixam sozinhos e mostram as novidades no app.

Ninguém cria release ou tag à mão.

## Interface

Os textos da tela são em português. O visual segue o mockup em `docs/mockups/tela-principal.html` e as decisões do design em `docs/superpowers/specs/`.

## Onde fica cada coisa

- `src/App.tsx`: tela principal.
- `src/components/`: componentes da tela (um por arquivo, com o teste ao lado).
- `src/lib/api.ts` e `src/lib/types.ts`: ponte com o Rust (comandos e eventos).
- `crates/nucleo/`: cálculo do DMX, Art-Net e rede, sem depender do Tauri.
- `crates/sonda/`: programa de terminal para testar o Lumikit.
- `src-tauri/src/commands.rs`: comandos que o front chama. Comando novo precisa ser registrado em `src-tauri/src/lib.rs`.
- `src/lib/store.ts` e `src/lib/rules.ts`: estado da tela e regras (faders, endereços, linhas).
- `src-tauri/src/state.rs` e `src-tauri/src/link.rs`: salvar, fechar e conexão com o Lumikit.
- `src-tauri/src/children.rs`: faz o navegador interno fechar junto com o app, para ele reabrir após uma queda.
- `src-tauri/src/updater.rs`: auto-update. Mexa só se a mudança for sobre update.
- `CHANGELOG.md`: novidades de cada versão.

## Não faça

- Não altere `.github/workflows/`, `src-tauri/tauri.conf.json` (fora a versão, que nem fica lá) nem as chaves do updater sem um mantenedor pedir.
- Não commite tokens, senhas ou o arquivo `.npmrc`.
- Não desative, pule ou apague testes para o check passar.
