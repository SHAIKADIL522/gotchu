const DEFAULTS = { theme: "dark", pageSize: 10, days: 0 };
export function readPrefs() {
  try {
    return {
      ...DEFAULTS,
      ...JSON.parse(localStorage.getItem("gotchu:prefs") ?? "{}"),
    };
  } catch {
    return DEFAULTS;
  }
}
export function savePrefs(prefs) {
  try {
    localStorage.setItem("gotchu:prefs", JSON.stringify(prefs));
  } catch {}
  document.documentElement.dataset.theme = prefs.theme;
}
