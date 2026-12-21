import './env.mjs'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkDbHealth, closePool } from './db.mjs'
import { authenticateRequest } from './auth.mjs'
import { handleAuthRoutes } from './routes/auth.mjs'
import { handleDashboardRoutes } from './routes/dashboard.mjs'
import { handleUploadRoutes, serveUpload, UPLOAD_DIR } from './upload.mjs'
import { handleAlertRoutes, runSlaCheck, runDailyDigestCheck } from './alerts.mjs'
import { handleTicketRoutes } from './routes/tickets.mjs'
import { handleUserRoutes } from './routes/users.mjs'
import { handlePprRoutes } from './routes/ppr.mjs'
import { handleChecklistRoutes } from './routes/checklists.mjs'
import { handleProcurementRoutes } from './routes/procurement.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST_DIR = path.resolve(__dirname, '..', 'dist')
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm'
}

// Connected SSE clients for real-time notifications
const sseClients = new Set()

export function broadcastSseEvent(eventName, data, targetUserId = null) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`
  for (const client of sseClients) {
    if (targetUserId !== null && client.userId !== targetUserId) continue
    try {
      client.res.write(payload)
    } catch {
      sseClients.delete(client)
    }
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 12 * 1024 * 1024) throw new Error('Request body too large')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error('Invalid JSON payload')
  }
}

function serveStaticAsset(req, res, pathname) {
  if (!fs.existsSync(DIST_DIR)) return false
  if (req.method !== 'GET' && req.method !== 'HEAD') return false

  let relPath = '/'
  try {
    relPath = decodeURIComponent(pathname || '/')
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Bad Request')
    return true
  }

  const normalizedRel = path.posix.normalize(relPath).replace(/^\/+/, '')
  let filePath = path.resolve(DIST_DIR, normalizedRel || 'index.html')

  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Forbidden')
    return true
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    if (path.extname(normalizedRel)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Not Found')
      return true
    }
    filePath = path.join(DIST_DIR, 'index.html')
  }

  if (!fs.existsSync(filePath)) return false

  const ext = path.extname(filePath).toLowerCase()
  const contentType = MIME_TYPES[ext] || 'application/octet-stream'
  const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable'
  const body = fs.readFileSync(filePath)
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': body.byteLength,
    'Cache-Control': cacheControl
  })
  if (req.method === 'HEAD') res.end()
  else res.end(body)
  return true
}

const PORT = Number(process.env.PORT || 5180)
const HOST = process.env.HOST || '0.0.0.0'

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`)
    const { pathname } = url

    // Health check
    if (pathname === '/api/health') {
      const dbHealth = await checkDbHealth()
      return sendJson(res, dbHealth.ok ? 200 : 503, {
        ok: dbHealth.ok,
        service: 'veda-ops-platform',
        db: dbHealth,
        timestamp: new Date().toISOString()
      })
    }

    // Real-time SSE notification stream
    if (req.method === 'GET' && pathname === '/api/events') {
      const user = await authenticateRequest(req)
      if (!user) return sendJson(res, 401, { error: 'Unauthorized' })
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive'
      })
      res.write(`event: connected\ndata: ${JSON.stringify({ userId: user.id })}\n\n`)
      const client = { userId: user.id, res }
      sseClients.add(client)
      const keepalive = setInterval(() => {
        try {
          res.write(': ping\n\n')
        } catch {
          clearInterval(keepalive)
          sseClients.delete(client)
        }
      }, 25000)
      req.on('close', () => {
        clearInterval(keepalive)
        sseClients.delete(client)
      })
      return
    }

    // API Route dispatchers
    if (pathname.startsWith('/api/auth')) {
      const handled = await handleAuthRoutes(req, res, pathname, { readJsonBody, sendJson })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/dashboard')) {
      const handled = await handleDashboardRoutes(req, res, pathname, { sendJson })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/uploads')) {
      const handled = await handleUploadRoutes(req, res, pathname, { readJsonBody, sendJson })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/notifications') || pathname.startsWith('/api/alerts')) {
      const handled = await handleAlertRoutes(req, res, pathname, { readJsonBody, sendJson, broadcastSseEvent })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/tickets')) {
      const handled = await handleTicketRoutes(req, res, pathname, url, { readJsonBody, sendJson, broadcastSseEvent })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/users')) {
      const handled = await handleUserRoutes(req, res, pathname, { readJsonBody, sendJson })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/ppr')) {
      const handled = await handlePprRoutes(req, res, pathname, { readJsonBody, sendJson })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/checklists')) {
      const handled = await handleChecklistRoutes(req, res, pathname, url, { readJsonBody, sendJson, broadcastSseEvent })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/procurement')) {
      const handled = await handleProcurementRoutes(req, res, pathname, { readJsonBody, sendJson, broadcastSseEvent })
      if (handled !== false) return
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API endpoint not found', path: pathname })
    }

    if (serveUpload(req, res, pathname)) return

    if (serveStaticAsset(req, res, pathname)) return

    sendJson(res, 404, { error: 'Not found', path: pathname })
  } catch (err) {
    console.error('[Veda Ops API Error]', err)
    if (!res.headersSent) {
      sendJson(res, 500, { error: err.message || 'Internal Server Error' })
    }
  }
})

const slaTimer = setInterval(() => {
  runSlaCheck(broadcastSseEvent)
  runDailyDigestCheck(broadcastSseEvent)
}, 15 * 60_000)
slaTimer.unref()

async function shutdown(signal) {
  console.log(`[Veda Ops] Received ${signal}, shutting down...`)
  clearInterval(slaTimer)
  server.close(async () => {
    await closePool()
    process.exit(0)
  })
  setTimeout(() => process.exit(0), 5000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

server.listen(PORT, HOST, () => {
  console.log(`[Veda Ops API] listening on http://${HOST}:${PORT}`)
})
