// Rebuilds the README and social images. Start the site first: pnpm site:build && npx vite preview site --port 4317
import { chromium } from '@playwright/test'

const here = new URL('.', import.meta.url)
const file = (path) => new URL(path, here).pathname
const browser = await chromium.launch({ channel: 'chrome' })
const card = await browser.newPage({ viewport: { width: 1280, height: 640 } })
await card.goto(new URL('card.html', here).href)
await card.evaluate(() => document.fonts.ready)
await card.screenshot({ path: file('../../site/public/card.png') })

const page = await browser.newPage({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 })
await page.goto('http://localhost:4317')
await page.addStyleTag({ content: '.panel { border-radius: 0 !important }' })
const panel = page.locator('.panel')
await panel.screenshot({ path: file('columns.png') })
await page.getByRole('button', { name: '3 April 2025' }).click()
await page.getByRole('button', { name: '1,234, a whole number' }).click()
await page.getByRole('button', { name: 'Check the rows' }).click()
await page.getByText('Fix what needs fixing').waitFor()
await page.mouse.move(0, 0)
await panel.screenshot({ path: file('review.png') })
await browser.close()
