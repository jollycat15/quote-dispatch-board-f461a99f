/* App Studio Custom JS loader. Platform file: the builder rewrites it every turn; never edit it.
   The HighLevel CRM runs it on each company load from the agency app's script tag. It asks this app's /cjs/context what to apply
   for the signed-in user and location, re-checks the answer (app code shares the Worker and could shadow the route), and applies
   only checked CSS variables and the stylesheets the release pack checked: /cjs-styles.json, a static file the pack writes into
   every build, lists each checked /cjs-assets/<name>.css with the sha384 of its bytes. A stylesheet is linked only when that list
   holds its name, with the hash as its integrity, so the browser applies no other bytes.
   Off (remove everything): an explicit off, any 4xx other than 429, an answer over 64 KiB, no signed-in user, no session blob,
   3 network failures in a row, or a busy answer for a different user or location than the last success. Busy (keep and retry
   with backoff): 429 or 5xx from the route or the style list, a style list that could not be fetched, or a network failure, for
   the same user and location as the last success.
   Mode: the attribute html[data-cjs-<appId>] is always "light" (CJ-271); the answer's mode and the CRM's own data-theme are not read. */
(function () {
  'use strict'
  // App hosts: <24 hex>[-v<seq>][-preview].<apps domain>. The bytes are the same in every environment, so the list holds all of
  // them: production marketplacestudio.dev, staging appstudio-stg.com (APPS_DOMAIN in deployments/*/values.server.*.yaml).
  var HOST = /^([a-f0-9]{24})(-v[1-9][0-9]*)?(-preview)?[.](marketplacestudio[.]dev|appstudio-stg[.]com)$/
  var LOCATION = /[/]location[/]([^/?#]+)/
  // A name the style list may hold: /cjs-assets/<name>.css, no subfolder, no query (the pack's cjsStyleList uses the same rule).
  var STYLE_NAME = /^[/]cjs-assets[/][A-Za-z0-9_-][A-Za-z0-9_.-]*[.]css$/
  // Subresource Integrity value: sha384 in base64, 48 bytes, so 64 characters and no padding.
  var SRI = /^sha384-[A-Za-z0-9+/]{64}$/
  var STYLES_FILE = '/cjs-styles.json'
  var VAR_NAME = /^--[A-Za-z0-9_-]{1,64}$/
  var VAR_VALUE = /^[#(),.%A-Za-z0-9 _-]{1,200}$/
  var VAR_VALUE_DENY = /url|image|expression|import/i
  var MAX_STYLES = 10
  var MAX_LISTED = 200
  var MAX_ANSWER_CHARS = 65536
  var MAX_LIST_CHARS = 131072
  var REFRESH_MS = 10 * 60 * 1000
  var TIMEOUT_MS = 10000
  var BACKOFF_FIRST_MS = 2000
  var BACKOFF_MAX_MS = 5 * 60 * 1000
  var MAX_NETWORK_FAILURES = 3
  var CACHE_MAX = 5000
  var registry = (window.__appStudioCjs = window.__appStudioCjs || {})

  // The app behind a script URL: https, an app host of the platform and no port, or null.
  function appOf(src) {
    try {
      var url = new URL(src)
      var m = HOST.exec(url.hostname)
      return m && url.protocol === 'https:' && !url.port ? { appId: m[1], origin: url.origin } : null
    } catch (e) {
      return null
    }
  }

  // The script that is running now. With no currentScript (the CRM can add the tag after load) the tags in the page are scanned,
  // and one is taken only when exactly one distinct app origin is present: a tag inserted as HTML must not choose where the
  // sign-in payload goes. A re-run for an app already installed refreshes it (with this tag's origin) instead.
  function findSelf() {
    var current = document.currentScript
    var found = null
    if (current && current.src) {
      found = appOf(current.src)
    } else {
      var tags = document.querySelectorAll('script[src$="/cjs-loader.js"]')
      var seen = []
      for (var i = 0; i < tags.length; i++) {
        var one = appOf(tags[i].src)
        if (one && seen.indexOf(one.origin) === -1) {
          seen.push(one.origin)
          found = one
        }
      }
      if (seen.length !== 1) return null
    }
    if (!found) return null
    if (registry[found.appId]) {
      registry[found.appId].rerun(found.origin)
      return null
    }
    return found
  }

  var self = findSelf()
  if (!self) return

  var appId = self.appId
  var origin = self.origin
  var root = document.documentElement
  var ATTR = 'data-cjs-' + appId
  var STYLE_ID = 'cjs-style-' + appId
  var CACHE_KEY = 'custom_cjs_' + appId
  var state = { seq: 0, lastOkKey: null, backoffMs: 0, retryTimer: 0, networkFailures: 0, links: [], answer: null, preview: null }

  function locationKey() {
    var m = LOCATION.exec(window.location.pathname)
    return m ? m[1] : ''
  }

  // The CRM user right now (AppUtils exists before any marketplace script runs); '' when signed out or unknown.
  function currentUserId() {
    var utils = window.AppUtils && window.AppUtils.Utilities
    if (!utils || typeof utils.getCurrentUser !== 'function') return Promise.resolve('')
    return Promise.resolve()
      .then(function () {
        return utils.getCurrentUser()
      })
      .then(function (user) {
        return (user && typeof user.id === 'string' && user.id) || ''
      })
      .catch(function () {
        return ''
      })
  }

  // Light only in v1 (CJ-271). The CRM's body[data-theme] (the dark sidebar) is not read.
  function setMode() {
    root.setAttribute(ATTR, 'light')
  }

  function setStyle(text) {
    var el = document.getElementById(STYLE_ID)
    if (!el) {
      el = document.createElement('style')
      el.id = STYLE_ID
      document.head.appendChild(el)
    }
    if (el.textContent !== text) el.textContent = text
  }

  // Live preview (task-2.7a F): the App Studio builder may show its Theme panel's unsaved values in its In HighLevel frame. Only on a
  // draft host, only from the builder's own origins, only from this frame's parent. The values pass varsText; they are never cached.
  var BUILDER = /^https:[/][/](staging[.])?marketplace[.](gohighlevel|leadconnectorhq)[.]com$/
  function draftHost() {
    try {
      return /-preview[.]/.test(new URL(origin).hostname)
    } catch (e) {
      return false
    }
  }
  function showVars() {
    var shown = state.preview || state.answer
    if (!shown) return
    setMode()
    setStyle(varsText(shown.vars))
  }

  // The release's checked stylesheets from /cjs-styles.json ({ v: 1, styles: { name: integrity } }), re-checked here: at most 200
  // names, each a STYLE_NAME with a sha384 value. Any other shape gives an empty list, so nothing is linked.
  function readStyles(body) {
    var out = {}
    var given = body && typeof body === 'object' && body.v === 1 && body.styles && typeof body.styles === 'object' ? body.styles : {}
    Object.keys(given)
      .slice(0, MAX_LISTED)
      .forEach(function (name) {
        var integrity = given[name]
        if (STYLE_NAME.test(name) && name.indexOf('..') === -1 && typeof integrity === 'string' && SRI.test(integrity)) out[name] = integrity
      })
    return out
  }

  // What to link: the names the route listed (its order, at most 10; a ?v= suffix is ignored) that the release's list holds, each
  // with that list's hash. Whatever else the route answered is dropped. The address carries the start of the hash, so new bytes
  // get a new address.
  function styleLinks(names, styles) {
    var out = []
    var seen = {}
    ;(Array.isArray(names) ? names : []).forEach(function (raw) {
      var name = typeof raw === 'string' ? raw.split('?')[0] : ''
      if (out.length >= MAX_STYLES || seen[name] === true || !Object.prototype.hasOwnProperty.call(styles, name)) return
      seen[name] = true
      var integrity = styles[name]
      var tag = integrity.slice(7, 23).replace(/[^A-Za-z0-9]/g, '')
      out.push({ name: name, integrity: integrity, href: new URL(name + '?v=' + tag, origin).href })
    })
    return out
  }

  // Stylesheets go in as <link> tags with crossorigin and the list's hash as integrity: the browser applies one only when its bytes
  // match (the CORS header on /cjs-assets/* comes from the platform's asset headers). Unchanged ones are kept so the page does not
  // flash.
  function setLinks(list) {
    state.links = list
    var want = list.map(function (s) {
      return s.href + ' ' + s.integrity
    })
    var have = document.querySelectorAll('link[data-cjs-app="' + appId + '"]')
    var kept = {}
    for (var i = 0; i < have.length; i++) {
      var sig = have[i].href + ' ' + have[i].getAttribute('integrity')
      if (want.indexOf(sig) === -1) have[i].remove()
      else kept[sig] = true
    }
    list.forEach(function (s, j) {
      if (kept[want[j]] === true) return
      var link = document.createElement('link')
      link.rel = 'stylesheet'
      link.setAttribute('crossorigin', 'anonymous')
      link.setAttribute('integrity', s.integrity)
      link.href = s.href
      link.setAttribute('data-cjs-app', appId)
      document.head.appendChild(link)
    })
  }

  // Round brackets must balance (a counter that never goes negative and ends at zero): rgb(0 0 0 would swallow the rest of the style.
  function balanced(value) {
    var depth = 0
    for (var i = 0; i < value.length; i++) {
      var ch = value.charAt(i)
      if (ch === '(') depth++
      else if (ch === ')' && --depth < 0) return false
    }
    return depth === 0
  }

  function varsText(vars) {
    var out = ''
    ;['light'].forEach(function (mode) {
      var set = vars && typeof vars === 'object' && vars[mode] && typeof vars[mode] === 'object' ? vars[mode] : {}
      var body = Object.keys(set)
        .filter(function (name) {
          var value = set[name]
          return VAR_NAME.test(name) && typeof value === 'string' && VAR_VALUE.test(value) && !VAR_VALUE_DENY.test(value) && balanced(value)
        })
        .map(function (name) {
          return name + ':' + set[name] + ' !important'
        })
        .join(';')
      if (body) out += 'html[' + ATTR + '="' + mode + '"]{' + body + '}'
    })
    return out
  }

  function clearAll() {
    root.removeAttribute(ATTR)
    var el = document.getElementById(STYLE_ID)
    if (el) el.remove()
    setLinks([])
    state.lastOkKey = null
    state.answer = null
    try {
      localStorage.removeItem(CACHE_KEY)
    } catch (e) {}
    // An off answer must not end a preview the builder is showing.
    if (state.preview) showVars()
  }

  function apply(answer, styles, key) {
    var list = styleLinks(answer.styles, styles)
    state.answer = { vars: answer.vars }
    showVars()
    setLinks(list)
    state.lastOkKey = key
    try {
      // The first-paint cache keeps only the names and hashes in use, in order (JSON keeps the order of these string keys).
      var used = {}
      list.forEach(function (s) {
        used[s.name] = s.integrity
      })
      var cached = JSON.stringify({ key: key, vars: answer.vars, styles: used })
      if (cached.length <= CACHE_MAX) localStorage.setItem(CACHE_KEY, cached)
      else localStorage.removeItem(CACHE_KEY)
    } catch (e) {}
  }

  function sessionBlob() {
    if (typeof window.exposeSessionDetails !== 'function') return Promise.resolve(undefined)
    return Promise.resolve()
      .then(function () {
        return window.exposeSessionDetails(appId)
      })
      .catch(function () {
        return undefined
      })
  }

  function retryLater(retryAfterSeconds) {
    state.backoffMs = Math.min(state.backoffMs ? state.backoffMs * 2 : BACKOFF_FIRST_MS, BACKOFF_MAX_MS)
    clearTimeout(state.retryTimer)
    state.retryTimer = setTimeout(refresh, Math.max(state.backoffMs, (retryAfterSeconds || 0) * 1000))
  }

  // One round: the route's answer and the release's style list, fetched together under one 10 s timeout. Neither follows a
  // redirect (a redirect fails the request), so neither can be sent to another address. seq is this round number.
  function ask(encryptedData, seq) {
    var ctl = typeof AbortController === 'function' ? new AbortController() : null
    var timer = ctl
      ? setTimeout(function () {
          ctl.abort()
        }, TIMEOUT_MS)
      : 0
    var signal = ctl ? ctl.signal : undefined
    // text/plain keeps this a simple request (no preflight); the route reads the body as JSON either way.
    var context = fetch(origin + '/cjs/context', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ encryptedData: encryptedData }),
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      signal: signal
    }).then(
      function (res) {
        if (res.status === 429 || res.status >= 500) {
          return { outcome: 'busy', retryAfter: Number(res.headers.get('Retry-After')) || 0 }
        }
        if (!res.ok) return { outcome: 'off' }
        return res.text().then(
          function (text) {
            // The route is app code: an answer over 64 KiB is off; one that is not JSON is busy.
            if (text.length > MAX_ANSWER_CHARS) return { outcome: 'off' }
            try {
              return { outcome: 'answer', answer: JSON.parse(text) }
            } catch (e) {
              return { outcome: 'busy', retryAfter: 0 }
            }
          },
          function () {
            return { outcome: 'busy', retryAfter: 0 }
          }
        )
      },
      // A dispatcher error page or a missing route has no CORS headers, so it surfaces here like a network failure.
      function () {
        return { outcome: 'network' }
      }
    )
    // The style list is a static file of this build, answered before app code runs. Missing, not the list's shape (the app's
    // index page) or over 128 KiB (the pack's 200 names and hashes stay far below): no stylesheets. 429, 5xx, a failed fetch or a
    // failed read: null, which makes an answer that turns styles on busy.
    var styles = fetch(origin + STYLES_FILE, { credentials: 'omit', cache: 'no-cache', redirect: 'error', signal: signal }).then(
      function (res) {
        if (res.status === 429 || res.status >= 500) return null
        if (!res.ok) return {}
        return res.text().then(
          function (text) {
            if (text.length > MAX_LIST_CHARS) return {}
            try {
              return readStyles(JSON.parse(text))
            } catch (e) {
              return {}
            }
          },
          function () {
            return null
          }
        )
      },
      function () {
        return null
      }
    )
    // A real list (an object, also an empty one) that arrives in the current round drops every linked stylesheet the list no longer
    // holds or holds with another hash (first-paint links from the cache, links of an earlier round), without waiting for the answer.
    styles = styles.then(function (list) {
      if (list !== null && seq === state.seq) {
        setLinks(
          state.links.filter(function (s) {
            return Object.prototype.hasOwnProperty.call(list, s.name) && list[s.name] === s.integrity
          })
        )
      }
      return list
    })
    return Promise.all([context, styles]).then(function (both) {
      clearTimeout(timer)
      var out = both[0]
      if (out.outcome === 'answer' && out.answer && out.answer.enabled === true) {
        if (both[1] === null) return { outcome: 'busy', retryAfter: 0 }
        out.styles = both[1]
      }
      return out
    })
  }

  function refresh() {
    var seq = ++state.seq
    clearTimeout(state.retryTimer)
    var location = locationKey()
    return currentUserId()
      .then(function (userId) {
        var key = userId + '|' + location
        if (!userId) return { key: key, outcome: 'off' }
        return sessionBlob().then(function (encryptedData) {
          if (typeof encryptedData !== 'string' || !encryptedData) return { key: key, outcome: 'off' }
          return ask(encryptedData, seq).then(function (out) {
            out.key = key
            return out
          })
        })
      })
      .then(function (out) {
        if (seq !== state.seq) return
        if (out.outcome === 'answer') {
          state.backoffMs = 0
          state.networkFailures = 0
          if (out.answer && out.answer.enabled === true) apply(out.answer, out.styles, out.key)
          else clearAll()
          return
        }
        if (out.outcome === 'off') {
          state.networkFailures = 0
          clearAll()
          return
        }
        state.networkFailures = out.outcome === 'network' ? state.networkFailures + 1 : 0
        // Busy keeps what is applied only for the user and location it was applied for.
        if (state.lastOkKey !== out.key || state.networkFailures >= MAX_NETWORK_FAILURES) clearAll()
        retryLater(out.retryAfter)
      })
  }

  function rerun(newOrigin) {
    // The CRM re-runs marketplace scripts after a logout/login or a company change in the same page.
    if (newOrigin && newOrigin !== origin) {
      clearAll()
      origin = newOrigin
    }
    refresh()
  }

  // The CRM runs marketplace scripts on company load only: a sub-account switch is noticed here and asks for a fresh answer.
  // Fast path: the CRM's routeChangeEvent (router.afterEach; its detail is never read). Fallback: a 1 s pathname check, in
  // case the CRM ever drops the event.
  var lastLocation = locationKey()
  var lastRoutePath = window.location.pathname
  function onRoute() {
    lastRoutePath = window.location.pathname
    var now = locationKey()
    if (now === lastLocation) return
    lastLocation = now
    refresh()
  }
  window.addEventListener('routeChangeEvent', onRoute)
  setInterval(function () {
    if (window.location.pathname !== lastRoutePath) onRoute()
  }, 1000)
  // ponytail: a 10-minute re-ask is the only way a long-open tab learns the agency switched Custom JS off; push needs a CRM event.
  setInterval(refresh, REFRESH_MS)

  // A page of this app that saved a new on/off asks for a fresh answer now. Only a frame on one of this app's own
  // hosts is heard (appOf: https, a platform app host, the same app id); the message carries no data. At most one ask per 5 s, and a
  // message inside that window is answered once when it ends, so the last change is never lost.
  var lastAsked = 0
  var askTimer = 0
  function askNow() {
    askTimer = 0
    lastAsked = Date.now()
    refresh()
  }
  window.addEventListener('message', function (event) {
    var data = event.data
    if (!data || typeof data !== 'object') return
    if (data.type === 'appstudio:cjs-preview') {
      if (window.parent === window || event.source !== window.parent || !BUILDER.test(event.origin) || !draftHost()) return
      if (data.appId !== appId) return
      var had = state.preview
      state.preview = data.vars && typeof data.vars === 'object' ? { vars: data.vars } : null
      if (state.preview || state.answer) showVars()
      else if (had) {
        // Stopping a preview with no answer yet removes only what the preview drew; the first-paint cache is not touched.
        root.removeAttribute(ATTR)
        var el = document.getElementById(STYLE_ID)
        if (el) el.remove()
      }
      return
    }
    if (data.type !== 'appstudio:cjs-refresh') return
    var from = appOf(event.origin)
    if (!from || from.appId !== appId || askTimer) return
    var wait = lastAsked + 5000 - Date.now()
    if (wait > 0) askTimer = setTimeout(askNow, wait)
    else askNow()
  })

  registry[appId] = { rerun: rerun }

  // Tells an embedding App Studio builder the loader is up, so it can send the Theme panel's values again after a reload. No data.
  if (window.parent !== window && draftHost()) window.parent.postMessage({ type: 'appstudio:cjs-ready', appId: appId }, '*')

  // First paint: the last applied vars and stylesheets for this same user and location until /cjs/context answers. custom_ keys
  // are wiped by the CRM at logout.
  currentUserId().then(function (userId) {
    if (!userId || state.lastOkKey !== null || state.preview) return
    try {
      var cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
      // Read back through the same checks as a live answer (varsText; readStyles and styleLinks), never applied as stored text. Each
      // stylesheet keeps its stored hash, so the browser still refuses bytes that changed since.
      if (
        cached &&
        cached.key === userId + '|' + locationKey() &&
        cached.vars &&
        typeof cached.vars === 'object' &&
        cached.styles &&
        typeof cached.styles === 'object'
      ) {
        var styles = readStyles({ v: 1, styles: cached.styles })
        setMode()
        setStyle(varsText(cached.vars))
        setLinks(styleLinks(Object.keys(styles), styles))
      }
    } catch (e) {}
  })
  refresh()
})()
