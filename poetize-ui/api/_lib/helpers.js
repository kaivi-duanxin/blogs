const { DEFAULTS } = require('./constants');

function camelizeKey(key) {
  return String(key).replace(/_([a-z])/g, (_, char) => char.toUpperCase());
}

function camelizeRow(row) {
  if (!row || typeof row !== 'object') {
    return row;
  }
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [camelizeKey(key), value])
  );
}

function toInt(value, fallback = null) {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function toBool(value, fallback = null) {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return value !== 0;
  }
  const normalized = String(value).trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'on'].includes(normalized)) {
    return true;
  }
  if (['false', '0', 'no', 'n', 'off'].includes(normalized)) {
    return false;
  }
  return fallback;
}

function notEmpty(value) {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

function parseJsonArray(value, fallback = []) {
  if (!notEmpty(value)) {
    return fallback;
  }
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (error) {
    return fallback;
  }
}

function stripHtml(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildPageResult(records, total, current, size) {
  return {
    records,
    total,
    size,
    current,
    pages: size > 0 ? Math.ceil(total / size) : 0
  };
}

function getPageParams(payload = {}, defaultSize = 10) {
  const current = Math.max(toInt(payload.current, 1), 1);
  const size = Math.max(toInt(payload.size, defaultSize), 1);
  return {
    current,
    size,
    offset: (current - 1) * size
  };
}

function getRequestIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) {
    return String(forwarded).split(',')[0].trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

function hashLocation(key, length) {
  if (!key || !length) {
    return 0;
  }
  let hash = 0;
  const text = String(key);
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) - hash) + text.charCodeAt(index);
    hash |= 0;
  }
  const positive = hash ^ (hash >>> 16);
  return Math.abs(positive) % length;
}

function pickFromJsonList(jsonText, key, fallback = null) {
  const list = parseJsonArray(jsonText, []);
  if (list.length === 0) {
    return fallback;
  }
  return list[hashLocation(key, list.length)];
}

function getFallbackAvatar(webInfo) {
  return webInfo?.avatar || DEFAULTS.fallbackAvatar;
}

function getCreateTimeLv(createTime, userId) {
  if (!createTime || !userId) {
    return '平民';
  }
  const createdAt = new Date(createTime);
  if (Number.isNaN(createdAt.getTime())) {
    return '平民';
  }
  const now = new Date();
  const days = Math.floor((now.getTime() - createdAt.getTime()) / 86400000);
  const evenUser = Number(userId) % 2 === 0;
  if (days <= 1) return evenUser ? '铜皮' : '泥胚境';
  if (days <= 2) return evenUser ? '草根' : '木胎境';
  if (days <= 4) return evenUser ? '柳筋' : '水银境';
  if (days <= 8) return evenUser ? '骨气' : '英魂境';
  if (days <= 16) return evenUser ? '铸庐' : '雄魄境';
  if (days <= 32) return evenUser ? '洞府境' : '武胆境';
  if (days <= 64) return evenUser ? '观海境' : '金身境';
  if (days <= 128) return evenUser ? '龙门境' : '羽化境';
  if (days <= 256) return evenUser ? '金丹境' : '山巅境';
  if (days <= 512) return evenUser ? '元婴境' : '气盛境';
  if (days <= 1024) return evenUser ? '玉璞境' : '归真境';
  if (days <= 2048) return evenUser ? '仙人境' : '神到境';
  if (days <= 4096) return evenUser ? '飞升境' : '武神境';
  return '失传二境';
}

function uniqueBy(list, key) {
  const map = new Map();
  list.forEach((item) => {
    if (!item || !item[key]) {
      return;
    }
    if (!map.has(item[key])) {
      map.set(item[key], item);
    }
  });
  return Array.from(map.values());
}

module.exports = {
  camelizeRow,
  toInt,
  toBool,
  notEmpty,
  parseJsonArray,
  stripHtml,
  buildPageResult,
  getPageParams,
  getRequestIp,
  hashLocation,
  pickFromJsonList,
  getFallbackAvatar,
  getCreateTimeLv,
  uniqueBy
};
