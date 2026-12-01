const RELOADED_KEY = 'app_studio_reloaded_for'
let shellRelease = null

function reloadOnce(id) {
  try {
    if (sessionStorage.getItem(RELOADED_KEY) !== id) {
      sessionStorage.setItem(RELOADED_KEY, id)
      try {
        window.__appStudioSaveState?.()
      } catch (err) {
        console.warn('saving state before the release reload failed', err)
      }
      location.reload()
    }
  } catch (err) {
    console.warn('release reload skipped', err)
  }
}

const nativeFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
  const res = await nativeFetch(input, init)
  const url = typeof input === 'string' ? input : input.url || String(input)
  const id = url.includes('/api/') ? res.headers.get('x-app-release') : null
  if (id && shellRelease === null) {
    shellRelease = id
  } else if (id && id !== shellRelease) {
    reloadOnce(id)
  }
  return res
}
