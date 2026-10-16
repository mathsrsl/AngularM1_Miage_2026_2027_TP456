# Claude instructions

## Mandatory shared rules

- Strictly follow `../.aiignore`.
- Before structural changes, consult `../ARCHITECTURE.md`, `../API_CONTRACT.md`, and `../SPECIFICATIONS/V1_SPECIFICATIONS.md`.
- Track progress in `../TASKS.md` and check off completed tasks with `[x]`.
- At the end of each implemented feature (not each prompt), add a concise 3–4 line entry to `../DECISIONS.md` so important decisions made between the user and AI agent remain useful and readable.

Follow `AGENTS.md` and `best-practices.md`. This project uses Angular 22 standalone components, `inject()`, Signals, Reactive Forms, and native `@if`/`@for` control flow. Preserve `API_CONTRACT.md`, keep shared infrastructure in `src/app/shared`, and do not modify `backend/`. If an API route must intentionally change, update `API_CONTRACT.md` in the same change with its method, URL, auth, parameters, body, responses, and errors.
