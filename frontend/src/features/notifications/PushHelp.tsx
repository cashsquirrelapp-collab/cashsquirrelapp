import { tr } from '../../i18n/tr';
import type { PushStatus } from '../../services/push';

/** Why this browser cannot turn notifications on yet, and what to do. */
export function PushHelp({ status }: { status: PushStatus }) {
  if (status === 'ios-install') {
    return (
      <ol className="push-steps" data-testid="push-ios-steps">
        <li>{tr("เปิดเว็บนี้ใน Safari แล้วกดปุ่มแชร์")}</li>
        <li>{tr("เลือก เพิ่มไปยังหน้าจอโฮม")}</li>
        <li>{tr("เปิดจากไอคอนกระรอกบนหน้าจอ แล้วกดเปิดแจ้งเตือน")}</li>
      </ol>
    );
  }
  const text = status === 'blocked' ? tr("เบราว์เซอร์ปิดการแจ้งเตือนของเว็บนี้ไว้ กดไอคอนหน้าแถบที่อยู่ แล้วเลือกอนุญาตการแจ้งเตือน")
    : status === 'in-app' ? tr("เบราว์เซอร์ในแอปนี้เปิดแจ้งเตือนไม่ได้ กรุณาเปิดเว็บใน Chrome หรือ Safari")
    : tr("เบราว์เซอร์นี้ยังไม่รองรับการแจ้งเตือน กรุณาใช้ Chrome หรือ Safari รุ่นล่าสุด");
  return <p className="push-note">{text}</p>;
}
