function buildPayload(code, message, data) {
  return {
    code,
    message,
    data,
    currentTimeMillis: Date.now()
  };
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function success(res, data = null) {
  sendJson(res, 200, buildPayload(200, null, data));
}

function fail(res, message, code = 500, statusCode = 200, data = null) {
  sendJson(res, statusCode, buildPayload(code, message, data));
}

function unauthorized(res, message = '登录已过期，请重新登陆！') {
  fail(res, message, 300);
}

function notFound(res, message = '接口不存在！') {
  fail(res, message, 404, 404);
}

function methodNotAllowed(res) {
  fail(res, '请求方式不正确！', 405, 405);
}

module.exports = {
  buildPayload,
  success,
  fail,
  unauthorized,
  notFound,
  methodNotAllowed
};
