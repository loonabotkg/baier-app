import type { Page } from '@playwright/test'

/** Прокрутка вбок, обрезанный текст, мелкие кнопки и мелкий текст. */
export async function problems(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate(() => {
    const found: string[] = []
    const root = document.documentElement
    for (const el of document.querySelectorAll('.tabs')) if (el.scrollWidth > el.clientWidth) found.push('вкладки не помещаются')
    if (root.scrollWidth > root.clientWidth) found.push(`прокрутка вбок: ${root.scrollWidth}`)
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const box = el.getBoundingClientRect()
      if (!box.width || !box.height || el.closest('svg') || el.closest('.visually-hidden')) continue
      const name = `${el.tagName} «${(el.textContent ?? '').trim().slice(0, 30)}»`
      const style = getComputedStyle(el)
      const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
      if (box.right > root.clientWidth + 1 || box.left < -1) found.push(`за краем: ${name}`)
      if (ownText && style.display !== 'inline' && el.scrollWidth > el.clientWidth + 1) found.push(`обрезан: ${name}`)
      if (ownText && parseFloat(style.fontSize) < 13) found.push(`мелкий текст: ${name}`)
      if (el.matches('button, a, input:not([type=checkbox], [type=radio]), label.btn, summary') && box.height < 44) found.push(`низкая кнопка ${box.height}: ${name}`)
      if (el.matches('input:not([type=range], [type=radio], [type=checkbox]), textarea') && parseFloat(style.fontSize) < 16) found.push(`мелкое поле: ${name}`)
    }
    return found
  })
}
