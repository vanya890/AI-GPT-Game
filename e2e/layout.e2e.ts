import { expect, test } from '@playwright/test'

async function expectNoViewportOverflow(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => ({
    vertical: document.documentElement.scrollHeight - window.innerHeight,
    horizontal: document.documentElement.scrollWidth - window.innerWidth,
  }))
  expect(overflow.vertical, 'the document must not scroll below the app shell').toBeLessThanOrEqual(1)
  expect(overflow.horizontal, 'the document must not scroll horizontally').toBeLessThanOrEqual(1)
}

async function openFirstCharacter(page: import('@playwright/test').Page) {
  const firstCharacter = page.locator('.character-select').first()
  await expect(firstCharacter).toBeVisible()
  await firstCharacter.click()
  await expect(page.locator('.composer-wrap')).toBeVisible()
}

test('short desktop viewport keeps the composer inside the viewport and scrolls sidebar actions internally', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto('/')
  await openFirstCharacter(page)
  await expectNoViewportOverflow(page)

  const sidebarActions = page.locator('.sidebar-bottom')
  const scrollState = await sidebarActions.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }))
  expect(scrollState.scrollHeight).toBeGreaterThan(scrollState.clientHeight)

  await sidebarActions.evaluate((element) => { element.scrollTop = element.scrollHeight })
  await expect(page.getByRole('button', { name: 'Подключение AI API' })).toBeVisible()
  await expectNoViewportOverflow(page)

  const composer = await page.locator('.composer-wrap').boundingBox()
  expect(composer).not.toBeNull()
  expect(composer!.y + composer!.height).toBeLessThanOrEqual(600)
})

test('mobile chat fills the available viewport without creating page-level scrollbars', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await openFirstCharacter(page)
  await expectNoViewportOverflow(page)

  const composer = await page.locator('.composer-wrap').boundingBox()
  expect(composer).not.toBeNull()
  expect(composer!.y + composer!.height).toBeLessThanOrEqual(844)
})

test('wide desktop chat has no document overflow', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await openFirstCharacter(page)
  await expectNoViewportOverflow(page)
})
