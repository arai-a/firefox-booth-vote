# Firefox booth vote

A live "pick your favourite Firefox feature" game for events. Visitors rank their top 3 on their phone, a big screen shows the results moving, then a few open questions. Translatable (Japanese is set up as the default language).

| Page | What it is |
|---|---|
| `/` | Voter page (phones / booth tablets). `/?kiosk` auto-resets between people on a tablet. |
| `/tv` | The big screen. Press **F** for full screen. |
| `/admin` | Staff backstage: results, write-ins to approve, CSV export. Needs the staff PIN. |
| `/kits` | Staff: choose which Kit pose goes with each feature. |

Add `?lang=en` or `?lang=ja` to any page to switch language (it is remembered). The voter page also has a small language switch under the start button.

**The TV (`/tv`) fades between Japanese and English every 10 seconds by default.** Change the pace with `/tv?seconds=15` (or `tvSwapSeconds` in `public/site.json`), or pin one language with `/tv?lang=ja`.

## Where things live

| To change… | Edit |
|---|---|
| Interface text (buttons, titles, hints) | `public/locales/en.json` (English), `public/locales/ja.json` (Japanese) |
| Feature names, survey questions, which features exist | `netlify/functions/lib/config.mjs` (English), plus their translations in `ja.json` |
| Default language, language list | `public/site.json` |
| Colours, Japanese fonts | `public/style.css` |
| Kit images | `public/assets/kit/` |

If a string is missing from `ja.json`, that one string shows in English. Nothing breaks.

## Translating (no coding needed)

1. `translations/strings-ja.csv` has every string (81): key, English, an empty column for the translation, and notes explaining where each one appears and how long it can be. Open it in Google Sheets (File → Import) and send it to the translator.
2. Get the filled-in sheet back as CSV (File → Download → CSV) and save it over `translations/strings-ja.csv`.
3. Run:

        npm install            # first time only
        npm run strings:import
        npm run strings:check  # lists anything untranslated or with broken {placeholders}

   That rewrites `public/locales/ja.json`. Or paste translations straight into `ja.json` on github.com, if that's easier.

Things translators need to know (they are also in the notes column):
- `*word*` = shown in purple. Keep the asterisks around the equivalent words.
- `{name}`, `{n}`, `{top}`, `{names}` are filled in by the page. Keep them exactly as written.
- A line break in the English means a line break is allowed in the translation.
- Feature names appear on small buttons, so shorter is better.
- After an English string changes, run `npm run strings:export` again to refresh the CSV (it keeps existing translations).

Not translated: `/admin` and `/kits` are staff-only and stay in English. Visitors' typed answers are saved as typed, and the CSV export uses the English feature names so results from different languages combine.

## Editing and publishing (GitHub + Netlify)

This repo is connected to a Netlify site, so every change on the `main` branch **deploys automatically** in about a minute. Two ways to edit:
- **On github.com**: open a file (e.g. `public/locales/ja.json`), click the pencil, change, "Commit changes". Nothing to install.
- **On your computer**: `git clone` the repo, edit, test with `npm run dev` (opens at http://localhost:8888), then commit and push.

Netlify provides the backend (votes are stored in Netlify Blobs, via one function in `netlify/functions/api.mjs`), so GitHub does not need to handle form submissions.

## Setting up the Netlify site (once)

1. Netlify → Add new site → Import from Git → choose this repo. Build settings are read from `netlify.toml` (publish `public`, functions `netlify/functions`). No build command.
2. Site configuration → Environment variables: add `ADMIN_PIN` (digits, e.g. 6) for the staff PIN. Without it `/admin` stays locked.
3. Open `https://<site>.netlify.app/tv?lang=ja` on the booth screen; the QR code points phones to the same site.

## Notes
- Each Netlify site has its own votes. "Reset" in `/admin` starts a fresh count and keeps the old data.
- Japanese uses the device's built-in Japanese fonts (Mozilla Headline has no Japanese characters). If you want a specific font, add it in `public/style.css` under `:lang(ja)`.
- The TV is a fixed 16:9 layout; if a translated TV title or feature name is too long it wraps or gets cut, so check `/tv?lang=ja` on the real screen.
