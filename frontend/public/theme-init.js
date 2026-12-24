try {
  if (window.localStorage.getItem('shiyuan-theme') === 'night') {
    document.documentElement.dataset.theme = 'night';
  }
} catch (error) {
  // Storage may be unavailable in private browsing or restricted WebViews.
}

// The previous deployment registered a service worker. Remove it so stale
// shells cannot keep serving old assets after a deployment.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
    .catch(() => undefined);
}
