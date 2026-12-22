const configuredApiUrl = import.meta.env.VITE_API_BASE_URL;

let apiBaseUrl = 'https://smark-locker-ui-production.up.railway.app/api';
if (configuredApiUrl && configuredApiUrl.trim() !== '') {
  apiBaseUrl = configuredApiUrl.trim().replace(/\/+$/, '');
} else if (import.meta.env.DEV) {
  apiBaseUrl = 'http://localhost:5000/api';
}

export const ENV = {
  apiBaseUrl: apiBaseUrl,
  stationId: 'SLL-31690',
};
