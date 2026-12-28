import { expect, test } from '@playwright/test'
import Excel from 'exceljs'
import { fakeAuth, logIn } from './fake-auth'
import { problems } from './problems'

for (const [width, height] of [[360, 740], [1280, 800]] as const) {
  test(`резервная копия и напоминание на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await fakeAuth(page)
    await logIn(page)
    const button = page.getByRole('button', { name: 'Скачать Excel' })
    await expect(page.getByRole('link', { name: 'Добавить заказ' }).first()).toBeVisible()
    await expect(button).toHaveCount(0) // записей нет, напоминать не о чем
    await page.goto('/#/plan/new')
    await page.getByLabel('Клиент', { exact: true }).fill('Айгуль')
    await page.getByLabel('Что купить', { exact: true }).fill('Плед')
    await page.locator('form').getByRole('button', { name: /^Сохранить/ }).click()
    await expect(page).not.toHaveURL(/plan\/new/)

    await page.goto('/#/settings')
    await expect(page.getByText('На этом устройстве копию ещё не скачивали.')).toBeVisible()
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()])
    expect(file.suggestedFilename()).toMatch(/^Байер \d{4}-\d{2}-\d{2}\.xlsx$/)
    const book = new Excel.Workbook()
    await book.xlsx.readFile(await file.path())
    expect(book.getWorksheet('Планируется')!.getRow(2).getCell(1).value).toBe('Айгуль')
    await expect(page.getByText('Файл скачан.')).toBeVisible()
    expect(await problems(page), 'settings').toEqual([])
    await page.screenshot({ path: `test-results/look/backup-settings-${width}.png`, fullPage: true })

    // Копия свежая: на «Главной» тихо. Прошло восемь дней: напоминание.
    await page.goto('/#/home')
    await expect(page.locator('.month-profit')).toBeVisible()
    await expect(button).toHaveCount(0)
    await page.evaluate(() => localStorage.setItem('backup:last', new Date(Date.now() - 8 * 86_400_000).toLocaleDateString('sv')))
    await page.reload()
    await expect(page.getByText('Последняя копия записей')).toBeVisible()
    expect(await problems(page), 'reminder').toEqual([])
    await page.screenshot({ path: `test-results/look/backup-home-${width}.png`, fullPage: true })
    // Нет связи: понятная ошибка, напоминание остаётся
    await page.route('https://*.supabase.co/rest/**', (route) => route.abort())
    await button.click()
    // Клиент Supabase сам повторяет чтение несколько секунд
    await expect(page.getByText('Не получилось скачать.')).toBeVisible({ timeout: 20_000 })
    await page.unroute('https://*.supabase.co/rest/**')
    await Promise.all([page.waitForEvent('download'), button.click()])
    await expect(page.getByText('Копия скачана. Напомним через неделю.')).toBeVisible()
    await page.reload()
    await expect(page.locator('.month-profit')).toBeVisible()
    await expect(button).toHaveCount(0)
  })
}
