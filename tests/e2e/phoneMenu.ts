import type { Page } from '@playwright/test';

/** Opens the phone's menu of every tool. เมนู left the bottom bar on 2026-12-06: it is the ทั้งหมด tile on หน้าแรก. */
export async function openPhoneMenu(page: Page) {
  await page.getByRole('navigation', { name: 'เมนูหลัก' }).getByRole('button', { name: 'หน้าแรก', exact: true }).click();
  await page.locator('.ksm-start').getByRole('button', { name: 'ทั้งหมด', exact: true }).click();
}
