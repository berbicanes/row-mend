import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const errors: string[] = []
test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('./')
})
test.afterEach(() => expect(errors).toEqual([]))

async function healthy(page: Page, name: string) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.screenshot({ path: `e2e/results/${test.info().project.name}-${name}.png`, fullPage: name === 'page' })
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

test('from a messy file to clean rows', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Match the columns' })).toBeVisible()
  await healthy(page, 'page')
  await expect(button(page, 'Check the rows')).toBeDisabled()
  await button(page, '3 April 2025').click()
  await button(page, '1,234, a whole number').click()
  await button(page, 'Check the rows').click()

  await expect(page.getByRole('heading', { name: 'Fix what needs fixing' })).toBeFocused()
  await expect(button(page, 'Problems (7)')).toBeVisible()
  await healthy(page, 'review')
  await page.getByLabel('Plan, row 6').fill('Premium')
  await page.getByLabel('Plan, row 6').press('Enter')
  await button(page, 'Change to “Premium”').click()
  await expect(button(page, 'Problems (4)')).toBeVisible()
  await page.getByLabel('Email, row 5').fill('jonas.weber@example.com')
  await page.getByLabel('Full name, row 8').fill('Info desk')
  await page.getByLabel('Yearly spend, row 9').fill('')
  await button(page, 'Remove row 11').click()
  await expect(button(page, 'Problems (0)')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(button(page, 'Problems (1)')).toBeVisible()
  await expect(page.getByText('Email is the same as in row 4')).toBeVisible()
  await button(page, 'Import 9 rows').click()

  await expect(page.getByText('9 rows imported.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Import finished' })).toBeInViewport()
  await healthy(page, 'done')
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, 'Download clean CSV').click()])
  const csv = readFileSync((await file.path())!, 'utf8')
  expect(csv).toContain('Amra Hodžić,amra@example.com,2025-04-03,1234,pro,true')
})

test('own Excel file, wrong file and pasted cells', async ({ page }) => {
  await button(page, 'Use another file').click()
  await healthy(page, 'upload')
  const input = page.locator('input[type=file]')
  await input.setInputFiles({ name: 'broken.xlsx', mimeType: '', buffer: Buffer.from('PK\u0003\u0004nope') })
  await expect(page.getByRole('alert')).toContainText('not a readable')
  await input.setInputFiles('test/fixtures/people.xlsx')
  await expect(page.getByLabel('Sheet')).toHaveValue('People')
  await button(page, 'Use another file').click()
  await page.getByText('Paste cells instead').click()
  await page.getByRole('textbox').fill('Name\tEmail\nAna\tana@example.com')
  await button(page, 'Use pasted cells').click()
  await button(page, 'Check the rows').click()
  await expect(page.getByText('No problems left')).toBeVisible()
})

test('50,000 rows', async ({ page }) => {
  await button(page, 'Use another file').click()
  await button(page, 'Load 50,000 rows').click()
  await button(page, 'Check the rows').click()
  await button(page, 'All rows (50000)').click()
  await expect(page.getByText('Page 1 of 1000')).toBeVisible()
  await healthy(page, 'large')
})

test('every framework example shows', async ({ page }) => {
  for (const name of ['Vue', 'Svelte', 'Solid', 'Angular', 'No framework']) {
    await button(page, name).click()
    await expect(page.getByLabel(`${name} example`)).toContainText('mporter')
  }
})
