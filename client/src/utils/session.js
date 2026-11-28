// The planner keeps its brief and last plan for the browser session, so a
// reload or a trip to the sign-in page does not lose them.
const SESSION_KEY = 'floor-planner-session'

export function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || {}
  } catch {
    return {}
  }
}

export function writeSession(value) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(value))
  } catch {
    // storage full or disabled - not worth bothering the user about
  }
}
