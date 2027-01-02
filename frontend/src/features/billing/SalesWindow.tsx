import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { tr } from '../../i18n/tr';
import { LICENCE_PRICES, LOCK_DAY } from '../../../../shared/salesSystem';
import { formatBaht, proPriceDetails } from '../../../../shared/proPricing';
import { LicenceCountdown, promoDay, useLicenceSale } from './promoNotice';
import '../popups/popupBanner.css';
import './plans.css';
import './salesWindow.css';

/** 'notice': the week before the lock (owner, 2027-01-02: "ขึ้นประกาศในระบบล่วงหน้า 1 อาทิตย์"). 'locked': something new was pressed
 *  on an account that has paid nothing. Both say what ซื้อขาด is, what it leaves out, and open the plans page, where paying is. */
export type SalesWindowKind = 'notice' | 'locked';

/** The week's campaign poster (owner, 2027-01-03: "ทำกราฟิกที่มันสวยๆมากกว่านี้เป็นกราฟิกแคมเปญ ... เหมือนแบนเนอร์"): the real board, the
 *  squirrel and ฿69 as one picture, its words in Thai, so the English app keeps the worded card. Drawn for the sale's price only. */
const POSTER = '/banners/board-69-poster-v1.jpg';
/** Short phones: the wide picture, so the notice stays at about half the screen (owner, 2027-01-03). */
const POSTER_WIDE = '/banners/board-69-v1.jpg';

export default function SalesWindow({ kind, thai, onPlans, onClose }: { kind: SalesWindowKind; thai: boolean; onPlans: (plan: 'web' | 'pro') => void; onClose: () => void }) {
  const onSale = useLicenceSale();
  const titleId = React.useId();
  const boxRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    document.body.dataset.popupOpen = '1';
    const before = document.activeElement as HTMLElement | null;
    boxRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => { delete document.body.dataset.popupOpen; window.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, []);
  const poster = kind === 'notice' && onSale && thai;
  const price = onSale ? LICENCE_PRICES.sale.price : LICENCE_PRICES.regular.price;
  return createPortal(
    <div className="pop-layer" data-testid="sales-window" data-kind={kind} data-real-money>
      <div className="pop-scrim" onClick={onClose} aria-hidden="true" />
      <div className="pop-box" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={boxRef}>
        {poster ? <div className="pop-card sw-poster" data-testid="sales-poster">
          <button type="button" className="sw-close" onClick={onClose} aria-label={tr('ปิดหน้าต่าง')}><X size={18} strokeWidth={2.4} aria-hidden /></button>
          <picture>
            <source media="(max-width: 743px) and (max-height: 760px)" srcSet={POSTER_WIDE} width={1296} height={480} />
            <img src={POSTER} width={1000} height={1140} alt={`${tr('ซื้อขาด')} ${tr('ราคาปกติ')} ${formatBaht(LICENCE_PRICES.regular.price)} ${tr('ลด {0}', formatBaht(LICENCE_PRICES.regular.price - price))} ${formatBaht(price)}`} />
          </picture>
          <div className="sw-words">
            <h2 id={titleId}>{tr('ตั้งแต่ {0} Krarok มีค่าใช้งาน', promoDay(LOCK_DAY))}</h2>
            {/* Each half whole on its line. */}
            <p>{tr('หากยังไม่ชำระ เปิดดูข้อมูลเดิมได้ แต่เพิ่มรายการใหม่ไม่ได้').split(/ (?=แต่|but )/).map((part, index) => <React.Fragment key={part}>{index > 0 && ' '}<span>{part}</span></React.Fragment>)}</p>
            <LicenceCountdown className="sw-count" />
            <button type="button" className="pop-cta" onClick={() => onPlans('web')}>{tr('ดูแบบซื้อขาด')}</button>
            <p className="sw-note">{tr('ซื้อขาดใช้บนเว็บเท่านั้น ไม่รวม LINE และเลขา')}</p>
            <button type="button" className="sw-pro" onClick={() => onPlans('pro')}>{tr('ใช้ LINE และเลขาด้วย Pro {0} ต่อเดือน', formatBaht(proPriceDetails('month')!.price))}</button>
          </div>
        </div> : <div className="pop-card sw-card">
          <button type="button" className="sw-close" onClick={onClose} aria-label={tr('ปิดหน้าต่าง')}><X size={18} strokeWidth={2.2} aria-hidden /></button>
          <h2 id={titleId}>{kind === 'notice' ? tr('ตั้งแต่ {0} Krarok มีค่าใช้งาน', promoDay(LOCK_DAY)) : tr('เพิ่มรายการใหม่ได้เมื่อซื้อขาดหรือสมัคร Pro')}</h2>
          <p>{kind === 'notice' ? tr('จ่ายครั้งเดียว ใช้บนเว็บได้ตลอด สมัครภายในสัปดาห์นี้ได้ราคาพิเศษ') : tr('งานและข้อมูลเดิมยังอยู่ครบ เปิดดูและแก้ไขได้ตามปกติ')}</p>
          <div className="sw-price">
            <span>{tr('ซื้อขาด')}</span>
            {onSale && <s><span className="sr-only">{tr('ราคาปกติ')} </span>{formatBaht(LICENCE_PRICES.regular.price)}</s>}
            <strong>{formatBaht(price)}</strong>
          </div>
          {onSale && <LicenceCountdown className="sw-count" />}
          <p className="sw-note">{tr('ซื้อขาดใช้บนเว็บเท่านั้น ไม่รวม LINE และเลขา')}</p>
          <button type="button" className="pop-cta" onClick={() => onPlans('web')}>{tr('ดูแบบซื้อขาด')}</button>
          <button type="button" className="sw-pro" onClick={() => onPlans('pro')}>{tr('ใช้ LINE และเลขาด้วย Pro {0} ต่อเดือน', formatBaht(proPriceDetails('month')!.price))}</button>
          {kind === 'notice' && <p className="sw-note">{tr('หากยังไม่ชำระ เปิดดูข้อมูลเดิมได้ แต่เพิ่มรายการใหม่ไม่ได้')}</p>}
        </div>}
      </div>
    </div>,
    document.body,
  );
}
