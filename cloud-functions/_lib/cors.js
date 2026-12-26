/**
 * 跨域出口：只放行机佬TV 站点（prod / dev）。
 *
 * 登录服务独立部署后与 TV 不同源，浏览器调用会带 Origin 并先发 OPTIONS 预检；
 * 这里统一处理：允许来源来自 ALLOWED_ORIGINS（逗号分隔），未配置时回退两个已知站点。
 * 非浏览器调用（没有 Origin，如 curl）不受 CORS 限制，由接口自身的鉴权把关。
 */

const DEFAULT_ORIGINS = ['https://tv.731001.xyz', 'https://tvdev.731001.xyz']

export function allowedOrigins(env) {
  const raw = String(env?.ALLOWED_ORIGINS ?? globalThis.process?.env?.ALLOWED_ORIGINS ?? '').trim()
  const list = raw
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
  return list.length ? list : DEFAULT_ORIGINS
}

/** 浏览器请求的 Origin 必须命中允许列表；没有 Origin（非浏览器）放行。 */
export function originAllowed(request, env) {
  const origin = request.headers.get('origin')
  return !origin || allowedOrigins(env).includes(origin)
}

function corsHeaders(request, env) {
  const origin = request.headers.get('origin')
  if (!origin || !allowedOrigins(env).includes(origin)) return {}
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type, x-uid',
    'access-control-max-age': '86400',
    vary: 'Origin'
  }
}

/**
 * 包一层云函数入口：处理 OPTIONS 预检与方法白名单，并给响应补上 CORS 头。
 * 统一导出 `onRequest`（而不是 onRequestGet/Post）才能让 OPTIONS 也落到这里。
 */
export function endpoint(handler, method) {
  return async function onRequest(context) {
    const { request } = context
    const env = context.env ?? globalThis.process?.env
    const headers = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== method) {
      return new Response(JSON.stringify({ error: 'method-not-allowed' }), {
        status: 405,
        headers: { 'content-type': 'application/json; charset=utf-8', allow: method, ...headers }
      })
    }
    const response = await handler(context)
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value)
    return response
  }
}
