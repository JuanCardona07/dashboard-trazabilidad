function parsePage(n, def = 1) {
  const v = parseInt(n, 10);
  return Number.isFinite(v) && v > 0 ? v : def;
}
function parsePageSize(n, def = 10, max = 100) {
  const v = parseInt(n, 10);
  if (!Number.isFinite(v) || v <= 0) return def;
  return Math.min(v, max);
}

const SORT_ALIAS = {
  created: "createdAt",
  createdat: "createdAt",
  created_at: "createdAt",
  updated: "updatedAt",
  updatedat: "updatedAt",
  updated_at: "updatedAt",
  name: "name",
};

function parseOrder(sort, order, allowed = ["createdAt"]) {
  const raw = (sort || "").toString().toLowerCase();
  const normalized = SORT_ALIAS[raw] || "createdAt";
  const field = allowed.includes(normalized) ? normalized : allowed[0];
  const dir = order === "asc" ? "asc" : "desc";
  return { [field]: dir };
}

module.exports = { parsePage, parsePageSize, parseOrder };
