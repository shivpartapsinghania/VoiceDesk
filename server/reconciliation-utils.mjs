export function validISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
export function validDateRange(start, end) {
  if (start && !validISODate(start)) return false;
  if (end && !validISODate(end)) return false;
  return !(start && end && start > end);
}
export function reconciliationDifference(expected, observed) {
  const e = Number(expected), o = Number(observed);
  if (!Number.isFinite(e) || !Number.isFinite(o)) return null;
  return Number((o - e).toFixed(2));
}
export function importDedupKey(reference, date, mode) {
  return `${String(date).trim()}|${String(mode).trim().toLowerCase()}|${String(reference).trim()}`;
}
