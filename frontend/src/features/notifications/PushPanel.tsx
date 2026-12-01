import React from 'react';
import { tr } from '../../i18n/tr';
import { testPush, usePush } from '../../services/push';
import { uiPrimaryButton, uiSecondaryButton, uiSurface } from '../../components/ui/uiStyles';
import { PushHelp } from './PushHelp';
import { BellTile } from './BellTile';
import './push.css';

/** Settings › การแจ้งเตือน: notifications on this device, on every plan (owner, 2026-12-02). */
export function PushPanel({ account }: { account: string }) {
  const push = usePush(account);
  const [test, setTest] = React.useState<'idle' | 'sending' | 'sent' | string>('idle');
  const sendTest = async () => {
    setTest('sending');
    try { await testPush(account); setTest('sent'); }
    catch (failure) { setTest((failure as Error).message); }
  };
  return (
    <section className={`${uiSurface} push-panel`} data-testid="push-panel" aria-label={tr("แจ้งเตือนบนเครื่องนี้")}>
      <div className="push-panel-head">
        <BellTile size={34} />
        <div className="push-panel-text">
          <h3>{tr("แจ้งเตือนบนเครื่องนี้")}</h3>
          <p>{tr("เตือนวันส่งงานและวันรับเงินประมาณ 09:00 น. (เวลาไทย) ใช้ได้ทุกแพ็กเกจ เฉพาะวันที่มีรายการ")}</p>
        </div>
        {push.status === 'off' && <button type="button" className={`${uiPrimaryButton} push-action`} disabled={push.busy} onClick={() => { setTest('idle'); void push.enable(); }}>{push.busy ? tr("กำลังเปิด…") : tr("เปิดแจ้งเตือน")}</button>}
        {push.status === 'on' && <button type="button" className={`${uiSecondaryButton} push-action`} disabled={push.busy} onClick={() => { setTest('idle'); void push.disable(); }}>{tr("ปิดการแจ้งเตือน")}</button>}
      </div>
      {push.error !== null && <p role="alert" className="push-note is-red">{push.error || tr("เปิดการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง")}</p>}
      {push.status === 'on' && (
        <div className="push-test">
          <span role="status">{test === 'sent' ? tr("ส่งแล้ว ดูการแจ้งเตือนบนเครื่องนี้") : tr("เปิดอยู่บนเครื่องนี้")}</span>
          <button type="button" className={`${uiSecondaryButton} push-action`} disabled={test === 'sending'} onClick={() => void sendTest()}>{test === 'sending' ? tr("กำลังส่ง…") : tr("ส่งทดสอบ")}</button>
          {!['idle', 'sending', 'sent'].includes(test) && <p role="alert" className="push-note is-red">{test}</p>}
        </div>
      )}
      {push.status !== 'loading' && push.status !== 'on' && push.status !== 'off' && <PushHelp status={push.status} />}
    </section>
  );
}
