DROP TABLE IF EXISTS poetize_verification_code CASCADE;
DROP TABLE IF EXISTS poetize_resource CASCADE;
DROP TABLE IF EXISTS poetize_resource_path CASCADE;
DROP TABLE IF EXISTS poetize_family CASCADE;
DROP TABLE IF EXISTS poetize_history_info CASCADE;
DROP TABLE IF EXISTS poetize_comment CASCADE;
DROP TABLE IF EXISTS poetize_article CASCADE;
DROP TABLE IF EXISTS poetize_label CASCADE;
DROP TABLE IF EXISTS poetize_sort CASCADE;
DROP TABLE IF EXISTS poetize_tree_hole CASCADE;
DROP TABLE IF EXISTS poetize_wei_yan CASCADE;
DROP TABLE IF EXISTS poetize_web_info CASCADE;
DROP TABLE IF EXISTS poetize_sys_config CASCADE;
DROP TABLE IF EXISTS poetize_user CASCADE;

CREATE TABLE poetize_user (
  id SERIAL PRIMARY KEY,
  username VARCHAR(32),
  password VARCHAR(128),
  phone_number VARCHAR(32),
  email VARCHAR(128),
  user_status BOOLEAN NOT NULL DEFAULT TRUE,
  gender SMALLINT DEFAULT 0,
  open_id VARCHAR(128),
  avatar TEXT,
  admire VARCHAR(32),
  subscribe TEXT DEFAULT '[]',
  introduction TEXT,
  user_type SMALLINT NOT NULL DEFAULT 2,
  user_lv SMALLINT NOT NULL DEFAULT 1,
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  update_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  update_by VARCHAR(32),
  deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE UNIQUE INDEX uk_poetize_user_username
  ON poetize_user (username)
  WHERE username IS NOT NULL;

CREATE UNIQUE INDEX uk_poetize_user_email
  ON poetize_user (email)
  WHERE email IS NOT NULL AND email <> '';

CREATE UNIQUE INDEX uk_poetize_user_phone_number
  ON poetize_user (phone_number)
  WHERE phone_number IS NOT NULL AND phone_number <> '';

CREATE TABLE poetize_sort (
  id SERIAL PRIMARY KEY,
  sort_name VARCHAR(32) NOT NULL,
  sort_description VARCHAR(256) NOT NULL,
  sort_type SMALLINT NOT NULL DEFAULT 1,
  priority INTEGER
);

CREATE TABLE poetize_label (
  id SERIAL PRIMARY KEY,
  sort_id INTEGER NOT NULL REFERENCES poetize_sort(id) ON DELETE CASCADE,
  label_name VARCHAR(32) NOT NULL,
  label_description VARCHAR(256) NOT NULL
);

CREATE INDEX idx_poetize_label_sort_id ON poetize_label (sort_id);

CREATE TABLE poetize_article (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES poetize_user(id),
  sort_id INTEGER NOT NULL REFERENCES poetize_sort(id),
  label_id INTEGER NOT NULL REFERENCES poetize_label(id),
  article_cover TEXT,
  article_title VARCHAR(128) NOT NULL,
  article_content TEXT NOT NULL,
  video_url TEXT,
  view_count INTEGER NOT NULL DEFAULT 0,
  like_count INTEGER NOT NULL DEFAULT 0,
  view_type VARCHAR(16) NOT NULL DEFAULT 'public',
  view_value VARCHAR(128),
  tips VARCHAR(128),
  recommend_status BOOLEAN NOT NULL DEFAULT FALSE,
  comment_status BOOLEAN NOT NULL DEFAULT TRUE,
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  update_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  update_by VARCHAR(32),
  deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_poetize_article_sort_deleted ON poetize_article (sort_id, deleted);
CREATE INDEX idx_poetize_article_label_deleted ON poetize_article (label_id, deleted);
CREATE INDEX idx_poetize_article_recommend_deleted ON poetize_article (recommend_status, deleted, create_time DESC);

CREATE TABLE poetize_comment (
  id SERIAL PRIMARY KEY,
  source INTEGER NOT NULL,
  type VARCHAR(32) NOT NULL,
  parent_comment_id INTEGER NOT NULL DEFAULT 0,
  user_id INTEGER NOT NULL REFERENCES poetize_user(id),
  floor_comment_id INTEGER,
  parent_user_id INTEGER,
  like_count INTEGER NOT NULL DEFAULT 0,
  comment_content VARCHAR(1024) NOT NULL,
  comment_info VARCHAR(256),
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_poetize_comment_source_type_parent
  ON poetize_comment (source, type, parent_comment_id, create_time DESC);

CREATE INDEX idx_poetize_comment_source_type_floor
  ON poetize_comment (source, type, floor_comment_id, create_time ASC);

CREATE TABLE poetize_tree_hole (
  id SERIAL PRIMARY KEY,
  avatar TEXT,
  message VARCHAR(64) NOT NULL,
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE poetize_wei_yan (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES poetize_user(id),
  like_count INTEGER NOT NULL DEFAULT 0,
  content VARCHAR(1024) NOT NULL,
  type VARCHAR(32) NOT NULL,
  source INTEGER,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_poetize_wei_yan_public_type
  ON poetize_wei_yan (type, is_public, create_time DESC);

CREATE TABLE poetize_web_info (
  id SERIAL PRIMARY KEY,
  web_name VARCHAR(32) NOT NULL,
  web_title VARCHAR(512) NOT NULL,
  notices TEXT,
  footer VARCHAR(256) NOT NULL,
  background_image TEXT,
  avatar TEXT NOT NULL,
  random_avatar TEXT,
  random_name TEXT,
  random_cover TEXT,
  waifu_json TEXT,
  status BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE poetize_resource_path (
  id SERIAL PRIMARY KEY,
  title VARCHAR(64) NOT NULL,
  classify VARCHAR(32),
  cover TEXT,
  url TEXT,
  introduction VARCHAR(1024),
  type VARCHAR(32) NOT NULL,
  status BOOLEAN NOT NULL DEFAULT TRUE,
  remark TEXT,
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_poetize_resource_path_type_status
  ON poetize_resource_path (type, status, create_time DESC);

CREATE TABLE poetize_resource (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES poetize_user(id),
  type VARCHAR(64) NOT NULL,
  path TEXT NOT NULL,
  size BIGINT,
  original_name TEXT,
  mime_type VARCHAR(256),
  status BOOLEAN NOT NULL DEFAULT TRUE,
  store_type VARCHAR(16),
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uk_poetize_resource_path ON poetize_resource (path);
CREATE INDEX idx_poetize_resource_type_status ON poetize_resource (type, status, create_time DESC);

CREATE TABLE poetize_history_info (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES poetize_user(id),
  ip VARCHAR(128) NOT NULL,
  nation VARCHAR(64),
  province VARCHAR(64),
  city VARCHAR(64),
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_poetize_history_info_create_time ON poetize_history_info (create_time DESC);
CREATE INDEX idx_poetize_history_info_province ON poetize_history_info (province);

CREATE TABLE poetize_sys_config (
  id SERIAL PRIMARY KEY,
  config_name VARCHAR(128) NOT NULL,
  config_key VARCHAR(64) NOT NULL,
  config_value TEXT,
  config_type CHAR(1) NOT NULL
);

CREATE UNIQUE INDEX uk_poetize_sys_config_key ON poetize_sys_config (config_key);

CREATE TABLE poetize_family (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES poetize_user(id),
  bg_cover TEXT NOT NULL,
  man_cover TEXT NOT NULL,
  woman_cover TEXT NOT NULL,
  man_name VARCHAR(32) NOT NULL,
  woman_name VARCHAR(32) NOT NULL,
  timing VARCHAR(32) NOT NULL,
  countdown_title VARCHAR(32),
  countdown_time VARCHAR(32),
  status BOOLEAN NOT NULL DEFAULT TRUE,
  family_info VARCHAR(1024),
  like_count INTEGER NOT NULL DEFAULT 0,
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  update_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_poetize_family_status ON poetize_family (status, update_time DESC);

CREATE TABLE poetize_verification_code (
  id SERIAL PRIMARY KEY,
  place VARCHAR(128) NOT NULL,
  flag SMALLINT NOT NULL,
  user_id INTEGER REFERENCES poetize_user(id) ON DELETE CASCADE,
  code VARCHAR(16) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  create_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_poetize_verification_code_lookup
  ON poetize_verification_code (place, flag, user_id, expires_at DESC);

CREATE OR REPLACE FUNCTION poetize_touch_update_time()
RETURNS TRIGGER AS $$
BEGIN
  NEW.update_time = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER poetize_user_touch_update_time
BEFORE UPDATE ON poetize_user
FOR EACH ROW
EXECUTE FUNCTION poetize_touch_update_time();

CREATE TRIGGER poetize_article_touch_update_time
BEFORE UPDATE ON poetize_article
FOR EACH ROW
EXECUTE FUNCTION poetize_touch_update_time();

CREATE TRIGGER poetize_family_touch_update_time
BEFORE UPDATE ON poetize_family
FOR EACH ROW
EXECUTE FUNCTION poetize_touch_update_time();

INSERT INTO poetize_user
  (id, username, password, phone_number, email, user_status, gender, open_id, admire, subscribe, avatar, introduction, user_type, user_lv, update_by, deleted)
VALUES
  (1, 'kaivi', '47bce5c74f589f4867dbd57e9ca9f808', NULL, NULL, TRUE, 1, NULL, NULL, '[]', '', '', 0, 6, 'kaivi', FALSE);

INSERT INTO poetize_web_info
  (id, web_name, web_title, notices, footer, background_image, avatar, random_avatar, random_name, random_cover, waifu_json, status)
VALUES
  (1, 'kaivi', 'KAIVI', '[]', '欢迎来到 KAIVI，愿你在这里留下自己的记录。', '', '', '[]', '[]', '[]', '{}', TRUE);

INSERT INTO poetize_family
  (id, user_id, bg_cover, man_cover, woman_cover, man_name, woman_name, timing, countdown_title, countdown_time, status, family_info, like_count, create_time, update_time)
VALUES
  (1, 1, '背景封面', '男生头像', '女生头像', 'Kaivi', 'Partner', '2000-01-01 00:00:00', '春节倒计时', '2025-01-29 00:00:00', TRUE, '', 0, '2000-01-01 00:00:00+08', '2000-01-01 00:00:00+08');

INSERT INTO poetize_sys_config (id, config_name, config_key, config_value, config_type) VALUES
  (1, 'QQ邮箱号', 'spring.mail.username', '', '1'),
  (2, 'QQ邮箱授权码', 'spring.mail.password', '', '1'),
  (3, '邮箱验证码模板', 'user.code.format', '【KAIVI】%s为本次验证的验证码，请在5分钟内完成验证。为保证账号安全，请勿泄漏此验证码。', '1'),
  (4, '邮箱订阅模板', 'user.subscribe.format', '【KAIVI】您订阅的专栏【%s】新增一篇文章：%s。', '1'),
  (5, '默认存储平台', 'store.type', 'local', '2'),
  (6, '本地存储启用状态', 'local.enable', 'true', '2'),
  (7, '七牛云存储启用状态', 'qiniu.enable', 'false', '2'),
  (8, '本地存储上传文件根目录', 'local.uploadUrl', '/public/uploads/', '1'),
  (9, '本地存储下载前缀', 'local.downloadUrl', '/uploads/', '2'),
  (10, '七牛云-accessKey', 'qiniu.accessKey', '', '1'),
  (11, '七牛云-secretKey', 'qiniu.secretKey', '', '1'),
  (12, '七牛云-bucket', 'qiniu.bucket', '', '1'),
  (13, '七牛云-域名', 'qiniu.downloadUrl', '示例：https://your-file-domain.example.com/，请替换成自己的七牛云域名', '2'),
  (15, 'IM-聊天室启用状态', 'im.enable', 'false', '1'),
  (16, '七牛云上传地址', 'qiniuUrl', 'https://upload.qiniup.com', '2'),
  (17, '备案号', 'beian', '', '2'),
  (18, '前端静态资源路径前缀', 'webStaticResourcePrefix', '/', '2'),
  (19, '导航栏菜单显示', 'bar.menu.show', '首页,记录,家,随笔,旅拍,百宝箱,留言,后台', '2'),
  (20, '邮箱通知启用状态', 'mail.enable', 'true', '1'),
  (21, '友链-网站名称', 'friendWebName', 'KAIVI', '2'),
  (22, '友链-网址', 'friendUrl', '', '2'),
  (23, '友链-头像', 'friendAvatar', 'https://s1.ax1x.com/2022/11/10/z9E7X4.jpg', '2'),
  (24, '友链-描述', 'friendIntroduction', '这是一个可按需二次开发的博客模板。', '2'),
  (25, '友链-网站封面', 'friendCover', 'https://s1.ax1x.com/2022/11/10/z9VlHs.png', '2');

SELECT SETVAL('poetize_user_id_seq', COALESCE((SELECT MAX(id) FROM poetize_user), 1), TRUE);
SELECT SETVAL('poetize_web_info_id_seq', COALESCE((SELECT MAX(id) FROM poetize_web_info), 1), TRUE);
SELECT SETVAL('poetize_family_id_seq', COALESCE((SELECT MAX(id) FROM poetize_family), 1), TRUE);
SELECT SETVAL('poetize_sys_config_id_seq', COALESCE((SELECT MAX(id) FROM poetize_sys_config), 1), TRUE);
