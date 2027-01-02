import React from 'react';
import type { Invoice } from '../../../../../shared/types';
import { PLAN_LIMITS } from '../../../../../shared/plans';
import { tr, trc, T } from '../../../i18n/tr';
import { LineChatWindow, type ChatThread } from '../v6/LineChatWindow';
import { useMedia } from '../v6/useMedia';
import { PhoneScreen } from './Frames';
import { keep } from './keep';
import { gsap, MOTION, useGSAP } from './motion';
import papers from './storyPapers.json';

const PaperSheet = React.lazy(() => import('./PaperSheet'));

// The documents (owner, 2026-12-23: "ในหน้า landing page ยังไม่มีพวกข้อมูลเอกสาร พวกใบเสนอราคา ใบแจ้งหนี้ ใบเสร็จเลย"). They stood only in
// the list of every feature at the foot of the page (cut the same day); here they are part of the story, right after the day of the job, and they are that job's own
// papers: ร้านกาแฟดี's quotation before the work, its invoice once the clips are delivered, its receipt once the money is in. Each is
// read left to right: the one line typed in LINE with the draft the server really answers (v6/lineSamples.json), then the document
// that pressing สร้างเอกสาร makes, the whole A4 page drawn on the app's own sheet from the record the server saves (storyPapers.json).
// Both files come from scripts/make-landing-line-samples.mts, so the chat and the paper never disagree. The page's small print is not
// meant to be read at this size: the amount and where the money stands are said large on it.
const DOCS: { id: string; name: string; when: string; line: string; thread: ChatThread; time: string; state: string }[] = [
  { id: 'quote', name: T('ใบเสนอราคา'), when: T('ก่อนเริ่มงาน'), line: T('ส่งลิงก์ให้ลูกค้าตรวจสอบและลงนามยืนยัน'), thread: 'storyQuote', time: '09:20', state: T('รอลูกค้ายืนยัน') },
  { id: 'bill', name: T('ใบแจ้งหนี้'), when: T('ส่งงานแล้ว'), line: T('แจ้งยอดชำระ พร้อมคำนวณภาษีหัก ณ ที่จ่าย'), thread: 'storyBill', time: '16:35', state: T('รอรับเงิน') },
  { id: 'receipt', name: T('ใบเสร็จ'), when: T('เงินเข้าแล้ว'), line: T('ออกใบเสร็จรับเงินให้ลูกค้าได้ทันที'), thread: 'storyReceipt', time: '18:25', state: T('ชำระแล้ว') },
];
/** Each document as the server saves it, with what the client pays as the server's own card says it (written by the sample script). */
const SHEETS = papers as unknown as { due: string; invoice: Invoice }[];

export function Papers() {
  const wide = useMedia('(min-width: 744px)');
  const [at, setAt] = React.useState(0);
  // The sheet is fetched once the part is within a screen and a half of being seen (PaperSheet.tsx); its place is kept, so nothing moves.
  const part = React.useRef<HTMLElement>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const el = part.current;
    if (!el) return;
    const watch = new IntersectionObserver(seen => { if (seen.some(entry => entry.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: '150% 0px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const now = DOCS[at], { invoice, due } = SHEETS[at];
  const screens = React.useRef<HTMLDivElement>(null);
  // The paper and the phone come up as the part comes up the screen, one after the other; they follow the finger (motion.ts).
  useGSAP(() => {
    const box = screens.current;
    if (!box) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION, () => {
      [...box.children].forEach((screen, n) => gsap.fromTo(screen, { y: 70 + n * 60 }, { y: 0, ease: 'none', scrollTrigger: { trigger: box, start: 'top 96%', end: 'top 46%', scrub: 0.5 } }));
    });
    return () => mm.revert();
  }, { dependencies: [wide], revertOnUpdate: true });
  return (
    <section id="cl-docs" className="v8-docs" aria-labelledby="cl-docs-title" ref={part}>
      <div className="v8-docs-words">
        <span className="cl-eyebrow">{tr('เอกสาร')}</span>
        <h2 id="cl-docs-title"><span className="gl-nw">{trc('docs', 'ใบเสนอราคาถึงใบเสร็จ')}</span><wbr /> <span className="gl-nw cl-grad">{wide ? trc('docs', 'จัดทำได้ในประโยคเดียว') : trc('docs', 'สั่งงานผ่าน LINE ได้ทันที')}</span></h2>
        <p>{keep(tr(wide ? 'แจ้งเลขาใน LINE หรือกรอกข้อมูลบนคอมพิวเตอร์ รับเอกสารแบบฟอร์มมาตรฐาน พร้อมส่งลูกค้าเป็น PDF หรือลิงก์' : 'แจ้งเลขาเพียงประโยคเดียว รับเอกสารแบบฟอร์มมาตรฐาน พร้อมส่งลูกค้าเป็น PDF หรือลิงก์'))}</p>
      </div>
      <div className="v8-reasons v8-docs-steps" role="group" aria-label={tr('ชนิดเอกสาร')}>
        {DOCS.map((doc, n) => (
          <button key={doc.id} type="button" aria-pressed={n === at} onClick={() => setAt(n)}><small>{tr(doc.when)}</small><b>{tr(doc.name)}</b><span>{keep(tr(doc.line))}</span></button>
        ))}
      </div>
      <div className="v8-docs-stage" ref={screens}>
        <PhoneScreen className="v8-docs-phone" time={now.time} tone="chat"><div className="v7-chat cs6-inline"><LineChatWindow key={now.id} thread={now.thread} /></div></PhoneScreen>
        <div className="v7-paper v8-docs-paper" role="img" aria-label={tr('{0}ของงานตัดคลิปโปรโมต ร้านกาแฟดี ยอดชำระสุทธิ {1}', tr(now.name), due)}>
          {near ? <React.Suspense fallback={<div className="v7-sheet" />}><PaperSheet invoice={invoice} /></React.Suspense> : <div className="v7-sheet" />}
          <div className="v7-total">
            <span><small>{tr('ยอดชำระสุทธิ')}</small><b className="gl-num">{due}</b></span>
            <i className={now.id === 'receipt' ? 'v7-stamp' : 'v7-state'}>{tr(now.state)}</i>
          </div>
        </div>
      </div>
      <small className="v7-scene-plan v8-docs-plan">{tr('แบบฟรีออกเอกสารได้เดือนละ {0} ฉบับ Pro ไม่จำกัด', PLAN_LIMITS.free.documentsPerMonth!)}</small>
    </section>
  );
}
