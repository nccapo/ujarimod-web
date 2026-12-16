// Admin panel smoke test: the main admin flows in a real browser against the
// isolated end-to-end stack (TOTP required). Test data comes from e2e/stack.ts
// through the public APIs; every admin action is taken in the panel.
//
//   (in the Bible) dev/e2e/stack.sh up
//   npm run smoke
import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import {
  Account,
  admin,
  BLITZ,
  finishedFriendly,
  freshTOTP,
  identityCLI,
  liveFriendly,
  mailCode,
  markMailSeen,
  player,
  RUN,
  runningTournament,
  tournament,
  until,
} from './stack'

test.describe.configure({ mode: 'serial' })

let page: Page
let ui: Account // the admin in the browser
let ops: Account // a second admin that prepares data over the API

const dialog = () => page.getByRole('dialog')
const reason = (text: string) => dialog().getByLabel(/მიზეზი|დასაბუთება/).fill(text)

async function signIn(p: Page, who: Account) {
  await markMailSeen(who.email)
  await p.goto('/login')
  await p.getByLabel('ელფოსტა').fill(who.email)
  await p.getByRole('button', { name: 'კოდის მიღება' }).click()
  await p.getByLabel('კოდი').fill(await mailCode(who.email))
  await p.getByRole('button', { name: 'შესვლა', exact: true }).click()
}

test.beforeAll(async ({ browser }) => {
  ops = await admin('ops', true)
  ui = await admin('ui', false)
  page = await browser.newPage()
  page.on('pageerror', (e) => console.log(`page error: ${e.message}`))
  // One TOTP sign-in for the whole file; the tests share this page.
  await signIn(page, ui)
  await expect(page.getByRole('heading', { name: 'დამატებითი დაცვა' })).toBeVisible()
  await page.getByLabel('კოდი').fill(await freshTOTP(ui.totpSecret))
  await page.getByRole('button', { name: 'დადასტურება' }).click()
  await page.waitForURL('**/home')
})

test.afterAll(async () => {
  ops?.close()
  await page?.close()
})

test('an admin signed in with TOTP reaches the panel', async () => {
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'მთავარი', level: 1 })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'ადმინის განყოფილებები' })).toBeVisible()
})

test('users: search, card, suspend and restore, admin role, TOTP enroll and reset', async () => {
  const target = await new Account('user').signup()
  await page.goto('/admin/users')
  await page.getByRole('search').getByLabel('ძებნა').fill(target.handle)
  await page.getByRole('search').getByRole('button', { name: 'ძებნა' }).click()
  await page.getByRole('link', { name: target.handle, exact: true }).click()
  await expect(page.getByRole('heading', { name: target.handle, level: 1 })).toBeVisible()
  await expect(page.getByText(target.email)).toBeVisible()

  const act = async (button: string, confirm: string, done: string | RegExp) => {
    await page.getByRole('button', { name: button, exact: true }).click()
    await expect(dialog().getByRole('button', { name: confirm })).toBeDisabled()
    await reason(`smoke ${RUN}: ${button}`)
    await dialog().getByRole('button', { name: confirm }).click()
    await expect(page.getByText(done).first()).toBeVisible()
  }
  await act('ანგარიშის შეჩერება', 'ანგარიშის შეჩერება', 'ანგარიში შეჩერდა')
  // A suspended account cannot refresh its session.
  await expect(target.api('/v1/session/refresh')).rejects.toThrow()
  await act('ანგარიშის აღდგენა', 'ანგარიშის აღდგენა', 'ანგარიში აღდგა')
  await act('ადმინის როლის მინიჭება', 'ადმინის როლის მინიჭება', 'ადმინის როლი მიენიჭა')
  await act('გასაღების შექმნა', 'გასაღების შექმნა', 'TOTP გასაღები შეიქმნა')
  await expect(page.getByRole('heading', { name: /TOTP გასაღები/ })).toBeVisible()
  await page.getByRole('button', { name: 'დასრულება' }).click()
  await expect(page.getByRole('heading', { name: /TOTP გასაღები/ })).toHaveCount(0)
  await act('TOTP-ის გაუქმება', 'TOTP-ის გაუქმება', 'TOTP გაუქმდა')
  await act('როლის ჩამორთმევა', 'როლის ჩამორთმევა', 'ადმინის როლი ჩამოერთვა')
  // The card's Identity audit lists what was done.
  await expect(page.getByRole('cell', { name: `smoke ${RUN}: ანგარიშის შეჩერება` })).toBeVisible()
})

test('users: an admin cannot act on their own card', async () => {
  await page.goto('/admin/users')
  await page.getByRole('search').getByLabel('ძებნა').fill(ui.handle)
  await page.getByRole('search').getByRole('button', { name: 'ძებნა' }).click()
  await page.getByRole('link', { name: ui.handle, exact: true }).click()
  await expect(page.getByText('ეს შენი ანგარიშია')).toBeVisible()
  for (const name of ['ანგარიშის შეჩერება', 'როლის ჩამორთმევა', 'TOTP-ის გაუქმება']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled()
  }
})

test('invitations: create, the code shown once, revoke, audited', async () => {
  const who = `smoke ${RUN} invite`
  await page.goto('/admin/invites')
  await expect(page.getByRole('heading', { name: 'მოწვევები', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: 'ახალი მოწვევა' }).click()
  const create = page.getByRole('button', { name: 'მოწვევის შექმნა' })
  await expect(create).toBeDisabled()
  await page.getByLabel(/ვისთვისაა/).fill(who)
  await page.getByLabel(/რამდენი რეგისტრაცია/).fill('2')
  await page.getByLabel(/^ვადა/).selectOption('168')
  await page.getByLabel(/მიზეზი/).fill(`smoke ${RUN}: invite`)
  await create.click()

  // The code once, then gone.
  await expect(page.getByRole('heading', { name: `მოწვევის კოდი · ${who}` })).toBeVisible()
  const code = (await page.getByLabel('მოწვევის კოდი', { exact: true }).textContent()) ?? ''
  expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$/)
  const row = page.locator('tbody tr').filter({ hasText: who })
  await expect(row).toContainText('აქტიური')
  await expect(row).toContainText('0 / 2')
  await page.getByRole('button', { name: 'დასრულება' }).click()
  await expect(page.getByText(code)).toHaveCount(0)

  // Revoke: off the active tab, on the revoked one.
  await row.getByRole('button', { name: 'გაუქმება' }).click()
  await expect(dialog().getByRole('button', { name: 'მოწვევის გაუქმება' })).toBeDisabled()
  await reason(`smoke ${RUN}: revoke invite`)
  await dialog().getByRole('button', { name: 'მოწვევის გაუქმება' }).click()
  await expect(page.getByText(`მოწვევა გაუქმდა: ${who}`)).toBeVisible()
  await expect(row).toHaveCount(0)
  await page.getByRole('tab', { name: 'გაუქმებული' }).click()
  await expect(page).toHaveURL(/status=REVOKED/)
  await expect(page.locator('tbody tr').filter({ hasText: who })).toContainText('გაუქმებული')

  await page.goto('/admin/audit?action=invite-revoked')
  await expect(page.locator('tbody tr').filter({ hasText: `smoke ${RUN}: revoke invite` })).toHaveCount(1)
})

test('audit: filters and CSV export', async () => {
  await page.goto('/admin/audit')
  await expect(page.getByRole('heading', { name: 'აუდიტი', level: 1 })).toBeVisible()
  await page.getByLabel('ქმედება').selectOption('account-suspended')
  await expect(page).toHaveURL(/action=account-suspended/)
  const rows = page.locator('tbody tr')
  await expect(rows.first()).toBeVisible()
  await expect(rows.filter({ hasText: `smoke ${RUN}: ანგარიშის შეჩერება` })).toHaveCount(1)
  // A future day has nothing.
  await page.getByLabel('დან').fill('2099-01-01')
  await expect(page.getByText('ამ ფილტრით ჩანაწერი არ არის')).toBeVisible()
  await page.getByRole('button', { name: 'ფილტრის გასუფთავება' }).click()
  await expect(page).not.toHaveURL(/action=/)

  await page.getByLabel('ქმედება').selectOption('account-suspended')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV ექსპორტი' }).click()
  const file = await (await download).path()
  const csv = readFileSync(file, 'utf8')
  expect(csv.split('\n')[0]).toMatch(/,/)
  expect(csv).toContain(`smoke ${RUN}: ანგარიშის შეჩერება`)
  await expect(page.getByText(/ჩამოიტვირთა \d+ ჩანაწერი/)).toBeVisible()
})

test('verifications: approve and reject Organizer applications', async () => {
  const yes = await new Account('orgyes').signup()
  const no = await new Account('orgno').signup()
  for (const [a, first] of [[yes, 'Nino'], [no, 'Giorgi']] as const) {
    await a.api('/v1/verifications/organizer', { auth: true, body: { first_name: first, last_name: `Smoke${RUN}`, phone: '+995555123456', email: a.email } })
  }
  await page.goto('/admin/verifications')
  await page.getByRole('button', { name: `Nino Smoke${RUN}` }).click()
  await page.getByRole('region', { name: 'განაცხადი' }).getByRole('button', { name: 'დადასტურება' }).click()
  await expect(page.getByText(`@${yes.handle}: განაცხადი დადასტურდა.`)).toBeVisible()

  await page.getByRole('button', { name: `Giorgi Smoke${RUN}` }).click()
  const review = page.getByRole('region', { name: 'განაცხადი' })
  await review.getByRole('button', { name: 'უარყოფა' }).click()
  await expect(review.getByText('უარის მიზეზი მიუთითე.')).toBeVisible()
  await review.getByLabel(/მიზეზი/).fill(`smoke ${RUN}: not a club`)
  await review.getByRole('button', { name: 'უარყოფა' }).click()
  await expect(page.getByText(`@${no.handle}: განაცხადი უარყოფილია.`)).toBeVisible()

  const me = await yes.api('/v1/me', { method: 'GET', auth: true })
  expect(JSON.stringify(me)).toMatch(/APPROVED|organizer/i)
})

/** organizer makes an Organizer (a new account, or one given): it applies and `ops` approves over the API. */
async function organizer(who: string | Account): Promise<Account> {
  const a = typeof who === 'string' ? await new Account(who).signup() : who
  // ops signed in at the start of the file; its access token lasts 10 minutes.
  ops.token = (await ops.api<{ access_token: string }>('/v1/session/refresh')).access_token
  const req = await a.api('/v1/verifications/organizer', { auth: true, body: { first_name: 'Org', last_name: `Smoke${RUN}`, phone: '+995555123456', email: a.email } })
  const queue = await ops.api<{ requests: { request_id: string; version: number }[] }>('/v1/admin/verifications?status=SUBMITTED&kind=ORGANIZER', { method: 'GET', auth: true })
  const v = queue.requests.find((r) => r.request_id === req.request_id)!
  await ops.api(`/v1/admin/verifications/${v.request_id}/decision`, { auth: true, body: { decision: 'APPROVE', reason: '', expected_version: v.version } })
  return a
}

const card = (who: Account) => ops.api<{ roles: string[]; organizer_status: string; audit: { action: string; detail: { reason?: string } }[] }>(
  `/v1/admin/accounts/${who.id}`, { method: 'GET', auth: true })

test('users: suspend Organizer status from the card; a stale dialog is refused', async () => {
  const org = await organizer('org')
  await page.goto(`/admin/users/${org.id}`)
  await expect(page.getByRole('heading', { name: org.handle, level: 1 })).toBeVisible()
  const panel = page.getByRole('region', { name: /ორგანიზატორის სტატუსი/ })
  await expect(panel.getByText('ორგანიზატორი', { exact: true })).toBeVisible()
  await panel.getByRole('button', { name: 'ორგანიზატორის სტატუსის შეჩერება' }).click()
  await expect(dialog().getByText('მინიჭებული ქულები რჩება.', { exact: false })).toBeVisible()
  await expect(dialog().getByRole('button', { name: 'ორგანიზატორის სტატუსის შეჩერება' })).toBeDisabled()
  await reason(`smoke ${RUN}: organizer suspended`)
  await page.screenshot({ path: 'test-results/organizer-suspend-dialog.png' })
  await dialog().getByRole('button', { name: 'ორგანიზატორის სტატუსის შეჩერება' }).click()
  await expect(page.getByText(`@${org.handle}: ორგანიზატორის სტატუსი შეჩერდა`)).toBeVisible()
  // The card is re-read: the role is gone, the status is suspended, the button is gone, the audit has the row.
  await expect(panel.getByText('შეჩერებულია', { exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'ორგანიზატორის სტატუსის შეჩერება' })).toHaveCount(0)
  const row = page.getByRole('row').filter({ hasText: 'ორგანიზატორის შეჩერება' })
  await expect(row.getByRole('cell', { name: `smoke ${RUN}: organizer suspended` })).toBeVisible()
  await page.screenshot({ path: 'test-results/organizer-suspended-card.png', fullPage: true })
  const after = await card(org)
  expect(after.roles).not.toContain('organizer')
  expect(after.organizer_status).toBe('SUSPENDED')
  expect(after.audit.some((x) => x.action === 'organizer-suspended' && x.detail.reason === `smoke ${RUN}: organizer suspended`)).toBe(true)

  // Another admin suspends while this dialog is open: Identity answers not_organizer and the card is re-read.
  const late = await organizer('orglate')
  await page.goto(`/admin/users/${late.id}`)
  await page.getByRole('button', { name: 'ორგანიზატორის სტატუსის შეჩერება' }).click()
  await reason(`smoke ${RUN}: too late`)
  await ops.api(`/v1/admin/organizers/${late.id}/suspend`, { auth: true, body: { reason: `smoke ${RUN}: first` } })
  await dialog().getByRole('button', { name: 'ორგანიზატორის სტატუსის შეჩერება' }).click()
  await expect(dialog().getByText('ანგარიში უკვე აღარ არის ორგანიზატორი')).toBeVisible()
  await dialog().getByRole('button', { name: 'უკან დაბრუნება' }).click()
  await expect(page.getByRole('region', { name: /ორგანიზატორის სტატუსი/ }).getByText('შეჩერებულია', { exact: true })).toBeVisible()
})

test('users: an admin who is also an Organizer cannot suspend their own Organizer status', async ({ browser }) => {
  // Only an admin opens a user card, so the Organizer viewing their own card is an admin too.
  // Its own browser context keeps the shared page signed in as `ui`.
  const self = await admin('selforg', false)
  await organizer(self)
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  p.on('pageerror', (e) => console.log(`page error: ${e.message}`))
  await signIn(p, self)
  await expect(p.getByRole('heading', { name: 'დამატებითი დაცვა' })).toBeVisible()
  await p.getByLabel('კოდი').fill(await freshTOTP(self.totpSecret))
  await p.getByRole('button', { name: 'დადასტურება' }).click()
  await p.waitForURL('**/home')

  await p.goto(`/admin/users/${self.id}`)
  await expect(p.getByRole('heading', { name: self.handle, level: 1 })).toBeVisible()
  await expect(p.getByText('ეს შენი ანგარიშია')).toBeVisible()
  const panel = p.getByRole('region', { name: /ორგანიზატორის სტატუსი/ })
  await expect(panel.getByText('ორგანიზატორი', { exact: true })).toBeVisible()
  const suspend = panel.getByRole('button', { name: 'ორგანიზატორის სტატუსის შეჩერება' })
  await expect(suspend).toBeDisabled()
  await expect(panel.getByText('საკუთარ ანგარიშზე გამორთულია.')).toBeVisible()
  await suspend.click({ force: true })
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await p.screenshot({ path: 'test-results/organizer-own-card.png', fullPage: true })
  await ctx.close()

  // Nothing changed: the role is still there and no suspension was audited.
  const after = await card(self)
  expect(after.roles).toEqual(expect.arrayContaining(['admin', 'organizer']))
  expect(after.organizer_status).toBe('ACTIVE')
  expect(after.audit.some((x) => x.action === 'organizer-suspended')).toBe(false)
})

test('tournaments: the Challenger filter, kept in the URL; a full tab says it may be incomplete', async () => {
  // An Organizer's Challenger and an admin's Open 100 in the same tab.
  const org = await organizer('chal')
  // The approved role needs a new login (roles_pending until then), and an
  // Organizer signs in with TOTP: the operator enrolls it, as for an admin.
  org.totpSecret = /secret: (\S+)/.exec(identityCLI('totp', 'enroll', org.handle, '--reason', 'admin smoke test'))![1]
  await org.totpLogin()
  await org.connect()
  const startsAt = new Date(Date.now() + 4 * 3600_000).toISOString()
  const chName = `Smoke Ch ${RUN}`
  const ch = await org.command({ type: 'tournament.create-challenger', name: chName, pool: BLITZ, rounds: 3, starts_at: startsAt })
  expect(ch.ok, JSON.stringify(ch)).toBe(true)
  org.close()
  const mainName = `Smoke Main ${RUN}`
  const main = await ops.command({ type: 'tournament.create', name: mainName, pool: BLITZ, rounds: 3, starts_at: startsAt, category: 'OPEN_100', series_id: `smoke-main-${RUN}` })
  expect(main.ok, JSON.stringify(main)).toBe(true)

  await page.goto('/admin/tournaments?tab=open')
  const filter = page.getByRole('group', { name: 'ტურნირის სახე' })
  const rows = page.getByRole('row')
  await expect(rows.filter({ hasText: chName })).toBeVisible()
  await expect(rows.filter({ hasText: mainName })).toBeVisible()
  await expect(filter.getByRole('button', { name: /^ყველა/ })).toHaveAttribute('aria-pressed', 'true')

  await filter.getByRole('button', { name: /^Challenger/ }).click()
  await expect(page).toHaveURL(/[?&]kind=challenger/)
  await expect(filter.getByRole('button', { name: /^Challenger/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(rows.filter({ hasText: chName })).toBeVisible()
  await expect(rows.filter({ hasText: mainName })).toHaveCount(0)
  await expect(page.getByText(/ნაჩვენებია ამ ჩანართის \d+ უახლესი/)).toHaveCount(0)
  await page.screenshot({ path: 'test-results/tournaments-challenger-filter.png', fullPage: true })

  // The filter stays when the tab changes, and a link with ?kind= opens it.
  await page.getByRole('tab', { name: 'მიმდინარე' }).click()
  await expect(page).toHaveURL(/[?&]kind=challenger/)
  await page.goto('/admin/tournaments?tab=open&kind=main')
  await expect(filter.getByRole('button', { name: /^მთავარი ტურნირები/ })).toHaveAttribute('aria-pressed', 'true')
  await expect(rows.filter({ hasText: mainName })).toBeVisible()
  await expect(rows.filter({ hasText: chName })).toHaveCount(0)
  await filter.getByRole('button', { name: /^ყველა/ }).click()
  await expect(page).not.toHaveURL(/kind=/)
  await expect(rows.filter({ hasText: chName })).toBeVisible()

  // A tab that returns the server's 50 says older tournaments may be missing.
  // The stack has fewer, so the socket reply is padded to 50 rows here.
  let pad = true
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer()
    server.onMessage((m) => {
      if (!pad || typeof m !== 'string') return ws.send(m)
      const msg = JSON.parse(m)
      const list = msg.payload?.tournaments
      if (!Array.isArray(list) || list.length === 0 || list.length >= 50) return ws.send(m)
      const extra = Array.from({ length: 50 - list.length }, (_, i) => ({ ...list[list.length - 1], tournament_id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, name: `Padding ${i}`, category: 'TOURNAMENT_CATEGORY_OPEN_100', organizer_id: '' }))
      ws.send(JSON.stringify({ ...msg, payload: { ...msg.payload, tournaments: [...list, ...extra] } }))
    })
  })
  await page.goto('/admin/tournaments?tab=open&kind=challenger')
  await expect(page.getByText('ნაჩვენებია ამ ჩანართის 50 უახლესი ტურნირი')).toBeVisible()
  await expect(rows.filter({ hasText: chName })).toBeVisible()
  await expect(rows.filter({ hasText: 'Padding 0' })).toHaveCount(0)
  await page.screenshot({ path: 'test-results/tournaments-challenger-incomplete.png', fullPage: true })
  pad = false
  await page.goto('/admin/tournaments?tab=open')
  await expect(page.getByText(/ნაჩვენებია ამ ჩანართის \d+ უახლესი/)).toHaveCount(0)
})

test('tables: sort by column with the mouse and the keyboard, aria-sort, back to the default order', async () => {
  // The open tab has at least the two tournaments of the Challenger test.
  await page.goto('/admin/tournaments?tab=open')
  const names = page.locator('tbody tr td:first-child a')
  await expect(names.first()).toBeVisible()
  const start = page.getByRole('columnheader', { name: 'დაწყება' })
  const name = page.getByRole('columnheader', { name: 'სახელი' })
  // The default order is Tournament's: newest start first.
  await expect(start).toHaveAttribute('aria-sort', 'descending')
  await expect(name).not.toHaveAttribute('aria-sort')
  const loaded = await names.allTextContents()
  // Sorted as the page sorts: the browser's own collation for 'ka' (Chrome's
  // puts Latin before Georgian; Node's ICU does the opposite).
  const kaSort = (xs: string[]) => page.evaluate((v) => [...v].sort((a, b) => a.localeCompare(b, 'ka', { sensitivity: 'base', numeric: true })), xs)
  const byName = await kaSort(loaded)

  await name.getByRole('button').click()
  await expect(name).toHaveAttribute('aria-sort', 'ascending')
  await expect(start).not.toHaveAttribute('aria-sort')
  await expect(names).toHaveText(byName)
  await expect(page.getByText('დალაგებულია სვეტით „სახელი“, ზრდადობით.')).toBeVisible()
  await page.screenshot({ path: 'test-results/tables-sorted-by-name.png', fullPage: true })

  // The keyboard: the header is a button.
  await name.getByRole('button').focus()
  await page.keyboard.press('Enter')
  await expect(name).toHaveAttribute('aria-sort', 'descending')
  // Descending reverses the comparison; equal names keep the loaded order.
  await expect(names).toHaveText(await page.evaluate((v) => [...v].sort((a, b) => b.localeCompare(a, 'ka', { sensitivity: 'base', numeric: true })), loaded))
  await page.keyboard.press('Space')
  await expect(name).not.toHaveAttribute('aria-sort')
  await expect(start).toHaveAttribute('aria-sort', 'descending')
  await expect(names).toHaveText(loaded)

  // A sort can be undone from the note too; the Challenger filter keeps it.
  await page.getByRole('button', { name: 'მონაწილე' }).click()
  await expect(page.getByRole('columnheader', { name: 'მონაწილე' })).toHaveAttribute('aria-sort', 'descending')
  await page.getByRole('group', { name: 'ტურნირის სახე' }).getByRole('button', { name: /^Challenger/ }).click()
  await expect(page.getByRole('columnheader', { name: 'მონაწილე' })).toHaveAttribute('aria-sort', 'descending')
  await page.getByRole('button', { name: 'საწყისი რიგი' }).click()
  await expect(start).toHaveAttribute('aria-sort', 'descending')
  await expect(page.getByText(/დალაგებულია სვეტით/)).toHaveCount(0)

  // The audit sorts its loaded page by action.
  await page.goto('/admin/audit')
  const action = page.getByRole('columnheader', { name: 'ქმედება' })
  await expect(page.getByRole('columnheader', { name: 'დრო' })).toHaveAttribute('aria-sort', 'descending')
  await action.getByRole('button').click()
  await expect(action).toHaveAttribute('aria-sort', 'ascending')
  const actions = await page.locator('tbody tr td:nth-child(4)').allTextContents()
  expect(actions.length).toBeGreaterThan(1)
  expect(actions).toEqual(await kaSort(actions))
  await page.screenshot({ path: 'test-results/tables-audit-by-action.png', fullPage: true })
})

test('fair play: decide, revoke and restore a sanction, version conflict, revise', async () => {
  const [a, b] = [await player('fa'), await player('fb')]
  const { gameId, white, black } = await finishedFriendly(a, b)
  await until('the report to be accepted', async () => (await black.command({ type: 'fairplay.report', game_id: gameId, accused_id: white.id, category: 'CHEATING', description: `smoke ${RUN}` })).ok, 15_000, 500)
  const caseOf = async () => ((await ops.query({ type: 'fairplay.cases', statuses: ['OPEN', 'DECIDED'], limit: 100 })).payload.cases ?? []).find((c: any) => c.game_id === gameId)
  const kase = await until('the case', caseOf)

  await page.goto('/admin/fairplay')
  await page.goto(`/admin/fairplay/case/${kase.case_id}`)
  const decision = page.getByRole('region', { name: 'გადაწყვეტილება' })
  await decision.getByLabel('დარღვევა დადასტურდა').check()
  await decision.getByLabel('დასაბუთება').fill(`smoke ${RUN}: engine moves`)
  await decision.getByRole('button', { name: 'გადაწყვეტილების ჩაწერა' }).click()
  await dialog().getByRole('button', { name: 'გადაწყვეტილების ჩაწერა' }).click()
  await expect(page.getByText('გადაწყვეტილება ჩაიწერა.')).toBeVisible()

  const sanctions = page.getByRole('region', { name: 'სანქციები' })
  await sanctions.getByRole('button', { name: 'მოხსნა' }).first().click()
  await reason(`smoke ${RUN}: revoke`)
  await dialog().getByRole('button', { name: 'სანქციის მოხსნა' }).click()
  await expect(sanctions.getByRole('button', { name: 'აღდგენა' }).first()).toBeVisible()
  await sanctions.getByRole('button', { name: 'აღდგენა' }).first().click()
  await reason(`smoke ${RUN}: restore`)
  await dialog().getByRole('button', { name: 'სანქციის აღდგენა' }).click()
  await expect(sanctions.getByRole('button', { name: 'მოხსნა' }).first()).toBeVisible()

  // A second case: another admin decides while this page is open.
  const [c, d] = [await player('fc'), await player('fd')]
  const g2 = await finishedFriendly(c, d)
  await until('the second report', async () => (await g2.black.command({ type: 'fairplay.report', game_id: g2.gameId, accused_id: g2.white.id, category: 'CHEATING', description: `smoke ${RUN} 2` })).ok, 15_000, 500)
  const k2 = await until('the second case', async () => ((await ops.query({ type: 'fairplay.cases', statuses: ['OPEN'], limit: 100 })).payload.cases ?? []).find((x: any) => x.game_id === g2.gameId))
  await page.goto(`/admin/fairplay/case/${k2.case_id}`)
  await expect(decision.getByRole('heading', { name: 'გადაწყვეტილება' })).toBeVisible()
  const other = await ops.command({ type: 'fairplay.decide', case_id: k2.case_id, expected_version: k2.version, finding: 'NO_VIOLATION_FOUND', rationale: `smoke ${RUN}: other admin` })
  expect(other.ok, JSON.stringify(other)).toBe(true)
  // This page still holds the old version: its decision meets the conflict.
  await decision.getByLabel('მტკიცებულება არასაკმარისია').check()
  await decision.getByLabel('დასაბუთება').fill(`smoke ${RUN}: stale`)
  await decision.getByRole('button', { name: 'გადაწყვეტილების ჩაწერა' }).click()
  await dialog().getByRole('button', { name: 'გადაწყვეტილების ჩაწერა' }).click()
  await expect(page.getByText('საქმე ამასობაში შეიცვალა')).toBeVisible()
  await expect(page.getByText(`smoke ${RUN}: other admin`)).toBeVisible()
  // The fresh case now offers the revision.
  const revise = page.getByRole('region', { name: 'გადაწყვეტილება' })
  await expect(revise.getByRole('heading', { name: 'გადაწყვეტილების ახალი რედაქცია' })).toBeVisible()
  await expect(revise.getByLabel('დარღვევა დადასტურდა')).toHaveCount(0)
  await revise.getByLabel('მტკიცებულება არასაკმარისია').check()
  await revise.getByLabel('დასაბუთება').fill(`smoke ${RUN}: revised`)
  await revise.getByRole('button', { name: 'რედაქციის ჩაწერა' }).click()
  await dialog().getByRole('button', { name: 'რედაქციის ჩაწერა' }).click()
  await expect(page.getByText('ახალი რედაქცია ჩაიწერა.')).toBeVisible()
})

test('tournaments: Challenger is not offered; the tournament page: live removal, undo disqualification, correct result, hold, resume, conflict, cancel', async () => {
  await page.goto('/admin/tournaments?create=1')
  const category = page.getByLabel('კატეგორია')
  await expect(category.locator('option')).toHaveText(['Open 100', 'Masters', 'Grand Slam'])
  // Tournament refuses an admin's Challenger too.
  const refused = await ops.command({ type: 'tournament.create', name: `Adm Ch ${RUN}`, pool: { initial_ms: 180_000, increment_ms: 2_000 }, rounds: 3, starts_at: new Date(Date.now() + 600_000).toISOString(), category: 'CHALLENGER', round_pause_ms: 1000 })
  expect(refused.code).toBe('ERROR_CODE_INVALID_ARGUMENT')
  await page.getByRole('button', { name: 'დახურვა' }).click()
  // Fair Play still offers removal by typed ids.
  await page.goto('/admin/fairplay')
  await page.getByRole('button', { name: 'მოხსნა ტურნირის დროს' }).click()
  await expect(dialog().getByLabel('ტურნირის ID')).toBeVisible()
  await dialog().getByRole('button', { name: 'უკან დაბრუნება' }).click()

  const ps = [await player('ta'), await player('tb'), await player('tc'), await player('td')]
  const handleOf = (id: string) => ps.find((p) => p.id === id)!.handle
  const t = await runningTournament(ops, ps, 2)
  const name = (await tournament(ops, t.id)).name as string
  const pairing = t.pairings.find((p: any) => p.game_id)!
  const loser = ps.find((p) => p.id === pairing.white_player_id)!
  // Round 1: White resigns on one board; the other board's game goes on.
  await resign(loser, pairing.game_id)

  // The list opens the tournament inside the panel.
  await page.goto('/admin/tournaments')
  await page.getByRole('row').filter({ hasText: name }).getByRole('link', { name }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${t.id}$`))
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  await expect(page.getByText('მიმდინარეობს').first()).toBeVisible()
  const entries = page.getByRole('region', { name: 'მონაწილეები' })
  const pairings = page.getByRole('region', { name: 'წყვილები' })
  await expect(entries.getByRole('row')).toHaveCount(5)

  // Live removal of the other board's White, from their participant row:
  // disqualified at once (Fair Play asks Tournament).
  const other = t.pairings.find((p: any) => p.game_id && p.pairing_id !== pairing.pairing_id)!
  const cheat = other.white_player_id
  const cheatRow = entries.getByRole('row').filter({ hasText: handleOf(cheat) })
  await cheatRow.getByRole('button', { name: 'მოხსნა ტურნირის დროს' }).click()
  await expect(dialog().getByText(handleOf(cheat))).toBeVisible()
  await expect(dialog().getByLabel('ტურნირის ID')).toHaveCount(0)
  await dialog().getByLabel('დასაბუთება').fill(`smoke ${RUN}: live removal`)
  await dialog().getByRole('button', { name: 'მოთამაშის მოხსნა' }).click()
  await expect(page.getByText('მოხსნის გადაწყვეტილება ჩაიწერა')).toBeVisible()
  await expect(cheatRow).toContainText('დისკვალიფიცირებული', { timeout: 30_000 })

  // Undo the disqualification on the same row.
  await cheatRow.getByRole('button', { name: 'დისკვალიფიკაციის გაუქმება' }).click()
  await expect(dialog().getByRole('button', { name: 'დისკვალიფიკაციის გაუქმება' })).toBeDisabled()
  await reason(`smoke ${RUN}: reinstate`)
  await submit('დისკვალიფიკაციის გაუქმება', page.getByText('დისკვალიფიკაცია გაუქმდა; ცხრილი განახლდება.'))
  await expect(cheatRow).toContainText('მონაწილე')
  // The other board ends too, so round 1 can close.
  await resign(ps.find((p) => p.id === other.black_player_id)!, other.game_id)

  // Correct the resigned game's result once round 1 has closed.
  await until('round 1 to close', async () => ((await tournament(ops, t.id))?.current_round ?? 0) >= 2, 60_000, 1000)
  await page.reload()
  await page.getByRole('tablist', { name: 'ტური' }).getByRole('tab', { name: 'ტური 1' }).click()
  const board = pairings.getByRole('row').filter({ hasText: loser.handle })
  await board.getByRole('button', { name: 'შედეგის შესწორება' }).click()
  await expect(dialog().getByText('ახლანდელი შედეგი: 0–1')).toBeVisible()
  await dialog().getByLabel(/ახალი შედეგი/).selectOption('DRAW')
  await reason(`smoke ${RUN}: arbiter error`)
  await submit('შედეგის შესწორება', page.getByText('შედეგი შესწორდა; ცხრილი გადაითვლება.'))
  await expect(board).toContainText('½–½')
  await expect(board).toContainText('შესწორებული')
  await expect(board).toContainText(`თავდაპირველად 0–1 · smoke ${RUN}: arbiter error`)
  await expect(page.getByRole('region', { name: /ცხრილი/ }).getByRole('row')).toHaveCount(5)

  // The public page keeps the badge, has no admin buttons and links here.
  await page.goto(`/tournament/${t.id}`)
  await page.getByRole('tablist', { name: 'ტური' }).getByRole('tab', { name: '1', exact: true }).click()
  await expect(page.getByText(/შესწორებული \(თავდაპირველად 0–1\)/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'შედეგის შესწორება' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'შეჩერება' })).toHaveCount(0)
  await page.getByRole('link', { name: /ადმინისტრირება ადმინ პანელში/ }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${t.id}$`))

  // Hold from the page head: the banner shows the reason.
  await page.getByRole('button', { name: 'შეჩერება', exact: true }).click()
  await reason(`smoke ${RUN}: hold`)
  await submit('ტურნირის შეჩერება', page.getByText(`ტურნირი შეჩერებულია: smoke ${RUN}: hold`))
  // The reinstated player takes part again, so the hold reaches their inbox.
  const reinstated = ps.find((p) => p.id === cheat)!
  await until('the reinstated player\'s pause notice', async () =>
    ((await reinstated.query({ type: 'notification.inbox', limit: 20 })).payload?.items ?? [])
      .some((i: any) => i.topic === 'TOPIC_TOURNAMENT_PAUSED' && i.params?.tournament_id === t.id), 20_000, 500)
  // Home's held counter opens this page when it is the only held tournament.
  const held = ((await ops.query({ type: 'tournament.list', statuses: ['ON_HOLD'], limit: 50 })).payload.tournaments ?? []) as any[]
  if (held.length === 1) {
    await page.goto('/admin')
    await expect(page.getByRole('link', { name: /შეჩერებული ტურნირები/ })).toHaveAttribute('href', `/admin/tournaments/${t.id}`)
    await page.getByRole('link', { name: /შეჩერებული ტურნირები/ }).click()
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  } else {
    await page.goto('/admin')
    await expect(page.getByRole('link', { name: /შეჩერებული ტურნირები/ })).toHaveAttribute('href', '/admin/tournaments')
    await page.goto(`/admin/tournaments/${t.id}`)
  }

  // Resume takes no reason (Tournament's resume has none).
  await page.getByRole('button', { name: 'გაგრძელება', exact: true }).click()
  await expect(dialog().getByLabel(/მიზეზი/)).toHaveCount(0)
  await submit('ტურნირის გაგრძელება', page.getByText(`${name}: გაგრძელდა.`))
  await expect(page.getByText(/ტურნირი შეჩერებულია/)).toHaveCount(0)

  // Another admin holds and resumes while this dialog is open: the first try
  // shows the conflict, the second sends the version just read.
  await page.getByRole('button', { name: 'შეჩერება', exact: true }).click()
  await reason(`smoke ${RUN}: hold to cancel`)
  for (const type of ['tournament.hold', 'tournament.resume']) {
    const { version } = await tournament(ops, t.id)
    const r = await ops.command({ type, tournament_id: t.id, expected_version: version, ...(type === 'tournament.hold' ? { reason: `smoke ${RUN}: other admin` } : {}) })
    expect(r.ok, JSON.stringify(r)).toBe(true)
  }
  await dialog().getByRole('button', { name: 'ტურნირის შეჩერება' }).click()
  await expect(dialog().getByText(/ტურნირი ამასობაში შეიცვალა/)).toBeVisible()
  await dialog().getByRole('button', { name: 'ტურნირის შეჩერება' }).click()
  await expect(page.getByText(`ტურნირი შეჩერებულია: smoke ${RUN}: hold to cancel`)).toBeVisible()

  // Cancel from the list row, with the same dialog.
  await page.goto('/admin/tournaments')
  const row = page.getByRole('row').filter({ hasText: name })
  await expect(row.getByText('შეჩერებულია')).toBeVisible()
  await row.getByRole('button', { name: 'გაუქმება' }).click()
  await reason(`smoke ${RUN}: cancel`)
  await submit('ტურნირის გაუქმება', page.getByText(`${name}: გაუქმდა.`))
  await until('the tournament to be cancelled', async () => (await tournament(ops, t.id))?.status === 'TOURNAMENT_STATUS_CANCELLED', 20_000)
  await page.goto(`/admin/tournaments/${t.id}`)
  await expect(page.getByText(`ტურნირი გაუქმდა: smoke ${RUN}: cancel`)).toBeVisible()
  await expect(page.getByRole('button', { name: 'გაუქმება', exact: true })).toHaveCount(0)
  ps.forEach((p) => p.close())
})

test('incidents: pause and resume tournament games; two-step Friendly cancel', async () => {
  const ps = [await player('ia'), await player('ib')]
  const t = await runningTournament(ops, ps, 1)
  await page.goto('/admin/incidents')
  await page.getByLabel(/ხარვეზის აღწერა/).fill(`smoke ${RUN}: incident`)
  await page.getByRole('button', { name: 'ყველას შეჩერება' }).click()
  await dialog().getByRole('button', { name: 'ყველას შეჩერება' }).click()
  await expect(page.getByText('ტურნირის პარტიები შეჩერდა; ტურნირები ავტომატურად შეჩერდება.')).toBeVisible()
  await until('the tournament to be held', async () => (await tournament(ops, t.id))?.status === 'TOURNAMENT_STATUS_ON_HOLD', 20_000)
  await page.getByRole('button', { name: 'ყველას გაგრძელება' }).click()
  await dialog().getByRole('button', { name: 'ყველას გაგრძელება' }).click()
  await expect(page.getByText('ტურნირის პარტიები გაგრძელდა.')).toBeVisible()

  const [a, b] = [await player('ja'), await player('jb')]
  const f = await liveFriendly(a, b)
  await page.getByRole('button', { name: '1. სიის ნახვა' }).click()
  await expect(page.locator(`a[href="/game/${f.gw.id}"]`)).toBeVisible()
  await page.getByRole('button', { name: '2. გაუქმება' }).click()
  await dialog().getByRole('button', { name: /პარტიის გაუქმება/ }).click()
  await expect(page.getByText('ამხანაგური პარტიები გაუქმდა შედეგისა და რეიტინგის გარეშე.')).toBeVisible()
  const after = (await a.request({ type: 'game.sync', game_id: f.gw.id })).payload as any
  expect(after.status).toBe('GAME_STATUS_ABORTED')
  ;[...ps, a, b].forEach((p) => p.close())
})

test('account closure, then "deleted player" in the panel and on public pages', async ({ browser }) => {
  const [a, b] = [await player('ca'), await player('cb')]
  const { gameId } = await finishedFriendly(a, b)
  const gone = a
  // The player closes their own account in their browser.
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  await signIn(p, gone)
  await p.waitForURL('**/home')
  await p.goto('/account')
  await p.getByRole('button', { name: 'რა მოხდება დახურვისას?' }).click()
  await p.getByLabel(/გავიგე, რომ ეს საბოლოოა/).check()
  await markMailSeen(gone.email)
  await p.getByRole('button', { name: 'დახურვის კოდის მიღება ელფოსტაზე' }).click()
  await p.getByLabel('6-ნიშნა კოდი').fill(await mailCode(gone.email))
  await p.getByLabel(/დასადასტურებლად ჩაწერე შენი მეტსახელი/).fill(gone.handle)
  await p.getByRole('button', { name: 'ანგარიშის საბოლოოდ დახურვა' }).click()
  await p.waitForURL('**/account/closed')
  await ctx.close()

  // Admin: the account is found only by id and shows as deleted, read-only.
  await page.goto(`/admin/users?q=${gone.handle}`)
  await expect(page.getByText('ანგარიში ვერ მოიძებნა')).toBeVisible()
  await page.goto(`/admin/users/${gone.id}`)
  await expect(page.getByRole('heading', { name: 'წაშლილი მოთამაშე', level: 1 })).toBeVisible()
  await expect(page.getByText('ანგარიში დახურულია')).toBeVisible()

  // Public pages: the old handle is gone; the game shows the deleted label.
  await page.goto(`/player/${gone.handle}`)
  await expect(page.getByText(gone.handle, { exact: true })).toHaveCount(0)
  await page.goto(`/game/${gameId}/moves`)
  await expect(page.getByText('წაშლილი მოთამაშე').first()).toBeVisible()
  await page.goto(`/player/${b.handle}/games`)
  await expect(page.getByText('წაშლილი მოთამაშე').first()).toBeVisible()
  b.close()
})

/** resign waits until a game started, then resigns it for that player. */
async function resign(who: Account, gameId: string) {
  const snap = await until('the game to start', async () => {
    const r = await who.request({ type: 'game.subscribe', game_id: gameId })
    const s = r.payload as any
    return r.type === 'game.snapshot' && s.status === 'GAME_STATUS_ACTIVE' ? s : undefined
  }, 30_000, 500)
  const res = await who.command({ type: 'game.command', game_id: gameId, action: 'resign', expected_version: snap.game_version, expected_ply: snap.ply ?? 0 })
  expect(res.ok, JSON.stringify(res)).toBe(true)
}

/**
 * submit confirms the open dialog and waits for done. A running tournament
 * changes on its own (a result, a new round), so one version conflict is
 * retried: the dialog then holds the version it just read.
 */
async function submit(button: string, done: Locator) {
  const confirm = dialog().getByRole('button', { name: button })
  const conflict = dialog().getByText(/ამასობაში შეიცვალა/)
  await confirm.click()
  await expect(done.or(conflict)).toBeVisible()
  if (await conflict.isVisible()) {
    await confirm.click()
    await expect(done).toBeVisible()
  }
}
