// Apply the saved theme before first paint so there is no flash of the wrong theme.
(() => {
  try {
    const raw = localStorage.getItem("siqe-prefs") ?? localStorage.getItem("siqe-ui");
    const theme = JSON.parse(raw || "{}").state?.theme;
    if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  } catch {
    // Storage blocked or corrupt: fall back to the system theme.
  }
})();
