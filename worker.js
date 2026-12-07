// Kitchen Studio share links: link previews with the recipe's name and photo (Kay, 2026-11-26).
// A cookbook link shows the sharer's book and profile photo instead (Kay, 2026-11-30).
//
// Messages, WhatsApp and the like build a link preview from the page's Open Graph tags, and they
// don't run the page's script. So for /r/<code> and /c/<code> this small Worker reads the share
// (the same public get_share_link call the page makes) and writes its name and main photo into
// the page before sending it. Everything else on the site is passed straight to the plain files.
//
// If the share can't be read (stopped, unknown, no signal) the page goes out unchanged, with the
// general "A recipe shared from Kitchen Studio" preview. Nothing is stored or tracked.

// Public values, the same ones share/share.js uses: the publishable key can only call what the
// database lets signed-out visitors call (reading one share by its code).
// Production first (the App Store app saves its shares there, on Kitchen Studio's own address since
// 7 Dec 2026), then Dev, where links sent from test builds before launch live, so those keep working.
const PROJECTS = [
  { url: 'https://auth.kitchenstudioapp.co', key: 'sb_publishable_ZNGTLO5pc5368ISrvOR7dw_ehtfkKhj' },
  { url: 'https://hkomjgcujhnuasrmbjxw.supabase.co', key: 'sb_publishable_2FDMLyNUn3Wp8k77egZIyg_HGWnlWw0' },
];

// The file Apple reads to let links open the app. Served from .well-known/ as before; if that ever
// fails, this copy (the same text) goes out instead, so universal links never break.
const AASA_PATH = '/.well-known/apple-app-site-association';
const AASA_COPY = {
  applinks: {
    details: [
      {
        appIDs: ['46R2AQ9F6L.kitchenstudio.app'],
        components: [
          { '/': '/r/*', comment: 'One shared recipe' },
          { '/': '/c/*', comment: 'A shared cookbook' },
        ],
      },
    ],
  },
};

async function appleFile(request, env) {
  const res = await env.ASSETS.fetch(request).catch(() => null);
  if (res && res.ok) {
    const headers = new Headers(res.headers);
    headers.set('Content-Type', 'application/json');
    return new Response(res.body, { status: 200, headers });
  }
  return new Response(JSON.stringify(AASA_COPY, null, 2) + '\n', {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
  });
}

// The picture for a cookbook link: their book with their profile photo (Kay, 2026-11-30). Drawn by
// the share-card function (app repo supabase/functions/share-card) from the same public share.
const cardUrl = (project) => `${project.url}/functions/v1/share-card`;

/** Said wherever a cookbook link shows (Kay, 2026-11-30). */
const LIBRARY_NOTE = 'It will be added to your library and won’t change your own cookbook.';

// Someone on an iPhone without the app goes straight to the App Store (Kay, 2026-11-30): the usual
// way share links work (Branch, Firebase links, Linktree). With the app installed, iOS opens the
// app before this site is ever asked (universal links), so only people without it reach here.
// Link-preview robots (Messages, WhatsApp) and computers or Android phones still get the page.
// On since 30 Nov (Kay chose it before launch, knowing Apple shows "not available" until the app
// is released). Set to false to show the page to iPhones again.
const APP_STORE_LIVE = true;
const APP_STORE_URL = 'https://apps.apple.com/app/id6835121412';
const APPLE_PHONE = /\b(iPhone|iPad|iPod)\b/;
const ROBOT = /bot|crawler|spider|preview|facebookexternalhit|WhatsApp|Telegram|Slack|Discord|Embedly|Pinterest/i;

/** True when this visit should go straight to the App Store instead of the page. */
function sendToAppStore(request, url, live = APP_STORE_LIVE) {
  if (!live || request.method !== 'GET' || url.searchParams.has('web')) return false;
  const ua = request.headers.get('User-Agent') || '';
  return APPLE_PHONE.test(ua) && !ROBOT.test(ua);
}

const SHARE_PATH = /^\/(r|c)\/([a-f0-9]{32})\/?$/;
// Readable links (2026-11-30): /r/<username>/<recipe id> and /c/<username>/<cookbook id>. A recipe
// link also carries the day it was shared: /r/<username>/<YYYY-MM-DD>/<recipe id> (Kay, 30 Nov).
const NAMED_PATH = /^\/(r|c)\/([A-Za-z0-9._]{3,20})\/(?:(\d{4}-\d{2}-\d{2})\/)?([A-Za-z0-9._-]{1,80})\/?$/;
const PAGE_HEADERS = { 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === AASA_PATH) return appleFile(request, env);
    // Everything that isn't a share page: the plain files, exactly as before.
    if (!/^\/(r|c)\//.test(url.pathname)) return env.ASSETS.fetch(request);
    const match = SHARE_PATH.exec(url.pathname);
    const named = match ? null : NAMED_PATH.exec(url.pathname);
    if ((match || named) && sendToAppStore(request, url, env.APP_STORE_LIVE === 'true' || APP_STORE_LIVE)) {
      return new Response(null, { status: 302, headers: { Location: APP_STORE_URL, 'Cache-Control': 'no-store', ...PAGE_HEADERS } });
    }
    const letter = match ? match[1] : url.pathname.startsWith('/c/') ? 'c' : 'r';
    // The share page itself (r/index.html or c/index.html), whatever the code.
    const page = await env.ASSETS.fetch(new Request(new URL(`/${letter}/`, url), request));
    const headers = new Headers(page.headers);
    for (const [k, v] of Object.entries(PAGE_HEADERS)) headers.set(k, v);
    // Previews change when the cook edits the recipe; keep them fresh.
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    const banner = smartBanner(url, Boolean(match || named));
    const plain = banner.transform(new Response(page.body, { status: page.status, headers }));
    if ((!match && !named) || !page.ok || request.method !== 'GET') return plain;

    const kind = letter === 'r' ? 'recipe' : 'cookbook';
    const share = await (match
      ? readShare(match[2], ctx)
      : readShareByName(
          {
            p_username: named[2].toLowerCase(),
            p_kind: kind,
            p_id: decodeURIComponent(named[4]),
            ...(named[3] && kind === 'recipe' ? { p_date: named[3] } : {}),
          },
          ctx,
        )
    ).catch(() => null);
    if (!share || share.kind !== kind) return plain;
    // A readable link uses the code the share came back with (the card image is made by code).
    const preview = previewFor(share, match ? match[2] : share.token);
    if (!preview) return plain;

    return new HTMLRewriter()
      .on('title', { element: (el) => el.setInnerContent(`${preview.title} · Kitchen Studio`) })
      .on('meta[property="og:title"]', { element: (el) => el.setAttribute('content', preview.title) })
      .on('meta[property="og:description"]', { element: (el) => el.setAttribute('content', preview.description) })
      .on('head', {
        element: (el) => {
          // setAttribute and the tag text below are escaped by hand: names come from the cook.
          if (preview.image) {
            el.append(`<meta property="og:image" content="${attr(preview.image)}">`, { html: true });
            el.append('<meta name="twitter:card" content="summary_large_image">', { html: true });
          }
          el.append('<meta property="og:type" content="article">', { html: true });
        },
      })
      .transform(plain);
  },
};

/**
 * Asks each project in turn and returns the first share found, with `card` set to the card-picture
 * address on the project that had it. Null when no project has it.
 */
async function firstShare(ask) {
  for (const project of PROJECTS) {
    const share = await ask((name, body) =>
      fetch(`${project.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: { apikey: project.key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    ).catch(() => null);
    if (share && typeof share === 'object') return { ...share, card: cardUrl(project) };
  }
  return null;
}

async function json(res) {
  if (!res || !res.ok) return null;
  return res.json();
}

/** The share, from a 60-second edge cache so a busy group chat doesn't ask the database each time. */
async function readShare(token, ctx) {
  const cache = caches.default;
  const key = new Request(`https://share-preview.cache/${token}`);
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const share = await firstShare(async (call) => json(await call('get_share_link', { p_token: token })));
  if (!share) return null;
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(share), { headers: { 'Cache-Control': 'max-age=60' } })));
  return share;
}

/** The same, for a readable link: by the cook's username and the recipe or cookbook ID. */
async function readShareByName(args, ctx) {
  const cache = caches.default;
  const day = args.p_date ? `/${args.p_date}` : '';
  const key = new Request(`https://share-preview.cache/n/${args.p_kind}/${args.p_username}${day}/${encodeURIComponent(args.p_id)}`);
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const { p_date, ...plain } = args;
  const share = await firstShare(async (call) => {
    // A dated recipe link: the recipe as it was that day; if the server can't answer that, as it is now.
    const dated = p_date ? await call('get_share_link_on', args).then(json).catch(() => null) : null;
    return dated || json(await call('get_share_link_by_name', plain));
  });
  if (!share) return null;
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(share), { headers: { 'Cache-Control': 'max-age=60' } })));
  return share;
}

/**
 * Safari's App Store banner on iPhone (Kay, 2026-11-30: someone without the app should be sent to
 * the App Store). The page already names the app; for a complete share link this adds
 * app-argument=<this link>, so "Open" on the banner hands the link to the app. Only for links
 * that match the share patterns, so the value never holds anything odd (no commas or quotes).
 */
function bannerContent(url, valid) {
  const base = 'app-id=6835121412';
  return valid ? `${base}, app-argument=${url.origin}${url.pathname}` : base;
}

function smartBanner(url, valid) {
  const content = bannerContent(url, valid);
  return (
    new HTMLRewriter()
      .on('meta[name="apple-itunes-app"]', { element: (el) => el.setAttribute('content', content) })
      // The page links its files as ../share/…, which is right for /r/<code> (and the old GitHub
      // Pages address) but points into /r/ for a readable /r/<username>/<id> link, so the page
      // stayed on "Opening…". On this site the files always live at the top.
      .on('link[href^="../"]', { element: (el) => el.setAttribute('href', el.getAttribute('href').replace(/^(\.\.\/)+/, '/')) })
      .on('script[src^="../"]', { element: (el) => el.setAttribute('src', el.getAttribute('src').replace(/^(\.\.\/)+/, '/')) })
      .on('a[href^="../"]', { element: (el) => el.setAttribute('href', el.getAttribute('href').replace(/^(\.\.\/)+/, '/')) })
  );
}

function text(value, max) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** Only https photos (a phone photo is copied to the web when the link is sent). */
function photoUrl(photo) {
  const uri = photo && photo.kind === 'uri' && typeof photo.uri === 'string' ? photo.uri : '';
  return /^https:\/\/[^\s"<>]+$/i.test(uri) && uri.length < 2000 ? uri : '';
}

export function previewFor(share, token) {
  const who = text(share.sharer_name, 80) || 'A friend';
  if (share.kind === 'recipe') {
    const recipe = (share.payload && share.payload.recipe) || {};
    const title = text(recipe.title, 120);
    if (!title) return null;
    return { title, description: `From ${who}’s Kitchen Studio cookbook`, image: photoUrl(recipe.photo) };
  }
  const name = text(share.cookbook_name, 120) || 'A cookbook';
  const recipes = Array.isArray(share.payload && share.payload.recipes) ? share.payload.recipes : [];
  const count = recipes.filter((r) => r && text(r.title, 1)).length;
  // Never a recipe photo for a whole cookbook (Kay, 2026-11-30): their book and profile photo.
  return {
    title: name,
    description: `${who} shared their cookbook · ${count === 1 ? '1 recipe' : `${count} recipes`}. ${LIBRARY_NOTE}`,
    image: /^[a-f0-9]{32}$/.test(token || '') ? `${share.card || cardUrl(PROJECTS[0])}?t=${token}` : '',
  };
}

function attr(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
