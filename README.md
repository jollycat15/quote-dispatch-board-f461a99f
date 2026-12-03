<!-- app-studio:generated v1 body-sha256=25b2bbef1840 -->
# App Studio app

This repository is kept in sync with a HighLevel App Studio project.

## How changes move

- Every version saved in App Studio is pushed here as one commit on `main`.
- Commits you push to `main` show up in the GitHub tab of the project in App Studio. Where pulling is turned on, **Pull now** brings them into the app after App Studio checks them.
- Preview and publishing happen in App Studio. Pushing here does not publish anything.

## Working on the code

1. Clone this repository and run `npm ci`.
2. Make your change, commit it, and push to `main`.
3. Open the project in App Studio, go to the GitHub tab, choose **Pull now**, then check the Preview.

## Running it on your machine

The app is made to run inside a HighLevel sub-account. Sign-in, CRM data and stored secrets come from App Studio, so a local copy cannot show the real app. Use the Preview in App Studio to see it working.

This project was made before the local-run kit, so only `npm run build` works here (it checks that the front end builds). Check everything else in the App Studio Preview.

## What App Studio does not take from GitHub

| Change | What to do instead |
|---|---|
| `.env` files or secret values | Add the value in App Studio: Backend tab, Environment variables |
| Database migration files | Ask the builder in App Studio to make the database change |
| `scripts` in `package.json` | Ask the builder in App Studio to change them |
| `package.json` without a matching `package-lock.json` | Run `npm install` and commit both files |
| Files App Studio manages | App Studio puts them back with a commit of its own |

When a pull is not applied, the GitHub tab names the file and the reason.

This file was added by App Studio. You can replace it with your own README; pull it into App Studio so it is kept. If you only delete it, the next push adds it again.
<!-- r076-gh-moved -->
<!-- r076-both-moved -->

Edited on GitHub for the App Studio deploy 7 check (2026-12-03T05:42:13.267Z).
