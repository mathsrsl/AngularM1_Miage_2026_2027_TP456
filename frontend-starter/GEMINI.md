# Gemini instructions

## Mandatory shared rules

- Strictly follow `../.aiignore`.
- Before structural changes, consult `../ARCHITECTURE.md`, `../API_CONTRACT.md`, and `../SPECIFICATIONS/V1_SPECIFICATIONS.md`.
- Track progress in `../TASKS.md` and check off completed tasks with `[x]`.
- At the end of each implemented feature (not each prompt), add a concise 3–4 line entry to `../DECISIONS.md` so important decisions made between the user and AI agent remain useful and readable.

Follow `AGENTS.md` and `best-practices.md`. Keep one class per TypeScript file, colocate each component's `.ts`, `.html`, and `.css`, use `inject()` and Signals, preserve the documented API routes, and never put credentials or JWT secrets in Angular code. If a route changes intentionally, update `API_CONTRACT.md` in the same change with method, URL, auth, parameters, body, responses, and errors.
