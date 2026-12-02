const panel = document.querySelector('[data-weather-panel]');

if (panel) {
  const forecast = panel.querySelector('[data-weather-content]');
  const city = forecast.innerHTML;
  const usePosition = panel.querySelector('[data-weather-locate]');
  const reset = panel.querySelector('[data-weather-reset]');
  const status = panel.querySelector('[data-weather-status]');
  const done = (message = '') => {
    usePosition.disabled = false;
    status.textContent = message;
  };

  usePosition.addEventListener('click', () => {
    if (!navigator.geolocation) return done('Este navegador não disponibiliza a localização.');
    status.textContent = 'Buscando a previsão para sua localização…';
    usePosition.disabled = true;
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const response = await fetch('/api/news?mode=weather', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ latitude: Number(coords.latitude.toFixed(2)), longitude: Number(coords.longitude.toFixed(2)),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
        });
        if (!response.ok) throw new Error();
        forecast.innerHTML = await response.text();
        reset.hidden = false;
        done('Previsão atualizada para sua localização.');
      } catch {
        done('A previsão para sua localização está indisponível. Tente novamente em instantes.');
      }
    }, (error) => {
      done(error.code === 1 ? 'A localização não foi autorizada. Você pode permitir o acesso nas configurações do navegador.'
        : 'Não foi possível localizar seu dispositivo. Tente novamente.');
    }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 });
  });

  reset.addEventListener('click', () => {
    forecast.innerHTML = city;
    reset.hidden = true;
    status.textContent = 'Previsão de Aparecida de Goiânia restaurada.';
    usePosition.focus();
  });
  usePosition.hidden = false;
}
