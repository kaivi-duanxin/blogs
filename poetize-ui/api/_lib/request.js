const { URL } = require('node:url');
const formidable = require('formidable');

function firstValue(value) {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function normalizeFields(fields) {
  const normalized = {};
  Object.keys(fields || {}).forEach((key) => {
    normalized[key] = firstValue(fields[key]);
  });
  return normalized;
}

function normalizeFiles(files) {
  const normalized = {};
  Object.keys(files || {}).forEach((key) => {
    normalized[key] = firstValue(files[key]);
  });
  return normalized;
}

function getRoutePath(req) {
  if (req.query && Object.prototype.hasOwnProperty.call(req.query, 'path')) {
    const path = req.query.path;
    if (Array.isArray(path)) {
      return `/${path.join('/')}`.replace(/\/+/g, '/');
    }
    return path ? `/${path}` : '/';
  }

  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/api' || pathname === '/api/') {
    return '/';
  }
  return pathname.replace(/^\/api/, '') || '/';
}

function getQueryParams(req) {
  const query = { ...(req.query || {}) };
  delete query.path;
  return query;
}

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

function safeJsonParse(value) {
  try {
    return JSON.parse(value);
  } catch (error) {
    return null;
  }
}

async function parseMultipart(req) {
  const form = formidable({
    multiples: true,
    keepExtensions: true,
    maxFileSize: 50 * 1024 * 1024
  });

  return new Promise((resolve, reject) => {
    form.parse(req, (error, fields, files) => {
      if (error) {
        reject(error);
        return;
      }
      resolve({
        fields: normalizeFields(fields),
        files: normalizeFiles(files)
      });
    });
  });
}

async function parseRequestBody(req) {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return {};
  }

  const contentType = String(req.headers['content-type'] || '');

  if (contentType.includes('multipart/form-data')) {
    return parseMultipart(req);
  }

  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }

  const rawBody = req.body
    ? Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(String(req.body))
    : await readRawBody(req);

  const text = rawBody.toString('utf8').trim();
  if (!text) {
    return {};
  }

  if (contentType.includes('application/json')) {
    const parsed = safeJsonParse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(text));
  }

  const parsed = safeJsonParse(text);
  if (parsed && typeof parsed === 'object') {
    return parsed;
  }

  return Object.fromEntries(new URLSearchParams(text));
}

module.exports = {
  getRoutePath,
  getQueryParams,
  parseRequestBody,
  firstValue
};
