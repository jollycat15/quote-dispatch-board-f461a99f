<!-- app-studio:generated v1 body-sha256=462e301459df -->
# AGENTS.md: HighLevel App Studio app

This repository is a copy of a HighLevel App Studio project. Every version saved in App Studio is pushed to `main`. App Studio takes your pushes to `main` after it checks them.

## Git
- Push to `main` only. Never force-push, rebase or amend commits that are already pushed: App Studio's history would be lost.
- Run `git pull --rebase` before you start and again before you push. App Studio commits to `main` too.
- Do not push while a chat turn you started in App Studio is still running. Then both sides have changed, and someone has to choose a version in the GitHub tab of the project in App Studio.
- Several commits pushed together become one version. Keep `main` building.
- A push is applied by itself only when the app owner turned on "Pull from GitHub automatically" (GitHub tab in App Studio). Otherwise open the GitHub tab and choose Pull now.
- A push never publishes. Preview, Publish and installs happen in App Studio.

## Refused: the whole push waits, and the GitHub tab names the file
- `.env` files or key files, or any token or project secret value in a changed file. Add secrets in App Studio (Backend tab, Environment variables) and read them with `getEnv(c)` in server code. `.env.example` is fine.
- Any change under `supabase/migrations/`.
- Changes to these `package.json` fields: `scripts`, `imports`, `main`, `module`, `exports`, `browser`. Changes to `paths`, `baseUrl` or `extends` in `tsconfig.json` or `jsconfig.json`.
- `package.json` and `package-lock.json` out of step (run `npm install` and commit both). Packages only from the npm registry: no git, file or URL specs, no workspaces, no `npm-shrinkwrap.json`. When App Studio applies a change from GitHub or a connected tool, it installs without running package install scripts (postinstall); packages that need one will not work.
- Symlinks, submodules, files over 50 MB, a missing `app.contract.ts`, files in `dist/` or `node_modules/`, and `*.log` files.

## Put back by App Studio: your edits to these files are lost
`server/ghl/**`, `src/lib/ghl-errors.js`, `src/lib/crm-bridge.js`, `src/lib/auth.js`, `server/env.mjs`, `server/supabase.mjs`, `server/webhook-dedupe.mjs`, and the sign-in files in `server/` (`auth`, `jwt`, `test-identity`, `webhook-verify`, `sso-decrypt`, `ghl-oauth`, `ghl-session-storage`, `install-state`). `app.scopes.json` is worked out from the HighLevel calls in `server/`. App Studio pushes a correcting commit. Ask the App Studio builder to change these files.

## Database
Tables and columns are changed through App Studio: ask its builder. Files under `supabase/migrations/` are never applied from GitHub.

## Check your work
- Before you push: `npm ci && npm run build` must pass. When App Studio applies a change from GitHub or a connected tool, it runs `npm ci --ignore-scripts`, so package install scripts (postinstall) are skipped there.
- There is no `test` script, and `scripts` cannot be changed from GitHub. For unit tests run `npx vitest@2 run` (the starter uses Vite 5).
- To test with real contacts and real data before you publish: open 'Try it' in the top bar, sign in to your HighLevel account, choose ONE sub-account and install the test app there. The test app runs your latest build against that sub-account's real data, and your published version is not touched. Use a sub-account you can afford to test in. Installing at your other clients is done with the install link after you publish. Real customer data from that sub-account is visible to everyone who has access to this app.
- Running on your machine: this project was made before the local-run kit, so only `npm run build` works here. Check everything else in the App Studio Preview.
- After you push, read the "App Studio" check on the commit on GitHub (the Checks tab, or the line next to the commit). It says applied, not applied and why (with the file), build failed (with the error lines), waiting for Pull, or conflict.
