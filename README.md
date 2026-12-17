# Kitchen Studio privacy policy, terms and share pages

This repository holds the public privacy policy for the Kitchen Studio app and the small pages
that shared recipe and cookbook links open, served by GitHub Pages. It contains no app code.

- `index.html` is the page people see. It is plain HTML with no scripts, trackers or outside files.
- `policy.md` is the same text in Markdown, for easy editing.
- `terms/index.html` is the Terms of Use page (`/terms/`); `terms.md` is its Markdown. Same rule:
  edit both. Both pages are made from the Markdown with pandoc (`markdown+autolink_bare_uris`) and
  the same small style block.

To update the policy: edit both files so they match, change the effective date, and commit.
GitHub Pages republishes the page automatically within a few minutes.

## Share pages

- `r/index.html` shows a shared recipe; `c/index.html` shows a shared cookbook. New links look like
  `https://kitchenstudioapp.co/r/<code>` (`/c/<code>` for a cookbook). Older links,
  `https://kirstinpier88-dotcom.github.io/kitchenstudio-legal/r/?t=<code>`, keep working.
- `share/share.js` reads the share by its code from Kitchen Studio's database (the
  `get_share_link` function) using the publishable key, which is public by design. It asks
  Production only (`https://auth.kitchenstudioapp.co`, since 7 Dec 2026). Since 17 Dec 2026 it no
  longer falls back to Kitchen Studio Dev, so old test-build links show "Not shared any more". `worker.js` does the same for previews. It shows the text only as text, has no trackers, and sends nothing anywhere else.
- Readable links (2026-11-30): `https://kitchenstudioapp.co/r/<username>/<recipe id>` and
  `/c/<username>/<cookbook id>`. The page reads them with `get_share_link_by_name`, which finds the
  same live share and answers exactly like `get_share_link`. Code links keep working.
- "Open in Kitchen Studio" opens `cookbook://r/<code>` or `cookbook://c/<code>` in the app.
- The app side lives in the private app repo (`utils/share-links.ts`).

## Universal links (kitchenstudioapp.co)

On an iPhone with Kitchen Studio installed, tapping a `https://kitchenstudioapp.co/r/...` or
`/c/...` link opens the app straight away instead of this page.

- `.well-known/apple-app-site-association` tells Apple which app may open which links: app
  `46R2AQ9F6L.kitchenstudio.app` (Team ID + the app's bundle ID), paths `/r/*` and `/c/*` only.
  The privacy policy and everything else still open in the browser.
- `kitchenstudioapp.co` is served by **Cloudflare Pages** (free) from this repo's `main` branch,
  with no build step. `_headers` serves the Apple file as JSON; `_redirects` shows the share page
  for `/r/<code>` and `/c/<code>`. GitHub Pages ignores both files and keeps serving the old
  `github.io` address.
- The app side is `ios.associatedDomains` in the app repo's `app.json` and `SHARE_WEB_BASE` in
  `utils/share-links.ts`.

## Link previews (worker.js)

Messages and other chat apps build a link preview from the page's Open Graph tags without running
its script. `worker.js` sees every request but only changes `/r/*` and `/c/*` pages; everything
else is handed straight to the files (the Apple link file also has a built-in copy in case that
ever fails). For share pages it reads the share with the same public `get_share_link` call, then writes the recipe's name
(or the cookbook's name and recipe count) and its main photo into `og:title`, `og:description`
and `og:image`. A cookbook link never shows a recipe photo: its picture is the sharer's book with their
profile photo (Kay, 2026-11-30), drawn by the app repo's `share-card` Supabase function from the
book pictures and letter fonts in `share/card/`, and its description ends with "It will be added to
your library and won’t change your own cookbook." A share that can't be read keeps the general preview. Answers are cached for 60
seconds at the edge. Everything else (the policy, the Apple file, `share/`) is served straight
from the files.
