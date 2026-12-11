// Real-network check (runs in CI, where the public internet is reachable):
//  1. which public signalling servers (Nostr relays, BitTorrent trackers, MQTT brokers) answer
//  2. whether two separate browsers really find each other over WebRTC with the app as built
// Usage: npm run build && node scripts/p2p-check.mjs
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { getRelays } from '@trystero-p2p/core'
import { defaultRelayUrls as nostrUrls } from '@trystero-p2p/nostr'
import { defaultRelayUrls as torrentUrls } from '@trystero-p2p/torrent'
import { defaultRelayUrls as mqttUrls } from '@trystero-p2p/mqtt'
import { APP_ID, REDUNDANCY } from '../src/lib/net/relays.js'

const { chromium } = createRequire(import.meta.url)('playwright')
let failed = false

// ---------------------------------------------------------------- 1) servers
function probe(url, ms = 8000) {
  return new Promise((resolve) => {
    const t0 = Date.now()
    let ws
    let settled = false
    const done = (ok, why) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { ws?.close() } catch {}
      resolve({ url, ok, ms: Date.now() - t0, why })
    }
    const timer = setTimeout(() => done(false, 'timeout'), ms)
    try {
      ws = new WebSocket(url.replace(/^wss:\/\/[^@/]+@/, 'wss://'), url.includes('/mqtt') || url.includes('shiftr') ? ['mqtt'] : undefined)
      ws.onopen = () => done(true)
      ws.onerror = (e) => done(false, e?.message || 'error')
    } catch (e) {
      done(false, e.message)
    }
  })
}

const lists = {
  nostr: { all: nostrUrls, used: getRelays({ appId: APP_ID }, nostrUrls, REDUNDANCY.nostr, true) },
  torrent: { all: torrentUrls, used: torrentUrls.slice(0, REDUNDANCY.torrent) },
  mqtt: { all: mqttUrls, used: mqttUrls.slice(0, REDUNDANCY.mqtt) }
}
for (const [name, { all, used }] of Object.entries(lists)) {
  const res = await Promise.all(all.map((u) => probe(u)))
  const up = res.filter((r) => r.ok)
  console.log(`\n${name}: ${up.length}/${all.length} reachable`)
  for (const r of res) {
    const mark = used.includes(r.url) ? '*' : ' '
    console.log(`  ${mark} ${r.ok ? 'OK  ' : 'FAIL'} ${String(r.ms).padStart(5)} ms  ${r.url}${r.why ? '  (' + r.why + ')' : ''}`)
  }
  const usedUp = res.filter((r) => r.ok && used.includes(r.url)).length
  console.log(`  used by the app (*): ${usedUp}/${used.length} reachable`)
}

// ---------------------------------------------------------------- 2) two browsers
const PORT = 4180
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' })
process.on('exit', () => server.kill())
await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('Local') && r()))
const BASE = `http://localhost:${PORT}/`

const browser = await chromium.launch()
async function player(name, url = BASE) {
  // separate contexts = separate devices (own storage, own WebRTC stack)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const p = await ctx.newPage()
  p.on('console', (m) => /p2p|error/i.test(m.text()) && !/WebSocket connection/.test(m.text()) && console.log(`  [${name}] ${m.type()}: ${m.text().slice(0, 200)}`))
  await p.goto(url) // open the invite link directly (a hash change on the same page isn't a new visit)
  await p.fill('#name', name)
  return p
}

for (let attempt = 1; attempt <= 3; attempt++) {
  console.log(`\nbrowser test, attempt ${attempt}`)
  const host = await player('Host')
  await host.getByRole('button', { name: 'Raum erstellen' }).click()
  await host.waitForSelector('.tiles', { timeout: 30000 })
  const code = (await host.locator('.tile').allTextContents()).join('')
  console.log('  room', code)
  const guest = await player('Gast', `${BASE}#${code}`)
  await guest.getByRole('button', { name: 'Raum beitreten' }).click()
  const t0 = Date.now()
  const ok = await host
    .waitForFunction(() => document.querySelectorAll('.players li').length === 2, null, { timeout: 90000 })
    .then(() => true, () => false)
  const seen = await guest.locator('.players li').count().catch(() => 0)
  console.log(ok ? `  CONNECTED after ${((Date.now() - t0) / 1000).toFixed(1)} s (guest sees ${seen} players)` : '  NOT CONNECTED within 90 s')
  await host.context().close()
  await guest.context().close()
  if (ok) break
  if (attempt === 3) failed = true
}

await browser.close()
server.kill()
console.log(failed ? '\nP2P CHECK FAILED' : '\nP2P CHECK OK')
process.exit(failed ? 1 : 0)
