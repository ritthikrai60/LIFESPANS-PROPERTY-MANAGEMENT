import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireAuth } from './auth.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || path.resolve(__dirname, '..', 'uploads'))
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
}

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
}

export async function handleUploadRoutes(req, res, pathname, { readJsonBody, sendJson }) {
  if (req.method === 'POST' && pathname === '/api/uploads') {
    const user = await requireAuth(req, res)
    if (!user) return true

    const body = await readJsonBody(req)
    const dataUrl = String(body.dataUrl || '')
    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/)
    if (!match) {
      return sendJson(res, 400, { error: 'Invalid image dataUrl (JPEG, PNG, or WebP required)' })
    }

    const mime = match[1]
    const buf = Buffer.from(match[2], 'base64')
    if (buf.byteLength > 8 * 1024 * 1024) {
      return sendJson(res, 413, { error: 'Image exceeds 8 MB limit' })
    }

    const ext = EXT_BY_MIME[mime] || '.jpg'
    const safeName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}${ext}`
    fs.writeFileSync(path.join(UPLOAD_DIR, safeName), buf)

    return sendJson(res, 200, {
      ok: true,
      url: `/uploads/${safeName}`,
      filename: safeName,
      bytes: buf.byteLength
    })
  }
  return false
}

export function serveUpload(req, res, pathname) {
  if (!pathname.startsWith('/uploads/')) return false
  if (req.method !== 'GET' && req.method !== 'HEAD') return false

  const rel = pathname.slice('/uploads/'.length)
  if (!rel || rel.includes('..') || rel.includes('/') || rel.includes('\\')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Forbidden')
    return true
  }

  const filePath = path.resolve(UPLOAD_DIR, rel)
  if (!filePath.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(filePath)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Not Found')
    return true
  }

  const ext = path.extname(filePath).toLowerCase()
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream'
  const data = fs.readFileSync(filePath)
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': data.byteLength,
    'Cache-Control': 'public, max-age=31536000, immutable'
  })
  if (req.method === 'HEAD') res.end()
  else res.end(data)
  return true
}
