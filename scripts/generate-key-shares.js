#!/usr/bin/env node
/**
 * 生成邮件发信凭据的密钥份额文件（运行时合成，源码中不含明文密钥）。
 *
 * 用法：
 *   MAIL_SMTP_USER=<发信账号> MAIL_SMTP_PASS=<三方客户端安全密码> MAIL_FROM=<发信地址> npm run key:rotate:mail
 *   MAIL_ACCESS_KEY_ID=<id> MAIL_ACCESS_KEY_SECRET=<secret> MAIL_FROM=<发信地址> npm run key:rotate:mail
 *
 * 原理：
 *   cipher = key XOR mask
 *   shareA = cipher XOR stream(seedB)   -> 还原需要 B 模块的 seedB
 *   shareB = mask   XOR stream(seedA)   -> 还原需要 A 模块的 seedA
 *   两个模块各自只有一串看似随机的数字，单独看任何一个都推不出 key。
 *
 * 邮件凭据不是单值：把 SMTP（优先）或 DirectMail 的字段打包成 base64url(JSON) 后，
 * 走同一套份额切分，运行时由 cloud-functions/_lib/mail-shares.js 还原。
 */
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const from = (process.env.MAIL_FROM || '').trim()
const smtpUser = (process.env.MAIL_SMTP_USER || '').trim()
const smtpPass = (process.env.MAIL_SMTP_PASS || '').trim()
const accessKeyId = (process.env.MAIL_ACCESS_KEY_ID || '').trim()
const accessKeySecret = (process.env.MAIL_ACCESS_KEY_SECRET || '').trim()

const pack =
  smtpUser && smtpPass && from
    ? {
        provider: 'smtp',
        host: (process.env.MAIL_SMTP_HOST || 'smtp.qiye.aliyun.com').trim(),
        port: Number(process.env.MAIL_SMTP_PORT) || 465,
        user: smtpUser,
        pass: smtpPass,
        from
      }
    : accessKeyId && accessKeySecret && from
      ? { provider: 'aliyun-dm', accessKeyId, accessKeySecret, from }
      : null

const key = pack ? Buffer.from(JSON.stringify(pack), 'utf8').toString('base64url') : ''
if (!/^[A-Za-z0-9_-]{16,}$/.test(key)) {
  console.error('✗ 需要提供 MAIL_SMTP_USER / MAIL_SMTP_PASS / MAIL_FROM（SMTP 主通道）')
  console.error('  或 MAIL_ACCESS_KEY_ID / MAIL_ACCESS_KEY_SECRET / MAIL_FROM（DirectMail 后备）')
  console.error('  例：MAIL_SMTP_USER=noreply@your-domain MAIL_SMTP_PASS=<三方客户端安全密码> MAIL_FROM=noreply@your-domain npm run key:rotate:mail')
  process.exit(1)
}

function stream(seed, n) {
  let x = seed >>> 0
  const out = []
  for (let i = 0; i < n; i++) {
    x ^= x << 13
    x >>>= 0
    x ^= x >>> 17
    x >>>= 0
    x ^= x << 5
    x >>>= 0
    out.push(x & 0xff)
  }
  return out
}

let seedA = crypto.randomBytes(4).readUInt32LE(0) >>> 0
let seedB = crypto.randomBytes(4).readUInt32LE(0) >>> 0
if (seedA === 0) seedA = 0x9e3779b9
if (seedB === 0) seedB = 0x85ebca6b

const keyBytes = Buffer.from(key, 'utf8')
const mask = crypto.randomBytes(keyBytes.length)
const sa = stream(seedA, keyBytes.length)
const sb = stream(seedB, keyBytes.length)
const shareA = []
const shareB = []

for (let i = 0; i < keyBytes.length; i++) {
  const cipher = keyBytes[i] ^ mask[i]
  shareA.push(cipher ^ sb[i])
  shareB.push(mask[i] ^ sa[i])
}

// 自检：用与运行时完全相同的算法还原一次，确保两份份额能拼回原 key
const checkSa = stream(seedA, shareB.length)
const checkSb = stream(seedB, shareA.length)
let restored = ''
for (let i = 0; i < shareA.length; i++) {
  const cipher = shareA[i] ^ checkSb[i]
  const maskByte = shareB[i] ^ checkSa[i]
  restored += String.fromCharCode(cipher ^ maskByte)
}
if (restored !== key) {
  console.error('✗ 份额自检失败，未写入任何文件')
  process.exit(1)
}

const root = path.resolve(__dirname, '..')
const header =
  '// 由 scripts/generate-key-shares.js 自动生成，请勿手工编辑\n' +
  '// 轮换：MAIL_ACCESS_KEY_ID / MAIL_ACCESS_KEY_SECRET / MAIL_FROM 三个环境变量齐全后执行 npm run key:rotate:mail\n' +
  '// 仅云函数使用（阿里云邮件推送 DirectMail SingleSendMail 发信）；本文件只含随机份额，不含密钥明文。\n'
fs.writeFileSync(
  path.join(root, 'cloud-functions/_lib/mail-shares.js'),
  header +
    `\nexport const SEED_A = ${seedA}\n\nexport const SHARE_A = [\n  ${shareA.join(', ')}\n]\n\n` +
    `export const SEED_B = ${seedB}\n\nexport const SHARE_B = [\n  ${shareB.join(', ')}\n]\n`,
  'utf8'
)
console.log('✓ 份额已生成：cloud-functions/_lib/mail-shares.js')
console.log('✓ 自检通过：两份份额可在运行时还原出正确的 key')
