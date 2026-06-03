# KAIVI Blogs

> 一个基于 `Vue 2 + Node.js Serverless API + PostgreSQL` 改造的个人博客与后台管理项目。  
> 当前仓库以 `poetize-ui` 为默认可部署入口，目标平台为 `Vercel`，数据库为 `PostgreSQL`。

![首页预览](poetize_picture/首页1.jpg)

## 项目简介

这个仓库基于原始开源博客项目进行二次开发，当前默认方向已经调整为：

- 使用 `Node.js` 替代原本默认依赖的 `Java + WebSocket` 运行方案
- 使用 `PostgreSQL` 替代原本的 `MySQL` 默认部署方向
- 去掉默认聊天室方案，聚焦博客前台与后台管理
- 默认以 `Vercel` 为部署目标，前后端同域走 `/api`
- 默认品牌信息改为 `KAIVI`

当前仓库保留了历史目录，方便参考与继续迁移，但**真正建议部署的主项目是 `poetize-ui`**。

## 当前状态

### 默认推荐形态

- 前台博客：可浏览文章、分类、随笔、旅拍、留言、表白墙/微言墙、友链等内容
- 后台管理：可管理网站配置、文章、分类标签、资源、用户、留言等内容
- API 服务：通过 `Vercel Functions` / 本地 Node API 提供
- 数据库：使用 `PostgreSQL`

### 已完成的关键改造

- 前端接口改为同源 `/api`
- 新增 `Node.js` API 目录，适配 Vercel Functions
- 新增 `PostgreSQL` 建表与初始化脚本
- 新增本地调试脚本与演示模式
- 默认移除聊天室入口
- 默认隐藏原作者外部地址，替换为 `KAIVI` 品牌

### 当前仍保留但不作为默认部署目标的目录

- `poetize-server`：历史 Java 后端代码，当前保留作参考
- `poetize-im-ui`：历史聊天室前端，当前保留作参考

## 功能特性

### 前台

- 首页信息卡片与公告
- 文章列表、文章详情、分类与标签
- 恋爱页 / 家
- 随笔与动态内容
- 旅拍与资源展示
- 留言页
- 友链、收藏、百宝箱
- 评论、点赞、浏览统计
- 明暗主题与前端动效

### 后台

- 网站基础信息管理
- 分类、标签、文章管理
- 用户管理
- 留言与评论管理
- 树洞 / 微言墙管理
- 资源管理
- 访问统计信息查看

## 技术栈

| 模块 | 技术 |
|------|------|
| 前端 | Vue 2、Vue Router、Vuex、Element UI |
| API | Node.js、Vercel Functions、Formidable、JWT |
| 数据库 | PostgreSQL、`pg` |
| 上传存储 | 本地存储（本地开发） / Vercel Blob（生产推荐） / 七牛兼容旧逻辑 |
| 构建 | Vue CLI 4 |
| 部署 | Vercel |

## 仓库结构

```text
poetize/
├── README.md
├── poetize_picture/              # README 与项目截图资源
├── poetize-ui/                   # 当前默认部署主项目
│   ├── api/                      # Node.js / Vercel Functions API
│   ├── public/                   # 静态资源
│   ├── scripts/                  # 本地开发与数据库初始化脚本
│   ├── src/                      # Vue2 前端源码
│   ├── .env.example              # 环境变量示例
│   ├── package.json
│   ├── vercel.json
│   └── vue.config.js
├── poetize-server/               # 历史 Java 后端，保留参考
│   ├── poetry-web/
│   └── sql/
│       ├── poetry.sql            # 历史 SQL
│       └── poetry-pgsql.sql      # 当前 PostgreSQL 初始化脚本
└── poetize-im-ui/                # 历史聊天室前端，保留参考
```

## 运行模式说明

### 1. 演示模式

适合本地快速预览，不依赖真实数据库。

特点：

- 使用内置示例数据
- 可直接查看前台页面
- 可使用演示账号进入后台
- 适合 UI 确认与前端联调

### 2. PostgreSQL 模式

适合真实开发与生产部署。

特点：

- 所有内容从 PostgreSQL 读取
- 后台增删改查落库
- 更接近最终上线形态

## 环境要求

- Node.js `20.x`
- npm `9+`
- PostgreSQL `14+`（推荐）
- Vercel 账号（如果准备上线）

## 本地开发

### 安装依赖

```bash
cd poetize-ui
npm install
```

### 方案 A：本地演示模式

适合先看效果。

在 `poetize-ui/.env.local` 中参考下面的配置：

```env
DATABASE_URL=postgresql://postgres:password@127.0.0.1:5432/postgres
JWT_SECRET=kaivi-local-dev-secret
LOCAL_API_HOST=127.0.0.1
LOCAL_API_PORT=8081
DEMO_MODE=true
```

启动本地 API：

```bash
npm run dev:api
```

新开一个终端启动前端：

```bash
npm run serve -- --port 8080
```

访问：

- 前端页面：`http://localhost:8080`
- 本地 API：`http://127.0.0.1:8081`

### 方案 B：连接真实 PostgreSQL

#### 1）配置环境变量

参考 `poetize-ui/.env.example`：

```env
DATABASE_URL=postgresql://postgres:password@db.example.supabase.co:5432/postgres?sslmode=require
JWT_SECRET=replace-with-a-long-random-string
BLOB_READ_WRITE_TOKEN=
DEMO_MODE=false
```

#### 2）初始化数据库

先导入 PostgreSQL 脚本：

```bash
cd poetize-ui
npm run db:init
```

对应脚本位置：

- `poetize-server/sql/poetry-pgsql.sql`

#### 3）启动服务

```bash
npm run dev:api
npm run serve -- --port 8080
```

## 默认账号

### 本地演示模式

- 账号：`kaivi`
- 密码：`aaa`

### PostgreSQL 初始化后的默认管理员

导入 `poetry-pgsql.sql` 后，默认初始化账号同样为：

- 账号：`kaivi`
- 密码：`aaa`

> 建议上线前立即修改默认密码。

## Vercel 部署说明

### 推荐部署方式

部署时将 **Root Directory** 指向：

```text
poetize-ui
```

### 必需环境变量

至少需要：

```env
DATABASE_URL=postgresql://...
JWT_SECRET=your-random-secret
```

### 上传功能说明

如果你准备在 `Vercel` 上启用资源上传，请额外配置：

```env
BLOB_READ_WRITE_TOKEN=...
```

当前实现逻辑：

- 本地开发：文件可落到本地 `public/uploads`
- Vercel 生产：推荐走 `Vercel Blob`
- 如果 Vercel 环境未配置 `BLOB_READ_WRITE_TOKEN`，上传接口会报错

### Vercel 上线前建议检查

- 已完成 PostgreSQL 建表初始化
- 已配置 `DATABASE_URL`
- 已配置 `JWT_SECRET`
- 如果需要上传，已配置 `BLOB_READ_WRITE_TOKEN`
- 已将默认管理员密码改掉
- 已确认不开放的功能入口是否需要继续隐藏

## API 与数据库说明

### API 入口

默认通过同源路径访问：

```text
/api
```

例如：

- `/api/webInfo/getWebInfo`
- `/api/article/listArticle`
- `/api/user/login`

### 数据库脚本

- 当前推荐使用：`poetize-server/sql/poetry-pgsql.sql`
- 历史参考脚本：`poetize-server/sql/poetry.sql`

## 已知限制

当前仓库已经可用于本地开发与基础上线，但你在生产前需要关注下面这些点：

1. **聊天室已移除默认方案**
   - 仓库仍保留历史代码，但当前默认部署不启用聊天室

2. **上传功能在 Vercel 上依赖对象存储**
   - 如果没有 `BLOB_READ_WRITE_TOKEN`，生产环境上传不可用

3. **验证码逻辑当前偏开发形态**
   - 邮箱 / 手机验证码当前以记录与调试输出为主
   - 如果要开放正式注册/找回密码，建议补全实际短信或邮件服务

4. **历史 Java 后端未同步到当前新架构**
   - `poetize-server` 目录保留参考价值，但不是当前默认部署路径

## 常用命令

```bash
# 安装依赖
npm install

# 启动本地 API
npm run dev:api

# 初始化 PostgreSQL
npm run db:init

# 启动前端
npm run serve -- --port 8080

# 构建生产包
npm run build
```

## 截图预览

### 首页

![首页预览](poetize_picture/首页文章速览.png)

### 分类页

![分类页](poetize_picture/分类页面.png)

### 文章详情

![文章详情](poetize_picture/文章详情页.png)

### 后台管理

![后台管理](poetize_picture/后台管理文章管理.png)

## 迁移说明

本仓库当前更像是一个“从原始项目向现代轻量部署方案迁移中的版本”。  
如果你准备继续维护，建议优先围绕下面这条主线推进：

1. 以 `poetize-ui` 为唯一主项目
2. 继续完善 `api/` 下的 Node.js 服务
3. 完全切换到 PostgreSQL
4. 将上传统一到 Vercel Blob 或你自己的对象存储
5. 视需要逐步清理历史 Java / IM 目录

## License

许可证请以仓库根目录 `LICENSE` 文件为准。

---

如果这个项目对你有帮助，欢迎基于自己的业务继续二开，也欢迎你按自己的品牌、内容结构和部署习惯做进一步改造。
