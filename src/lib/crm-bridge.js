// Reselling plans: asks the CRM around this page for what the agency resells to this sub-account (AI Employee plans and
// the add-ons the CRM sells, such as Prospecting, Workflow Pro or SEO) and opens the CRM's own checkout. The CRM decides
// which add-ons exist: never hard-code product codes, names or a list of add-ons in the page.
// Use it only inside the SIDE_NAV '/' page (any tab or route there), never on an APP_SETTINGS page: that is the only page
// the CRM answers. If the CRM answers not_offered for AI Employee, the agency's AI plans are not switched on for app pages
// yet: the CRM's support turns that on for each agency. An add-on shows only when the agency resells it to this
// sub-account. The CRM takes the location, company and price from its own session, so this file sends at most product
// codes and a plan id (planCode for AI Employee). No scopes, routes or ghl.call.
// Show plans exactly as returned: never type in, store or let anyone pick prices or plans, and build no settings for them.
// Errors are not /api failures: show err.message as is (it is written for the user), not toUserError.
// Under a test identity (the builder preview, "Open as me") there is no CRM around the page: sample plans answer and
// checkout resolves 'preview'.
// Default layout, like the CRM's own plan cards (follow it unless the user asks for another look): one separate white
// card per plan, side by side (about 256px wide, gap-4, wrapping on narrow screens), each with a 2px gray-200 border,
// rounded-lg and no shadow. In each card, top to bottom: the plan name (small, gray-500), the price large and medium
// weight in gray-900 as "$99 / month" (no decimals for whole amounts), the plan's description (small, gray-600), the
// action, then its featureGroups: each group's title (small, semibold) and one row per item with a primary check-circle
// icon, the item's name and its value (and detail, smaller, under the name). If a plan has features but no
// featureGroups, list the features the same way. Put "All prices in <currency>" as a small gray line under the page
// subtitle, not in a column of its own. The action is a full-width primary Subscribe button only when canSubscribe is
// true. When it is false there is no button: if subscription is set, a "Current plan" note above the cards says this
// sub-account already has an AI Employee plan; otherwise each card says "Ask your admin to subscribe".
// For several products (getResellingProducts): AI Employee gets no plan cards, because the CRM's own AI plan checkout
// shows its plans. It gets one primary button ("Opt in to your AI Employee") that calls openProductCheckout with its first
// plan's planId, shown only when canSubscribe is true and it has a plan; otherwise the "Current plan" note (when
// subscription is set) or "Ask your admin to subscribe". If AI Employee is an error entry, show its error.message in
// place of the button; if it is missing from the list, say no AI Employee plan is offered here. The add-ons sit in a
// grid of equal-height cards (4 across on wide screens, fewer on narrow ones), each a flex column: an icon and the
// product's name (name, not details.title), the price ("$49 / month", or "From" and the lowest plan's price when it has
// several plans), then details.subTitle (when present) taking the free space, and at the bottom a small Buy button and
// details.commitment as a small gray line (its height kept when it is missing, so every card lines up). No feature
// lists or plan rows on the card. An error entry shows its error.message in place of the price and Buy. Buy on a
// product with one plan opens the checkout at once; with several, a modal titled with the product's name lists each
// plan as a radio option with its name and price (just the price when it has no name; the first one selected), then
// featureTitle and featureList when present, then Cancel and Continue, which opens the checkout for the chosen planId.
// A bought product (subscription set) shows a "Subscribed" tag in place of Buy, and "Your plan: $25 / month" in place
// of the price (the plan whose planId matches subscription.planId, or the only plan; leave the price out when none
// matches); otherwise, when canSubscribe is false, the card says "Ask your admin to subscribe". After a checkout
// resolves 'subscribed', show that product as "Setting up" with no button (a second Buy would open a second payment
// while the CRM is still confirming the first) and load the products again after about 5, 15 and 30 seconds, then
// stop; keep "Setting up" until its subscription appears, and clear the timers when the page unmounts.
const TEST_IDENTITY_KEY = 'app_studio_test_identity'
const PRODUCT_CODE = 'AI_EMPLOYEE'
const SAMPLE_ADDONS = ['sample-addon', 'sample-addon-plans']
// ponytail: a CRM from before the default list answers a call with no codes not_offered, so the bridge asks again
// for the add-ons that CRM knew. Remove once the CRM's default list (spm-ts, after #14438) is live everywhere.
const LEGACY_CODES = ['AI_EMPLOYEE', 'Prospecting', 'starter_plus_workflow_premium_actions_triggers', 'seo_search_atlas', 'CP_BRANDED_APP_49']
const PLANS_TIMEOUT_MS = 15000
let seq = 0
let checkoutInFlight = null
let checkoutKey = null

function underTestIdentity() {
  try {
    return window.__appStudioPreview === 1 || location.hash.startsWith('#ti=') || !!sessionStorage.getItem(TEST_IDENTITY_KEY)
  } catch (err) {
    return false
  }
}

function samplePlan(planCode, name, amount, value) {
  const items = [
    { name: 'Sample feature', value },
    { name: 'Another sample feature', detail: 'Sample detail', value: 'Included' }
  ]
  return {
    planCode, name, amount, currency: 'USD', interval: 'month',
    description: 'Sample description: the real plans and their details come from the CRM.',
    features: items.map((item) => item.name + ': ' + item.value),
    featureGroups: [{ title: 'Sample group', items }]
  }
}

function samplePlans() {
  return {
    plans: [samplePlan('sample-growth', 'Sample plan', 75, '100 a month'), samplePlan('sample-unlimited', 'Sample plan (unlimited)', 99, 'Unlimited')],
    subscription: null,
    viewer: 'sub_account_admin',
    canSubscribe: true
  }
}

function sampleAddon(productCode, i) {
  const name = 'Sample add-on ' + (i + 1)
  const plan = (planId, planName, amount) => ({ planId, name: planName, amount, currency: 'USD', interval: 'month' })
  return {
    productCode, name,
    plans: i % 2
      ? [plan('sample-starter', 'Sample plan', 10), plan('sample-plus', 'Sample plan (plus)', 25)]
      : [plan(null, null, 49)],
    details: {
      title: name,
      subTitle: 'Sample description: the real text comes from the CRM.',
      featureTitle: 'Sample features',
      featureList: ['Sample feature', 'Another sample feature'],
      commitment: 'Sample commitment line.'
    },
    subscription: null,
    viewer: 'sub_account_admin',
    canSubscribe: true
  }
}

const isString = (value) => typeof value === 'string'
const optionalString = (value) => value === undefined || value === null || isString(value)
const optionalStrings = (value) => value === undefined || (Array.isArray(value) && value.every(isString))
const optionalGroups = (value) => value === undefined || (Array.isArray(value) && value.every((group) =>
  !!group && isString(group.title) && Array.isArray(group.items) && group.items.every((item) =>
    !!item && isString(item.name) && isString(item.value) && (item.detail === undefined || isString(item.detail)))))

function validPlans(payload) {
  return !!payload && Array.isArray(payload.plans) && payload.plans.every((plan) =>
    !!plan && isString(plan.planCode) && isString(plan.name) && typeof plan.amount === 'number' && isString(plan.currency) &&
      isString(plan.interval) && (plan.description === undefined || isString(plan.description)) &&
      optionalStrings(plan.features) && optionalGroups(plan.featureGroups))
}

function validAddon(payload) {
  const details = payload && payload.details
  return !!payload && isString(payload.productCode) && isString(payload.name) && Array.isArray(payload.plans) &&
    payload.plans.every((plan) => !!plan && optionalString(plan.planId) && optionalString(plan.name) &&
      typeof plan.amount === 'number' && isString(plan.currency) && isString(plan.interval)) &&
    !!details && isString(details.title) && optionalStrings(details.featureList) &&
    ['subTitle', 'featureTitle', 'featureSubtitle', 'commitment'].every((key) => optionalString(details[key])) &&
    typeof payload.canSubscribe === 'boolean'
}

function aiPlans(payload) {
  const subscription = payload.subscription || null
  return {
    plans: payload.plans,
    subscription,
    viewer: isString(payload.viewer) ? payload.viewer : 'unknown',
    canSubscribe: typeof payload.canSubscribe === 'boolean' ? payload.canSubscribe : !subscription
  }
}

function productName(entry) {
  const name = entry.name || (entry.payload && entry.payload.name)
  return isString(name) ? name : entry.productCode === PRODUCT_CODE ? 'AI Employee' : entry.productCode
}

function aiProduct(payload) {
  const ai = aiPlans(payload)
  return Object.assign(ai, {
    productCode: PRODUCT_CODE,
    name: 'AI Employee',
    plans: ai.plans.map((plan) => Object.assign({}, plan, { planId: plan.planCode })),
    details: { title: 'AI Employee' }
  })
}

function addonProduct(payload) {
  return {
    productCode: payload.productCode,
    name: payload.name,
    plans: payload.plans.map((plan) => ({
      planId: plan.planId || null, name: plan.name || null, amount: plan.amount,
      currency: plan.currency.toUpperCase(), interval: plan.interval
    })),
    details: payload.details,
    subscription: payload.subscription || null,
    viewer: isString(payload.viewer) ? payload.viewer : 'unknown',
    canSubscribe: payload.canSubscribe
  }
}

function crmError(code, message) {
  return Object.assign(new Error(message || 'Something went wrong. Try again.'), { code })
}

function crmRequest(message, reply, fields, timeoutMs) {
  if (window.parent === window) {
    return Promise.reject(crmError('not_in_ghl', 'Open this app inside your CRM'))
  }
  seq += 1
  const requestId = 'crm-' + Date.now() + '-' + seq
  return new Promise((resolve, reject) => {
    let timer = null
    function done() {
      window.removeEventListener('message', onMessage)
      if (timer) clearTimeout(timer)
    }
    function onMessage(event) {
      const data = event.data
      if (event.source !== window.parent || !data || data.message !== reply || data.requestId !== requestId) {
        return
      }
      done()
      if (data.error) {
        reject(crmError(data.error.code || 'failed', data.error.message))
      } else {
        resolve(data.payload)
      }
    }
    window.addEventListener('message', onMessage)
    window.parent.postMessage({ message, requestId, ...fields }, '*')
    if (timeoutMs) {
      timer = setTimeout(() => {
        done()
        reject(crmError('failed', 'The CRM did not answer'))
      }, timeoutMs)
    }
  })
}

// One checkout at a time across every product: the same product and plan again shares the open one.
function startCheckout(key, send) {
  if (checkoutInFlight) {
    return checkoutKey === key
      ? checkoutInFlight
      : Promise.reject(crmError('checkout_open', 'A checkout is already open.'))
  }
  checkoutKey = key
  checkoutInFlight = send().finally(() => {
    checkoutInFlight = null
    checkoutKey = null
  })
  return checkoutInFlight
}

/**
 * AI Employee only. This sub-account's plans: { plans: [{ planCode, name, amount, currency, interval, description?,
 * features?, featureGroups? }], subscription, viewer, canSubscribe }. featureGroups is
 * [{ title, items: [{ name, detail?, value }] }] and features is the same as plain strings. amount is in the currency's
 * main unit (99 means 99 dollars); format it with Intl.NumberFormat and currency, per interval (month). Show a loading
 * state while it runs. An empty plans list means none are offered here: say so plainly. viewer is 'agency',
 * 'sub_account_admin', 'sub_account_user' or 'unknown'. Show Subscribe only when canSubscribe is true. subscription is
 * null or { productCode, status } and does not say which plan, so "Current plan" is one note for the sub-account, never
 * a label on one card.
 * Rejects with err.code failed (offer a retry), not_offered or not_in_ghl (say err.message, no retry).
 */
export function getResellingPlans() {
  if (underTestIdentity()) {
    return Promise.resolve(samplePlans())
  }
  return crmRequest('GET_RESELLING_PLANS', 'GET_RESELLING_PLANS_RESPONSE', { productCode: PRODUCT_CODE }, PLANS_TIMEOUT_MS)
    .then((payload) => {
      if (!validPlans(payload)) {
        throw crmError('failed', 'Could not load the plans')
      }
      return aiPlans(payload)
    })
}

/**
 * AI Employee only. Opens the CRM's own checkout and resolves when the user closes it, with no time limit:
 * { status: 'subscribed' | 'cancelled' | 'preview' }. Show Subscribe only after getResellingPlans() succeeded, and keep it
 * busy until this settles. After subscribed or cancelled, call getResellingPlans() again (a payment can report cancelled).
 * For preview, say checkout opens when the app runs inside the CRM. On an error, show err.message and re-enable Subscribe.
 * One checkout at a time: a second call for the same plan returns the same promise, and for another plan rejects
 * checkout_open.
 */
export function openResellingCheckout(planCode) {
  if (underTestIdentity()) {
    return Promise.resolve({ status: 'preview' })
  }
  return startCheckout(PRODUCT_CODE + ':' + planCode, () =>
    crmRequest('OPEN_RESELLING_CHECKOUT', 'RESELLING_CHECKOUT_RESULT', { productCode: PRODUCT_CODE, planCode }))
}

/**
 * Every product the agency resells to this sub-account, in one request. Call it with no argument: the CRM then
 * answers for AI Employee and every add-on it sells, so a new add-on shows up without changing the page. Pass product
 * codes (for example ['AI_EMPLOYEE']) only to show fewer. Resolves to a list, one entry
 * per product that is offered or active (add-ons the agency does not resell here are left out; AI Employee comes back
 * as an error entry with code not_offered when the CRM's support has not switched it on for this agency):
 * { productCode, name, plans: [{ planId, name, amount, currency, interval }], details: { title, subTitle?, featureTitle?,
 * featureSubtitle?, featureList?, commitment? }, subscription, viewer, canSubscribe }, or { productCode, name, error: {
 * code, message } } when that one product failed (show error.message in its card). planId can be null (a single-price
 * add-on) and a plan's name can be null (label that plan by its price). AI Employee plans keep their other fields
 * (planCode, description, features, featureGroups). amount is in the currency's main unit, formatted as in
 * getResellingPlans(). Show Subscribe only when canSubscribe is true; subscription not null means the product is active.
 * The whole call rejects with err.code failed (offer a retry), or not_in_ghl or not_offered (say err.message, no retry;
 * not_offered means this CRM does not sell add-ons on app pages yet).
 */
export function getResellingProducts(productCodes) {
  const asked = (Array.isArray(productCodes) ? productCodes : [productCodes]).filter(isString)
  const codes = asked.filter((code, i) => asked.indexOf(code) === i)
  if (underTestIdentity()) {
    let addons = 0
    return Promise.resolve((codes.length ? codes : [PRODUCT_CODE].concat(SAMPLE_ADDONS)).map((code) =>
      code === PRODUCT_CODE ? aiProduct(samplePlans()) : sampleAddon(code, addons++)))
  }
  const ask = (fields) => crmRequest('GET_RESELLING_PLANS', 'GET_RESELLING_PLANS_RESPONSE', fields, PLANS_TIMEOUT_MS)
  // No codes: the CRM fills in AI Employee and every add-on it sells.
  const answer = codes.length
    ? ask({ productCodes: codes })
    : ask({}).catch((err) => {
        if (err.code !== 'not_offered') throw err
        return ask({ productCodes: LEGACY_CODES })
      })
  return answer
    .then((payload) => {
      if (!payload || !Array.isArray(payload.products)) {
        throw crmError('failed', 'Could not load the plans')
      }
      return payload.products.flatMap((entry) => {
        if (!entry || !isString(entry.productCode)) return []
        const productCode = entry.productCode
        if (entry.error) {
          const code = entry.error.code || 'failed'
          // A switched-off AI Employee keeps its error: its message says the CRM's support has to turn it on.
          return code === 'not_offered' && productCode !== PRODUCT_CODE
            ? []
            : [
                {
                  productCode,
                  name: productName(entry),
                  error: { code, message: crmError(code, entry.error.message).message }
                }
              ]
        }
        const isAi = productCode === PRODUCT_CODE
        if (!(isAi ? validPlans(entry.payload) : validAddon(entry.payload))) {
          const error = { code: 'failed', message: 'Could not load this product' }
          return [{ productCode, name: productName(entry), error }]
        }
        const product = isAi ? aiProduct(entry.payload) : addonProduct(entry.payload)
        return product.plans.length || product.subscription ? [product] : []
      })
    })
}

/**
 * Opens the CRM's own checkout for one product and resolves when the user closes it, with no time limit:
 * { status: 'subscribed' | 'cancelled' | 'preview' }. planId is the plan's planId from getResellingProducts(); leave it
 * out for a single-price add-on (planId null). Keep that Subscribe busy until this settles; after subscribed or
 * cancelled, call getResellingProducts() again. For preview, say checkout opens when the app runs inside the CRM. On an
 * error (not_allowed, not_offered, unknown_plan, already_subscribed, checkout_open, failed), show err.message and
 * re-enable Subscribe. One checkout at a time, shared with openResellingCheckout().
 */
export function openProductCheckout(productCode, planId) {
  if (productCode === PRODUCT_CODE) {
    return openResellingCheckout(planId)
  }
  if (underTestIdentity()) {
    return Promise.resolve({ status: 'preview' })
  }
  return startCheckout(productCode + ':' + (planId || ''), () =>
    crmRequest('OPEN_RESELLING_CHECKOUT', 'RESELLING_CHECKOUT_RESULT', planId ? { productCode, planId } : { productCode }))
}
