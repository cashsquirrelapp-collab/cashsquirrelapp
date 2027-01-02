import { tr } from '../../i18n/tr';
import { uiSecondaryButton } from '../../components/ui/uiStyles';
import { addToHomeScreen } from '../../services/install';
import type { PushStatus } from '../../services/push';

/** Why this browser cannot turn notifications on yet, and what to do. An iPhone needs the page on its home screen first, and
 *  another app's own browser needs the real one: one button opens the guide for both (features/install/InstallGuide.tsx). */
export function PushHelp({ status }: { status: PushStatus }) {
  if (status === 'ios-install' || status === 'in-app') {
    return (
      <div className="push-install" data-testid="push-install">
        <p className="push-note">{status === 'in-app' ? tr("หน้านี้เปิดอยู่ในแอปอื่น เปิดใน Safari หรือ Chrome ก่อน จึงเปิดการแจ้งเตือนได้")
          : tr("เพิ่ม Krarok ไปหน้าจอโฮมก่อน แล้วเปิดจากไอคอนเพื่อเปิดการแจ้งเตือน")}</p>
        <button type="button" className={`${uiSecondaryButton} push-action`} onClick={() => void addToHomeScreen()}>{tr('เพิ่มไปหน้าจอโฮม')}</button>
      </div>
    );
  }
  const text = status === 'blocked' ? tr("เบราว์เซอร์ปิดการแจ้งเตือนของเว็บนี้ไว้ กดไอคอนหน้าแถบที่อยู่ แล้วเลือกอนุญาตการแจ้งเตือน")
    : tr("เบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือน กรุณาใช้ Chrome หรือ Safari รุ่นล่าสุด");
  return <p className="push-note">{text}</p>;
}
