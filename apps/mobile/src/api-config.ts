export type ApiConfiguration =
  | { apiUrl: string; apiOrigin: string; error: null }
  | { apiUrl: ''; apiOrigin: null; error: string };

export const defaultMobileApiUrl = 'https://pristino-production.up.railway.app';

export function resolveApiConfiguration(
  configuredUrl: string | undefined,
  allowDevelopmentHttp: boolean,
): ApiConfiguration {
  const value = configuredUrl?.trim();
  if (!value) {
    return {
      apiUrl: '',
      apiOrigin: null,
      error: 'Configuración requerida: define EXPO_PUBLIC_API_URL antes de iniciar sesión.',
    };
  }

  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error('La URL del API debe usar HTTPS.');
    }
    if (url.username || url.password || url.search || url.hash) {
      throw new Error('La URL del API no puede incluir credenciales, parámetros ni fragmentos.');
    }

    const isLocalhost =
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '[::1]' ||
      url.hostname === '::1';
    if (url.protocol !== 'https:' && !isLocalhost && !allowDevelopmentHttp) {
      throw new Error('La URL del API debe usar HTTPS fuera de localhost o desarrollo.');
    }

    const apiUrl = value.replace(/\/+$/, '');
    return { apiUrl, apiOrigin: url.origin, error: null };
  } catch (error) {
    return {
      apiUrl: '',
      apiOrigin: null,
      error: error instanceof Error ? error.message : 'La URL configurada para el API no es válida.',
    };
  }
}

export function hasExactApiOrigin(apiUrl: string, expectedOrigin: string) {
  try {
    return new URL(apiUrl).origin === expectedOrigin;
  } catch {
    return false;
  }
}
