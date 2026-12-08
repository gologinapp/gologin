export const PROFILE_DOWNLOAD_FAILED_CODE = 'PROFILE_DOWNLOAD_FAILED';

// fetch() reports network failures as "fetch failed"; the reason (timeout, reset, DNS)
// is on error.cause, so put it in the message too.
export const profileDownloadError = (cause) => {
  const inner = cause?.cause;
  const detail = inner?.code || inner?.message;
  const reason = cause?.message || String(cause);
  const error = new Error(`Profile download failed: ${detail ? `${reason} (${detail})` : reason}`, { cause });
  error.code = PROFILE_DOWNLOAD_FAILED_CODE;

  return error;
};
