const POPUP_ONLY_PREFIX = 'shiyuan_notice_popup_only_';

export function hasNoticePopupOnly(id: number): boolean {
  try {
    return window.localStorage.getItem(`${POPUP_ONLY_PREFIX}${id}`) === '1';
  } catch {
    return false;
  }
}

export function setNoticePopupOnly(id: number): void {
  try {
    window.localStorage.setItem(`${POPUP_ONLY_PREFIX}${id}`, '1');
  } catch {
    // Storage may be unavailable; popup reuse still works for the current page.
  }
}

export function clearNoticePopupOnly(id: number): void {
  try {
    window.localStorage.removeItem(`${POPUP_ONLY_PREFIX}${id}`);
  } catch {
    // Ignore storage restrictions.
  }
}

export function clearNoticePopupOnlyMany(ids: number[]): void {
  ids.forEach(clearNoticePopupOnly);
}
