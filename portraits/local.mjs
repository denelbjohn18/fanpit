import { createServer } from 'node:http'
import { resolvePortraitSubject, renderPortrait } from './catalog.mjs'

createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  try {
    if (req.method !== 'POST' || (req.url !== '/resolve' && req.url !== '/render')) {
      res.writeHead(404).end('null')
      return
    }
    if (req.headers.origin || req.headers['content-type'] !== 'application/json') {
      res.writeHead(415).end('null')
      return
    }
    let bytes = 0
    const chunks = []
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > 2048) {
        res.writeHead(413).end('null')
        return
      }
      chunks.push(chunk)
    }
    const input = JSON.parse(Buffer.concat(chunks).toString())
    const result = req.url === '/resolve' ? await resolvePortraitSubject(input) : await renderPortrait(input.subject)
    res.end(JSON.stringify(result))
  } catch (error) {
    console.error('Portrait processing failed', error.message, error.cause?.message ?? '')
    res.writeHead(503).end('null')
  }
}).listen(8798, '127.0.0.1', () => console.log('Portrait processor ready on http://127.0.0.1:8798'))
