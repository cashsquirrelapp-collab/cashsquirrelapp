import React from 'react';
import { tr } from '../../i18n/tr';
import { pushDetail, setPushDetail, testPush, usePush } from '../../services/push';
import { uiSecondaryButton, uiSurface } from '../../components/ui/uiStyles';
import { ProBadge, Switch } from '../settings/SettingsParts';
import { NOTICE_KEYS, noticeKeys, noticeOn, noticePatch, type NoticeFlags, type NoticeKey } from '../../../../shared/notifDefaults';
import { PushHelp } from './PushHelp';
import { BellTile } from './BellTile';
import './push.css';

interface Props {
  account: string;
  settings: NoticeFlags;
  pro: boolean;
  paid: boolean;
  /** The 50 ทวิ reminder exists for this account. */
  wht50: boolean;
  onChange: (patch: Partial<Record<NoticeKey, boolean>>) => void;
  onUpgrade: () => void;
}

/**
 * ตั้งค่า › การแจ้งเตือน (owner, 2026-12-02: one switch, "ไม่ต้องมีเปิดหลายสวิตช์"): it turns on this device's notifications and
 * every reminder and report the plan has, and off turns them all off. What is included is listed, without switches; what
 * a paid plan would add stands apart in its own box (owner: "ของพวกโปรก็แยกไว้ต่างหาก").
 */
export function PushPanel({ account, settings, pro, paid, wht50, onChange, onUpgrade }: Props) {
  const push = usePush(account);
  const [test, setTest] = React.useState<'idle' | 'sending' | 'sent' | string>('idle');
  const [detail, setDetail] = React.useState(pushDetail);
  const [saving, setSaving] = React.useState(false);
  const [detailError, setDetailError] = React.useState('');
  const keys = noticeKeys({ pro, paid, wht50 });
  // This device counts where it can be switched from here: not where the browser cannot, or has refused.
  const deviceCounts = push.status === 'on' || push.status === 'off';
  const parts = [...(deviceCounts ? [push.status === 'on'] : []), ...keys.map(key => noticeOn(settings, key))];
  const all = parts.length > 0 && parts.every(Boolean);
  const some = !all && parts.some(Boolean);

  const turnOn = () => {
    setTest('idle');
    // The browser is asked first, straight from the press (Safari).
    if (push.status !== 'on') void push.enable();
    if (keys.length) onChange(noticePatch(keys, true));
  };
  const turnOff = () => {
    setTest('idle');
    if (push.status === 'on') void push.disable();
    // Every reminder, whatever the plan, so none lingers.
    onChange(noticePatch(NOTICE_KEYS, false));
  };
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

  const items: { text: string; need: 'Plus' | 'Pro' | null }[] = [
    { text: tr("วันส่งงานและวันรับเงิน บนเครื่องนี้ ช่วงเช้า"), need: null },
    { text: tr("เครดิตเทอมและวันส่งงาน ทางอีเมลและ LINE ประมาณ 08:00 น."), need: paid ? null : 'Plus' },
    { text: tr("สรุปการเงินรายเดือน ทุกวันที่ 1"), need: pro ? null : 'Pro' },
    ...(wht50 ? [{ text: tr("งานที่ยังรอใบ 50 ทวิ ทาง LINE ทุกวันที่ 1"), need: pro ? null : 'Pro' as const }] : []),
  ];

  const mine = items.filter(item => !item.need), paidOnly = items.filter(item => item.need);

  return (
    <>
    <section className={`${uiSurface} push-panel`} data-testid="push-panel" aria-label={tr("การแจ้งเตือนทั้งหมด")}>
      <div className="push-panel-head" data-guide-target={pro ? 'notif-digest' : undefined}>
        <BellTile size={34} />
        <div className="push-panel-text">
          <h3>{tr("การแจ้งเตือนทั้งหมด")}</h3>
          <p role="status">{all ? tr("เปิดอยู่") : some ? tr("เปิดอยู่บางส่วน กดสวิตช์เพื่อเปิดให้ครบ") : tr("กดครั้งเดียว เปิดทุกการแจ้งเตือน")}</p>
        </div>
        <Switch on={all} label={tr("การแจ้งเตือนทั้งหมด")} disabled={push.busy || push.status === 'loading'} onClick={all ? turnOff : turnOn} />
      </div>
      {some && <button type="button" className="push-link" onClick={turnOff}>{tr("ปิดทั้งหมด")}</button>}
      <ul className="push-items">
        {mine.map(item => <li key={item.text}><span>{item.text}</span></li>)}
      </ul>
      {push.error !== null && <p role="alert" className="push-note is-red">{push.error || tr("เปิดการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง")}</p>}
      {push.status !== 'loading' && !deviceCounts && <PushHelp status={push.status} />}
      {push.status === 'on' && (
        <div className="push-test">
          <span role="status">{test === 'sent' ? tr("ส่งแล้ว ดูการแจ้งเตือนบนเครื่องนี้") : detail ? tr("บนเครื่องนี้แจ้งทีละรายการ พร้อมชื่อลูกค้าและยอดเงิน") : tr("บนเครื่องนี้แจ้งสรุปจำนวนรายการ")}</span>
          <button type="button" className={`${uiSecondaryButton} push-action`} disabled={test === 'sending'} onClick={() => void sendTest()}>{test === 'sending' ? tr("กำลังส่ง…") : tr("ส่งทดสอบ")}</button>
          <button type="button" className="push-link" disabled={saving} onClick={() => void toggleDetail()}>{detail ? tr("ซ่อนชื่อลูกค้าและยอดเงินบนหน้าจอ") : tr("แสดงชื่อลูกค้าและยอดเงินบนหน้าจอ")}</button>
          {detailError && <p role="alert" className="push-note is-red">{detailError}</p>}
          {!['idle', 'sending', 'sent'].includes(test) && <p role="alert" className="push-note is-red">{test}</p>}
        </div>
      )}
    </section>
    {paidOnly.length > 0 && (
      <section className={`${uiSurface} push-panel`} data-testid="push-paid" aria-labelledby="push-paid-title">
        <h3 id="push-paid-title">{paid ? tr("เพิ่มได้ในแพ็กเกจ Pro") : tr("เพิ่มได้ในแพ็กเกจ Plus และ Pro")}</h3>
        <ul className="push-items is-locked">
          {paidOnly.map(item => <li key={item.text}><span>{item.text}</span>{item.need && <ProBadge name={item.need} />}</li>)}
        </ul>
        <button type="button" className={`${uiSecondaryButton} push-action push-upgrade`} onClick={onUpgrade}>{tr("ดูแพ็กเกจ")}</button>
      </section>
    )}
    </>
  );
}
