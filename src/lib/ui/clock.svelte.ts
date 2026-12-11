/** A shared, coarse clock for countdowns (10 Hz is plenty for a progress bar). */
export const clock = $state({ now: Date.now() })
setInterval(() => (clock.now = Date.now()), 100)
