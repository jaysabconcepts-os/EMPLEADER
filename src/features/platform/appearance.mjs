export const normalizeTheme = (value) => value === "dark" ? "dark" : "light";
export function readTheme(storage, userId) {
  try { return normalizeTheme(storage.getItem(`empleader_theme_${userId}`)); }
  catch { return "light"; }
}
export function saveTheme(storage, userId, value) {
  const theme = normalizeTheme(value);
  try { storage.setItem(`empleader_theme_${userId}`, theme); } catch { /* Theme still changes if storage is unavailable. */ }
  return theme;
}
