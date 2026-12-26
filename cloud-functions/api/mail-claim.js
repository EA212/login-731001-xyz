/**
 * GET /api/mail-claim?t=<签名令牌> —— 邮件里链接的回调落点。
 * 验签 → 落绑定 / 校验归属 → 302 回 TV 站点（/jilaotv?claim=<UID>），由站点换签自己的 UID Cookie。
 */

import { createMailHandlers } from '../_lib/mail-handlers.js'
import { endpoint } from '../_lib/cors.js'

const handlers = createMailHandlers()

export const onRequest = endpoint(handlers.onClaim, 'GET')
