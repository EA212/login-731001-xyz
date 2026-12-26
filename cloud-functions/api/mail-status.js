/**
 * GET /api/mail-status —— 当前设备（x-uid 签名）绑定的邮箱掩码。
 * 未绑定或没有合法身份一律返回 { bound: false }，不报错、不引导。
 */

import { createMailHandlers } from '../_lib/mail-handlers.js'
import { endpoint } from '../_lib/cors.js'

const handlers = createMailHandlers()

export const onRequest = endpoint(handlers.onStatus, 'GET')
