import React from 'react';
import { Choice } from './SettingsParts';
import { apiJson, getCurrentAccount } from '../../services/api';
import { tr } from '../../i18n/tr';
import { isTalkMode, TALK_MODE_LABEL, type TalkMode } from '../../../../shared/talkStyle';

/**
 * How เลขากระรอก talks to this account (owner, 2026-12-05): automatic (learned from the way the user types), polite,
 * casual or playful. The same choice applies in the app and in LINE; it can also be asked for in the chat.
 */
export function useTalkMode(enabled: boolean) {
  const [mode, setMode] = React.useState<TalkMode | null>(null);
  const [error, setError] = React.useState('');
  React.useEffect(() => {
    const account = getCurrentAccount();
    if (!enabled || !account) return;
    let live = true;
    apiJson<{ mode?: string }>('/api/assistant?view=talk', { headers: { 'X-Account-ID': account } })
      .then(reply => { if (live) setMode(isTalkMode(reply.mode) ? reply.mode : 'auto'); })
      .catch(() => { if (live) setMode(null); });
    return () => { live = false; };
  }, [enabled]);
  const choose = React.useCallback(async (next: TalkMode) => {
    const account = getCurrentAccount();
    if (!account) return;
    const before = mode;
    setMode(next); setError('');
    try {
      await apiJson('/api/assistant', { method: 'POST', headers: { 'X-Account-ID': account }, body: JSON.stringify({ action: 'talk-mode', mode: next }) });
    } catch {
      setMode(before); setError(tr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"));
    }
  }, [mode]);
  return { mode, choose, error };
}

const HINTS: Record<TalkMode, string> = {
  auto: 'เลขาเรียนจากวิธีพิมพ์ของคุณ พิมพ์สุภาพก็ตอบสุภาพ พิมพ์เป็นกันเองก็ตอบเป็นกันเอง',
  polite: 'สุภาพทุกครั้ง ใช้ ผม/ครับ ไม่ใช้คำสแลง',
  casual: 'คุยสบาย ๆ เหมือนเพื่อน สั้นและเป็นกันเอง',
  playful: 'เป็นกันเองและกวนนิด ๆ มีมุกบ้าง เรื่องตัวเลขยังถูกต้องเหมือนเดิม',
};

export function TalkModeChoices({ mode, onChoose, error }: { mode: TalkMode | null; onChoose: (mode: TalkMode) => void; error?: string }) {
  return (
    <div role="radiogroup" aria-label={tr("วิธีพูดของเลขา")} className="space-y-2">
      {(['auto', 'polite', 'casual', 'playful'] as const).map(option => (
        <Choice key={option} selected={mode === option} label={tr(TALK_MODE_LABEL[option])} hint={tr(HINTS[option])} onClick={() => onChoose(option)} />
      ))}
      {error && <p role="alert" className="pt-1 text-xs leading-[1.5] text-[#C43A3A] dark:text-[#F19A9A]">{error}</p>}
      <p className="pt-2 text-xs leading-[1.5] text-brand-muted">{tr("ใช้ทั้งในแอปและ LINE ไม่ว่าเลือกแบบไหน เลขาจะไม่ใช้คำหยาบใส่ใคร และตอบเรื่องเงินอย่างถูกต้องเสมอ เปลี่ยนได้ด้วยการพิมพ์บอกเลขา เช่น \"พูดสุภาพหน่อย\"")}</p>
    </div>
  );
}
