const panel = document.querySelector('[data-weather-panel]');

async function lookupCity({ latitude, longitude }) {
  const params = new URLSearchParams({ latitude, longitude, localityLanguage: 'pt' });
  const response = await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?' + params, {
    credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) return '';
  const { city, locality, countryCode, principalSubdivisionCode } = await response.json();
  const name = [city, locality].find((value) => typeof value === 'string' && value.trim());
  if (!name) return '';
  const state = countryCode === 'BR' && /^BR-[A-Z]{2}$/.test(principalSubdivisionCode)
    ? ' · ' + principalSubdivisionCode.slice(3) : '';
  return name.trim().slice(0, 120) + state;
}

if (panel) {
  const forecast = panel.querySelector('[data-weather-content]');
  const original = forecast.innerHTML;
  const defaultCity = forecast.querySelector('[data-weather-city]').textContent;
  const usePosition = panel.querySelector('[data-weather-locate]');
  const reset = panel.querySelector('[data-weather-reset]');
  const status = panel.querySelector('[data-weather-status]');
  const done = (message) => {
    usePosition.disabled = false;
    reset.disabled = false;
    status.textContent = message;
  };
  const showDefault = () => {
    forecast.innerHTML = original;
    reset.hidden = true;
  };

  usePosition.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showDefault();
      return done('Localização indisponível. Mostrando a previsão de ' + defaultCity + '.');
    }
    status.textContent = 'Buscando a previsão para sua localização…';
    usePosition.disabled = true;
    reset.disabled = true;
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const [city, response] = await Promise.all([
          lookupCity(coords).catch(() => ''),
          fetch('/api/news?mode=weather', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
            body: JSON.stringify({ latitude: Number(coords.latitude.toFixed(2)), longitude: Number(coords.longitude.toFixed(2)),
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
          })
        ]);
        if (!response.ok) throw new Error();
        forecast.innerHTML = await response.text();
        if (city) forecast.querySelector('[data-weather-city]').textContent = city;
        reset.hidden = false;
        done(city ? 'Previsão atualizada.' : 'Previsão da sua região. O nome da cidade não pôde ser identificado.');
      } catch {
        showDefault();
        done('A previsão para sua localização está indisponível. Mostrando a previsão de ' + defaultCity + '.');
      }
    }, (error) => {
      showDefault();
      done((error.code === 1 ? 'A localização não foi autorizada. ' : 'Não foi possível localizar seu dispositivo. ') +
        'Mostrando a previsão de ' + defaultCity + '.');
    }, { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 });
  });

  reset.addEventListener('click', () => {
    showDefault();
    status.textContent = 'Previsão de ' + defaultCity + ' restaurada.';
    usePosition.focus();
  });
  usePosition.hidden = false;
  panel.querySelector('#weather-location-info').hidden = false;
}
