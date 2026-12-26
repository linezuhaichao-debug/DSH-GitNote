/**
 * Detect that this browser module outlived its Host plugin.
 *
 * Normally DSH tears down the client plugin when it is uninstalled or
 * disabled. If that notification is missed (for example an uninstall while
 * another panel is open), the old sidebar registration would otherwise stay
 * alive and point at a removed HTTP route. A small, read-only presence probe
 * lets the orphaned module withdraw its own registrations after repeated
 * definitive 404 responses. Network failures and other statuses are never
 * treated as absence, and a successful probe resets the count so short
 * plugin reloads keep the UI.
 */
export function watchHostPresence({
  probe,
  onAbsent,
  intervalMs = 4000,
  missThreshold = 2,
}) {
  let stopped = false
  let misses = 0
  let inFlight = false
  let timer = null

  const clearTimer = () => {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  async function check() {
    if (stopped || inFlight) return false
    inFlight = true
    let status
    try {
      status = await probe()
    } catch {
      status = undefined
    } finally {
      inFlight = false
    }
    if (stopped) return true
    if (status === 404) {
      misses += 1
      if (misses >= missThreshold) {
        stopped = true
        clearTimer()
        try {
          await onAbsent()
        } catch {
          // Cleaning up registrations is best-effort.
        }
        return true
      }
      return false
    }
    // Any response other than 404 is not proof of uninstallation. Reset the
    // streak, including after network errors and temporary gateway failures.
    misses = 0
    return false
  }

  if (intervalMs > 0) {
    timer = setInterval(() => { void check() }, intervalMs)
    // Node test runners should not stay alive only because this timer exists.
    // Browsers return a numeric id here, which has no unref method.
    if (timer && typeof timer.unref === 'function') timer.unref()
  }

  return {
    check,
    stop() {
      if (stopped) return
      stopped = true
      clearTimer()
    },
  }
}
