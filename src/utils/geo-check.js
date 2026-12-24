import debugDefault from 'debug';

import { describeProxyError } from './proxy-error.js';

export const GEO_CHECK_URL = 'https://geo.myip.link';
export const GEO_CHECK_FALLBACK_URL = 'https://ip.floppydata.org';

const DEFAULT_ACCURACY_METERS = 100;

const debug = debugDefault('gologin');

const getCountryLanguage = (country) => (country ? new Intl.Locale('und', { region: country }).maximize().language : '');

const parsePrimaryGeo = (text) => {
  const geo = JSON.parse(text);
  if (!geo?.ip) {
    throw new Error('Geo checker returned no IP');
  }

  return geo;
};

const parseFallbackGeo = (text) => {
  const { ip, location } = JSON.parse(text);
  if (!(ip && location?.timezone)) {
    throw new Error('Fallback geo checker returned no IP or timezone');
  }

  const { latitude, longitude, accuracy_radius_km: accuracyKm } = location;
  const country = location.country_code || '';
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude);

  return {
    ip,
    country,
    stateProv: location.region || '',
    city: location.city || '',
    timezone: location.timezone,
    ll: hasCoordinates ? [String(latitude), String(longitude)] : [],
    languages: getCountryLanguage(country),
    accuracy: accuracyKm ? accuracyKm * 1000 : DEFAULT_ACCURACY_METERS,
  };
};

export const requestGeoWithFallback = async (requestText) => {
  try {
    return parsePrimaryGeo(await requestText(GEO_CHECK_URL));
  } catch (primaryError) {
    debug(`${GEO_CHECK_URL} failed: ${describeProxyError(primaryError)}, trying ${GEO_CHECK_FALLBACK_URL}`);

    try {
      return parseFallbackGeo(await requestText(GEO_CHECK_FALLBACK_URL));
    } catch (fallbackError) {
      debug(`${GEO_CHECK_FALLBACK_URL} failed: ${describeProxyError(fallbackError)}`);

      throw primaryError;
    }
  }
};
