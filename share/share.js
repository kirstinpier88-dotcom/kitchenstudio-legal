// Kitchen Studio share page. Shows one shared recipe (r/) or cookbook (c/) and offers to open it
// in the app. Reads the share by its code (get_share_link) or, for a readable link, by the cook's
// username and the recipe or cookbook ID (get_share_link_by_name) from Kitchen Studio's database, which
// returns only what the cook chose to share. Nothing here is saved, tracked or sent anywhere else.
(function () {
  'use strict';
  // Public values, safe to publish: the publishable key can only call what the database allows
  // signed-out visitors to call (here, reading one share by its code).
  // Production first (the App Store app saves its shares there, on Kitchen Studio's own address
  // since 7 Dec 2026), then Dev, where links sent from test builds before launch live.
  var PROJECTS = [
    { url: 'https://auth.kitchenstudioapp.co', key: 'sb_publishable_ZNGTLO5pc5368ISrvOR7dw_ehtfkKhj' },
    { url: 'https://hkomjgcujhnuasrmbjxw.supabase.co', key: 'sb_publishable_2FDMLyNUn3Wp8k77egZIyg_HGWnlWw0' },
  ];
  // The project the share was found on (its card picture is drawn there too).
  var found = PROJECTS[0];

  // The App Store page (app id 6835121412). On since 30 Nov (Kay). false shows "Coming soon to the
  // App Store" instead of a link.
  var APP_STORE_LIVE = true;
  var APP_STORE_URL = 'https://apps.apple.com/app/id6835121412';

  var kind = document.body.getAttribute('data-kind') === 'cookbook' ? 'cookbook' : 'recipe';
  var main = document.getElementById('share');

  function el(tag, text, cls) {
    var node = document.createElement(tag);
    if (text != null) node.textContent = text; // always text, never HTML
    if (cls) node.className = cls;
    return node;
  }

  function tokenFromUrl() {
    var q = new URLSearchParams(window.location.search).get('t');
    if (!q) {
      var parts = window.location.pathname.split('/').filter(Boolean);
      q = parts[parts.length - 1];
    }
    return /^[a-f0-9]{32}$/.test(q || '') ? q : null;
  }

  // Readable links (2026-11-30): /r/<username>/<recipe id> and /c/<username>/<cookbook id>.
  function namedFromUrl() {
    // A recipe link may carry the day it was shared: /r/<username>/<YYYY-MM-DD>/<recipe id>.
    var m = /^\/(r|c)\/([A-Za-z0-9._]{3,20})\/(?:(\d{4}-\d{2}-\d{2})\/)?([A-Za-z0-9._-]{1,80})\/?$/.exec(window.location.pathname);
    if (!m) return null;
    var args = { p_username: m[2].toLowerCase(), p_kind: kind, p_id: decodeURIComponent(m[4]) };
    if (m[3] && kind === 'recipe') args.p_date = m[3];
    return args;
  }

  function message(title, body) {
    main.textContent = '';
    main.appendChild(el('h1', title));
    main.appendChild(el('p', body, 'muted'));
  }

  function headingLine(line) {
    return /:\s*$/.test(line) && line.length < 60;
  }

  function list(tag, lines) {
    var node = el(tag);
    lines.forEach(function (line) {
      if (typeof line !== 'string' || !line.trim()) return;
      if (headingLine(line)) node.appendChild(el('li', line.replace(/:\s*$/, ''), 'heading'));
      else node.appendChild(el('li', line));
    });
    return node;
  }

  function openButton(token) {
    var a = el('a', 'Open in Kitchen Studio', 'open');
    a.href = 'cookbook://' + (kind === 'recipe' ? 'r' : 'c') + '/' + token;
    watchOpen(a);
    return a;
  }

  function appNote() {
    return el(
      'p',
      kind === 'recipe'
        ? 'Opening it adds this recipe to your Kitchen Studio cookbook. You can also cook from it right here.'
        : 'Opening it adds this cookbook to your library in Kitchen Studio. It won’t change your own cookbook.',
      'note'
    );
  }

  // For someone who doesn't have the app yet (Kay, 2026-11-30): get it from the App Store, then tap
  // the same link again. With the app installed, the link opens straight in the app, and someone
  // new keeps the recipe or cookbook waiting while they set up their cookbook.
  function getApp() {
    var box = el('section', null, 'get-app');
    box.id = 'get-app';
    box.appendChild(el('h2', 'Don’t have Kitchen Studio yet?'));
    var button;
    if (APP_STORE_LIVE) {
      button = el('a', 'Get Kitchen Studio on the App Store', 'store');
      button.href = APP_STORE_URL;
    } else {
      button = el('span', 'Coming soon to the App Store', 'store soon');
    }
    box.appendChild(button);
    box.appendChild(
      el(
        'p',
        (APP_STORE_LIVE ? 'Kitchen Studio is an iPhone app. ' : 'Kitchen Studio is an iPhone app in testing. ') +
          'Once it’s on your phone, come back and tap your link again. ' +
          (kind === 'recipe' ? 'The recipe opens right in the app.' : 'The cookbook opens right in the app.'),
        'note'
      )
    );
    return box;
  }

  // If the Open button didn't leave the page, the app probably isn't on this phone: point to the
  // App Store box instead.
  function watchOpen(a) {
    a.addEventListener('click', function () {
      setTimeout(function () {
        if (document.visibilityState !== 'visible') return;
        var box = document.getElementById('get-app');
        if (!box) return;
        box.classList.add('nudge');
        box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 1600);
    });
  }

  function facts(r) {
    var bits = [];
    if (r.servings > 0) bits.push('Serves ' + r.servings);
    if (r.prepMinutes > 0) bits.push('Prep ' + r.prepMinutes + ' min');
    if (r.cookMinutes > 0) bits.push((r.cookLabel || 'Cook') + ' ' + r.cookMinutes + ' min');
    return bits.join(' · ');
  }

  function photo(r) {
    var uri = r && r.photo && r.photo.kind === 'uri' && typeof r.photo.uri === 'string' ? r.photo.uri : '';
    if (!/^https:\/\//i.test(uri)) return null;
    var img = el('img', null, 'photo');
    img.src = uri;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.onerror = function () { img.remove(); };
    return img;
  }

  function showRecipe(link, token) {
    var r = (link.payload && link.payload.recipe) || {};
    var title = typeof r.title === 'string' && r.title.trim() ? r.title.trim() : 'A recipe';
    document.title = title + ' · Kitchen Studio';
    main.textContent = '';
    main.appendChild(el('p', 'From ' + (link.sharer_name || 'a friend') + '’s cookbook', 'from'));
    main.appendChild(el('h1', title));
    var img = photo(r);
    if (img) main.appendChild(img);
    var f = facts(r);
    if (f) main.appendChild(el('p', f, 'facts'));
    main.appendChild(openButton(token));
    main.appendChild(appNote());
    main.appendChild(getApp());
    if (Array.isArray(r.ingredients) && r.ingredients.length) {
      main.appendChild(el('h2', 'Ingredients'));
      main.appendChild(list('ul', r.ingredients));
    }
    if (Array.isArray(r.steps) && r.steps.length) {
      main.appendChild(el('h2', 'Instructions'));
      main.appendChild(list(r.plainSteps ? 'ul' : 'ol', r.steps));
    }
    if (r.source && typeof r.source.url === 'string' && /^https?:\/\//i.test(r.source.url)) {
      var p = el('p', 'Originally from ', 'muted');
      var a = el('a', r.source.name || new URL(r.source.url).hostname);
      a.href = r.source.url;
      a.rel = 'noopener noreferrer nofollow';
      p.appendChild(a);
      main.appendChild(p);
    }
  }

  function showCookbook(link, token) {
    var name = link.cookbook_name || 'A cookbook';
    var recipes = (link.payload && Array.isArray(link.payload.recipes) ? link.payload.recipes : []).filter(function (r) {
      return r && typeof r.title === 'string' && r.title.trim();
    });
    document.title = name + ' · Kitchen Studio';
    main.textContent = '';
    main.appendChild(el('p', (link.sharer_name || 'A friend') + ' shared their cookbook', 'from'));
    main.appendChild(el('h1', name));
    // Their book and profile photo, the same picture as the link preview (Kay, 2026-11-30).
    var card = el('img', null, 'photo');
    card.src = found.url + '/functions/v1/share-card?t=' + token;
    card.alt = '';
    card.referrerPolicy = 'no-referrer';
    card.onerror = function () { card.remove(); };
    main.appendChild(card);
    main.appendChild(el('p', recipes.length === 1 ? '1 recipe' : recipes.length + ' recipes', 'facts'));
    main.appendChild(openButton(token));
    main.appendChild(appNote());
    main.appendChild(getApp());
    recipes.forEach(function (r) {
      var card = el('div', null, 'card');
      card.appendChild(el('strong', r.title.trim()));
      var f = facts(r);
      if (f) card.appendChild(el('span', f, 'muted'));
      main.appendChild(card);
    });
  }

  var named = namedFromUrl();
  var token = named ? null : tokenFromUrl();
  if (!token && !named) {
    message('This link isn’t complete', 'Ask your friend to send the link again.');
    return;
  }
  function rpcAt(project, name, body) {
    return fetch(project.url + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { apikey: project.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      referrerPolicy: 'no-referrer',
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  // A dated recipe link (/r/<username>/<YYYY-MM-DD>/<id>) shows the recipe as it was that day. If the
  // server can't answer that, it shows the recipe as it is now.
  function askProject(project) {
    if (!named) return rpcAt(project, 'get_share_link', { p_token: token });
    if (!named.p_date) return rpcAt(project, 'get_share_link_by_name', named);
    var plain = { p_username: named.p_username, p_kind: named.p_kind, p_id: named.p_id };
    return rpcAt(project, 'get_share_link_on', named)
      .then(function (link) { return link || rpcAt(project, 'get_share_link_by_name', plain); })
      .catch(function () { return rpcAt(project, 'get_share_link_by_name', plain); });
  }

  // Production, then Dev. Errors only count when no project has the share.
  function lookup(i, failed) {
    if (i >= PROJECTS.length) return failed ? Promise.reject(new Error('unreachable')) : Promise.resolve(null);
    return askProject(PROJECTS[i]).then(
      function (link) {
        if (link && typeof link === 'object') { found = PROJECTS[i]; return link; }
        return lookup(i + 1, failed);
      },
      function () { return lookup(i + 1, true); }
    );
  }

  lookup(0, false)
    .then(function (link) {
      if (!link || link.kind !== kind) {
        message('Not shared any more', 'This link has been stopped. Ask your friend to send it again.');
        return;
      }
      // The app button always uses the link's code, which every version of the app can open.
      if (named) token = /^[a-f0-9]{32}$/.test(link.token || '') ? link.token : null;
      if (!token) {
        message('Couldn’t load it', 'Check your signal, then reload this page.');
        return;
      }
      if (kind === 'recipe') showRecipe(link, token);
      else showCookbook(link, token);
    })
    .catch(function () {
      message('Couldn’t load it', 'Check your signal, then reload this page.');
    });
})();
