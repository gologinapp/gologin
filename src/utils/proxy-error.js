import { STATUS_CODES } from 'http';

const MAX_BODY_CHARS = 200;

const shorten = (text) => {
  const flat = text.replace(/\s+/g, ' ').trim();

  return flat.length > MAX_BODY_CHARS ? `${flat.slice(0, MAX_BODY_CHARS)}…` : flat;
};

// Proxy check failures often carry no message: an HTTP error from the proxy has only
// statusCode (a 407 for bad proxy credentials comes with an empty body), and a refused
// connection is an AggregateError with only code and the per-address errors. Describe
// them by what they do carry, so "Proxy Error. " never reaches the caller empty.
export const describeProxyError = (error) => {
  if (error === null || error === undefined) {
    return 'unknown error';
  }

  if (typeof error !== 'object') {
    return String(error) || 'unknown error';
  }

  const message = typeof error.message === 'string' ? error.message.trim() : '';
  const statusCode = Number(error.statusCode) || 0;

  if (statusCode) {
    if (message.startsWith(`HTTP ${statusCode}`)) {
      return shorten(message);
    }

    const status = [`HTTP ${statusCode}`, STATUS_CODES[statusCode]].filter(Boolean).join(' ');

    return message ? `${status}: ${shorten(message)}` : status;
  }

  const innerMessages = Array.isArray(error.errors)
    ? error.errors.map((inner) => inner?.message).filter(Boolean)
    : [];
  const text = message || innerMessages.join('; ');
  const code = typeof error.code === 'string' ? error.code : '';

  if (text && code && !text.includes(code)) {
    return `${text} (${code})`;
  }

  return text || code || `${error.name || 'Error'} with no message`;
};

// The error start() throws when the proxy check fails. Callers (the cloud browser too)
// look for the "Proxy Error" prefix. Keeps code and statusCode and the original as cause.
export const proxyCheckError = (cause) => {
  const description = describeProxyError(cause);
  const message = description.startsWith('Proxy Error') ? description : `Proxy Error. ${description}`;
  const error = new Error(message, { cause });

  if (cause && typeof cause === 'object') {
    if (cause.code !== undefined) {
      error.code = cause.code;
    }
    if (cause.statusCode !== undefined) {
      error.statusCode = cause.statusCode;
    }
  }

  return error;
};
