const STORAGE_KEYS = {
  users: 'eco_tg_users',
  currentUserId: 'eco_tg_current_user_id',
  adminIds: 'eco_tg_admin_ids',
};

const DEFAULT_ADMIN_IDS = [8724948884];

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalizeId(id) {
  const value = String(id).trim();
  return /^\d+$/.test(value) ? value : '';
}

function getAdminIds() {
  const stored = readJSON(STORAGE_KEYS.adminIds, null);
  const ids = Array.isArray(stored) && stored.length > 0 ? stored : DEFAULT_ADMIN_IDS;
  const normalized = ids.map(normalizeId).filter(Boolean);
  const unique = [...new Set(normalized)];
  if (unique.length === 0) return DEFAULT_ADMIN_IDS.map(String);
  if (!Array.isArray(stored) || stored.length === 0) {
    writeJSON(STORAGE_KEYS.adminIds, unique);
  }
  return unique;
}

function saveAdminIds(ids) {
  const normalized = [...new Set(ids.map(normalizeId).filter(Boolean))];
  writeJSON(STORAGE_KEYS.adminIds, normalized);
  return normalized;
}

function isAdminId(id) {
  const normalized = normalizeId(id);
  return normalized !== '' && getAdminIds().includes(normalized);
}

function getUsers() {
  const users = readJSON(STORAGE_KEYS.users, {});
  return users && typeof users === 'object' && !Array.isArray(users) ? users : {};
}

function saveUser(user) {
  if (!user || user.id === undefined || user.id === null) return null;
  const id = normalizeId(user.id);
  if (!id) return null;

  const users = getUsers();
  const existing = users[id] || {};
  const record = {
    id,
    first_name: user.first_name || existing.first_name || '',
    last_name: user.last_name || existing.last_name || '',
    username: user.username || existing.username || '',
    photo_url: user.photo_url || existing.photo_url || '',
    auth_date: user.auth_date || existing.auth_date || null,
    last_seen: new Date().toISOString(),
  };
  users[id] = record;
  writeJSON(STORAGE_KEYS.users, users);
  writeJSON(STORAGE_KEYS.currentUserId, id);
  return record;
}

function getCurrentUser() {
  const id = normalizeId(readJSON(STORAGE_KEYS.currentUserId, ''));
  if (!id) return null;
  const users = getUsers();
  return users[id] || null;
}

function clearCurrentUser() {
  localStorage.removeItem(STORAGE_KEYS.currentUserId);
}
