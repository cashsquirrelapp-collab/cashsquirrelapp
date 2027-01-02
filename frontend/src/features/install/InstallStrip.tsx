import React from 'react';
import { X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { addToHomeScreen, useInstallWay } from '../../services/install';
import './install.css';

const HIDDEN_KEY = 'krarok.install.hidden';
const QUIET_MS = 30 * 86_400_000;
const hiddenNow = () => { try { return Date.now() - Number(localStorage.getItem(HIDDEN_KEY) ?? 0) < QUIET_MS; } catch { return false; } };

/** หน้าแรก on a phone: one slim row that adds Krarok to the home screen. Gone once it is there; ✕ puts it away for a month. */
export function InstallStrip() {
  const way = useInstallWay();
  const [hidden, setHidden] = React.useState(hiddenNow);
  if (hidden || way === 'none' || way === 'installed') return null;
  const hide = () => { setHidden(true); try { localStorage.setItem(HIDDEN_KEY, String(Date.now())); } catch { /* shown again next visit */ } };
  return (
    <div className="ins-strip" data-testid="install-strip">
      <img src="/brand/home-v2/home-icon-192.png" width={34} height={34} alt="" />
      <button type="button" className="ins-strip-go" onClick={() => void addToHomeScreen()}><b>{tr('เพิ่มไปหน้าจอโฮม')}</b><span>{tr('เปิดใช้ได้ทันที และรับแจ้งเตือนได้')}</span></button>
      <button type="button" className="ins-strip-close" onClick={hide} aria-label={tr('ซ่อน')}><X size={17} strokeWidth={2.2} aria-hidden /></button>
    </div>
  );
}
