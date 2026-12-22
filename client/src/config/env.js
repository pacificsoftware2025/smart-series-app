const configuredApiUrl = import.meta.env.VITE_API_BASE_URL;

let apiBaseUrl = 'https://smarklockerui-gtmsna2u.back4.app/api';
if (configuredApiUrl && configuredApiUrl.trim() !== '') {
  apiBaseUrl = configuredApiUrl.trim().replace(/\/+$/, '');
} else if (import.meta.env.DEV) {
  apiBaseUrl = 'http://localhost:5000/api';
}

export const ENV = {
  apiBaseUrl: apiBaseUrl,
  stationId: 'SLL-31690',
};
