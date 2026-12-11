import React from 'react';
import { ArrowRight, Check, ChevronDown, FileText, FolderOpen, X } from 'lucide-react';
import { Mascot } from '../../components/mascot/Mascot';
import { LineLogo } from '../../components/ui/LineLogo';
import { GmailLogo } from '../../components/ui/GmailLogo';
import { tr } from '../../i18n/tr';
import { PLAN_LIMITS } from '../../../../shared/plans';

// What Pro gives, as three small cards under the price (owner, 2026-10-29, design F after the "Matiz" reference): the
// card you press springs open and the other two fold into slim upright strips; ✕ or the same card closes it again.
// They stay smaller than the price card, which leads the page ("ไอ้งานรายละเอียดฟีเจอร์มึงไม่ต้องใหญ่ ... สิ่งที่อยากให้เด่นก็คือราคา").
// LINE has no card of its own any more: it sits with the reminders, and its hover note says you can chat with เลขา there.
// Phones (owner, 2026-10-29: "ทำบนมือถือด้วยเลย"): the same three, as full-width rows; the one pressed opens downward
// and the others stay as they are (there is no room for upright strips).
// A fourth card since 2026-11-01 (owner: "ต้องการให้มึงเขียนในฟีเจอร์โปรด้วยว่ามันมีอันนี้เพิ่มเข้ามา ... มันมีแค่เขียนว่าเอกสาร
// ไม่จำกัด"): unlimited file storage in คลังเอกสาร (ใบ 50 ทวิ, slips, bills, receipts), Free keeping VAULT_FREE_FILES, marked ใหม่.
// Since 2026-11-16 (owner: "ในส่วนของ Line อ่ะฟรีก็ใช้ได้ทุกคนแล้ว ... เปลี่ยนใหม่ด้วย"): LINE chat is no longer sold as a Pro
// perk; each card says what Pro has beyond Free and Plus (shared/plans.ts), and the reminders card names the Pro-only ones.

type TileId = 'ai' | 'alerts' | 'docs' | 'vault';

function Tick({ tone }: { tone: TileId }) {
  return <span aria-hidden="true" className={`pf-tick is-${tone}`}><Check size={10} strokeWidth={3} /></span>;
}

export function ProFeatureTiles({ tokens, freeTokens = 0, stacked = false }: { tokens: number; freeTokens?: number; stacked?: boolean }) {
  const [open, setOpen] = React.useState<TileId | null>(null);
  const flex = (id: TileId) => (open === null ? '1 1 0px' : open === id ? '7 1 0px' : '0 0 64px');
  const close = () => setOpen(null);
  const onKey = (event: React.KeyboardEvent) => { if (event.key === 'Escape' && open) { event.stopPropagation(); close(); } };

  const tiles: { id: TileId; title: string; sub: string; isNew?: boolean; orb: (d: number) => React.ReactNode; detail: React.ReactNode }[] = [
    {
      id: 'ai', title: tr('เลขากระรอก'), sub: tr('โทเคนมากที่สุด พิมพ์หรือพูดได้ทันที'),
      orb: d => <span className="pf-orb-ball is-ai" style={{ width: d, height: d }}><Mascot gear="headset" mood="happy" animated={false} size={Math.round(d * 0.66)} viewBox="12 8 76 76" /></span>,
      detail: <>
        <p className="pf-detail-head" data-testid="plan-ai-tokens"><b className="pf-num">{tokens.toLocaleString('en-US')}</b> {tr('โทเคนต่อเดือน')} · {tr('ใช้ร่วมกันในแอปและ LINE')}</p>
        {/* What เลขา adds over recording by hand (owner, 2026-10-29): talk like to a real secretary, many projects at once,
            ask anything about the account; short, one line each. */}
        <ul className="pf-detail-list">
          <li><Tick tone="ai" />{freeTokens > 0
            ? tr('ทุกแพ็กเกจคุยกับเลขาได้ทั้งในแอปและ LINE Pro ได้โทเคนมากที่สุด (Plus {0} · Free {1} ต่อเดือน)', PLAN_LIMITS.plus.tokens!.toLocaleString('en-US'), freeTokens.toLocaleString('en-US'))
            : tr('Pro ได้โทเคนมากที่สุด (Plus {0} ต่อเดือน)', PLAN_LIMITS.plus.tokens!.toLocaleString('en-US'))}</li>
          <li><Tick tone="ai" />{tr('พูดหรือพิมพ์ภาษาปกติ เหมือนสั่งเลขาจริง ไม่ต้องกรอกฟอร์มเอง')}</li>
          <li><Tick tone="ai" />{tr('หลายโปรเจกต์ก็บอกทีเดียว น้องแยกงาน รายจ่าย และการรับเงินให้ครบ')}</li>
          <li><Tick tone="ai" />{tr('ถามได้ทุกเรื่องในบัญชี ใครยังไม่จ่าย เดือนนี้เหลือเท่าไร ตอบพร้อมกราฟ')}</li>
          <li><Tick tone="ai" />{tr('อ่านสลิปและ PDF ทำใบเสนอราคาให้ และจำวิธีทำงานของคุณ')}</li>
        </ul>
      </>,
    },
    {
      id: 'alerts', title: tr('แจ้งเตือนอัตโนมัติ'), sub: tr('ทาง LINE และอีเมล ทุกเช้า'),
      orb: d => <span className="pf-orb-pill" style={{ width: Math.round(d * 1.44), height: d }}>
        <GmailLogo size={Math.round(d * 0.48)} className="pf-logo" />
        <span className="pf-tip"><LineLogo size={Math.round(d * 0.48)} className="pf-logo" /><span className="pf-tip-bubble" role="tooltip">{tr('แจ้งเตือนส่งเข้า LINE และอีเมลของคุณทุกเช้าประมาณ 08:00 น.')}</span></span>
      </span>,
      detail: <>
        <p className="pf-detail-head"><b className="pf-num">08:00</b> {tr('ทุกเช้า')} · {tr('ทาง LINE และอีเมล')}</p>
        <ul className="pf-detail-list">
          <li><Tick tone="alerts" />{tr('เตือนวันส่งงานและวันรับเงิน ล่วงหน้า 1–2 วัน วันนี้ และเลยกำหนด')}</li>
          <li><Tick tone="alerts" />{tr('กด “ส่งแล้ว” หรือ “ได้รับแล้ว” ใน LINE บันทึกให้ทันที')}</li>
          <li><Tick tone="alerts" />{tr('ตั้งเตือนใน LINE ตามเวลาที่เลือกได้ไม่จำกัด (Plus {0} ครั้ง · Free {1} ครั้งต่อเดือน)', PLAN_LIMITS.plus.timedRemindersPerMonth!, PLAN_LIMITS.free.timedRemindersPerMonth!)}</li>
          <li><Tick tone="alerts" />{tr('สรุปการเงินรายเดือน ติดตามใบ 50 ทวิ และเตือนช่วงยื่นภาษี มีเฉพาะ Pro')}</li>
        </ul>
      </>,
    },
    {
      id: 'docs', title: tr('เอกสารไม่จำกัด'), sub: tr('และได้ใช้ฟีเจอร์ใหม่ก่อนใคร'),
      orb: d => <span className="pf-orb-ball is-docs" style={{ width: d, height: d }}>
        <FileText size={Math.round(d * 0.44)} strokeWidth={1.7} />
      </span>,
      detail: <>
        <p className="pf-detail-head"><b>{tr('เอกสารไม่จำกัด + ฟีเจอร์ใหม่ก่อนใคร')}</b> · {tr('Plus {0} · Free {1} ฉบับ/เดือน', PLAN_LIMITS.plus.documentsPerMonth!, PLAN_LIMITS.free.documentsPerMonth!)}</p>
        <ul className="pf-detail-list">
          <li><Tick tone="docs" />{tr('ใบเสนอราคา ใบแจ้งหนี้ และใบเสร็จรับเงิน ไม่จำกัดจำนวน')}</li>
          <li><Tick tone="docs" />{tr('ออกต่อจากใบเดิมได้ ไม่มีข้อความเครดิตของแอปบนเอกสาร')}</li>
          <li><Tick tone="docs" />{tr('ได้ใช้ฟีเจอร์ใหม่ก่อนใคร')}</li>
        </ul>
      </>,
    },
    {
      id: 'vault', title: tr('เก็บไฟล์ไม่จำกัด'), sub: tr('ใบ 50 ทวิ สลิป บิล และใบเสร็จ'), isNew: true,
      orb: d => <span className="pf-orb-ball is-vault" style={{ width: d, height: d }}>
        <FolderOpen size={Math.round(d * 0.44)} strokeWidth={1.7} />
      </span>,
      detail: <>
        <p className="pf-detail-head"><b>{tr('คลังเอกสารไม่จำกัด')}</b> · {tr('Plus {0} · Free {1} ไฟล์', PLAN_LIMITS.plus.vaultFiles, PLAN_LIMITS.free.vaultFiles)}</p>
        <ul className="pf-detail-list">
          <li><Tick tone="vault" />{tr('เก็บใบ 50 ทวิ สลิปโอนเงิน บิลรายจ่าย และใบเสร็จ ได้ไม่จำกัดจำนวน')}</li>
          <li><Tick tone="vault" />{tr('แยกเป็นใบ 50 ทวิ สัญญา สลิป และหลักฐานแนบงาน หาเจอง่ายตอนยื่นภาษีสิ้นปี')}</li>
          <li><Tick tone="vault" />{tr('ส่งรูปหรือ PDF ให้เลขากระรอกเก็บเข้าคลังให้จากในแชท')}</li>
        </ul>
      </>,
    },
  ];

  if (stacked) return (
    <ul className="pf-rows" aria-label={tr('สิ่งที่ได้ใน Pro')} onKeyDown={onKey}>
      {tiles.map(tile => {
        const isOpen = open === tile.id;
        const detailId = `pf-detail-${tile.id}`;
        return (
          <li key={tile.id} className={`pf-row is-${tile.id} ${isOpen ? 'is-open' : ''}`} data-feature={tile.id}>
            <button type="button" className="pf-row-head" onClick={() => setOpen(isOpen ? null : tile.id)} aria-expanded={isOpen} aria-controls={detailId}>
              <span className="pf-row-art" aria-hidden="true">{tile.orb(52)}</span>
              <span className="pf-tile-text"><b>{tile.title}{tile.isNew && <i className="pf-new">{tr('ใหม่')}</i>}</b><span>{tile.sub}</span></span>
              <span aria-hidden="true" className={`pf-go is-${tile.id}`}><ChevronDown size={14} strokeWidth={2.6} /></span>
            </button>
            {isOpen && <div className="pf-row-detail" id={detailId} role="region" aria-label={tile.title}>{tile.detail}</div>}
          </li>
        );
      })}
    </ul>
  );

  return (
    <ul className="pf-tiles" aria-label={tr('สิ่งที่ได้ใน Pro')} onKeyDown={onKey}>
      {tiles.map(tile => {
        const state = open === null ? 'closed' : open === tile.id ? 'open' : 'folded';
        const detailId = `pf-detail-${tile.id}`;
        return (
          <li key={tile.id} className={`pf-tile is-${tile.id} is-${state}`} style={{ flex: flex(tile.id) }} data-feature={tile.id}>
            {state === 'closed' && (
              <button type="button" className="pf-tile-closed" onClick={() => setOpen(tile.id)} aria-expanded={false} aria-controls={detailId}>
                <span className="pf-tile-art" aria-hidden="true">{tile.orb(92)}</span>
                <span className="pf-tile-name">
                  <span className="pf-tile-text"><b>{tile.title}{tile.isNew && <i className="pf-new">{tr('ใหม่')}</i>}</b><span>{tile.sub}</span></span>
                  <span aria-hidden="true" className={`pf-go is-${tile.id}`}><ArrowRight size={12} strokeWidth={2.6} /></span>
                </span>
              </button>
            )}
            {state === 'open' && (
              <div className="pf-tile-open" id={detailId} role="region" aria-label={tile.title}>
                <div className="pf-open-art">
                  <span aria-hidden="true" className="pf-open-orb">{tile.orb(tile.id === 'alerts' ? 92 : 104)}</span>
                  <b>{tile.title}</b>
                </div>
                <div className="pf-open-card">
                  <button type="button" className="pf-close" onClick={close} aria-label={tr('ปิดรายละเอียด')}><X size={13} strokeWidth={2.2} /></button>
                  {tile.detail}
                </div>
              </div>
            )}
            {state === 'folded' && (
              <button type="button" className="pf-tile-folded" onClick={() => setOpen(tile.id)} aria-label={tr('เปิด {0}', tile.title)}>
                <span aria-hidden="true" className="pf-folded-art">{tile.id === 'alerts'
                  ? <span className="pf-folded-stack"><GmailLogo size={24} /><LineLogo size={24} /></span>
                  : tile.orb(40)}</span>
                <span className="pf-folded-name">{tile.title}</span>
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
