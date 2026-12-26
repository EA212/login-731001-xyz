/**
 * POST /api/mail-unbind —— 解绑当前 UID 的邮箱。
 * 只按签名 UID 删行，不接受请求体指定 uid。
 */

import { createMailHandlers } from '../_lib/mail-handlers.js'
import { endpoint } from '../_lib/cors.js'

const handlers = createMailHandlers()

export const onRequest = endpoint(handlers.onUnbind, 'POST')
