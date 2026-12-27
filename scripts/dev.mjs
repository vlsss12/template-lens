import http from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import sample from '../api/sample.js'
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.txt': 'text/plain',
}
http
  .createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/api/sample') return sample(req, res)
    try {
      const file = path === '/' ? '/index.html' : path
      if (!/^\/(?:assets\/)?[a-zA-Z0-9_.-]+$/.test(file) || !mime[extname(file)]) throw Error()
      const b = await readFile('public' + file)
      res.setHeader('Content-Type', mime[extname(file)])
      res.end(b)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  .listen(4173, '127.0.0.1', () => console.log('Template Lens ready on http://127.0.0.1:4173'))
