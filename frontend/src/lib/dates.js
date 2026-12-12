/**
 * The API stores times in UTC without a zone marker ("2026-12-08T11:30:00").
 * `new Date()` would read that as local time; read it as UTC instead.
 */
export function apiDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  const s = String(value);
  const hasZone = /(Z|[+-][0-9]{2}:?[0-9]{2})$/i.test(s);
  const d = new Date(hasZone || !s.includes('T') ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * The calendar day in India ("2026-12-15") for a Date. Streak days are Indian
 * days, whatever the device's zone (backend: app/algorithms/streak.py).
 */
export function indiaDay(date) {
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** A local "2026-12-15T18:30" (datetime-local input) -> UTC ISO text for the API. */
export function localToApi(value) {
  if (!value) return null;
  const d = new Date(value); // no zone in the text: read as the user's local time
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * A local "HH:MM" -> UTC ISO text for the API. Keeps the task's own local date
 * (`current`, an API time) so editing the time never moves it to another day.
 */
export function timeToApi(time, current = null) {
  const m = /^([0-9]{1,2}):([0-9]{2})/.exec(time || '');
  if (!m) return null;
  const d = new Date(apiDate(current) || Date.now());
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d.toISOString();
}

/** API time -> local "HH:MM" (24 h), or "" when there is none. */
export function localTime(value) {
  const d = apiDate(value);
  return d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '';
}

// Hindi uses the 24-hour clock: the 12-hour one adds "am"/"pm" in Latin letters.
const clock = (locale) => (locale.startsWith('hi') ? { hourCycle: 'h23' } : {});

/** API time -> local date and time for reading, e.g. "15/12/26, 6:30 pm". */
export function showDateTime(value, locale) {
  return apiDate(value)?.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short', ...clock(locale) }) || '';
}

/** API time -> local time for reading. */
export function showTime(value, locale) {
  return apiDate(value)?.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', ...clock(locale) }) || '';
}

/** A plain API day ("2026-12-07", no time) shown as a date, e.g. "7 December". */
export function showDay(day, locale) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  if (!m) return '';
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
}
