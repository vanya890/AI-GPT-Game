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

test('library tools stay in a compact dialog without a nested sidebar scrollbar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto('/')

  const sidebar = page.locator('.sidebar-bottom')
  const sidebarScroll = await sidebar.evaluate((element) => ({
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }))
  expect(sidebarScroll.scrollHeight).toBeLessThanOrEqual(sidebarScroll.clientHeight + 1)
  await expect(page.getByRole('button', { name: 'Инструменты библиотеки' })).toBeVisible()

  await page.getByRole('button', { name: 'Инструменты библиотеки' }).click()
  const tools = page.getByRole('dialog', { name: 'Импорт и экспорт' })
  await expect(tools).toBeVisible()
  await expect(tools.getByRole('button', { name: 'Экспорт резервной копии' })).toBeVisible()
  await expectNoViewportOverflow(page)

  await page.keyboard.press('Escape')
  await expect(tools).toHaveCount(0)
})

test('desktop chat uses a focused workspace with a single primary content scroller', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto('/')
  await openFirstCharacter(page)
  await expectNoViewportOverflow(page)

  await expect(page.locator('.workspace')).toHaveClass(/chat-open/)
  await expect(page.locator('.sidebar')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Вернуться к библиотеке' })).toBeVisible()
  await expect(page.locator('.right-panel')).toHaveCount(0)

  const composer = await page.locator('.composer-wrap').boundingBox()
  expect(composer).not.toBeNull()
  expect(composer!.y + composer!.height).toBeLessThanOrEqual(600)

  await page.getByRole('button', { name: 'Вернуться к библиотеке' }).click()
  await expect(page.locator('.sidebar')).toBeVisible()
  await expect(page.locator('.composer-wrap')).toHaveCount(0)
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

test('laptop and narrow viewports keep the interface compact without page overflow', async ({ page }) => {
  for (const viewport of [
    { width: 1092, height: 614 }, // typical 125% zoom on a 1366 × 768 laptop
    { width: 1024, height: 768 },
    { width: 853, height: 512 }, // compact 150% zoom equivalent
    { width: 800, height: 700 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport)
    await page.goto('/')
    await openFirstCharacter(page)
    await expectNoViewportOverflow(page)
    await expect(page.locator('.right-panel')).toHaveCount(0)
    await expect(page.locator('.sidebar')).toBeHidden()

    const composer = await page.locator('.composer-wrap').boundingBox()
    expect(composer).not.toBeNull()
    expect(composer!.y + composer!.height).toBeLessThanOrEqual(viewport.height)
  }
})

test('design tokens and component controls remain available at increased UI density', async ({ page }) => {
  await page.setViewportSize({ width: 1092, height: 614 })
  await page.goto('/')
  await openFirstCharacter(page)

  const designTokens = await page.evaluate(() => {
    const styles = getComputedStyle(document.documentElement)
    return {
      canvas: styles.getPropertyValue('--color-canvas').trim(),
      spacing: styles.getPropertyValue('--space-4').trim(),
      radius: styles.getPropertyValue('--radius-md').trim(),
      focus: styles.getPropertyValue('--focus-color').trim(),
      scrollbar: styles.scrollbarColor,
    }
  })

  expect(designTokens.canvas).toBe('#101014')
  expect(designTokens.spacing).toBe('16px')
  expect(designTokens.radius).toBe('10px')
  expect(designTokens.focus).toBe('#b7a0ff')
  await expect(page.getByRole('button', { name: 'Вернуться к библиотеке' })).toBeVisible()
  await expect(page.locator('.composer textarea')).toBeVisible()
  await expectNoViewportOverflow(page)
})


test('character catalog exposes full editor, clone and copy actions', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.getByRole('button', { name: /Каталог персонажей/ }).click()
  const firstCard = page.locator('.library-character-card').first()
  await expect(firstCard).toBeVisible()
  await expect(firstCard.getByRole('button', { name: /Редактировать/ })).toBeVisible()
  await firstCard.getByRole('button', { name: /Редактировать/ }).click()
  const editor = page.getByRole('dialog', { name: 'Редактор персонажа' })
  await expect(editor).toBeVisible()
  for (const tab of ['Профиль','Промпты и сюжет','Внешность','Истории и память','Все данные JSON']) {
    await editor.getByRole('button', { name: tab }).click()
  }
  await expect(editor.getByLabel('Character Card JSON')).toBeVisible()
  await editor.getByRole('button', { name: 'Сохранить изменения' }).click()
  await expect(editor).toHaveCount(0)
  await expectNoViewportOverflow(page)

  const initialCardCount = await page.locator('.library-character-card').count()
  await firstCard.getByRole('button', { name: /Клонировать/ }).click()
  await expect(page.locator('.library-character-card')).toHaveCount(initialCardCount + 1)
  await expect(page.locator('.library-character-card').last().getByText(/\(копия\)/)).toBeVisible()
})
