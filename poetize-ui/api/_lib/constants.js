const TABLES = {
  user: 'poetize_user',
  article: 'poetize_article',
  comment: 'poetize_comment',
  sort: 'poetize_sort',
  label: 'poetize_label',
  treeHole: 'poetize_tree_hole',
  weiYan: 'poetize_wei_yan',
  webInfo: 'poetize_web_info',
  resourcePath: 'poetize_resource_path',
  resource: 'poetize_resource',
  historyInfo: 'poetize_history_info',
  sysConfig: 'poetize_sys_config',
  family: 'poetize_family',
  verificationCode: 'poetize_verification_code'
};

const COMMENT_TYPES = {
  article: 'article',
  message: 'message',
  jotting: 'jotting',
  love: 'love'
};

const VIEW_TYPES = {
  password: 'password',
  userLv: 'userLv',
  login: 'login',
  public: 'public'
};

const RESOURCE_TYPES = {
  friendUrl: 'friendUrl',
  funny: 'funny',
  favorites: 'favorites',
  lovePhoto: 'lovePhoto'
};

const WEIYAN_TYPES = {
  friend: 'friend',
  news: 'news'
};

const USER_TYPES = {
  boss: 0,
  admin: 1,
  user: 2
};

const STATUS = {
  enable: true,
  disable: false,
  public: true,
  private: false
};

const DEFAULTS = {
  adminUserId: 1,
  commentSummaryLength: 80,
  articleViewTips: '加密文章',
  treeHoleCount: 100,
  friendClassify: '🥇友情链接',
  webStaticResourcePrefix: '/',
  defaultStoreType: 'local',
  fallbackAvatar: '/poetize.jpg',
  verifyExpiresMinutes: 5
};

module.exports = {
  TABLES,
  COMMENT_TYPES,
  VIEW_TYPES,
  RESOURCE_TYPES,
  WEIYAN_TYPES,
  USER_TYPES,
  STATUS,
  DEFAULTS
};
