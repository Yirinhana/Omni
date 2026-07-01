# Engineering Notes

## Current Architecture

Omni-Factory-UI is a Tauri 2 + Vue 3 desktop app. The frontend owns most workflow orchestration, while the Rust backend provides direct LLM calls, streaming events, shared state file access, and local persistence.

The app no longer depends on long-running external Agent processes. UI copy and documentation should describe the system as a direct API role pipeline unless the runtime architecture changes again.

## Quality Gates

Use these commands before pushing project changes:

```powershell
npm run check         # runs check:frontend + check:tauri + test + test:rust
npm run build         # full production build (slow)
```

Individual steps:

```powershell
npm run check:frontend   # vue-tsc --noEmit
npm run check:tauri      # cargo check on src-tauri
npm run test             # vitest run (frontend)
npm run test:rust        # cargo test --lib (Rust unit tests)
```

If the global Node/NPM installation is broken, run the same package scripts with a known-good Node runtime or call `node_modules/.bin/vue-tsc.cmd`, `node_modules/.bin/vite.cmd` and `node_modules/.bin/vitest.CMD run` directly.

Either `npm` or `pnpm` may install the workspace. Both `package-lock.json` and `pnpm-lock.yaml` are kept in the repo for the two flows; do not delete one because you prefer the other.

## Structured Logging

The Rust backend uses `tracing` + `tracing-subscriber`. `init_tracing()` runs at the top of `run()` and reads `RUST_LOG` at startup, defaulting to `info,omni=info`.

Common targets (each corresponds to a `target = "..."` on the tracing macro sites):

| Target | Emitted by |
| --- | --- |
| `omni` | app-wide lifecycle events |
| `omni::stream` | LLM stream lifecycle + frontend log-buffer mirror |
| `omni::llm` | Tauri `emit` failures for stream events |
| `omni::minimax` | provider-specific errors / caps |
| `omni::keys` | API key loading |
| `omni::config` | factory config loading & saving |

Examples:

```powershell
$env:RUST_LOG = "warn,omni::stream=debug,omni::minimax=trace"
```

The frontend log buffer (`get_logs` command) is still populated by `log_append` regardless of the filter — the tracing call is a mirror, not a replacement.

## Continuous Integration

`.github/workflows/ci.yml` runs on every push and PR to `main`/`master`, plus on manual dispatch. Two Windows jobs:

- **frontend** — `pnpm install --no-frozen-lockfile` then `vue-tsc --noEmit` then `vitest run`. Must stay green before merge.
- **rust** — `cargo check --locked` against `src-tauri/Cargo.toml`, with the Swatinem cache action for the target dir.

Full builds (`vite build`, `cargo build --release`, Tauri bundling) are intentionally NOT in CI — they are slow, non-deterministic on Windows runners, and rarely regress independently of `vue-tsc` + `cargo check`. Run them locally before cutting a release.

## Unit Tests

Regex-heavy modules (`src/utils/productionParsers.ts`, later `useProduction.ts` scene runner) must have Vitest coverage. Add specs alongside the source (`*.spec.ts`) and run `npm run test` locally. The regex layer accepts both full-width `：` and half-width `:` colons — new patterns must follow the same rule or they will silently miss Chinese model output.

## State Files

Runtime state is split across several files inside the shared workspace root:

| File | Owner | Purpose |
| --- | --- | --- |
| `script_factory_state.json` | Script factory | Seed, setting files, adversarial rounds, generated outline, API usage |
| `production_factory_state.json` | Production factory | Scene/event progress and resumable production state |
| `publishing_state.json` | Publishing factory | Chapters, summaries, review log, coverage, plans |
| `refinery_state.json` | Refinery factory | Imported and refined chapter state |
| `production_chapters.json` | Production factory | Published chapter blob written by 史官 |

### Shared workspace resolution

`shared_workspace_root()` in `src-tauri/src/lib.rs` decides the root directory in this order:

1. `OMNI_SHARED_WORKSPACE` environment variable (developer/test override, always wins if set).
2. Legacy path `D:\Omni-Factory\shared_workspace` — used **only if it already exists**, so existing installs keep reading their historical data without migration.
3. OS app-data default: `%APPDATA%\omni-factory\shared_workspace` on Windows, `$HOME/.local/share/omni-factory/shared_workspace` on Unix. Created on demand.

All state-file access goes through `state_file(name)` / `shared_workspace_path(filename)` — do not write new hardcoded `D:\...` paths.

Any new workflow feature should state which file owns the data, how it recovers after restart, and what consistency checks protect it.

## Product Health Rules

The project health page keeps its rules in `src/utils/projectHealth.ts`. Keep this module pure and deterministic:

- No Tauri calls in the analyzer.
- No direct component state reads.
- Add new checks as small rules with a clear user-facing action.
- Treat forced approval, duplicate summaries, empty approved chapters, and oversized targets as reliability risks, not success signals.

## Sensitive Files

Do not commit real keys. `api_keys.json` is now a legacy fallback only — new installs should use the Settings page to store keys in the OS credential store (Windows Credential Manager / macOS Keychain / Linux Secret Service) under service `omni-factory` with users `minimax_api_key` / `deepseek_api_key`. `keys()` resolution order:

1. Environment: `OMNI_MINIMAX_KEY` + `OMNI_DEEPSEEK_KEY` (CI / dev)
2. OS credential store (recommended for daily use)
3. `api_keys.json` (legacy, still works — log line will hint at migration)

If you need to blow away stored credentials, `cmdkey /delete:omni-factory:minimax_api_key` on Windows, `security delete-generic-password -s omni-factory -a minimax_api_key` on macOS.

`api_keys.example.json` remains as a shareable template for machines that opt into the legacy flow.
