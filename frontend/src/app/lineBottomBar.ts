// LINE's own browser on iPhones with a home bar lays the page out to the bottom of the screen but covers the last
// strip with its white bar, so the phone's tab bar sank under it (owner, 2026-12-09, a screenshot from LINE: "ปุ่มแท็บ
// ด้านล่างเอาขึ้นมาอีกได้ปะ เพราะว่ามันโดนบัง"). There the page reserves that strip: the phone styles read
// --ksm-sab (index.css) instead of the safe-area inset, which LINE leaves at 0. Phones without a home bar (iPhone SE,
// 8) and every other browser are left as they are.

/** The height of the iPhone home-bar strip, in CSS pixels. */
export const LINE_HOME_BAR = 34;

export function isLineOnHomeBarIphone(agent: string, screenLongSide: number): boolean {
  return /\bLine\//.test(agent) && /\biPhone\b/.test(agent) && screenLongSide >= 812;
}

export function markLineBottomBar(): void {
  if (typeof window === 'undefined') return;
  if (isLineOnHomeBarIphone(navigator.userAgent, Math.max(window.screen.width, window.screen.height))) {
    document.documentElement.classList.add('in-line-ios');
  }
}
