/**
 * 身份协议：验证机佬TV 站点的 `uid` Cookie 签名。
 *
 * TV 站点用 GATE_SECRET 把 UID 签成 `<UID>.<HMAC-SHA256>`（src/lib/session.ts）；
 * 本服务只验签、不签发 Cookie：TV 前端把 Cookie 原文放在 x-uid 请求头里带过来，
 * 这里按同一把密钥与同一套格式核对。两边必须用同一个 GATE_SECRET（未配置时都回退到内置默认值）。
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

export const UID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

const DEFAULT_SECRET = 'jilaotv:gate:v1'

export function readSecret(env) {
  return (env && env.GATE_SECRET) || DEFAULT_SECRET
}

/** HMAC-SHA256 → 64 位十六进制。 */
export function sign(text, secret) {
  return createHmac('sha256', secret).update(text).digest('hex')
}

/** `<value>.<签名>`；验签通过返回 value，否则 null。 */
export function readSigned(value, secret) {
  if (!value) return null
  const index = value.lastIndexOf('.')
  if (index <= 0) return null
  const body = value.slice(0, index)
  const signature = value.slice(index + 1)
  if (!/^[0-9a-f]{64}$/.test(signature)) return null
  const expected = sign(body, secret)
  // 长度已由正则保证一致，timingSafeEqual 不会抛。
  return timingSafeEqual(Buffer.from(signature), Buffer.from(expected)) ? body : null
}

export function isUid(uid) {
  if (uid.length !== 20) return false
  for (const char of uid) if (!UID_ALPHABET.includes(char)) return false
  return true
}
