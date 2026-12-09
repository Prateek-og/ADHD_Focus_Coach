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
