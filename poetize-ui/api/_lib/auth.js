const jwt = require('jsonwebtoken');
const { query } = require('./db');

const TOKEN_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '10d';

function getJwtSecret() {
  return process.env.JWT_SECRET || 'poetize-vercel-demo-secret';
}

function signToken(user, scope) {
  return jwt.sign({
    userId: user.id,
    scope
  }, getJwtSecret(), {
    expiresIn: TOKEN_EXPIRES_IN
  });
}

function getAuthorization(req) {
  const token = req.headers.authorization;
  if (!token || token === 'null') {
    return null;
  }
  return token;
}

async function loadUserById(userId) {
  const { rows } = await query('select * from poetize_user where id = $1 limit 1', [userId]);
  return rows[0] || null;
}

async function getCurrentUser(req, options = {}) {
  const token = getAuthorization(req);
  if (!token) {
    return null;
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    if (!payload || !payload.userId) {
      return null;
    }
    if (options.admin && payload.scope !== 'admin') {
      return null;
    }
    const user = await loadUserById(payload.userId);
    if (!user || !user.user_status) {
      return null;
    }
    return {
      token,
      payload,
      user
    };
  } catch (error) {
    return null;
  }
}

function toUserVO(user, accessToken = null, admin = false) {
  return {
    id: user.id,
    username: user.username,
    phoneNumber: user.phone_number,
    email: user.email,
    gender: user.gender,
    avatar: user.avatar,
    userLv: user.user_lv,
    introduction: user.introduction,
    subscribe: user.subscribe,
    createTime: user.create_time,
    updateTime: user.update_time,
    updateBy: user.update_by,
    isBoss: user.user_type === 0,
    accessToken: accessToken || undefined,
    userStatus: user.user_status,
    userType: user.user_type
  };
}

module.exports = {
  signToken,
  getAuthorization,
  getCurrentUser,
  toUserVO
};
