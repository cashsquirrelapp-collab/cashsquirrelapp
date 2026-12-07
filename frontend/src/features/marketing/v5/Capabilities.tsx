import React from 'react';
import { Check, FileSpreadsheet, Laptop, Mic, Smartphone, Tablet } from 'lucide-react';
import { LineLogo } from '../../../components/ui/LineLogo';
import { Mascot } from '../../../components/mascot/Mascot';
import { tr } from '../../../i18n/tr';
import './capabilities.css';

// "เลขาคนเดียว ทำได้ขนาดนี้" (owner, 2026-12-07: "โชว์ให้เขาเห็นว่าเราสามารถทำอะไรได้บ้าง"): one solid rust band, the same
// rust as the phone headers, holding a grid of white cards. Each card is a small working picture of something the app does
// today, drawn in code with example data. The whole grid plays once, together, when it first comes into view, then holds
// its last frame (one orchestrated moment, not a loop on every card). Plans are marked on every card.

function usePlayOnce(ref: React.RefObject<HTMLElement | null>) {
  const [play, setPlay] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setPlay(true); return; }
    const io = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setPlay(true); io.disconnect(); }
    }, { rootMargin: '0px 0px -20% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return play;
}

function Plan({ pro }: { pro?: boolean }) {
  return pro ? <span className="cap-plan is-pro">Pro</span> : <span className="cap-plan">{tr('ใช้ฟรี')}</span>;
}

function Card({ area, pro, title, text, children }: { area: string; pro?: boolean; title: string; text: string; children: React.ReactNode }) {
  return (
    <li className={`cap-card is-${area}`}>
      <div className="cap-visual" aria-hidden="true">{children}</div>
      <div className="cap-words">
        <Plan pro={pro} />
        <h3>{tr(title)}</h3>
        <p>{tr(text)}</p>
      </div>
    </li>
  );
}

const WAVE = [34, 62, 88, 54, 100, 70, 42, 80, 96, 58, 74, 38, 66, 46];
const BARS = [42, 58, 50, 71, 64, 88];
const SHEET_ROWS: [string, string, string][] = [['3 ธ.ค.', 'รีวิวสกินแคร์', '฿6,500'], ['5 ธ.ค.', 'ค่าแท็กซี่', '-฿360']];

export function Capabilities() {
  const ref = React.useRef<HTMLElement>(null);
  const play = usePlayOnce(ref);
  return (
    <section ref={ref} className={`cap${play ? ' is-play' : ''}`} aria-labelledby="cap-title">
      <div className="cap-in">
        <div className="cap-head">
          <div>
            <h2 id="cap-title"><span className="gl-nw">{tr('เลขาคนเดียว')}</span> <span className="gl-nw">{tr('ทำได้ขนาดนี้')}</span></h2>
            <p>{tr('ทุกอย่างในหน้านี้ใช้ได้จริงแล้ววันนี้ ทั้งในแอปและใน LINE')}</p>
          </div>
          <span className="cap-mascot" aria-hidden="true"><Mascot mood="proud" size={112} /></span>
        </div>

        <ul className="cap-grid">
          {/* LINE: several things in one message, sorted into cards */}
          <Card area="line" pro title="จดผ่าน LINE ในข้อความเดียว" text="พิมพ์หลายรายการรวดเดียว เลขาแยกเป็นรายรับ รายจ่าย และงานรอรับเงินให้ ถามกลับเฉพาะที่ขาด แล้วรอคุณกดยืนยัน">
            <div className="cap-chat">
              <div className="cap-chat-bar"><LineLogo size={22} /><b>{tr('เลขากระรอก')}</b></div>
              <div className="cap-chat-body">
                <p className="cap-me">{tr('วันนี้ได้ค่ารีวิว 6,500 ค่าแท็กซี่ 360 กาแฟคุยงาน 250')}</p>
                <div className="cap-chips">
                  <span className="cap-chip is-in"><i />{tr('รายรับ')}<b className="gl-num">+฿6,500</b></span>
                  <span className="cap-chip is-out"><i />{tr('ค่าเดินทาง')}<b className="gl-num">฿360</b></span>
                  <span className="cap-chip is-out"><i />{tr('อาหาร/รับรอง')}<b className="gl-num">฿250</b></span>
                </div>
                <span className="cap-confirm">{tr('ยืนยันทั้งหมด')}</span>
              </div>
            </div>
          </Card>

          {/* a transfer slip read into amount and bank */}
          <Card area="slip" pro title="ส่งสลิป เลขาอ่านให้" text="ยอดเงิน วันที่ และธนาคาร อ่านจากสลิปโอนเงินได้ทันที">
            <div className="cap-slip">
              <span className="cap-slip-ok"><Check size={14} strokeWidth={3} /></span>
              <b>{tr('โอนสำเร็จ')}</b>
              <strong className="gl-num">฿9,700.00</strong>
              <span className="cap-slip-line" /><span className="cap-slip-line is-short" />
              <span className="cap-scan" />
            </div>
            <span className="cap-read gl-num">฿9,700 · 2 ธ.ค.</span>
          </Card>

          {/* speak instead of typing */}
          <Card area="voice" pro title="พูดแทนพิมพ์" text="กดไมค์แล้วเล่าเหมือนคุยกับคน เลขาฟังแล้วจดให้ ชื่อลูกค้าที่เคยบันทึกก็สะกดถูก">
            <div className="cap-voice">
              <span className="cap-mic"><Mic size={20} /></span>
              <span className="cap-wave">{Array.from({ length: 14 }, (_, at) => <i key={at} style={{ '--i': at, height: `${WAVE[at]}%` } as React.CSSProperties} />)}</span>
            </div>
            <p className="cap-heard">{tr('“ค่าตัดต่อคลิปร้าน Mint สามพันห้า”')}</p>
          </Card>

          {/* Google Sheets, both ways */}
          <Card area="sheet" title="ตรงกับ Google Sheets ทั้งสองทาง" text="บันทึกในแอปหรือ LINE แถวในชีตก็มาเอง แก้ในชีต แอปก็เปลี่ยนตาม">
            <div className="cap-sheet">
              <div className="cap-sheet-row is-head"><span>{tr('วันที่')}</span><span>{tr('รายการ')}</span><span>{tr('ยอด')}</span></div>
              {SHEET_ROWS.map(([d, what, amount]) => (
                <div key={what} className="cap-sheet-row"><span className="gl-num">{tr(d)}</span><span>{tr(what)}</span><span className="gl-num">{amount}</span></div>
              ))}
              <div className="cap-sheet-row is-new"><span className="gl-num">{tr('7 ธ.ค.')}</span><span>{tr('ถ่ายสินค้า Brew Days')}</span><span className="gl-num">฿4,200</span></div>
            </div>
          </Card>

          {/* 50 ทวิ follow-up */}
          <Card area="wht" title="ตามใบ 50 ทวิ ให้ครบ" text="รู้ว่างานไหนถูกหัก ณ ที่จ่ายแล้วยังไม่ได้ใบ ก่อนถึงเวลายื่นภาษี">
            <ul className="cap-list">
              <li><span>{tr('รีวิวสกินแคร์ · Brand A')}</span><em className="is-done">{tr('ได้ใบแล้ว')}</em></li>
              <li><span>{tr('ไลฟ์ขายของ · ร้าน Mint')}</span><em className="is-wait">{tr('รอใบ')}</em></li>
              <li><span>{tr('ถ่ายภาพสินค้า · Brew Days')}</span><em className="is-done">{tr('ได้ใบแล้ว')}</em></li>
            </ul>
          </Card>

          {/* the monthly report */}
          <Card area="report" title="รายงานรายเดือน" text="รายรับ รายจ่าย และกำไร ย้อนดูได้ทุกเดือน ดาวน์โหลดเป็น Excel ได้">
            <div className="cap-bars">{BARS.map((h, at) => <i key={at} style={{ '--h': `${h}%`, '--i': at } as React.CSSProperties} />)}</div>
            <div className="cap-bars-x">{['ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'].map(m => <span key={m}>{tr(m)}</span>)}</div>
          </Card>

          {/* moving in from an old file */}
          <Card area="import" title="ย้ายข้อมูลจาก Excel" text="มีไฟล์เก่าอยู่แล้วก็ย้ายเข้ามาได้ เลขาตรวจทีละขั้นก่อนนำเข้า">
            <div className="cap-import">
              <span className="cap-file"><FileSpreadsheet size={26} /><small>{tr('รายรับ_2568.xlsx')}</small></span>
              <ol>
                <li><Check size={13} strokeWidth={3} />{tr('อ่านหัวคอลัมน์')}</li>
                <li><Check size={13} strokeWidth={3} />{tr('ตรวจวันที่และยอดเงิน')}</li>
                <li><Check size={13} strokeWidth={3} /><b className="gl-num">{tr('พร้อมนำเข้า {0} รายการ', 248)}</b></li>
              </ol>
            </div>
          </Card>

          {/* the year's tax */}
          <Card area="tax" pro title="ประมาณภาษีสิ้นปี" text="เห็นภาษีที่ต้องจ่ายโดยประมาณจากรายได้จริง พร้อมขั้นตอนยื่นแบบทีละข้อ">
            <div className="cap-tax">
              <small>{tr('ภาษีโดยประมาณปี 2569')}</small>
              <strong className="gl-num">฿8,450</strong>
              <span className="cap-meter"><i /></span>
              <small className="cap-tax-note">{tr('ถูกหัก ณ ที่จ่ายไว้แล้ว ฿6,120')}</small>
            </div>
          </Card>

          {/* every device */}
          <Card area="devices" title="ใช้ได้ทุกเครื่อง" text="คอม iPad มือถือ และ LINE ข้อมูลชุดเดียวกัน อัปเดตตรงกันทุกเครื่อง">
            <div className="cap-devices">
              <Laptop size={46} strokeWidth={1.5} /><Tablet size={38} strokeWidth={1.5} /><Smartphone size={30} strokeWidth={1.5} />
              <span className="cap-line-dot"><LineLogo size={26} /></span>
            </div>
          </Card>
        </ul>
        <p className="cap-swipe" aria-hidden="true">{tr('ปัดดูทั้ง 9 อย่าง')}</p>
        <p className="cap-small">{tr('ภาพตัวอย่างใช้ข้อมูลตัวอย่าง · Pro คือฟีเจอร์ของแพ็กเกจ Pro')}</p>
      </div>
    </section>
  );
}
