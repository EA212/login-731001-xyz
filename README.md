# login-731001-xyz

机佬TV 的登录服务：**邮箱绑定 / 取回识别码**。从 TV 仓库剥离出来单独部署（EdgeOne Pages Makers 云函数），
TV 站点通过跨域请求调用这里的端点，两边互不干扰。

## 端点

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/mail-status` | 读当前设备（`x-uid`）绑定的邮箱掩码：`{ bound, email? }` |
| POST | `/api/mail-send` | 提交 `{ email }`：未绑定 → 发「确认绑定」信；已绑定 → 发「取回识别码」信。60 秒节流（429 + `retryAfter`） |
| GET | `/api/mail-claim?t=<令牌>` | 邮件里链接的落点：验签 → 落绑定 / 校验归属 → `302` 回 `<站点>/jilaotv?claim=<UID>` |
| POST | `/api/mail-unbind` | 解绑当前 `x-uid` 的邮箱 |

所有接口都导出 `onRequest`：自行处理 `OPTIONS` 预检与方法白名单，响应带 CORS 头。

## 身份怎么传

TV 站点的 `uid` Cookie 是 `<UID>.<HMAC-SHA256(UID, GATE_SECRET)>`（非 HttpOnly，前端可读）。
TV 前端把这份 **Cookie 原文** 放在请求头 `x-uid` 里带过来，本服务用**同一把 `GATE_SECRET`** 验签后取出 UID。
本服务不签发、也不依赖任何身份 Cookie（Cookie 属于 TV 域名）。

邮件确认成功后，回调把浏览器 302 回 TV 站点 `?claim=<UID>`，由 TV 用现成的 `/api/identity` 换签它自己域名的 Cookie。

## 环境变量

| 变量 | 说明 |
|---|---|
| `MY_PG_URL` | 绑定的 PostgreSQL（EdgeOne Makers Data API）地址，以 `/rest/v1` 结尾 |
| `MY_PG_SECRET_KEY` | 该数据源的 secret key（`sk_` 开头，service role） |
| `GATE_SECRET` | 必须与 TV 站点的 `GATE_SECRET` 一致（未配置时两边都回退内置默认值） |
| `ALLOWED_ORIGINS` | 可选。允许跨域调用的站点，逗号分隔；默认 `https://tv.731001.xyz,https://tvdev.731001.xyz` |

发信凭据（SMTP / DirectMail）不需要环境变量：已打包在 `cloud-functions/_lib/mail-shares.js` 份额里。
需要轮换时执行：

```bash
MAIL_SMTP_USER=... MAIL_SMTP_PASS=... MAIL_FROM=... npm run key:rotate:mail
```

## 首次部署（EdgeOne Pages Makers）

1. 用本仓库创建项目（云函数目录即 `cloud-functions/`）；
2. 绑定 PostgreSQL 数据源，并在 SQL 编辑器执行一次 `db/migrations/003_user_email.sql`（建 `user_email` 表）；
3. 配置上表环境变量并部署；
4. 自检：`GET https://<登录服务域名>/api/mail-status` 应返回 `{"bound":false}`。

## TV 侧接入

TV 站点设置环境变量 `NEXT_PUBLIC_LOGIN_ORIGIN=https://<登录服务域名>` 后重新构建部署即可。

## 目录

```
cloud-functions/
  api/mail-*.js        四个端点的 onRequest 入口
  _lib/
    cors.js            来源白名单、预检、CORS 头
    uid-protocol.js    x-uid 验签（与 TV 同密钥同格式）
    pg.js              PostgreSQL(PostgREST) 适配层，读 MY_PG_*
    mail-handlers.js   业务层
    mail-protocol.js   邮箱归一化 / 哈希 / 令牌 / 节流
    mail-templates.js  邮件正文
    mail-transport.js  发信通道选择（SMTP 优先，DirectMail 兜底）
    mail-smtp.js       SMTP 客户端（纯 node:net/tls）
    mail-shares.js     发信凭据份额
    key-shares.js      份额还原
db/migrations/003_user_email.sql   user_email 表（只存邮箱哈希与掩码）
scripts/generate-key-shares.js     凭据份额生成 / 轮换
```
