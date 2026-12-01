import React from 'react';
import { tr } from '../../i18n/tr';
import { pushDetail, setPushDetail, testPush, usePush } from '../../services/push';
import { uiPrimaryButton, uiSecondaryButton, uiSurface } from '../../components/ui/uiStyles';
import { PushHelp } from './PushHelp';
import { BellTile } from './BellTile';
import './push.css';

/** Settings › การแจ้งเตือน: notifications on this device, on every plan (owner, 2026-12-02). */
export function PushPanel({ account }: { account: string }) {
  const push = usePush(account);
  const [test, setTest] = React.useState<'idle' | 'sending' | 'sent' | string>('idle');
  const [detail, setDetail] = React.useState(pushDetail);
  const [saving, setSaving] = React.useState(false);
  const [detailError, setDetailError] = React.useState('');
  const toggleDetail = async () => {
    setSaving(true); setDetailError(''); setTest('idle');
    try { await setPushDetail(account, !detail); setDetail(!detail); }
    catch (failure) { setDetailError((failure as Error).message); }
    finally { setSaving(false); }
  };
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
        <div className="push-detail">
          <div className="push-panel-text">
            <b id="push-detail-label">{tr("แสดงชื่อลูกค้าและยอดเงิน")}</b>
            <p>{detail ? tr("แจ้งทีละรายการ กดแล้วเปิดงานนั้น คนที่เห็นหน้าจอจะอ่านได้") : tr("แจ้งสรุปครั้งเดียว บอกแค่จำนวนรายการ")}</p>
          </div>
          <button type="button" role="switch" aria-checked={detail} aria-labelledby="push-detail-label" className="push-switch" disabled={saving} onClick={() => void toggleDetail()}><i aria-hidden="true" /></button>
          {detailError && <p role="alert" className="push-note is-red">{detailError}</p>}
        </div>
      )}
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
