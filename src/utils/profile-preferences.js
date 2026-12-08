import { zeroProfilePreferences } from './zero-profile-preferences.js';

// A fresh copy each time: createStartup changes the object it gets.
const freshZeroProfilePreferences = () => structuredClone(zeroProfilePreferences);

// A profile's Default/Preferences can be saved empty or cut short (the profile was
// archived while the browser was writing it). Instead of failing every start of that
// profile with "Unexpected end of JSON input", start from the zero profile preferences,
// as a missing file does. The fixed file is written back before launch.
export const parseProfilePreferences = (raw) => {
  const text = raw.toString();
  if (!text.trim()) {
    return { preferences: freshZeroProfilePreferences(), reset: 'empty' };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { preferences: freshZeroProfilePreferences(), reset: 'invalid JSON' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { preferences: freshZeroProfilePreferences(), reset: 'not an object' };
  }

  return { preferences: parsed, reset: null };
};
