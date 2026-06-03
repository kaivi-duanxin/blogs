const http = require('node:http');
const { URL } = require('node:url');
const { loadLocalEnv } = require('./load-env');

loadLocalEnv();

const { getRoutePath, getQueryParams, parseRequestBody } = require('../api/_lib/request');
const { success, fail, notFound } = require('../api/_lib/response');
const { decryptText, md5Text } = require('../api/_lib/crypto');
const { signToken, toUserVO } = require('../api/_lib/auth');
const { handleApiRequest } = require('../api/_lib/poetize-service');

const port = Number(process.env.LOCAL_API_PORT || 8081);
const host = process.env.LOCAL_API_HOST || '127.0.0.1';
const frontendUrl = 'http://localhost:8080/';

const demoUsers = [
  {
    id: 1,
    username: 'kaivi',
    password: md5Text('aaa'),
    phone_number: '',
    email: '',
    gender: 1,
    avatar: '/poetize.jpg',
    user_lv: 6,
    introduction: 'KAIVI 本地演示账号',
    subscribe: '[]',
    create_time: '2024-01-01 00:00:00',
    update_time: '2024-01-01 00:00:00',
    update_by: 'kaivi',
    user_status: true,
    user_type: 0,
    deleted: false,
    admire: ''
  }
];

const demoState = {
  webInfo: {
    id: 1,
    webName: 'kaivi',
    webTitle: 'KAIVI',
    notices: JSON.stringify([
      '欢迎来到 KAIVI 本地演示模式',
      '当前环境无法直连外部 PostgreSQL，已自动切换为本地示例数据'
    ]),
    footer: '欢迎来到 KAIVI，愿你在这里留下自己的记录。',
    backgroundImage: '',
    avatar: '/poetize.jpg',
    randomAvatar: JSON.stringify(['/poetize.jpg']),
    randomName: JSON.stringify(['KAIVI', 'DemoUser']),
    randomCover: JSON.stringify([
      'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=1600&q=80'
    ]),
    waifuJson: '{}',
    status: true,
    historyAllCount: '128',
    historyDayCount: '12',
    defaultStoreType: 'local'
  },
  sysConfig: {
    'store.type': 'local',
    'local.enable': 'true',
    'qiniu.enable': 'false',
    qiniuUrl: 'https://upload.qiniup.com',
    webStaticResourcePrefix: '/',
    'bar.menu.show': '首页,记录,家,随笔,旅拍,百宝箱,留言,后台',
    friendWebName: 'KAIVI',
    friendUrl: '',
    friendAvatar: '/poetize.jpg',
    friendIntroduction: '这是一个可按需二次开发的博客模板。',
    friendCover: '/poetize.jpg'
  },
  sorts: [
    {
      id: 1,
      sortName: '生活记录',
      sortDescription: '写点日常、想法与收藏',
      sortType: 0,
      priority: 1,
      countOfSort: 2,
      labels: [
        { id: 1, sortId: 1, labelName: '随笔', labelDescription: '轻松记录', countOfLabel: 1 },
        { id: 2, sortId: 1, labelName: '更新', labelDescription: '项目进度', countOfLabel: 1 }
      ]
    },
    {
      id: 2,
      sortName: '开发笔记',
      sortDescription: 'Vercel、Node.js 与 PostgreSQL 改造记录',
      sortType: 1,
      priority: 2,
      countOfSort: 1,
      labels: [
        { id: 3, sortId: 2, labelName: 'Node.js', labelDescription: '服务端改造', countOfLabel: 1 }
      ]
    }
  ],
  articles: [
    {
      id: 1,
      userId: 1,
      sortId: 1,
      labelId: 1,
      articleCover: 'https://images.unsplash.com/photo-1493246318656-5bfd4cfb29b8?auto=format&fit=crop&w=1200&q=80',
      articleTitle: 'KAIVI 本地演示站已启动',
      articleContent: '这是当前仓库的本地演示数据。聊天室已经移除，接口结构已切换到 Node.js + PostgreSQL 方向。',
      videoUrl: '',
      viewCount: 88,
      likeCount: 12,
      commentCount: 2,
      recommendStatus: true,
      commentStatus: true,
      viewType: 'public',
      viewValue: null,
      tips: '',
      createTime: '2026-06-03 15:00:00',
      updateTime: '2026-06-03 15:00:00',
      hasVideo: false
    },
    {
      id: 2,
      userId: 1,
      sortId: 1,
      labelId: 2,
      articleCover: 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=80',
      articleTitle: '默认配置已更新为无聊天室版本',
      articleContent: '导航栏中的“联系我”入口已移除，默认品牌与描述也已经切换为 KAIVI。',
      videoUrl: '',
      viewCount: 66,
      likeCount: 8,
      commentCount: 0,
      recommendStatus: true,
      commentStatus: true,
      viewType: 'public',
      viewValue: null,
      tips: '',
      createTime: '2026-06-03 15:10:00',
      updateTime: '2026-06-03 15:10:00',
      hasVideo: false
    },
    {
      id: 3,
      userId: 1,
      sortId: 2,
      labelId: 3,
      articleCover: 'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=1200&q=80',
      articleTitle: 'API 已适配本地演示与 Vercel 目录结构',
      articleContent: '新增了本地调试脚本、Node API 入口以及 PostgreSQL 初始化脚本，后续可继续连真实数据库验证。',
      videoUrl: '',
      viewCount: 39,
      likeCount: 5,
      commentCount: 1,
      recommendStatus: false,
      commentStatus: true,
      viewType: 'public',
      viewValue: null,
      tips: '',
      createTime: '2026-06-03 15:20:00',
      updateTime: '2026-06-03 15:20:00',
      hasVideo: false
    }
  ],
  resourcePaths: [],
  resources: [],
  treeHoles: [
    { id: 1, avatar: '/poetize.jpg', message: '欢迎来到本地演示模式', createTime: '2026-06-03 15:30:00' }
  ],
  comments: [],
  families: [
    {
      id: 1,
      userId: 1,
      bgCover: 'https://images.unsplash.com/photo-1500534314209-a25ddb2bd429?auto=format&fit=crop&w=1200&q=80',
      manCover: '/poetize.jpg',
      womanCover: '/poetize.jpg',
      manName: 'Kaivi',
      womanName: 'Partner',
      timing: '2000-01-01 00:00:00',
      countdownTitle: '下个版本发布',
      countdownTime: '2026-12-31 00:00:00',
      status: true,
      familyInfo: '本地演示数据',
      likeCount: 0,
      createTime: '2026-06-03 15:00:00',
      updateTime: '2026-06-03 15:00:00'
    }
  ]
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sendRootPage(res) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>KAIVI 本地开发入口</title>
  <style>
    :root {
      color-scheme: light;
      --bg1: #0f172a;
      --bg2: #1e293b;
      --card: rgba(255, 255, 255, 0.92);
      --text: #0f172a;
      --muted: #475569;
      --accent: #14b8a6;
      --accent2: #3b82f6;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background:
        radial-gradient(circle at top left, rgba(20, 184, 166, 0.3), transparent 30%),
        radial-gradient(circle at bottom right, rgba(59, 130, 246, 0.3), transparent 35%),
        linear-gradient(135deg, var(--bg1), var(--bg2));
      color: var(--text);
      padding: 24px;
    }
    .card {
      width: min(720px, 100%);
      background: var(--card);
      border-radius: 24px;
      padding: 32px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.24);
    }
    h1 {
      margin: 0 0 12px;
      font-size: 32px;
    }
    p {
      margin: 0;
      color: var(--muted);
      line-height: 1.7;
      font-size: 16px;
    }
    .status {
      margin: 20px 0 24px;
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 999px;
      background: rgba(20, 184, 166, 0.12);
      color: #0f766e;
      font-weight: 600;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: #10b981;
      box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.14);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin: 24px 0 16px;
    }
    .button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 12px 18px;
      border-radius: 12px;
      text-decoration: none;
      font-weight: 700;
    }
    .primary {
      color: white;
      background: linear-gradient(135deg, var(--accent), var(--accent2));
    }
    .secondary {
      color: var(--text);
      background: rgba(148, 163, 184, 0.15);
    }
    .tips {
      margin-top: 20px;
      padding: 16px 18px;
      border-radius: 16px;
      background: rgba(15, 23, 42, 0.04);
      color: var(--muted);
      line-height: 1.8;
    }
    code {
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.08);
      color: var(--text);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
  </style>
</head>
<body>
  <main class="card">
    <h1>KAIVI 本地开发入口</h1>
    <p>你现在打开的是本地 Node API 端口，它负责接口服务；真正的站点界面运行在前端开发服务器。</p>
    <div class="status"><span class="dot"></span>API 运行正常，正在为你跳转到前端界面</div>
    <div class="actions">
      <a class="button primary" href="${frontendUrl}">打开博客界面</a>
      <a class="button secondary" href="/webInfo/getWebInfo">查看接口示例</a>
    </div>
    <div class="tips">
      前端地址：<code>${frontendUrl}</code><br>
      本地 API：<code>http://${host}:${port}</code><br>
      演示账号：<code>kaivi / aaa</code>
    </div>
  </main>
  <script>
    setTimeout(() => {
      window.location.replace(${JSON.stringify(frontendUrl)});
    }, 900);
  </script>
</body>
</html>`);
}

function buildPage(records, current = 1, size = 10) {
  const safeCurrent = Number(current) > 0 ? Number(current) : 1;
  const safeSize = Number(size) > 0 ? Number(size) : 10;
  const offset = (safeCurrent - 1) * safeSize;
  const pagedRecords = records.slice(offset, offset + safeSize);
  return {
    records: clone(pagedRecords),
    total: records.length,
    size: safeSize,
    current: safeCurrent,
    pages: Math.ceil(records.length / safeSize)
  };
}

function sortMap() {
  return new Map(demoState.sorts.map((item) => [item.id, item]));
}

function labelMap() {
  return new Map(demoState.sorts.flatMap((sort) => sort.labels).map((item) => [item.id, item]));
}

function toArticleRecord(article) {
  const sort = sortMap().get(article.sortId);
  const label = labelMap().get(article.labelId);
  return {
    ...clone(article),
    sort: sort ? { id: sort.id, sortName: sort.sortName } : null,
    label: label ? { id: label.id, labelName: label.labelName } : null
  };
}

function groupedSortArticles() {
  const grouped = {};
  demoState.sorts.forEach((sort) => {
    grouped[sort.id] = demoState.articles
      .filter((article) => article.sortId === sort.id)
      .map(toArticleRecord)
      .slice(0, 4);
  });
  return grouped;
}

function listConfigArray() {
  return Object.entries(demoState.sysConfig).map(([configKey, configValue], index) => ({
    id: index + 1,
    configName: configKey,
    configKey,
    configValue,
    configType: '2'
  }));
}

function emptyHistoryInfo() {
  return {
    ip_history_count: 128,
    ip_history_province: [{ province: 'Shanghai', num: 58 }, { province: 'Guangdong', num: 26 }],
    ip_history_ip: [{ ip: '127.0.0.1', num: 36 }, { ip: '192.168.1.8', num: 12 }],
    ip_count_today: 12,
    province_today: [{ province: 'Shanghai', num: 8 }, { province: 'Zhejiang', num: 4 }],
    username_today: [{ username: 'kaivi', avatar: '/poetize.jpg' }],
    ip_count_yest: 9,
    username_yest: [{ username: 'kaivi', avatar: '/poetize.jpg' }]
  };
}

async function handleDemoRequest(req, res, routePath, params, body) {
  const routeKey = `${req.method.toUpperCase()} ${routePath}`;

  if (routeKey === 'GET /webInfo/getWebInfo') {
    success(res, clone(demoState.webInfo));
    return true;
  }

  if (routeKey === 'GET /sysConfig/listSysConfig') {
    success(res, clone(demoState.sysConfig));
    return true;
  }

  if (routeKey === 'GET /sysConfig/listConfig') {
    success(res, listConfigArray());
    return true;
  }

  if (routeKey === 'POST /sysConfig/saveOrUpdateConfig') {
    if (body.configKey) {
      demoState.sysConfig[body.configKey] = body.configValue || '';
    }
    success(res);
    return true;
  }

  if (routeKey === 'GET /sysConfig/deleteConfig') {
    success(res);
    return true;
  }

  if (routeKey === 'GET /webInfo/getSortInfo') {
    success(res, clone(demoState.sorts));
    return true;
  }

  if (routeKey === 'GET /webInfo/listSortAndLabel') {
    success(res, {
      sorts: clone(demoState.sorts),
      labels: clone(demoState.sorts.flatMap((sort) => sort.labels))
    });
    return true;
  }

  if (routeKey === 'GET /article/listSortArticle') {
    success(res, groupedSortArticles());
    return true;
  }

  if (routeKey === 'POST /article/listArticle') {
    const recommendStatus = typeof body.recommendStatus === 'boolean' ? body.recommendStatus : null;
    const sortId = body.sortId ? Number(body.sortId) : null;
    const keyword = String(body.articleSearch || '').trim().toLowerCase();
    let records = demoState.articles.map(toArticleRecord);

    if (recommendStatus !== null) {
      records = records.filter((item) => item.recommendStatus === recommendStatus);
    }
    if (sortId) {
      records = records.filter((item) => item.sortId === sortId);
    }
    if (keyword) {
      records = records.filter((item) => (
        String(item.articleTitle).toLowerCase().includes(keyword)
        || String(item.articleContent).toLowerCase().includes(keyword)
      ));
    }

    success(res, buildPage(records, body.current, body.size));
    return true;
  }

  if (routeKey === 'GET /article/getArticleById' || routeKey === 'GET /admin/article/getArticleById') {
    const articleId = Number(params.id || body.id);
    const article = demoState.articles.find((item) => item.id === articleId) || demoState.articles[0];
    success(res, toArticleRecord(article));
    return true;
  }

  if (routeKey === 'POST /user/login') {
    const account = String(body.account || '').trim();
    let plainPassword = '';
    try {
      plainPassword = decryptText(body.password || '');
    } catch (error) {
      fail(res, '账号/密码错误，请重新输入！');
      return true;
    }

    const user = demoUsers.find((item) => item.username === account);
    if (!user || user.password !== md5Text(plainPassword)) {
      fail(res, '账号/密码错误，请重新输入！');
      return true;
    }

    const isAdmin = Boolean(body.isAdmin);
    const accessToken = signToken(user, isAdmin ? 'admin' : 'user');
    success(res, toUserVO(user, accessToken, isAdmin));
    return true;
  }

  if (routeKey === 'GET /user/logout') {
    success(res);
    return true;
  }

  if (routeKey === 'GET /admin/webInfo/getAdminWebInfo') {
    success(res, clone(demoState.webInfo));
    return true;
  }

  if (routeKey === 'POST /webInfo/updateWebInfo') {
    Object.assign(demoState.webInfo, body || {});
    success(res);
    return true;
  }

  if (routeKey === 'GET /webInfo/getHistoryInfo') {
    success(res, emptyHistoryInfo());
    return true;
  }

  if (routeKey === 'GET /webInfo/getWaifuJson') {
    success(res, {});
    return true;
  }

  if (routeKey === 'GET /webInfo/listTreeHole') {
    success(res, clone(demoState.treeHoles));
    return true;
  }

  if (routeKey === 'POST /admin/treeHole/boss/list') {
    success(res, buildPage(demoState.treeHoles, body.current, body.size));
    return true;
  }

  if (routeKey === 'POST /family/listFamily') {
    success(res, buildPage(demoState.families, body.current, body.size));
    return true;
  }

  if (routeKey === 'GET /family/getFamily' || routeKey === 'GET /family/getAdminFamily') {
    success(res, clone(demoState.families[0]));
    return true;
  }

  if (routeKey === 'GET /family/listRandomFamily') {
    success(res, clone(demoState.families));
    return true;
  }

  if (routeKey === 'POST /admin/user/list') {
    success(res, buildPage(demoUsers.map((user) => ({
      ...toUserVO(user, null, true),
      admire: user.admire || ''
    })), body.current, body.size));
    return true;
  }

  if (routeKey === 'POST /admin/article/user/list' || routeKey === 'POST /admin/article/boss/list') {
    success(res, buildPage(demoState.articles.map(toArticleRecord), body.current, body.size));
    return true;
  }

  if (routeKey === 'POST /admin/comment/user/list' || routeKey === 'POST /admin/comment/boss/list') {
    success(res, buildPage([], body.current, body.size));
    return true;
  }

  if (routeKey === 'POST /resource/listResource') {
    success(res, buildPage(demoState.resources, body.current, body.size));
    return true;
  }

  if (routeKey === 'POST /webInfo/listResourcePath') {
    success(res, buildPage(demoState.resourcePaths, body.current, body.size));
    return true;
  }

  if (routeKey === 'GET /webInfo/listFriend') {
    success(res, []);
    return true;
  }

  if (routeKey === 'GET /webInfo/listCollect' || routeKey === 'GET /webInfo/listFunny' || routeKey === 'GET /webInfo/getAdmire') {
    success(res, []);
    return true;
  }

  if (routeKey === 'POST /weiYan/listWeiYan' || routeKey === 'POST /weiYan/listNews') {
    success(res, buildPage([], body.current, body.size));
    return true;
  }

  if (routeKey === 'GET /comment/getCommentCount') {
    success(res, 0);
    return true;
  }

  if (routeKey === 'POST /comment/listComment') {
    success(res, buildPage([], body.current, body.size));
    return true;
  }

  if (routeKey === 'POST /resource/upload') {
    success(res, '/poetize.jpg');
    return true;
  }

  if (routeKey === 'GET /qiniu/getUpToken') {
    fail(res, '演示模式未启用七牛云上传。');
    return true;
  }

  if (/^(POST|GET) \/(article|comment|family|resource|sysConfig|webInfo|weiYan|admin)\//.test(routeKey)) {
    success(res);
    return true;
  }

  if (routeKey === 'POST /user/regist' || routeKey === 'POST /user/updateUserInfo' || routeKey === 'POST /user/updateSecretInfo' || routeKey === 'POST /user/updateForForgetPassword' || routeKey === 'GET /user/subscribe' || routeKey.startsWith('GET /user/getCode')) {
    success(res);
    return true;
  }

  return false;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${host}:${port}`);
  req.query = Object.fromEntries(url.searchParams.entries());
  const routePath = getRoutePath(req);

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');

  try {
    if ((req.method === 'GET' || req.method === 'HEAD') && routePath === '/') {
      if (String(req.headers.accept || '').includes('text/html')) {
        sendRootPage(res);
        return;
      }
      success(res, {
        service: 'KAIVI Local API',
        status: 'ok',
        mode: process.env.DEMO_MODE === 'true' ? 'demo' : 'postgresql',
        apiBase: '/api',
        frontend: frontendUrl,
        endpoints: [
          '/webInfo/getWebInfo',
          '/article/listArticle',
          '/user/login'
        ]
      });
      return;
    }

    if (process.env.DEMO_MODE === 'true') {
      const params = getQueryParams(req);
      const body = req.method === 'GET' || req.method === 'HEAD'
        ? {}
        : await parseRequestBody(req);
      const normalizedParams = {
        ...params,
        ...(body || {})
      };

      const handled = await handleDemoRequest(req, res, routePath, normalizedParams, normalizedParams);
      if (handled) {
        return;
      }

      notFound(res);
      return;
    }

    await handleApiRequest(req, res);
  } catch (error) {
    console.error('[dev-api]', error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify({
      code: 500,
      message: error.message || '本地 API 启动异常'
    }));
  }
});

server.listen(port, host, () => {
  console.log(`[dev-api] running at http://${host}:${port}`);
  if (process.env.DEMO_MODE === 'true') {
    console.log('[dev-api] demo mode enabled, login account: kaivi / aaa');
  }
});
