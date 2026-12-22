// The LINE chat window on the landing (owner, 2026-12-07/08): the account กระรอก with its real profile picture. Since
// 2026-12-16 ("สาธิตวิธีการใช้เยอะๆ ... UI อะไรที่อัปเดตลงใหม่ ... ปรับด้วย") its chats are the cards the server really sends,
// made by scripts/make-landing-line-samples.mts from the server's own builders (lineSamples.json) and drawn by LineFlex.tsx,
// so a new card look reaches the landing by running that script again. Names and amounts are made up.
import React from 'react';
import { tr } from '../../../i18n/tr';
import { Big, Bot, Btn, CI, Head, KV, Me, Rule } from './lineParts';
import { FlexMessage } from './LineFlex';
import samples from './lineSamples.json';

/** The six steps of the stage, from taking a job to getting paid, then the feature examples' own chats. */
export type ChatScene = 'take' | 'remind' | 'docs' | 'note' | 'follow' | 'paid';
export type ChatThread = keyof typeof samples;
type Said = { from: string; at: string; text?: string; image?: string; images?: number; cert?: boolean; message?: unknown };

/** Three receipts sent at once, as LINE puts several photos in one bubble (drawn: no one's real receipt). */
function Receipts({ count }: { count: number }) {
  return (
    <div className="lf6-photos" aria-label={tr('รูปใบเสร็จ {0} รูป', count)}>
      {Array.from({ length: count }, (_, at) => <span key={at} className="lf6-receipt" aria-hidden="true"><i /><i /><i /><b /></span>)}
    </div>
  );
}

/** A chat from lineSamples.json: the person's words and photos on the right, กระรอก's messages and cards on the left. */
export function SampleThread({ name }: { name: ChatThread }) {
  const thread = samples[name] as Said[];
  return <>{thread.map((said, at) => {
    if (said.from === 'me') {
      if (said.cert) return <div key={at} className="fx6-me"><span className="fx6-time">{tr('อ่านแล้ว')}<br />{said.at}</span><span className="lf6-cert" role="img" aria-label={tr('รูปใบ 50 ทวิ')}><b>{tr('หนังสือรับรองการหักภาษี ณ ที่จ่าย')}</b><i /><i /><i /><u /></span></div>;
      if (said.images) return <div key={at} className="fx6-me"><span className="fx6-time">{tr('อ่านแล้ว')}<br />{said.at}</span><Receipts count={said.images} /></div>;
      if (said.image) return <div key={at} className="fx6-me"><span className="fx6-time">{tr('อ่านแล้ว')}<br />{said.at}</span><img className="lf6-photo" src={said.image} alt={tr('รูปสลิป')} /></div>;
      return <Me key={at} at={said.at}>{tr(said.text ?? '')}</Me>;
    }
    // LINE shows the picture once for messages that come together.
    const first = at === 0 || thread[at - 1].from !== 'bot' || thread[at - 1].at !== said.at;
    return (
      <div key={at} className={`fx6-bot lf6-bot${first ? '' : ' is-more'}`}>
        {first ? <img src="/landing-v6/profile.png" alt="" className="fx6-avatar" /> : <span className="fx6-avatar" aria-hidden="true" />}
        <div className="lf6-msg"><FlexMessage message={said.message as never} /></div>
        <span className="fx6-time">{said.at}</span>
      </div>
    );
  })}</>;
}

/** Real cards are tall: a chat that does not fit is shrunk a little (down to 72%) so its first message still shows, as
 *  far as it stays readable; past that its top is cut off, as in LINE when the chat has scrolled. */
function useFit(ref: React.RefObject<HTMLDivElement | null>, key: unknown) {
  React.useLayoutEffect(() => {
    const thread = ref.current;
    if (!thread) return;
    const fit = () => {
      thread.style.setProperty('--fit', '1');
      const kids = [...thread.children] as HTMLElement[];
      const style = getComputedStyle(thread);
      const room = thread.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - parseFloat(style.rowGap || '0') * Math.max(0, kids.length - 1);
      const need = kids.reduce((sum, kid) => sum + kid.offsetHeight, 0);
      thread.style.setProperty('--fit', String(need > room && room > 0 ? Math.max(0.72, room / need) : 1));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(thread);
    thread.querySelectorAll('img').forEach(img => { if (!img.complete) img.addEventListener('load', fit, { once: true }); });
    return () => watch.disconnect();
  }, [ref, key]);
}

/** `children` replaces the four landing scenes with another thread (the plan cards' examples). */
export function LineChatWindow({ scene, thread, children, contact }: { scene?: ChatScene | 'month'; thread?: ChatThread; children?: React.ReactNode; contact?: { name: string; icon: React.ReactNode } }) {
  const room = React.useRef<HTMLDivElement>(null);
  useFit(room, `${scene}|${thread}`);
  return (
    <div className="lc6-win" style={{ width: "100%", height: "100%", borderRadius: "28px", overflow: "hidden", display: "flex", flexDirection: "column", background: "#8CABD9", boxShadow: "0 1px 0 rgba(28,25,23,0.04), 0 24px 60px rgba(28,25,23,0.16)", outline: "1px solid rgba(28,25,23,0.06)" }}>
      <div style={{ flex: "0 0 auto", background: "#FFFFFF", padding: "14px 18px", display: "flex", alignItems: "center", gap: "10px", borderBottom: "1px solid #EEEAE6" }}><svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true"><path d="M10 2 2 10l8 8" fill="none" stroke="#1C1917" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>{contact
        ? <>{contact.icon}<span style={{ flex: "1", fontWeight: "700", fontSize: "16px" }}>{contact.name}</span></>
        : <><img src="/landing-v6/profile.png" alt="" style={{ width: "32px", height: "32px", borderRadius: "50%" }} /><span style={{ flex: "1", fontWeight: "700", fontSize: "16px", display: "flex", alignItems: "center", gap: "6px" }}>Krarok<svg width="16" height="16" viewBox="0 0 24 24" role="img" aria-label={tr("บัญชีรับรอง")}><path d="M12 1.6 3.5 4.8v6.1c0 5.3 3.6 9.9 8.5 11.5 4.9-1.6 8.5-6.2 8.5-11.5V4.8z" fill="#2E86F0" /><path d="m12 6.6 1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#FFFFFF" /></svg></span></>}<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="#1C1917" strokeWidth="2" /><path d="m16 16 5 5" stroke="#1C1917" strokeWidth="2" strokeLinecap="round" /></svg><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="#1C1917" strokeWidth="2" strokeLinecap="round" /></svg></div>
      <div ref={room} className="lc6-thread" style={{ flex: "1 1 auto", minHeight: "0", overflow: "hidden", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: "10px", padding: "14px 14px 16px" }} aria-live="polite">
        {children}
        {scene && scene !== 'month' ? <SampleThread name={scene} /> : null}
        {thread ? <SampleThread name={thread} /> : null}
        {scene === 'month' && <>
          <div className="fx6-date">{tr("1 ธ.ค. 2569")}</div>
          <Bot at="08:00">
            <Head kind="รายงาน" title="สรุปการเงินประจำเดือน" sub="พ.ย. 2569" pose="report" />
            <div className="fx6-pad"><Big label="กำไรสุทธิ" value="฿ 18,400" note="รายรับ − รายจ่าย" /><Rule /><KV k="รายรับ" v="฿ 42,000" tone={CI.green} strong /><KV k="รายจ่ายรวม" sub="ประจำ + ทั่วไป" v="฿ 23,600" tone={CI.red} strong /><Rule /><div className="fx6-muted">{tr("กำไรสุทธิของเดือนที่ผ่านมา")}</div><Btn>{tr("ดูรายงานในแอป")}</Btn></div>
          </Bot>
        </>}
      </div>
      <div style={{ flex: "0 0 auto", background: "#FFFFFF", padding: "10px 14px", display: "flex", alignItems: "center", gap: "10px", color: "#8E8A85", borderTop: "1px solid #EEEAE6" }}><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="#57524D" strokeWidth="2" strokeLinecap="round" /></svg><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3" fill="none" stroke="#57524D" strokeWidth="2" /><circle cx="12" cy="13" r="3.5" fill="none" stroke="#57524D" strokeWidth="2" /></svg><span style={{ flex: "1", background: "#F2F2F2", borderRadius: "999px", padding: "6px 12px", fontSize: "13px" }}>Aa</span><svg width="18" height="20" viewBox="0 0 18 24" aria-hidden="true"><rect x="5" y="2" width="8" height="13" rx="4" fill="none" stroke="#57524D" strokeWidth="2" /><path d="M2 11a7 7 0 0 0 14 0M9 18v4" fill="none" stroke="#57524D" strokeWidth="2" strokeLinecap="round" /></svg></div>
    </div>
  );
}
