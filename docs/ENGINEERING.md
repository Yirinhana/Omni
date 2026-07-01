# Engineering Notes

## Current Architecture

Omni-Factory-UI is a Tauri 2 + Vue 3 desktop app. The frontend owns most workflow orchestration, while the Rust backend provides direct LLM calls, streaming events, shared state file access, and local persistence.

The app no longer depends on long-running external Agent processes. UI copy and documentation should describe the system as a direct API role pipeline unless the runtime architecture changes again.

## Quality Gates

Use these commands before pushing project changes:

```powershell
npm run check:frontend
npm run check:tauri
npm run test
npm run build
```

If the global Node/NPM installation is broken, run the same package scripts with a known-good Node runtime or call `node_modules/.bin/vue-tsc.cmd`, `node_modules/.bin/vite.cmd` and `node_modules/.bin/vitest.CMD run` directly.

Either `npm` or `pnpm` may install the workspace. Both `package-lock.json` and `pnpm-lock.yaml` are kept in the repo for the two flows; do not delete one because you prefer the other.

## Unit Tests

Regex-heavy modules (`src/utils/productionParsers.ts`, later `useProduction.ts` scene runner) must have Vitest coverage. Add specs alongside the source (`*.spec.ts`) and run `npm run test` locally. The regex layer accepts both full-width `：` and half-width `:` colons — new patterns must follow the same rule or they will silently miss Chinese model output.

## State Files

Runtime state is split across several files under `D:\Omni-Factory\shared_workspace`:

| File | Owner | Purpose |
| --- | --- | --- |
| `script_factory_state.json` | Script factory | Seed, setting files, adversarial rounds, generated outline, API usage |
| `production_factory_state.json` | Production factory | Scene/event progress and resumable production state |
| `publishing_state.json` | Publishing factory | Chapters, summaries, review log, coverage, plans |
| `refinery_state.json` | Refinery factory | Imported and refined chapter state |

Any new workflow feature should state which file owns the data, how it recovers after restart, and what consistency checks protect it.

## Product Health Rules

The project health page keeps its rules in `src/utils/projectHealth.ts`. Keep this module pure and deterministic:

- No Tauri calls in the analyzer.
- No direct component state reads.
- Add new checks as small rules with a clear user-facing action.
- Treat forced approval, duplicate summaries, empty approved chapters, and oversized targets as reliability risks, not success signals.

## Sensitive Files

Do not commit real keys. Keep `api_keys.json` local and use `api_keys.example.json` as the shareable template.
