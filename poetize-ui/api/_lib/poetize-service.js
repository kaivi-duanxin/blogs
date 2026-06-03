const fs = require('node:fs');
const { query, withTransaction } = require('./db');
const { decryptText, encryptText, md5Text } = require('./crypto');
const { signToken, getCurrentUser, toUserVO } = require('./auth');
const { storeFile } = require('./storage');
const { success, fail, unauthorized, notFound, methodNotAllowed } = require('./response');
const { getRoutePath, getQueryParams, parseRequestBody } = require('./request');
const {
  TABLES,
  COMMENT_TYPES,
  VIEW_TYPES,
  RESOURCE_TYPES,
  WEIYAN_TYPES,
  USER_TYPES,
  DEFAULTS
} = require('./constants');
const {
  camelizeRow,
  toInt,
  toBool,
  notEmpty,
  parseJsonArray,
  stripHtml,
  buildPageResult,
  getPageParams,
  getRequestIp,
  pickFromJsonList,
  getFallbackAvatar,
  getCreateTimeLv,
  uniqueBy
} = require('./helpers');

function getSearchPattern(value) {
  return `%${String(value || '').trim()}%`;
}

async function requirePermission(req, res, minimumUserType = USER_TYPES.user) {
  const auth = await getCurrentUser(req);
  if (!auth) {
    unauthorized(res);
    return null;
  }

  if (minimumUserType <= USER_TYPES.admin && auth.payload.scope !== 'admin') {
    fail(res, '请输入管理员账号！');
    return null;
  }

  if (minimumUserType === USER_TYPES.boss && auth.user.user_type !== USER_TYPES.boss) {
    fail(res, '请输入管理员账号！');
    return null;
  }

  if (auth.user.user_type > minimumUserType) {
    fail(res, '权限不足！');
    return null;
  }

  return auth;
}

async function getOptionalAuth(req) {
  return getCurrentUser(req);
}

async function loadAdminUser() {
  const result = await query(`
    select *
    from ${TABLES.user}
    where id = $1 and deleted = false
    limit 1
  `, [DEFAULTS.adminUserId]);
  return result.rows[0] || null;
}

async function loadUserById(userId) {
  if (!userId) {
    return null;
  }
  const result = await query(`
    select *
    from ${TABLES.user}
    where id = $1 and deleted = false
    limit 1
  `, [userId]);
  return result.rows[0] || null;
}

async function loadUsersMap(userIds = []) {
  const ids = Array.from(new Set(userIds.filter(Boolean)));
  if (ids.length === 0) {
    return new Map();
  }
  const result = await query(`
    select *
    from ${TABLES.user}
    where id = any($1::int[])
      and deleted = false
  `, [ids]);
  return new Map(result.rows.map((row) => [row.id, row]));
}

async function loadWebInfoRow() {
  const result = await query(`
    select *
    from ${TABLES.webInfo}
    order by id asc
    limit 1
  `);
  return result.rows[0] || null;
}

async function loadPublicSysConfig() {
  const result = await query(`
    select config_key, config_value
    from ${TABLES.sysConfig}
    where config_type = '2'
    order by id asc
  `);
  return Object.fromEntries(result.rows.map((row) => [row.config_key, row.config_value]));
}

async function loadAllSysConfigs() {
  const result = await query(`
    select *
    from ${TABLES.sysConfig}
    order by id asc
  `);
  return result.rows.map(camelizeRow);
}

async function loadSortInfo() {
  const sortResult = await query(`
    select *
    from ${TABLES.sort}
    order by coalesce(priority, 999999), id asc
  `);
  const labelResult = await query(`
    select *
    from ${TABLES.label}
    order by sort_id asc, id asc
  `);
  const sortCountResult = await query(`
    select sort_id, count(*)::int as total
    from ${TABLES.article}
    where deleted = false
    group by sort_id
  `);
  const labelCountResult = await query(`
    select label_id, count(*)::int as total
    from ${TABLES.article}
    where deleted = false
    group by label_id
  `);

  const sortCounts = new Map(sortCountResult.rows.map((row) => [row.sort_id, Number(row.total)]));
  const labelCounts = new Map(labelCountResult.rows.map((row) => [row.label_id, Number(row.total)]));

  const labelsBySort = new Map();
  labelResult.rows.forEach((row) => {
    const label = camelizeRow(row);
    label.countOfLabel = labelCounts.get(row.id) || 0;
    const group = labelsBySort.get(row.sort_id) || [];
    group.push(label);
    labelsBySort.set(row.sort_id, group);
  });

  return sortResult.rows.map((row) => {
    const sort = camelizeRow(row);
    sort.countOfSort = sortCounts.get(row.id) || 0;
    sort.labels = labelsBySort.get(row.id) || [];
    return sort;
  });
}

function getRandomAvatar(webInfo, req, key) {
  const seed = key || getRequestIp(req);
  return pickFromJsonList(webInfo?.random_avatar, seed, getFallbackAvatar(webInfo));
}

function getRandomCover(webInfo, req, key) {
  const seed = key || getRequestIp(req);
  return pickFromJsonList(webInfo?.random_cover, seed, null);
}

async function loadCommentCount(source, type) {
  const result = await query(`
    select count(*)::int as total
    from ${TABLES.comment}
    where source = $1 and type = $2
  `, [source, type]);
  return Number(result.rows[0]?.total || 0);
}

async function buildCommentVOs(commentRows) {
  if (!commentRows.length) {
    return [];
  }

  const userIds = [];
  commentRows.forEach((comment) => {
    userIds.push(comment.user_id);
    if (comment.parent_user_id) {
      userIds.push(comment.parent_user_id);
    }
  });
  const usersMap = await loadUsersMap(userIds);

  return commentRows.map((row) => {
    const comment = camelizeRow(row);
    const user = usersMap.get(row.user_id);
    const parentUser = row.parent_user_id ? usersMap.get(row.parent_user_id) : null;
    comment.avatar = user?.avatar || DEFAULTS.fallbackAvatar;
    comment.username = user?.username || '访客';
    comment.parentUsername = parentUser?.username || null;
    comment.createTimeLv = user ? getCreateTimeLv(user.create_time, user.id) : '平民';
    return comment;
  });
}

async function listComments(payload) {
  if (!payload.source || !payload.commentType) {
    return { error: '参数错误！' };
  }

  if (payload.commentType === COMMENT_TYPES.article) {
    const articleResult = await query(`
      select comment_status
      from ${TABLES.article}
      where id = $1 and deleted = false
      limit 1
    `, [payload.source]);
    if (articleResult.rows[0] && articleResult.rows[0].comment_status === false) {
      return { error: '评论功能已关闭！' };
    }
  }

  const page = getPageParams(payload, 10);
  const params = [payload.source, payload.commentType];
  let whereSql = 'source = $1 and type = $2';

  if (payload.floorCommentId) {
    params.push(payload.floorCommentId);
    whereSql += ` and floor_comment_id = $${params.length}`;
  } else {
    whereSql += ' and parent_comment_id = 0';
  }

  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.comment}
    where ${whereSql}
  `, params);

  const listParams = params.concat([page.size, page.offset]);
  const rowsResult = await query(`
    select *
    from ${TABLES.comment}
    where ${whereSql}
    order by ${payload.floorCommentId ? 'create_time asc' : 'create_time desc'}
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);

  let records = await buildCommentVOs(rowsResult.rows);

  if (!payload.floorCommentId) {
    const floorIds = records.map((item) => item.id);
    if (floorIds.length > 0) {
      const childRowsResult = await query(`
        select *
        from ${TABLES.comment}
        where source = $1
          and type = $2
          and floor_comment_id = any($3::int[])
        order by create_time asc
      `, [payload.source, payload.commentType, floorIds]);
      const childRows = await buildCommentVOs(childRowsResult.rows);
      const childrenByFloorId = new Map();
      childRows.forEach((child) => {
        const group = childrenByFloorId.get(child.floorCommentId) || [];
        group.push(child);
        childrenByFloorId.set(child.floorCommentId, group);
      });
      records = records.map((item) => ({
        ...item,
        childComments: buildPageResult((childrenByFloorId.get(item.id) || []).slice(0, 5), childrenByFloorId.get(item.id)?.length || 0, 1, 5)
      }));
    }
  }

  return buildPageResult(records, Number(totalResult.rows[0]?.total || 0), page.current, page.size);
}

async function buildArticleVO(articleRow, options = {}) {
  const article = camelizeRow(articleRow);
  const webInfo = options.webInfo || await loadWebInfoRow();
  const sortInfo = options.sortInfo || await loadSortInfo();
  const usersMap = options.usersMap || await loadUsersMap([articleRow.user_id]);
  const user = usersMap.get(articleRow.user_id);
  article.username = user?.username || '站点作者';
  article.commentCount = article.commentStatus ? await loadCommentCount(article.id, COMMENT_TYPES.article) : 0;
  if (!article.articleCover && !options.isAdmin) {
    article.articleCover = getRandomCover(webInfo, options.req, String(article.id));
  }
  if (!options.isAdmin) {
    article.hasVideo = notEmpty(article.videoUrl);
  }

  const sort = sortInfo.find((item) => item.id === article.sortId);
  if (sort) {
    article.sort = {
      id: sort.id,
      sortName: sort.sortName,
      sortDescription: sort.sortDescription,
      sortType: sort.sortType,
      priority: sort.priority,
      countOfSort: sort.countOfSort
    };
    article.label = (sort.labels || []).find((item) => item.id === article.labelId) || null;
  } else {
    article.sort = null;
    article.label = null;
  }

  return article;
}

function ensureArticleAccess(articleRow, auth, viewValue) {
  if (!articleRow) {
    return '文章不存在！';
  }

  if (articleRow.view_type === VIEW_TYPES.public) {
    return null;
  }

  if (!auth) {
    return '该文章是加密文章，请先登录！';
  }

  const tips = articleRow.tips || '您未获得文章访问权限，请联系作者！';

  if (articleRow.view_type === VIEW_TYPES.userLv) {
    const need = Number(articleRow.view_value || 0);
    const current = Number(auth.user.user_lv || 0);
    return current >= need ? null : tips;
  }

  if (articleRow.view_type === VIEW_TYPES.password) {
    if (!notEmpty(viewValue) || String(viewValue) !== String(articleRow.view_value || '')) {
      return `密码错误${tips}`;
    }
    return null;
  }

  if (articleRow.view_type === VIEW_TYPES.login) {
    return null;
  }

  return tips;
}

async function saveVerificationCode(place, flag, code, userId = null) {
  await query(`
    delete from ${TABLES.verificationCode}
    where place = $1
      and flag = $2
      and ((user_id is null and $3::int is null) or user_id = $3)
  `, [place, flag, userId]);

  await query(`
    insert into ${TABLES.verificationCode} (place, flag, user_id, code, expires_at)
    values ($1, $2, $3, $4, now() + interval '${DEFAULTS.verifyExpiresMinutes} minutes')
  `, [place, flag, userId, String(code)]);
}

async function verifyCode(place, flag, code, userId = null) {
  await query(`
    delete from ${TABLES.verificationCode}
    where expires_at < now()
  `);

  const result = await query(`
    select *
    from ${TABLES.verificationCode}
    where place = $1
      and flag = $2
      and ((user_id is null and $3::int is null) or user_id = $3)
      and code = $4
    order by id desc
    limit 1
  `, [place, flag, userId, String(code)]);

  return result.rows[0] || null;
}

async function removeVerificationCodeById(id) {
  await query(`
    delete from ${TABLES.verificationCode}
    where id = $1
  `, [id]);
}

function createDebugCode() {
  return String(Math.floor(Math.random() * 900000) + 100000);
}

function logVerificationCode(place, flag, code) {
  const type = Number(flag) === 1 ? 'phone' : 'email';
  console.info(`[poetize] verification code for ${type} ${place}: ${code}`);
}

async function handleListSysConfig(req, res) {
  success(res, await loadPublicSysConfig());
}

async function handleListConfig(req, res) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  success(res, await loadAllSysConfigs());
}

async function handleSaveOrUpdateConfig(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }

  if (!notEmpty(body.configName) || !notEmpty(body.configKey) || !notEmpty(body.configType)) {
    fail(res, '请完善所有配置信息！');
    return;
  }

  const payload = [
    body.configName,
    body.configKey,
    notEmpty(body.configValue) ? String(body.configValue) : '',
    String(body.configType)
  ];

  if (body.id) {
    await query(`
      update ${TABLES.sysConfig}
      set config_name = $1,
          config_key = $2,
          config_value = $3,
          config_type = $4
      where id = $5
    `, payload.concat([body.id]));
  } else {
    await query(`
      insert into ${TABLES.sysConfig} (config_name, config_key, config_value, config_type)
      values ($1, $2, $3, $4)
    `, payload);
  }

  success(res);
}

async function handleDeleteConfig(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`delete from ${TABLES.sysConfig} where id = $1`, [toInt(params.id)]);
  success(res);
}

async function handleGetWebInfo(req, res) {
  const [webInfoRow, sysConfig, historyCountResult, todayCountResult] = await Promise.all([
    loadWebInfoRow(),
    loadPublicSysConfig(),
    query(`select count(*)::int as total from ${TABLES.historyInfo}`),
    query(`
      select count(*)::int as total
      from ${TABLES.historyInfo}
      where create_time >= date_trunc('day', now())
    `)
  ]);

  const webInfo = camelizeRow(webInfoRow || {});
  webInfo.notices = webInfo.notices || '[]';
  webInfo.randomCover = webInfo.randomCover || '[]';
  webInfo.historyAllCount = String(historyCountResult.rows[0]?.total || 0);
  webInfo.historyDayCount = String(todayCountResult.rows[0]?.total || 0);
  webInfo.defaultStoreType = sysConfig['store.type'] || DEFAULTS.defaultStoreType;
  webInfo.randomAvatar = null;
  webInfo.randomName = null;
  webInfo.waifuJson = null;
  success(res, webInfo);
}

async function handleGetAdminWebInfo(req, res) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  success(res, camelizeRow(await loadWebInfoRow() || {}));
}

async function handleUpdateWebInfo(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }

  const current = await loadWebInfoRow();
  if (!current) {
    fail(res, '网站信息不存在！');
    return;
  }

  const updateFields = [];
  const updateValues = [];
  const fieldMap = {
    webName: 'web_name',
    webTitle: 'web_title',
    notices: 'notices',
    footer: 'footer',
    backgroundImage: 'background_image',
    avatar: 'avatar',
    randomAvatar: 'random_avatar',
    randomName: 'random_name',
    randomCover: 'random_cover',
    waifuJson: 'waifu_json',
    status: 'status'
  };

  Object.entries(fieldMap).forEach(([camelKey, dbKey]) => {
    if (typeof body[camelKey] !== 'undefined') {
      updateValues.push(body[camelKey]);
      updateFields.push(`${dbKey} = $${updateValues.length}`);
    }
  });

  if (updateFields.length === 0) {
    success(res);
    return;
  }

  updateValues.push(current.id);
  await query(`
    update ${TABLES.webInfo}
    set ${updateFields.join(', ')}
    where id = $${updateValues.length}
  `, updateValues);

  success(res);
}

async function handleGetHistoryInfo(req, res) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }

  const [totalCountResult, provinceTopResult, ipTopResult, todayRowsResult, yesterdayRowsResult] = await Promise.all([
    query(`select count(*)::int as total from ${TABLES.historyInfo}`),
    query(`
      select province, count(*)::int as num
      from ${TABLES.historyInfo}
      where province is not null and province <> ''
      group by province
      order by num desc
      limit 10
    `),
    query(`
      select ip, count(*)::int as num
      from ${TABLES.historyInfo}
      where ip is not null and ip <> ''
      group by ip
      order by num desc
      limit 10
    `),
    query(`
      select *
      from ${TABLES.historyInfo}
      where create_time >= date_trunc('day', now())
      order by create_time desc
    `),
    query(`
      select *
      from ${TABLES.historyInfo}
      where create_time >= date_trunc('day', now()) - interval '1 day'
        and create_time < date_trunc('day', now())
      order by create_time desc
    `)
  ]);

  const todayUserIds = uniqueBy(todayRowsResult.rows.map((row) => ({ userId: row.user_id })).filter((item) => item.userId), 'userId').map((item) => item.userId);
  const yesterdayUserIds = uniqueBy(yesterdayRowsResult.rows.map((row) => ({ userId: row.user_id })).filter((item) => item.userId), 'userId').map((item) => item.userId);
  const usersMap = await loadUsersMap(todayUserIds.concat(yesterdayUserIds));

  const provinceToday = [];
  const provinceTodayMap = new Map();
  todayRowsResult.rows.forEach((row) => {
    if (!row.province) {
      return;
    }
    provinceTodayMap.set(row.province, (provinceTodayMap.get(row.province) || 0) + 1);
  });
  provinceTodayMap.forEach((num, province) => {
    provinceToday.push({ province, num });
  });
  provinceToday.sort((left, right) => right.num - left.num);

  success(res, {
    ip_history_count: Number(totalCountResult.rows[0]?.total || 0),
    ip_history_province: provinceTopResult.rows,
    ip_history_ip: ipTopResult.rows,
    ip_count_today: new Set(todayRowsResult.rows.map((row) => row.ip)).size,
    username_today: uniqueBy(todayRowsResult.rows.map((row) => {
      const user = usersMap.get(row.user_id);
      return user ? { username: user.username, avatar: user.avatar || DEFAULTS.fallbackAvatar } : null;
    }).filter(Boolean), 'username'),
    province_today: provinceToday,
    ip_count_yest: new Set(yesterdayRowsResult.rows.map((row) => row.ip)).size,
    username_yest: uniqueBy(yesterdayRowsResult.rows.map((row) => {
      const user = usersMap.get(row.user_id);
      return user ? { username: user.username, avatar: user.avatar || DEFAULTS.fallbackAvatar } : null;
    }).filter(Boolean), 'username')
  });
}

async function handleGetAdmire(req, res) {
  const result = await query(`
    select id, username, admire, avatar
    from ${TABLES.user}
    where deleted = false
      and admire is not null
      and admire <> ''
    order by id asc
  `);
  success(res, result.rows.map(camelizeRow));
}

async function handleGetWaifuJson(req, res) {
  const webInfo = await loadWebInfoRow();
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(webInfo?.waifu_json || '{}');
}

async function handleGetSortInfo(req, res) {
  success(res, await loadSortInfo());
}

async function handleListSortAndLabel(req, res) {
  const [sorts, labels] = await Promise.all([
    query(`select * from ${TABLES.sort} order by coalesce(priority, 999999), id asc`),
    query(`select * from ${TABLES.label} order by sort_id asc, id asc`)
  ]);
  success(res, {
    sorts: sorts.rows.map(camelizeRow),
    labels: labels.rows.map(camelizeRow)
  });
}

async function handleSaveSort(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  if (!notEmpty(body.sortName) || !notEmpty(body.sortDescription) || body.priority === null || typeof body.priority === 'undefined') {
    fail(res, '分类名称和分类描述不能为空！');
    return;
  }
  await query(`
    insert into ${TABLES.sort} (sort_name, sort_description, sort_type, priority)
    values ($1, $2, $3, $4)
  `, [body.sortName, body.sortDescription, toInt(body.sortType, 1), toInt(body.priority, 0)]);
  success(res);
}

async function handleUpdateSort(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`
    update ${TABLES.sort}
    set sort_name = $1,
        sort_description = $2,
        sort_type = $3,
        priority = $4
    where id = $5
  `, [body.sortName, body.sortDescription, toInt(body.sortType, 1), toInt(body.priority, 0), toInt(body.id)]);
  success(res);
}

async function handleDeleteSort(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`delete from ${TABLES.sort} where id = $1`, [toInt(params.id)]);
  success(res);
}

async function handleSaveLabel(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  if (!notEmpty(body.labelName) || !notEmpty(body.labelDescription) || !toInt(body.sortId)) {
    fail(res, '标签名称和标签描述和分类Id不能为空！');
    return;
  }
  await query(`
    insert into ${TABLES.label} (sort_id, label_name, label_description)
    values ($1, $2, $3)
  `, [toInt(body.sortId), body.labelName, body.labelDescription]);
  success(res);
}

async function handleUpdateLabel(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`
    update ${TABLES.label}
    set sort_id = $1,
        label_name = $2,
        label_description = $3
    where id = $4
  `, [toInt(body.sortId), body.labelName, body.labelDescription, toInt(body.id)]);
  success(res);
}

async function handleDeleteLabel(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`delete from ${TABLES.label} where id = $1`, [toInt(params.id)]);
  success(res);
}

async function handleListArticle(req, res, body) {
  const page = getPageParams(body, 10);
  const params = [];
  const conditions = ['deleted = false'];

  if (notEmpty(body.searchKey)) {
    params.push(getSearchPattern(body.searchKey));
    conditions.push(`article_title ilike $${params.length}`);
  }
  if (notEmpty(body.articleSearch)) {
    const pattern = getSearchPattern(body.articleSearch);
    params.push(pattern);
    params.push(pattern);
    conditions.push(`(article_title ilike $${params.length - 1} or article_content ilike $${params.length})`);
  }
  if (toBool(body.recommendStatus, null) === true) {
    conditions.push('recommend_status = true');
  }
  if (toInt(body.labelId)) {
    params.push(toInt(body.labelId));
    conditions.push(`label_id = $${params.length}`);
  } else if (toInt(body.sortId)) {
    params.push(toInt(body.sortId));
    conditions.push(`sort_id = $${params.length}`);
  }

  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.article}
    where ${whereSql}
  `, params);

  const listParams = params.concat([page.size, page.offset]);
  const articleResult = await query(`
    select *
    from ${TABLES.article}
    where ${whereSql}
    order by create_time desc
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);

  const sortInfo = await loadSortInfo();
  const webInfo = await loadWebInfoRow();
  const userIds = articleResult.rows.map((row) => row.user_id);
  const usersMap = await loadUsersMap(userIds);

  const records = [];
  for (const row of articleResult.rows) {
    const article = await buildArticleVO(row, { sortInfo, webInfo, usersMap, req });
    if (row.view_type === VIEW_TYPES.public) {
      article.articleContent = String(row.article_content || '').replace(/#/g, '').replace(/>/g, '');
      if (article.articleContent.length > DEFAULTS.commentSummaryLength) {
        article.articleContent = article.articleContent.slice(0, DEFAULTS.commentSummaryLength);
      }
    } else {
      article.articleContent = DEFAULTS.articleViewTips;
    }
    article.viewValue = null;
    article.videoUrl = null;
    records.push(article);
  }

  success(res, buildPageResult(records, Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleListSortArticle(req, res) {
  const sortResult = await query(`
    select id
    from ${TABLES.sort}
    where sort_type = 0
    order by coalesce(priority, 999999), id asc
  `);
  const sortIds = sortResult.rows.map((row) => row.id);
  const map = {};
  if (sortIds.length === 0) {
    success(res, map);
    return;
  }

  const articleResult = await query(`
    select *
    from ${TABLES.article}
    where deleted = false
      and sort_id = any($1::int[])
    order by create_time desc
  `, [sortIds]);

  const sortInfo = await loadSortInfo();
  const webInfo = await loadWebInfoRow();
  const usersMap = await loadUsersMap(articleResult.rows.map((row) => row.user_id));

  for (const sortId of sortIds) {
    const list = articleResult.rows.filter((row) => row.sort_id === sortId).slice(0, 6);
    if (list.length === 0) {
      continue;
    }
    map[sortId] = [];
    for (const row of list) {
      const article = await buildArticleVO(row, { sortInfo, webInfo, usersMap, req });
      if (row.view_type === VIEW_TYPES.public) {
        article.articleContent = String(row.article_content || '').replace(/#/g, '').replace(/>/g, '');
        if (article.articleContent.length > DEFAULTS.commentSummaryLength) {
          article.articleContent = article.articleContent.slice(0, DEFAULTS.commentSummaryLength);
        }
      } else {
        article.articleContent = DEFAULTS.articleViewTips;
      }
      article.viewValue = null;
      article.videoUrl = null;
      map[sortId].push(article);
    }
  }

  success(res, map);
}

async function handleGetArticleById(req, res, params) {
  const articleId = toInt(params.id);
  const articleResult = await query(`
    select *
    from ${TABLES.article}
    where id = $1 and deleted = false
    limit 1
  `, [articleId]);

  const articleRow = articleResult.rows[0];
  const auth = await getOptionalAuth(req);
  const accessError = ensureArticleAccess(articleRow, auth, params.viewValue);
  if (accessError) {
    fail(res, accessError);
    return;
  }

  await query(`
    update ${TABLES.article}
    set view_count = coalesce(view_count, 0) + 1
    where id = $1
  `, [articleId]);

  const article = await buildArticleVO(articleRow, { req });
  article.viewValue = null;
  if (article.videoUrl) {
    article.videoUrl = encryptText(article.videoUrl);
  }
  success(res, article);
}

async function handleSaveArticle(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.admin);
  if (!auth) {
    return;
  }

  if (!notEmpty(body.articleTitle) || !notEmpty(body.articleContent) || !toInt(body.sortId) || !toInt(body.labelId)) {
    fail(res, '请完善文章信息！');
    return;
  }

  if (!Object.values(VIEW_TYPES).includes(body.viewType)) {
    fail(res, '请设置文章访问参数！');
    return;
  }

  if ((body.viewType === VIEW_TYPES.password || body.viewType === VIEW_TYPES.userLv) && !notEmpty(body.viewValue)) {
    fail(res, '请设置文章访问参数！');
    return;
  }

  await query(`
    insert into ${TABLES.article} (
      user_id, sort_id, label_id, article_cover, article_title, article_content, video_url,
      view_type, view_value, tips, recommend_status, comment_status, update_by
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
  `, [
    auth.user.id,
    toInt(body.sortId),
    toInt(body.labelId),
    body.articleCover || null,
    body.articleTitle,
    body.articleContent,
    body.videoUrl || null,
    body.viewType,
    body.viewType === VIEW_TYPES.public || body.viewType === VIEW_TYPES.login ? null : String(body.viewValue),
    body.tips || null,
    toBool(body.recommendStatus, false),
    toBool(body.commentStatus, true),
    auth.user.username
  ]);

  success(res);
}

async function handleUpdateArticle(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.admin);
  if (!auth) {
    return;
  }

  await query(`
    update ${TABLES.article}
    set sort_id = $1,
        label_id = $2,
        article_cover = $3,
        article_title = $4,
        article_content = $5,
        video_url = $6,
        view_type = $7,
        view_value = $8,
        tips = $9,
        recommend_status = $10,
        comment_status = $11,
        update_by = $12,
        update_time = now()
    where id = $13
      and user_id = $14
      and deleted = false
  `, [
    toInt(body.sortId),
    toInt(body.labelId),
    body.articleCover || null,
    body.articleTitle,
    body.articleContent,
    body.videoUrl || null,
    body.viewType,
    body.viewType === VIEW_TYPES.public || body.viewType === VIEW_TYPES.login ? null : (body.viewValue || null),
    body.tips || null,
    toBool(body.recommendStatus, false),
    toBool(body.commentStatus, true),
    auth.user.username,
    toInt(body.id),
    auth.user.id
  ]);

  success(res);
}

async function handleDeleteArticle(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.admin);
  if (!auth) {
    return;
  }
  const articleId = toInt(params.id);
  await withTransaction(async (client) => {
    await client.query(`
      update ${TABLES.article}
      set deleted = true,
          update_time = now()
      where id = $1
        and user_id = $2
        and deleted = false
    `, [articleId, auth.user.id]);
    await client.query(`
      delete from ${TABLES.comment}
      where source = $1 and type = $2
    `, [articleId, COMMENT_TYPES.article]);
  });
  success(res);
}

async function listAdminArticles(req, res, body, bossView) {
  const auth = await requirePermission(req, res, bossView ? USER_TYPES.boss : USER_TYPES.admin);
  if (!auth) {
    return;
  }

  const page = getPageParams(body, 10);
  const params = [];
  const conditions = ['deleted = false'];

  if (!bossView) {
    params.push(auth.user.id);
    conditions.push(`user_id = $${params.length}`);
  } else if (toInt(body.userId)) {
    params.push(toInt(body.userId));
    conditions.push(`user_id = $${params.length}`);
  }

  if (notEmpty(body.searchKey)) {
    params.push(getSearchPattern(body.searchKey));
    conditions.push(`article_title ilike $${params.length}`);
  }
  if (toBool(body.recommendStatus, null) === true) {
    conditions.push('recommend_status = true');
  }
  if (notEmpty(body.viewType)) {
    params.push(body.viewType);
    conditions.push(`view_type = $${params.length}`);
  }
  if (toInt(body.labelId)) {
    params.push(toInt(body.labelId));
    conditions.push(`label_id = $${params.length}`);
  }
  if (toInt(body.sortId)) {
    params.push(toInt(body.sortId));
    conditions.push(`sort_id = $${params.length}`);
  }

  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.article}
    where ${whereSql}
  `, params);

  const listParams = params.concat([page.size, page.offset]);
  const articleResult = await query(`
    select *
    from ${TABLES.article}
    where ${whereSql}
    order by create_time desc
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);

  const sortInfo = await loadSortInfo();
  const usersMap = await loadUsersMap(articleResult.rows.map((row) => row.user_id));
  const records = [];
  for (const row of articleResult.rows) {
    const article = await buildArticleVO(row, { sortInfo, usersMap, isAdmin: true });
    article.viewValue = null;
    records.push(article);
  }
  success(res, buildPageResult(records, Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleGetArticleByIdForAdmin(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.admin);
  if (!auth) {
    return;
  }
  const result = await query(`
    select *
    from ${TABLES.article}
    where id = $1
      and user_id = $2
      and deleted = false
    limit 1
  `, [toInt(params.id), auth.user.id]);
  if (!result.rows[0]) {
    fail(res, '文章不存在！');
    return;
  }
  success(res, camelizeRow(result.rows[0]));
}

async function handleChangeArticleStatus(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.admin);
  if (!auth) {
    return;
  }

  const articleId = toInt(params.articleId);
  const commentStatus = toBool(params.commentStatus, null);
  const recommendStatus = toBool(params.recommendStatus, null);
  const updates = [];
  const values = [];

  if (commentStatus !== null) {
    values.push(commentStatus);
    updates.push(`comment_status = $${values.length}`);
  }
  if (recommendStatus !== null) {
    values.push(recommendStatus);
    updates.push(`recommend_status = $${values.length}`);
  }
  if (updates.length === 0) {
    success(res);
    return;
  }

  values.push(articleId, auth.user.id);
  await query(`
    update ${TABLES.article}
    set ${updates.join(', ')},
        update_time = now()
    where id = $${values.length - 1}
      and user_id = $${values.length}
      and deleted = false
  `, values);
  success(res);
}

async function handleSaveComment(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }

  if (!notEmpty(body.type) || !toInt(body.source) || !notEmpty(body.commentContent)) {
    fail(res, '评论内容不合法！');
    return;
  }

  const commentContent = stripHtml(body.commentContent);
  if (!notEmpty(commentContent)) {
    fail(res, '评论内容不合法！');
    return;
  }

  if (!Object.values(COMMENT_TYPES).includes(body.type)) {
    fail(res, '评论来源类型不存在！');
    return;
  }

  await query(`
    insert into ${TABLES.comment} (
      source, type, parent_comment_id, user_id, floor_comment_id, parent_user_id, comment_content, comment_info
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8)
  `, [
    toInt(body.source),
    body.type,
    toInt(body.parentCommentId, 0),
    auth.user.id,
    toInt(body.floorCommentId, null),
    toInt(body.parentUserId, null),
    commentContent,
    body.commentInfo || null
  ]);

  success(res);
}

async function handleGetCommentCount(req, res, params) {
  success(res, await loadCommentCount(toInt(params.source), params.type));
}

async function handleListComment(req, res, body) {
  const result = await listComments(body);
  if (result.error) {
    fail(res, result.error);
    return;
  }
  success(res, result);
}

async function handleDeleteComment(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  await query(`
    delete from ${TABLES.comment}
    where id = $1
      and user_id = $2
  `, [toInt(params.id), auth.user.id]);
  success(res);
}

async function listAdminComments(req, res, body, bossView) {
  const auth = await requirePermission(req, res, bossView ? USER_TYPES.boss : USER_TYPES.admin);
  if (!auth) {
    return;
  }

  const page = getPageParams(body, 10);
  const params = [];
  const conditions = ['1 = 1'];

  if (bossView) {
    if (toInt(body.source)) {
      params.push(toInt(body.source));
      conditions.push(`source = $${params.length}`);
    }
    if (notEmpty(body.commentType)) {
      params.push(body.commentType);
      conditions.push(`type = $${params.length}`);
    }
  } else {
    params.push(auth.user.id);
    conditions.push(`type = '${COMMENT_TYPES.article}'`);
    conditions.push(`source in (select id from ${TABLES.article} where user_id = $${params.length} and deleted = false)`);
    if (toInt(body.source)) {
      params.push(toInt(body.source));
      conditions.push(`source = $${params.length}`);
    }
  }

  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.comment}
    where ${whereSql}
  `, params);

  const listParams = params.concat([page.size, page.offset]);
  const rowsResult = await query(`
    select *
    from ${TABLES.comment}
    where ${whereSql}
    order by create_time desc
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);

  const records = await buildCommentVOs(rowsResult.rows);
  success(res, buildPageResult(records, Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleDeleteAdminComment(req, res, params, bossView) {
  const auth = await requirePermission(req, res, bossView ? USER_TYPES.boss : USER_TYPES.admin);
  if (!auth) {
    return;
  }

  const commentId = toInt(params.id);
  if (bossView) {
    await query(`delete from ${TABLES.comment} where id = $1`, [commentId]);
    success(res);
    return;
  }

  const recordResult = await query(`
    select source, type
    from ${TABLES.comment}
    where id = $1
    limit 1
  `, [commentId]);
  const record = recordResult.rows[0];
  if (!record || record.type !== COMMENT_TYPES.article) {
    fail(res, '权限不足！');
    return;
  }
  const articleResult = await query(`
    select user_id
    from ${TABLES.article}
    where id = $1 and deleted = false
    limit 1
  `, [record.source]);
  if (articleResult.rows[0]?.user_id !== auth.user.id) {
    fail(res, '权限不足！');
    return;
  }
  await query(`delete from ${TABLES.comment} where id = $1`, [commentId]);
  success(res);
}

async function handleListTreeHole(req, res) {
  const countResult = await query(`select count(*)::int as total from ${TABLES.treeHole}`);
  const total = Number(countResult.rows[0]?.total || 0);
  let rows;
  if (total > DEFAULTS.treeHoleCount) {
    const offset = Math.max(Math.floor(Math.random() * (total - DEFAULTS.treeHoleCount + 1)), 0);
    const result = await query(`
      select *
      from ${TABLES.treeHole}
      order by id asc
      limit $1 offset $2
    `, [DEFAULTS.treeHoleCount, offset]);
    rows = result.rows;
  } else {
    const result = await query(`
      select *
      from ${TABLES.treeHole}
      order by id asc
    `);
    rows = result.rows;
  }

  const webInfo = await loadWebInfoRow();
  const records = rows.map((row) => {
    const item = camelizeRow(row);
    if (!item.avatar) {
      item.avatar = getRandomAvatar(webInfo, req, String(item.id));
    }
    return item;
  });
  success(res, records);
}

async function handleSaveTreeHole(req, res, body) {
  if (!notEmpty(body.message)) {
    fail(res, '留言不能为空！');
    return;
  }
  const result = await query(`
    insert into ${TABLES.treeHole} (avatar, message)
    values ($1, $2)
    returning *
  `, [body.avatar || null, body.message]);
  const webInfo = await loadWebInfoRow();
  const record = camelizeRow(result.rows[0]);
  if (!record.avatar) {
    record.avatar = getRandomAvatar(webInfo, req, String(record.id));
  }
  success(res, record);
}

async function handleDeleteTreeHole(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`delete from ${TABLES.treeHole} where id = $1`, [toInt(params.id)]);
  success(res);
}

async function handleListBossTreeHole(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const page = getPageParams(body, 10);
  const totalResult = await query(`select count(*)::int as total from ${TABLES.treeHole}`);
  const rowsResult = await query(`
    select *
    from ${TABLES.treeHole}
    order by create_time desc
    limit $1 offset $2
  `, [page.size, page.offset]);
  success(res, buildPageResult(rowsResult.rows.map(camelizeRow), Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleListWeiYan(req, res, body) {
  const optionalAuth = await getOptionalAuth(req);
  const page = getPageParams(body, 10);
  const params = [WEIYAN_TYPES.friend];
  const conditions = ['type = $1'];

  const requestedUserId = toInt(body.userId);
  if (requestedUserId) {
    params.push(requestedUserId);
    conditions.push(`user_id = $${params.length}`);
    if (!optionalAuth || optionalAuth.user.id !== requestedUserId) {
      conditions.push('is_public = true');
    }
  } else if (optionalAuth) {
    params.push(optionalAuth.user.id);
    conditions.push(`user_id = $${params.length}`);
  } else {
    params.push(DEFAULTS.adminUserId);
    conditions.push(`user_id = $${params.length}`);
    conditions.push('is_public = true');
  }

  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.weiYan}
    where ${whereSql}
  `, params);

  const listParams = params.concat([page.size, page.offset]);
  const rowsResult = await query(`
    select *
    from ${TABLES.weiYan}
    where ${whereSql}
    order by create_time desc
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);

  const userIds = rowsResult.rows.map((row) => row.user_id);
  const usersMap = await loadUsersMap(userIds);
  const records = [];
  for (const row of rowsResult.rows) {
    const item = camelizeRow(row);
    item.commentCount = await loadCommentCount(item.id, COMMENT_TYPES.jotting);
    const user = usersMap.get(row.user_id);
    item.avatar = user?.avatar || DEFAULTS.fallbackAvatar;
    item.username = user?.username || '用户';
    item.createTimeLv = user ? getCreateTimeLv(user.create_time, user.id) : '平民';
    records.push(item);
  }

  success(res, buildPageResult(records, Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleSaveWeiYan(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  const content = stripHtml(body.content);
  if (!notEmpty(content)) {
    fail(res, '微言内容不合法！');
    return;
  }
  await query(`
    insert into ${TABLES.weiYan} (user_id, like_count, content, type, is_public)
    values ($1, 0, $2, $3, $4)
  `, [auth.user.id, content, WEIYAN_TYPES.friend, toBool(body.isPublic, false)]);
  success(res);
}

async function handleDeleteWeiYan(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  const weiYanId = toInt(params.id);
  await withTransaction(async (client) => {
    await client.query(`
      delete from ${TABLES.weiYan}
      where id = $1 and user_id = $2
    `, [weiYanId, auth.user.id]);
    await client.query(`
      delete from ${TABLES.comment}
      where source = $1 and type = $2
    `, [weiYanId, COMMENT_TYPES.jotting]);
  });
  success(res);
}

async function handleSaveNews(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  if (!notEmpty(body.content) || !toInt(body.source)) {
    fail(res, '信息不全！');
    return;
  }
  const articleResult = await query(`
    select id
    from ${TABLES.article}
    where id = $1 and user_id = $2 and deleted = false
    limit 1
  `, [toInt(body.source), auth.user.id]);
  if (!articleResult.rows[0]) {
    fail(res, '来源不存在！');
    return;
  }
  await query(`
    insert into ${TABLES.weiYan} (user_id, like_count, content, type, source, is_public, create_time)
    values ($1, 0, $2, $3, $4, true, coalesce($5::timestamp, now()))
  `, [auth.user.id, body.content, WEIYAN_TYPES.news, toInt(body.source), body.createTime || null]);
  success(res);
}

async function handleListNews(req, res, body) {
  if (!toInt(body.source)) {
    fail(res, '来源不能为空！');
    return;
  }
  const page = getPageParams(body, 10);
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.weiYan}
    where type = $1 and source = $2 and is_public = true
  `, [WEIYAN_TYPES.news, toInt(body.source)]);
  const rowsResult = await query(`
    select *
    from ${TABLES.weiYan}
    where type = $1 and source = $2 and is_public = true
    order by create_time desc
    limit $3 offset $4
  `, [WEIYAN_TYPES.news, toInt(body.source), page.size, page.offset]);
  success(res, buildPageResult(rowsResult.rows.map(camelizeRow), Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function loadFamilyVOs(rows) {
  return rows.map(camelizeRow);
}

async function handleSaveFamily(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }

  const existingResult = await query(`
    select id
    from ${TABLES.family}
    where user_id = $1
    limit 1
  `, [auth.user.id]);

  const values = [
    auth.user.id,
    body.bgCover,
    body.manCover,
    body.womanCover,
    body.manName,
    body.womanName,
    body.timing,
    body.countdownTitle || null,
    body.countdownTime || null,
    auth.user.id === DEFAULTS.adminUserId,
    body.familyInfo || null,
    toInt(body.likeCount, 0)
  ];

  if (existingResult.rows[0]) {
    await query(`
      update ${TABLES.family}
      set bg_cover = $2,
          man_cover = $3,
          woman_cover = $4,
          man_name = $5,
          woman_name = $6,
          timing = $7,
          countdown_title = $8,
          countdown_time = $9,
          status = $10,
          family_info = $11,
          like_count = $12,
          update_time = now()
      where user_id = $1
    `, values);
  } else {
    await query(`
      insert into ${TABLES.family} (
        user_id, bg_cover, man_cover, woman_cover, man_name, woman_name,
        timing, countdown_title, countdown_time, status, family_info, like_count
      )
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    `, values);
  }

  success(res);
}

async function handleGetFamily(req, res) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  const result = await query(`
    select *
    from ${TABLES.family}
    where user_id = $1
    limit 1
  `, [auth.user.id]);
  success(res, result.rows[0] ? camelizeRow(result.rows[0]) : null);
}

async function handleGetAdminFamily(req, res) {
  const result = await query(`
    select *
    from ${TABLES.family}
    where user_id = $1
      and status = true
    limit 1
  `, [DEFAULTS.adminUserId]);
  if (!result.rows[0]) {
    fail(res, '请初始化表白墙');
    return;
  }
  success(res, camelizeRow(result.rows[0]));
}

async function handleListRandomFamily(req, res, params) {
  const size = Math.max(toInt(params.size, 10), 1);
  const result = await query(`
    select *
    from ${TABLES.family}
    where status = true
    order by random()
    limit $1
  `, [size]);
  success(res, await loadFamilyVOs(result.rows));
}

async function handleListFamily(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const page = getPageParams(body, 10);
  const conditions = ['1 = 1'];
  const params = [];
  const status = toBool(body.status, null);
  if (status !== null) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }
  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.family}
    where ${whereSql}
  `, params);
  const listParams = params.concat([page.size, page.offset]);
  const rowsResult = await query(`
    select *
    from ${TABLES.family}
    where ${whereSql}
    order by create_time desc
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);
  success(res, buildPageResult(rowsResult.rows.map(camelizeRow), Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleDeleteFamily(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`delete from ${TABLES.family} where id = $1`, [toInt(params.id)]);
  success(res);
}

async function handleChangeLoveStatus(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`
    update ${TABLES.family}
    set status = $1,
        update_time = now()
    where id = $2
  `, [toBool(params.flag, false), toInt(params.id)]);
  success(res);
}

async function handleListResourcePath(req, res, body) {
  const optionalAuth = await getOptionalAuth(req);
  const page = getPageParams(body, 10);
  const params = [];
  const conditions = ['1 = 1'];

  if (notEmpty(body.resourceType)) {
    params.push(body.resourceType);
    conditions.push(`type = $${params.length}`);
  }
  if (notEmpty(body.classify)) {
    params.push(body.classify);
    conditions.push(`classify = $${params.length}`);
  }

  const status = toBool(body.status, null);
  const canSeeAll = optionalAuth && optionalAuth.payload.scope === 'admin' && optionalAuth.user.user_type === USER_TYPES.boss;
  if (!canSeeAll) {
    conditions.push('status = true');
  } else if (status !== null) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }

  let orderBy = 'create_time desc';
  if (notEmpty(body.order)) {
    const allowedColumns = new Set(['createTime', 'title', 'classify']);
    if (allowedColumns.has(body.order)) {
      const column = body.order === 'createTime' ? 'create_time' : body.order.toLowerCase();
      orderBy = `${column} ${toBool(body.desc, true) ? 'desc' : 'asc'}`;
    }
  }

  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.resourcePath}
    where ${whereSql}
  `, params);
  const listParams = params.concat([page.size, page.offset]);
  const rowsResult = await query(`
    select *
    from ${TABLES.resourcePath}
    where ${whereSql}
    order by ${orderBy}
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);
  success(res, buildPageResult(rowsResult.rows.map(camelizeRow), Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleSaveResourcePath(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  if (!notEmpty(body.title) || !notEmpty(body.type)) {
    fail(res, '标题和资源类型不能为空！');
    return;
  }
  const remark = body.type === RESOURCE_TYPES.lovePhoto ? String(DEFAULTS.adminUserId) : (body.remark || null);
  await query(`
    insert into ${TABLES.resourcePath} (
      title, classify, cover, url, introduction, type, status, remark
    )
    values ($1, $2, $3, $4, $5, $6, $7, $8)
  `, [
    body.title,
    body.classify || null,
    body.cover || null,
    body.url || null,
    body.introduction || null,
    body.type,
    toBool(body.status, true),
    remark
  ]);
  success(res);
}

async function handleUpdateResourcePath(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  if (!body.id || !notEmpty(body.title) || !notEmpty(body.type)) {
    fail(res, '标题和资源类型不能为空！');
    return;
  }
  const remark = body.type === RESOURCE_TYPES.lovePhoto ? String(DEFAULTS.adminUserId) : (body.remark || null);
  await query(`
    update ${TABLES.resourcePath}
    set title = $1,
        classify = $2,
        cover = $3,
        url = $4,
        introduction = $5,
        type = $6,
        status = $7,
        remark = $8
    where id = $9
  `, [
    body.title,
    body.classify || null,
    body.cover || null,
    body.url || null,
    body.introduction || null,
    body.type,
    toBool(body.status, true),
    remark,
    toInt(body.id)
  ]);
  success(res);
}

async function handleDeleteResourcePath(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`delete from ${TABLES.resourcePath} where id = $1`, [toInt(params.id)]);
  success(res);
}

async function handleListFunny(req, res) {
  const result = await query(`
    select classify, count(*)::int as count
    from ${TABLES.resourcePath}
    where status = true
      and type = $1
    group by classify
    order by classify asc
  `, [RESOURCE_TYPES.funny]);
  success(res, result.rows);
}

async function handleListCollect(req, res) {
  const result = await query(`
    select *
    from ${TABLES.resourcePath}
    where status = true
      and type = $1
    order by title asc
  `, [RESOURCE_TYPES.favorites]);
  const grouped = {};
  result.rows.map(camelizeRow).forEach((item) => {
    if (!grouped[item.classify]) {
      grouped[item.classify] = [];
    }
    grouped[item.classify].push(item);
  });
  success(res, grouped);
}

async function handleListFriend(req, res) {
  const result = await query(`
    select *
    from ${TABLES.resourcePath}
    where status = true
      and type = $1
    order by create_time asc
  `, [RESOURCE_TYPES.friendUrl]);
  const grouped = {};
  result.rows.map(camelizeRow).forEach((item) => {
    if (!grouped[item.classify]) {
      grouped[item.classify] = [];
    }
    grouped[item.classify].push(item);
  });
  success(res, grouped);
}

async function handleSaveFriend(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  if (!notEmpty(body.title) || !notEmpty(body.cover) || !notEmpty(body.url) || !notEmpty(body.introduction)) {
    fail(res, '信息不全！');
    return;
  }
  await query(`
    insert into ${TABLES.resourcePath} (
      title, classify, cover, url, introduction, type, status, remark
    )
    values ($1, $2, $3, $4, $5, $6, false, $7)
  `, [
    body.title,
    DEFAULTS.friendClassify,
    body.cover,
    body.url,
    body.introduction,
    RESOURCE_TYPES.friendUrl,
    String(auth.user.id)
  ]);
  success(res);
}

async function handleListAdminLovePhoto(req, res) {
  const result = await query(`
    select classify, count(*)::int as count
    from ${TABLES.resourcePath}
    where status = true
      and remark = $1
      and type = $2
    group by classify
    order by classify asc
  `, [String(DEFAULTS.adminUserId), RESOURCE_TYPES.lovePhoto]);
  success(res, result.rows);
}

async function handleListUsers(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const page = getPageParams(body, 10);
  const params = [];
  const conditions = ['deleted = false'];
  const userStatus = toBool(body.userStatus, null);
  if (userStatus !== null) {
    params.push(userStatus);
    conditions.push(`user_status = $${params.length}`);
  }
  if (body.userType !== null && typeof body.userType !== 'undefined' && body.userType !== '') {
    params.push(toInt(body.userType));
    conditions.push(`user_type = $${params.length}`);
  }
  if (body.userLv !== null && typeof body.userLv !== 'undefined' && body.userLv !== '') {
    params.push(toInt(body.userLv));
    conditions.push(`user_lv = $${params.length}`);
  }
  if (notEmpty(body.searchKey)) {
    const pattern = getSearchPattern(body.searchKey);
    params.push(pattern, pattern, pattern);
    conditions.push(`(username ilike $${params.length - 2} or phone_number ilike $${params.length - 1} or email ilike $${params.length})`);
  }

  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.user}
    where ${whereSql}
  `, params);
  const listParams = params.concat([page.size, page.offset]);
  const rowsResult = await query(`
    select *
    from ${TABLES.user}
    where ${whereSql}
    order by create_time desc
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);
  const records = rowsResult.rows.map((row) => {
    const user = camelizeRow(row);
    user.password = null;
    user.openId = null;
    return user;
  });
  success(res, buildPageResult(records, Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleChangeUserStatus(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const userId = toInt(params.userId);
  if (userId === DEFAULTS.adminUserId) {
    fail(res, '站长状态不能修改！');
    return;
  }
  await query(`
    update ${TABLES.user}
    set user_status = $1,
        update_time = now(),
        update_by = $3
    where id = $2
  `, [toBool(params.flag, false), userId, auth.user.username]);
  success(res);
}

async function handleChangeUserAdmire(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`
    update ${TABLES.user}
    set admire = $1,
        update_time = now(),
        update_by = $3
    where id = $2
  `, [params.admire || null, toInt(params.userId), auth.user.username]);
  success(res);
}

async function handleChangeUserType(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const userId = toInt(params.userId);
  if (userId === DEFAULTS.adminUserId) {
    fail(res, '站长类型不能修改！');
    return;
  }
  await query(`
    update ${TABLES.user}
    set user_type = $1,
        update_time = now(),
        update_by = $3
    where id = $2
  `, [toInt(params.userType), userId, auth.user.username]);
  success(res);
}

async function handleChangeUserLv(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const userId = toInt(params.userId);
  if (userId === DEFAULTS.adminUserId) {
    fail(res, '站长等级不能修改！');
    return;
  }
  await query(`
    update ${TABLES.user}
    set user_lv = $1,
        update_time = now(),
        update_by = $3
    where id = $2
  `, [toInt(params.userLv), userId, auth.user.username]);
  success(res);
}

async function handleLogin(req, res, body) {
  const isAdmin = toBool(body.isAdmin, false);
  const account = body.account;
  const encryptedPassword = body.password;
  if (!notEmpty(account) || !notEmpty(encryptedPassword)) {
    fail(res, '账号/密码错误，请重新输入！');
    return;
  }

  let plainPassword = '';
  try {
    plainPassword = decryptText(encryptedPassword);
  } catch (error) {
    fail(res, '账号/密码错误，请重新输入！');
    return;
  }

  const result = await query(`
    select *
    from ${TABLES.user}
    where deleted = false
      and (
        username = $1
        or email = $1
        or phone_number = $1
      )
      and password = $2
    limit 1
  `, [String(account).trim(), md5Text(plainPassword)]);

  const user = result.rows[0];
  if (!user) {
    fail(res, '账号/密码错误，请重新输入！');
    return;
  }

  if (!user.user_status) {
    fail(res, '账号被冻结！');
    return;
  }

  if (isAdmin && user.user_type > USER_TYPES.admin) {
    fail(res, '请输入管理员账号！');
    return;
  }

  const accessToken = signToken(user, isAdmin ? 'admin' : 'user');
  success(res, toUserVO(user, accessToken, isAdmin));
}

async function handleToken(req, res, body) {
  if (!notEmpty(body.userToken)) {
    unauthorized(res);
    return;
  }
  let rawToken = '';
  try {
    rawToken = decryptText(body.userToken);
  } catch (error) {
    unauthorized(res);
    return;
  }
  req.headers.authorization = rawToken;
  const auth = await getCurrentUser(req);
  if (!auth) {
    unauthorized(res);
    return;
  }
  success(res, toUserVO(auth.user, rawToken, auth.payload.scope === 'admin'));
}

async function handleLogout(req, res) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  success(res);
}

async function handleRegist(req, res, body) {
  if (!notEmpty(body.username) || !notEmpty(body.password)) {
    fail(res, '请输入用户名或密码！');
    return;
  }
  if ((!notEmpty(body.phoneNumber) && !notEmpty(body.email)) || (notEmpty(body.phoneNumber) && notEmpty(body.email))) {
    fail(res, '请输入邮箱或手机号！');
    return;
  }
  if (!notEmpty(body.code)) {
    fail(res, '验证码错误！');
    return;
  }

  let plainPassword = '';
  try {
    plainPassword = decryptText(body.password);
  } catch (error) {
    fail(res, '账号/密码错误，请重新输入！');
    return;
  }

  const place = body.phoneNumber || body.email;
  const flag = body.phoneNumber ? 1 : 2;
  const verifyRecord = await verifyCode(place, flag, body.code, null);
  if (!verifyRecord) {
    fail(res, '验证码错误！');
    return;
  }

  const usernameResult = await query(`
    select count(*)::int as total
    from ${TABLES.user}
    where username = $1 and deleted = false
  `, [body.username]);
  if (Number(usernameResult.rows[0]?.total || 0) > 0) {
    fail(res, '用户名重复！');
    return;
  }

  if (body.phoneNumber) {
    const phoneResult = await query(`
      select count(*)::int as total
      from ${TABLES.user}
      where phone_number = $1 and deleted = false
    `, [body.phoneNumber]);
    if (Number(phoneResult.rows[0]?.total || 0) > 0) {
      fail(res, '手机号重复！');
      return;
    }
  }

  if (body.email) {
    const emailResult = await query(`
      select count(*)::int as total
      from ${TABLES.user}
      where email = $1 and deleted = false
    `, [body.email]);
    if (Number(emailResult.rows[0]?.total || 0) > 0) {
      fail(res, '邮箱重复！');
      return;
    }
  }

  const webInfo = await loadWebInfoRow();
  const avatar = getRandomAvatar(webInfo, req, `${body.username}-${place}`);

  const user = await withTransaction(async (client) => {
    const insertResult = await client.query(`
      insert into ${TABLES.user} (
        username, password, phone_number, email, user_status, gender, avatar, user_type, user_lv, subscribe, deleted
      )
      values ($1, $2, $3, $4, true, 0, $5, $6, $7, $8, false)
      returning *
    `, [
      body.username.trim(),
      md5Text(plainPassword),
      body.phoneNumber || null,
      body.email || null,
      avatar,
      USER_TYPES.user,
      1,
      '[]'
    ]);

    await client.query(`
      insert into ${TABLES.weiYan} (user_id, like_count, content, type, is_public)
      values ($1, 0, '到此一游', $2, true)
    `, [insertResult.rows[0].id, WEIYAN_TYPES.friend]);

    await client.query(`
      delete from ${TABLES.verificationCode}
      where id = $1
    `, [verifyRecord.id]);

    return insertResult.rows[0];
  });

  const accessToken = signToken(user, 'user');
  success(res, toUserVO(user, accessToken));
}

async function handleUpdateUserInfo(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  const updateFields = [];
  const values = [];

  if (notEmpty(body.username)) {
    const existsResult = await query(`
      select count(*)::int as total
      from ${TABLES.user}
      where username = $1
        and id <> $2
        and deleted = false
    `, [body.username.trim(), auth.user.id]);
    if (Number(existsResult.rows[0]?.total || 0) > 0) {
      fail(res, '用户名重复！');
      return;
    }
    values.push(body.username.trim());
    updateFields.push(`username = $${values.length}`);
  }
  if (typeof body.gender !== 'undefined') {
    values.push(toInt(body.gender, 0));
    updateFields.push(`gender = $${values.length}`);
  }
  if (typeof body.avatar !== 'undefined') {
    values.push(body.avatar || null);
    updateFields.push(`avatar = $${values.length}`);
  }
  if (typeof body.introduction !== 'undefined') {
    values.push(body.introduction || null);
    updateFields.push(`introduction = $${values.length}`);
  }
  if (updateFields.length === 0) {
    success(res, toUserVO(auth.user, auth.token));
    return;
  }
  values.push(auth.user.username);
  updateFields.push(`update_by = $${values.length}`);
  values.push(auth.user.id);
  await query(`
    update ${TABLES.user}
    set ${updateFields.join(', ')},
        update_time = now()
    where id = $${values.length}
  `, values);
  const user = await loadUserById(auth.user.id);
  success(res, toUserVO(user, auth.token));
}

async function handleSendCode(req, res, params, mode) {
  let place = params.place;
  let flag = toInt(params.flag);
  let userId = null;

  if (mode === 'self') {
    const auth = await requirePermission(req, res, USER_TYPES.user);
    if (!auth) {
      return;
    }
    userId = auth.user.id;
    if (flag === 1) {
      place = auth.user.phone_number;
      if (!notEmpty(place)) {
        fail(res, '请先绑定手机号！');
        return;
      }
    } else if (flag === 2) {
      place = auth.user.email;
      if (!notEmpty(place)) {
        fail(res, '请先绑定邮箱！');
        return;
      }
    } else {
      fail(res, '参数错误！');
      return;
    }
  } else if (mode === 'bind') {
    const auth = await requirePermission(req, res, USER_TYPES.user);
    if (!auth) {
      return;
    }
    userId = auth.user.id;
    if (!notEmpty(place) || !flag) {
      fail(res, '参数错误！');
      return;
    }
  } else if (!notEmpty(place) || !flag) {
    fail(res, '参数错误！');
    return;
  }

  const code = createDebugCode();
  await saveVerificationCode(place, flag, code, userId);
  logVerificationCode(place, flag, code);
  success(res, process.env.NODE_ENV === 'development' ? { debugCode: code } : null);
}

async function handleUpdateSecretInfo(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  const flag = toInt(body.flag);
  let plainPassword = '';
  try {
    plainPassword = decryptText(body.password);
  } catch (error) {
    fail(res, '密码错误！');
    return;
  }

  if ((flag === 1 || flag === 2) && md5Text(plainPassword) !== auth.user.password) {
    fail(res, '密码错误！');
    return;
  }

  if ((flag === 1 || flag === 2) && !notEmpty(body.code)) {
    fail(res, '请输入验证码！');
    return;
  }

  if (flag === 1 || flag === 2) {
    const place = body.place;
    const verifyRecord = await verifyCode(place, flag, body.code, auth.user.id);
    if (!verifyRecord) {
      fail(res, '验证码错误！');
      return;
    }
    const duplicateField = flag === 1 ? 'phone_number' : 'email';
    const duplicateResult = await query(`
      select count(*)::int as total
      from ${TABLES.user}
      where ${duplicateField} = $1
        and id <> $2
        and deleted = false
    `, [place, auth.user.id]);
    if (Number(duplicateResult.rows[0]?.total || 0) > 0) {
      fail(res, flag === 1 ? '手机号重复！' : '邮箱重复！');
      return;
    }
    await query(`
      update ${TABLES.user}
      set ${duplicateField} = $1,
          update_time = now(),
          update_by = $3
      where id = $2
    `, [place, auth.user.id, auth.user.username]);
    await removeVerificationCodeById(verifyRecord.id);
  } else if (flag === 3) {
    if (md5Text(body.place || '') !== auth.user.password) {
      fail(res, '密码错误！');
      return;
    }
    await query(`
      update ${TABLES.user}
      set password = $1,
          update_time = now(),
          update_by = $3
      where id = $2
    `, [md5Text(plainPassword), auth.user.id, auth.user.username]);
  } else {
    fail(res, '参数错误！');
    return;
  }

  const user = await loadUserById(auth.user.id);
  success(res, toUserVO(user, auth.token));
}

async function handleUpdateForForgetPassword(req, res, body) {
  const place = body.place;
  const flag = toInt(body.flag);
  if (!notEmpty(place) || !flag || !notEmpty(body.code) || !notEmpty(body.password)) {
    fail(res, '参数错误！');
    return;
  }
  const verifyRecord = await verifyCode(place, flag, body.code, null);
  if (!verifyRecord) {
    fail(res, '验证码错误！');
    return;
  }

  let plainPassword = '';
  try {
    plainPassword = decryptText(body.password);
  } catch (error) {
    fail(res, '验证码错误！');
    return;
  }

  const field = flag === 1 ? 'phone_number' : 'email';
  const userResult = await query(`
    select *
    from ${TABLES.user}
    where ${field} = $1
      and deleted = false
    limit 1
  `, [place]);
  const user = userResult.rows[0];
  if (!user) {
    fail(res, flag === 1 ? '该手机号未绑定账号！' : '该邮箱未绑定账号！');
    return;
  }
  if (!user.user_status) {
    fail(res, '账号被冻结！');
    return;
  }

  await query(`
    update ${TABLES.user}
    set password = $1,
        update_time = now()
    where id = $2
  `, [md5Text(plainPassword), user.id]);
  await removeVerificationCodeById(verifyRecord.id);
  success(res);
}

async function handleSubscribe(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }

  const labelId = toInt(params.labelId);
  const flag = toBool(params.flag, false);
  const subscriptions = parseJsonArray(auth.user.subscribe, []);
  const nextSubscriptions = flag
    ? Array.from(new Set(subscriptions.concat([labelId])))
    : subscriptions.filter((item) => Number(item) !== labelId);

  await query(`
    update ${TABLES.user}
    set subscribe = $1,
        update_time = now(),
        update_by = $3
    where id = $2
  `, [JSON.stringify(nextSubscriptions), auth.user.id, auth.user.username]);
  const user = await loadUserById(auth.user.id);
  success(res, toUserVO(user, auth.token));
}

async function handleUploadResource(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }

  const file = body.files?.file;
  const fields = body.fields || {};
  if (!file || !notEmpty(fields.type) || !notEmpty(fields.relativePath)) {
    fail(res, '文件和资源类型和资源路径不能为空！');
    return;
  }

  const savedPath = await storeFile(file, fields.relativePath);

  await query(`
    insert into ${TABLES.resource} (
      user_id, type, path, size, original_name, mime_type, status, store_type
    )
    values ($1, $2, $3, $4, $5, $6, true, $7)
  `, [
    auth.user.id,
    fields.type,
    savedPath,
    toInt(file.size, 0),
    fields.originalName || file.originalFilename || null,
    file.mimetype || null,
    fields.storeType || DEFAULTS.defaultStoreType
  ]);

  if (file.filepath) {
    fs.promises.unlink(file.filepath).catch(() => {});
  }

  success(res, savedPath);
}

async function handleSaveResource(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.user);
  if (!auth) {
    return;
  }
  if (!notEmpty(body.type) || !notEmpty(body.path)) {
    fail(res, '资源类型和资源路径不能为空！');
    return;
  }
  await query(`
    insert into ${TABLES.resource} (
      user_id, type, path, size, original_name, mime_type, status, store_type
    )
    values ($1, $2, $3, $4, $5, $6, true, $7)
  `, [
    auth.user.id,
    body.type,
    body.path,
    toInt(body.size, 0),
    body.originalName || null,
    body.mimeType || null,
    body.storeType || DEFAULTS.defaultStoreType
  ]);
  success(res);
}

async function handleDeleteResource(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const path = body.path || body.queryPath;
  if (!notEmpty(path)) {
    fail(res, '文件不存在！');
    return;
  }
  await query(`delete from ${TABLES.resource} where path = $1`, [path]);
  success(res);
}

async function handleListResource(req, res, body) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  const page = getPageParams(body, 10);
  const params = [];
  const conditions = ['1 = 1'];
  if (notEmpty(body.resourceType)) {
    params.push(body.resourceType);
    conditions.push(`type = $${params.length}`);
  }
  const whereSql = conditions.join(' and ');
  const totalResult = await query(`
    select count(*)::int as total
    from ${TABLES.resource}
    where ${whereSql}
  `, params);
  const listParams = params.concat([page.size, page.offset]);
  const rowsResult = await query(`
    select *
    from ${TABLES.resource}
    where ${whereSql}
    order by create_time desc
    limit $${listParams.length - 1}
    offset $${listParams.length}
  `, listParams);
  success(res, buildPageResult(rowsResult.rows.map(camelizeRow), Number(totalResult.rows[0]?.total || 0), page.current, page.size));
}

async function handleChangeResourceStatus(req, res, params) {
  const auth = await requirePermission(req, res, USER_TYPES.boss);
  if (!auth) {
    return;
  }
  await query(`
    update ${TABLES.resource}
    set status = $1
    where id = $2
  `, [toBool(params.flag, false), toInt(params.id)]);
  success(res);
}

async function handleGetQiniuToken(req, res) {
  fail(res, 'Vercel 方案默认使用本地上传接口或 Vercel Blob，不再生成七牛云上传凭证。');
}

const routes = {
  'GET /sysConfig/listSysConfig': handleListSysConfig,
  'GET /sysConfig/listConfig': handleListConfig,
  'POST /sysConfig/saveOrUpdateConfig': handleSaveOrUpdateConfig,
  'GET /sysConfig/deleteConfig': handleDeleteConfig,

  'GET /webInfo/getWebInfo': handleGetWebInfo,
  'GET /admin/webInfo/getAdminWebInfo': handleGetAdminWebInfo,
  'POST /webInfo/updateWebInfo': handleUpdateWebInfo,
  'GET /webInfo/getHistoryInfo': handleGetHistoryInfo,
  'GET /webInfo/getAdmire': handleGetAdmire,
  'GET /webInfo/getWaifuJson': handleGetWaifuJson,
  'GET /webInfo/getSortInfo': handleGetSortInfo,
  'GET /webInfo/listSortAndLabel': handleListSortAndLabel,
  'POST /webInfo/saveSort': handleSaveSort,
  'POST /webInfo/updateSort': handleUpdateSort,
  'GET /webInfo/deleteSort': handleDeleteSort,
  'POST /webInfo/saveLabel': handleSaveLabel,
  'POST /webInfo/updateLabel': handleUpdateLabel,
  'GET /webInfo/deleteLabel': handleDeleteLabel,

  'POST /article/listArticle': handleListArticle,
  'GET /article/listSortArticle': handleListSortArticle,
  'GET /article/getArticleById': handleGetArticleById,
  'POST /article/saveArticle': handleSaveArticle,
  'POST /article/updateArticle': handleUpdateArticle,
  'GET /article/deleteArticle': handleDeleteArticle,
  'POST /admin/article/user/list': (req, res, body) => listAdminArticles(req, res, body, false),
  'POST /admin/article/boss/list': (req, res, body) => listAdminArticles(req, res, body, true),
  'GET /admin/article/getArticleById': handleGetArticleByIdForAdmin,
  'GET /admin/article/changeArticleStatus': handleChangeArticleStatus,

  'POST /comment/saveComment': handleSaveComment,
  'GET /comment/getCommentCount': handleGetCommentCount,
  'POST /comment/listComment': handleListComment,
  'GET /comment/deleteComment': handleDeleteComment,
  'POST /admin/comment/user/list': (req, res, body) => listAdminComments(req, res, body, false),
  'POST /admin/comment/boss/list': (req, res, body) => listAdminComments(req, res, body, true),
  'GET /admin/comment/user/deleteComment': (req, res, params) => handleDeleteAdminComment(req, res, params, false),
  'GET /admin/comment/boss/deleteComment': (req, res, params) => handleDeleteAdminComment(req, res, params, true),

  'GET /webInfo/listTreeHole': handleListTreeHole,
  'POST /webInfo/saveTreeHole': handleSaveTreeHole,
  'GET /webInfo/deleteTreeHole': handleDeleteTreeHole,
  'POST /admin/treeHole/boss/list': handleListBossTreeHole,

  'POST /weiYan/listWeiYan': handleListWeiYan,
  'POST /weiYan/saveWeiYan': handleSaveWeiYan,
  'GET /weiYan/deleteWeiYan': handleDeleteWeiYan,
  'POST /weiYan/saveNews': handleSaveNews,
  'POST /weiYan/listNews': handleListNews,

  'POST /family/saveFamily': handleSaveFamily,
  'GET /family/getFamily': handleGetFamily,
  'GET /family/getAdminFamily': handleGetAdminFamily,
  'GET /family/listRandomFamily': handleListRandomFamily,
  'POST /family/listFamily': handleListFamily,
  'GET /family/deleteFamily': handleDeleteFamily,
  'GET /family/changeLoveStatus': handleChangeLoveStatus,

  'GET /webInfo/listAdminLovePhoto': handleListAdminLovePhoto,
  'POST /webInfo/listResourcePath': handleListResourcePath,
  'POST /webInfo/saveResourcePath': handleSaveResourcePath,
  'POST /webInfo/updateResourcePath': handleUpdateResourcePath,
  'GET /webInfo/deleteResourcePath': handleDeleteResourcePath,
  'GET /webInfo/listFunny': handleListFunny,
  'GET /webInfo/listFriend': handleListFriend,
  'POST /webInfo/saveFriend': handleSaveFriend,
  'GET /webInfo/listCollect': handleListCollect,

  'POST /admin/user/list': handleListUsers,
  'GET /admin/user/changeUserStatus': handleChangeUserStatus,
  'GET /admin/user/changeUserAdmire': handleChangeUserAdmire,
  'GET /admin/user/changeUserType': handleChangeUserType,
  'GET /admin/user/changeUserLv': handleChangeUserLv,

  'POST /user/login': handleLogin,
  'POST /user/token': handleToken,
  'GET /user/logout': handleLogout,
  'POST /user/regist': handleRegist,
  'POST /user/updateUserInfo': handleUpdateUserInfo,
  'GET /user/getCode': (req, res, params) => handleSendCode(req, res, params, 'self'),
  'GET /user/getCodeForBind': (req, res, params) => handleSendCode(req, res, params, 'bind'),
  'GET /user/getCodeForForgetPassword': (req, res, params) => handleSendCode(req, res, params, 'public'),
  'POST /user/updateSecretInfo': handleUpdateSecretInfo,
  'POST /user/updateForForgetPassword': handleUpdateForForgetPassword,
  'GET /user/subscribe': handleSubscribe,

  'POST /resource/upload': handleUploadResource,
  'POST /resource/saveResource': handleSaveResource,
  'POST /resource/deleteResource': handleDeleteResource,
  'POST /resource/listResource': handleListResource,
  'GET /resource/changeResourceStatus': handleChangeResourceStatus,

  'GET /qiniu/getUpToken': handleGetQiniuToken
};

async function handleApiRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const routePath = getRoutePath(req);
  const params = getQueryParams(req);
  const body = req.method === 'GET' || req.method === 'HEAD'
    ? {}
    : await parseRequestBody(req);

  const normalizedParams = {
    ...params,
    ...(body || {})
  };

  if ((req.method === 'GET' || req.method === 'HEAD') && routePath === '/') {
    success(res, {
      service: 'KAIVI Node API',
      status: 'ok',
      mode: 'postgresql',
      apiBase: '/api',
      frontend: '/',
      endpoints: [
        '/api/webInfo/getWebInfo',
        '/api/article/listArticle',
        '/api/user/login'
      ]
    });
    return;
  }

  const routeKey = `${req.method.toUpperCase()} ${routePath}`;
  const handler = routes[routeKey];
  if (!handler) {
    if (Object.keys(routes).some((key) => key.endsWith(` ${routePath}`))) {
      methodNotAllowed(res);
      return;
    }
    notFound(res);
    return;
  }

  try {
    await handler(req, res, normalizedParams);
  } catch (error) {
    console.error('[poetize-api]', routeKey, error);
    fail(res, error.message || '服务异常，请稍后再试！');
  }
}

module.exports = {
  handleApiRequest
};
