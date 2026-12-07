(() => {
  const surface = document.currentScript.dataset.surface;
  if (document.visibilityState === 'visible') {
    recordView();
  } else {
    document.addEventListener('visibilitychange', recordWhenVisible);
  }

  function recordWhenVisible() {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', recordWhenVisible);
    recordView();
  }

  function recordView() {
    fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'pageview', surface }),
      keepalive: true
    }).catch(() => {});
  }
})();
