// End-to-end test: three players in one browser (tabs talk over BroadcastChannel,
// the same game/session code as with WebRTC). Plays rounds, votes, and kills the host.
// Usage: npm run build && npm run e2e
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const { chromium } = createRequire(import.meta.url)('playwright')

const PORT = 4179
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' })
await new Promise((r) => server.stdout.on('data', (d) => String(d).includes('Local') && r()))
const BASE = `http://localhost:${PORT}/?net=local`
const shots = process.env.SHOTS
const fail = (m) => { console.error('FAIL', m); process.exitCode = 1 }
const log = (...a) => console.log('·', ...a)

process.on('exit', () => server.kill())
for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, (e) => { console.error(e); server.kill(); process.exit(1) })
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
const errors = []
async function open(name, color, url = BASE) {
  const p = await ctx.newPage()
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`))
  await p.goto(url)
  await p.fill('#name', name)
  await p.locator('.sw').nth(color).click()
  return p
}
const shot = async (p, n) => shots && p.screenshot({ path: `${shots}/${n}.png` })

const host = await open('Hanna', 0)
await shot(host, '01-home')
await host.getByRole('button', { name: 'Raum erstellen' }).click()
await host.waitForSelector('.tiles')
const code = (await host.locator('.tile').allTextContents()).join('')
log('room', code)

const bob = await open('Bob', 3)
await bob.getByRole('button', { name: 'Mit Code beitreten' }).click()
await bob.fill('#code', code)
await bob.getByRole('button', { name: 'Raum beitreten' }).click()
const cleo = await open('Cleo', 5, `${BASE}#${code}`)
await cleo.getByRole('button', { name: 'Raum beitreten' }).click()

await host.waitForFunction(() => document.querySelectorAll('.players li').length === 3, null, { timeout: 10000 })
log('3 players in lobby')
await host.getByRole('button', { name: '5', exact: true }).click()
await host.getByRole('button', { name: '25 s' }).click()
await bob.waitForFunction(() => document.querySelector('.seg button[aria-pressed=true]')?.textContent === '5')
await shot(host, '02-lobby')
await host.getByRole('button', { name: /Spiel starten/ }).click()

const players = [host, bob, cleo]
async function answerAll(words) {
  for (let i = 0; i < players.length; i++) if (words[i]) await players[i].waitForSelector('#ans', { timeout: 10000 })
  const task = await host.locator('.task').first().textContent()
  log('task:', task)
  await host.waitForTimeout(900)
  await shot(host, '03-question')
  for (let i = 0; i < players.length; i++) {
    if (!words[i]) continue
    await players[i].fill('#ans', words[i])
    await players[i].keyboard.press('Enter')
  }
}
async function waitPhase(p, sel, t = 15000) { await p.waitForSelector(sel, { timeout: t }) }
/** A curated answer of the current task (unknown words can't be submitted). */
const anAnswer = (p, i = 0) => p.evaluate((i) => {
  const s = window.__bg.session().state
  const a = window.__bg.answers(s.prompt.id).filter((x) => !x.auto)
  return a[(i * 7) % a.length].label
}, i)

// Round 1: common vs. rare word vs. an unlisted compound (the room can veto it)
const words = await host.evaluate(() => {
  const s = window.__bg.session().state
  const a = window.__bg.answers(s.prompt.id)
  const common = a.find((x) => x.tier === 1).label
  return [common, a.find((x) => x.tier === 5).label, 'Quatsch' + common.toLowerCase()]
})
log('answers', words.join(' / '))
// Regression: a half-typed answer must survive state syncs (heartbeats, other players answering).
await host.waitForSelector('#ans')
await host.locator('#ans').pressSequentially('Halb', { delay: 40 })
await cleo.waitForSelector('#ans')
// an unknown word can't be submitted at all
await cleo.fill('#ans', 'Xylofonwurstquark'); await cleo.keyboard.press('Enter')
await cleo.waitForSelector('.toast', { timeout: 3000 }).catch(() => fail('no hint for an unknown word'))
const unknownMsg = await cleo.locator('.toast #mt').textContent()
log(`unknown word → "${unknownMsg.trim()}"`)
await cleo.keyboard.press('Enter') // pressing again doesn't submit it either
await cleo.waitForTimeout(400)
if (await cleo.locator('.locked').count()) fail('unknown word was submitted')
await cleo.fill('#ans', words[2]); await cleo.keyboard.press('Enter')
await cleo.waitForSelector('.locked', { timeout: 3000 }).catch(() => fail(`compound "${words[2]}" was not accepted`))
await host.waitForTimeout(3500) // > one heartbeat
const kept = await host.inputValue('#ans')
log(`typed text after 3.5 s of syncs: "${kept}"`)
if (kept !== 'Halb') fail('input was cleared while typing')
words[2] = null // Cleo already answered
await answerAll(words)
for (const p of players) await waitPhase(p, '.rv')
log('reveal reached on all 3')
await host.waitForTimeout(3500)
// no voting by default: nobody can veto Cleo's compound
if (await bob.getByRole('button', { name: /^Gilt nicht/ }).count()) fail('vote buttons shown although "Abstimmungen" is off')
const spark = host.getByRole('button', { name: 'Geistesblitz vergeben' })
if (await spark.count()) { await spark.first().click(); log('host sparked') }
await host.waitForTimeout(600)
await shot(host, '04-reveal')
const cards = await host.locator('.card').count()
if (cards !== 3) fail(`expected 3 cards, got ${cards}`)
for (const p of players) await p.getByRole('button', { name: /^Weiter/ }).click()
for (const p of players) await waitPhase(p, '.sc')
await host.waitForTimeout(1200)
await shot(host, '05-scores')
const scoresHost = await host.locator('.score').allTextContents()
const scoresBob = await bob.locator('.score').allTextContents()
log('scores host view', scoresHost.join(','), 'bob view', scoresBob.join(','))
if (scoresHost.join() !== scoresBob.join()) fail('scores differ between devices')
const byName = await host.evaluate(() => Object.fromEntries(window.__bg.session().state.players.map((p) => [p.name, p.score])))
log('scores', JSON.stringify(byName))
if (!(byName.Bob > byName.Hanna && byName.Hanna > 0)) fail('rare word should beat common word')
if (!(byName.Cleo > 0)) fail('compound should count without voting')
for (const p of players) await p.getByRole('button', { name: /Nächste Aufgabe/ }).click()

// Round 2: host leaves mid-question → Bob (earliest joiner) must take over
for (const p of players) await p.waitForSelector('#ans', { timeout: 10000 })
await bob.fill('#ans', await anAnswer(bob, 1)); await bob.keyboard.press('Enter')
log('closing host tab mid-question')
await host.close()
players.splice(0, 1)
await bob.waitForFunction(() => document.querySelector('.code') && true)
const t0 = Date.now()
// after takeover the question restarts, so Bob can answer again
await bob.waitForSelector('#ans', { timeout: 20000 })
log(`takeover after ${((Date.now() - t0) / 1000).toFixed(1)} s`)
await bob.fill('#ans', await anAnswer(bob, 2)); await bob.keyboard.press('Enter')
await cleo.waitForSelector('#ans', { timeout: 10000 })
await cleo.fill('#ans', await anAnswer(cleo, 3)); await cleo.keyboard.press('Enter')
for (const p of players) await waitPhase(p, '.rv')
log('round 2 resolved by new host')
await shot(bob, '06-reveal-after-takeover')

// Play remaining rounds quickly
for (let r = 0; r < 4; r++) {
  for (const p of players) {
    const b = p.getByRole('button', { name: /^Weiter|Nächste Aufgabe|Zum Endergebnis/ })
    await b.waitFor({ timeout: 15000 })
    await b.click()
  }
  const fin = await bob.locator('.fin').count()
  if (fin) break
  for (const p of players) await waitPhase(p, '.sc')
  for (const p of players) {
    const b = p.getByRole('button', { name: /Nächste Aufgabe|Zum Endergebnis/ })
    await b.click()
  }
  if (await bob.locator('.fin').count()) break
  await bob.waitForSelector('#ans, .fin', { timeout: 10000 })
  if (await bob.locator('.fin').count()) break
  await bob.fill('#ans', await anAnswer(bob, 4 + r)); await bob.keyboard.press('Enter')
  await cleo.waitForSelector('#ans')
  await cleo.fill('#ans', await anAnswer(cleo, 5 + r)); await cleo.keyboard.press('Enter')
  for (const p of players) await waitPhase(p, '.rv')
}
await bob.waitForSelector('.fin', { timeout: 20000 }).catch(() => fail('no final screen'))
await bob.waitForTimeout(1200)
await shot(bob, '07-final')
log('final:', (await bob.locator('.hero h1').textContent())?.trim())

// Scenario 2: the host reloads the page mid-game and must find its way back.
{
  const a = await open('Ada', 1)
  await a.getByRole('button', { name: 'Raum erstellen' }).click()
  await a.waitForSelector('.tiles')
  const code2 = (await a.locator('.tile').allTextContents()).join('')
  const b = await open('Ben', 2, `${BASE}#${code2}`)
  await b.getByRole('button', { name: 'Raum beitreten' }).click()
  await a.waitForFunction(() => document.querySelectorAll('.players li').length === 2)
  await a.getByRole('button', { name: /Spiel starten/ }).click()
  await a.waitForSelector('#ans')
  await a.reload()
  log('host reloaded mid-question')
  const t1 = Date.now()
  await a.waitForSelector('#ans, .locked', { timeout: 25000 })
  await b.waitForSelector('#ans, .locked', { timeout: 5000 })
  const view = async (p) => p.evaluate(() => { const s = window.__bg.session(); return { host: s.isHost, hostId: s.state.hostId, n: s.state.players.filter((x) => x.connected).length } })
  await a.waitForTimeout(3000)
  const [va, vb] = [await view(a), await view(b)]
  log(`back in game after ${((Date.now() - t1) / 1000).toFixed(1)} s`, JSON.stringify(va), JSON.stringify(vb))
  if (va.hostId !== vb.hostId || va.host === vb.host || va.n !== 2 || vb.n !== 2) fail('reload: devices disagree about the host')
  // the game still advances
  for (const p of [a, b]) {
    if (!(await p.locator('#ans').count())) continue
    await p.fill('#ans', await anAnswer(p, p === a ? 1 : 2))
    await p.keyboard.press('Enter')
  }
  await a.waitForSelector('.rv', { timeout: 30000 }).catch(() => fail('reload: round did not resolve'))
  log('round after reload resolved')
}

// Scenario 3 (solo): a typo is never changed silently – the player is asked "Meinst du …?"
{
  const p = await open('Tia', 4)
  await p.getByRole('button', { name: 'Allein üben' }).click()
  await p.getByRole('button', { name: /Los geht/ }).click()
  const typoRound = async (accept) => {
    await p.waitForSelector('#ans')
    const label = await p.evaluate(() => {
      const s = window.__bg.session().state
      return window.__bg.answers(s.prompt.id).find((x) => !x.auto && /^[A-Za-zäöüÄÖÜß]{8,}$/.test(x.label)).label
    })
    const typo = label.slice(0, 4) + label.slice(5) // drop one letter
    await p.fill('#ans', typo)
    await p.keyboard.press('Enter')
    await p.waitForTimeout(300)
    await shot(p, accept ? '09-toast' : '10-toast')
    await p.waitForSelector('.toast', { timeout: 3000 }).catch(() => fail(`no suggestion for "${typo}"`))
    const toast = (await p.locator('.toast b').textContent())?.trim()
    log(`typed "${typo}" → toast "Meinst du ${toast}?"`)
    if (toast !== label) fail(`suggested "${toast}" instead of "${label}"`)
    if (await p.locator('.locked').count()) fail('answer was submitted before confirming')
    if (accept) {
      await p.getByRole('button', { name: /^Ja,/ }).click()
    } else {
      // "Anderes Wort": the typo can't be submitted, the player fixes it
      await p.getByRole('button', { name: 'Anderes Wort' }).click()
      await p.keyboard.press('Enter')
      await p.waitForTimeout(300)
      if (await p.locator('.locked').count()) fail('typo was submitted')
      await p.fill('#ans', label)
      await p.keyboard.press('Enter')
    }
    // solo: the round resolves as soon as the only player has answered
    await p.waitForSelector('.rv', { timeout: 10000 })
    await p.waitForTimeout(1200)
    const sent = (await p.locator('.card .word').first().textContent())?.trim()
    if (sent !== label) fail(`submitted "${sent}"`)
    const status = await p.locator('.card .st').first().textContent()
    log(`${accept ? 'accepted' : 'fixed by hand'} → "${sent}": ${status.trim()}`)
  }
  await typoRound(true)
  await shot(p, '08-typo-reveal')
  await p.getByRole('button', { name: /^Weiter/ }).click()
  await p.getByRole('button', { name: /Nächste Aufgabe/ }).click()
  await typoRound(false)

  const next = async () => {
    await p.getByRole('button', { name: /^Weiter/ }).click()
    await p.getByRole('button', { name: /Nächste Aufgabe/ }).click()
    await p.waitForSelector('#ans')
  }
  const info = () => p.evaluate(() => {
    const s = window.__bg.session().state
    return { ...window.__bg.prompt(s.prompt.id), answers: window.__bg.answers(s.prompt.id) }
  })

  // English answer -> "Meinst du <deutsch>?"
  await next()
  {
    const { en } = await info()
    const [word, german] = Object.entries(en).find(([k]) => k.length >= 4 && k.length <= 12) ?? []
    if (!word) fail('prompt has no translations')
    await p.fill('#ans', word)
    await p.keyboard.press('Enter')
    await p.waitForSelector('.toast', { timeout: 3000 }).catch(() => fail(`no translation hint for "${word}"`))
    const toast = (await p.locator('.toast b').textContent())?.trim()
    const note = await p.locator('.toast .t-note').textContent()
    log(`typed "${word}" → toast "Meinst du ${toast}?"`)
    if (toast !== german || !note.includes('Englisch')) fail(`translation hint wrong: ${toast} / ${note}`)
    await shot(p, '11-translate')
    await p.getByRole('button', { name: /^Ja,/ }).click()
    await p.waitForSelector('.rv', { timeout: 10000 })
    await p.waitForTimeout(1200)
    const sent = (await p.locator('.card .word').first().textContent())?.trim()
    if (sent !== german) fail(`translated answer submitted as "${sent}"`)
    log(`accepted → "${sent}"`)
  }

  // bare umbrella term -> hint, the player can refine it
  await next()
  {
    const { heads, answers } = await info()
    await p.fill('#ans', heads[0])
    await p.keyboard.press('Enter')
    await p.waitForSelector('.toast', { timeout: 3000 }).catch(() => fail(`no umbrella hint for "${heads[0]}"`))
    const msg = await p.locator('.toast #mt').textContent()
    log(`typed "${heads[0]}" → "${msg.trim()}"`)
    if (!msg.includes('Oberbegriff')) fail('umbrella hint missing')
    await shot(p, '12-generic')
    await p.getByRole('button', { name: 'Genauer werden' }).click()
    if (await p.locator('.toast').count()) await p.waitForTimeout(400)
    if ((await p.inputValue('#ans')) !== heads[0]) fail('draft lost after "Genauer werden"')
    const better = answers.find((a) => !a.auto && a.tier >= 3).label
    await p.fill('#ans', better)
    await p.keyboard.press('Enter')
    await p.waitForSelector('.rv', { timeout: 10000 })
    log(`refined → "${better}"`)
  }
}

// Scenario 4 (solo): "Freie Antworten" lets words outside the dictionary through
{
  const p = await open('Uli', 5)
  await p.getByRole('button', { name: 'Allein üben' }).click()
  const sw = p.getByRole('switch', { name: /Freie Antworten/ })
  if ((await sw.getAttribute('aria-checked')) !== 'false') fail('free answers should be off by default')
  await sw.click()
  await p.waitForFunction(() => window.__bg.session().state.settings.free === true, null, { timeout: 5000 })
    .catch(() => fail('toggle did not switch free answers on'))
  await shot(p, '13-free-toggle')
  await p.getByRole('button', { name: /Los geht/ }).click()
  await p.waitForSelector('#ans')
  await p.fill('#ans', 'Xylofonwurstquark')
  await p.keyboard.press('Enter')
  await p.waitForSelector('.toast', { timeout: 3000 }).catch(() => fail('no hint for an unknown free answer'))
  if (await p.locator('.locked').count()) fail('free answer submitted without the hint')
  await shot(p, '14-free-hint')
  await p.getByRole('button', { name: 'Trotzdem abgeben' }).click()
  await p.waitForSelector('.rv', { timeout: 10000 })
  await p.waitForTimeout(1200)
  const status = (await p.locator('.card .st').first().textContent()).trim()
  log(`free answer → ${status}`)
  if (!status.includes('freie Antwort')) fail(`free answer status: ${status}`)
  // nonsense is still refused
  await p.getByRole('button', { name: /^Weiter/ }).click()
  await p.getByRole('button', { name: /Nächste Aufgabe/ }).click()
  await p.waitForSelector('#ans')
  await p.fill('#ans', '12345')
  await p.keyboard.press('Enter')
  await p.keyboard.press('Enter')
  await p.waitForTimeout(400)
  if (await p.locator('.locked').count()) fail('nonsense was accepted in free mode')
  log('nonsense still refused with free answers on')
}

if (errors.length) fail('console errors:\n' + errors.join('\n'))
await browser.close()
server.kill()
console.log(process.exitCode ? 'E2E FAILED' : 'E2E OK')
