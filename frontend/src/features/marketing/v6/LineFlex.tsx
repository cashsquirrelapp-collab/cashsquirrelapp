// LINE's Flex cards drawn as LINE draws them, for the landing's chats (owner, 2026-12-16: "UI อะไรที่อัปเดตลงใหม่ ... ปรับด้วย").
// The cards come from the server's own builders (scripts/make-landing-line-samples.mts → lineSamples.json), so the landing
// shows exactly what LINE gets; this draws the parts those cards use: bubbles with header, hero, body and footer, boxes,
// text, images, separators, fillers and buttons, with LINE's sizes and spacing. Nothing on it can be pressed.
import React from 'react';
import { tr } from '../../../i18n/tr';

type Node = Record<string, unknown> & { type: string };
type Dir = 'vertical' | 'horizontal' | 'baseline';

const TEXT_SIZE: Record<string, number> = { xxs: 11, xs: 13, sm: 14, md: 16, lg: 19, xl: 22, xxl: 29, '3xl': 35, '4xl': 48, '5xl': 74 };
const GAP: Record<string, number> = { none: 0, xs: 2, sm: 4, md: 8, lg: 12, xl: 16, xxl: 20 };
const IMAGE_SIZE: Record<string, string> = { xxs: '40px', xs: '60px', sm: '80px', md: '100px', lg: '120px', xl: '140px', xxl: '160px', '3xl': '180px', '4xl': '200px', '5xl': '220px', full: '100%' };
const BUBBLE_WIDTH: Record<string, number> = { nano: 120, micro: 160, deca: 220, hecto: 241, kilo: 260, mega: 300, giga: 386 };
const BORDER: Record<string, string> = { none: '0', light: '0.5px', normal: '1px', medium: '2px', 'semi-bold': '3px', bold: '4px' };

const px = (value: unknown, scale: Record<string, number> = GAP): string | undefined => {
  if (value == null) return undefined;
  const text = String(value);
  if (text in scale) return `${scale[text]}px`;
  return text;
};
const str = (value: unknown) => (typeof value === 'string' ? value : undefined);
/** Words on the cards read in English too (keyed by their Thai, like the rest of the landing). */
const words = (value: unknown) => tr(String(value ?? ''));

/** What the space before a part is: its own margin, else the box's spacing. */
function lead(child: Node, index: number, spacing: string | undefined, dir: Dir): React.CSSProperties {
  if (index === 0 || child.position === 'absolute') return {};
  const space = px(child.margin ?? spacing ?? 'none');
  return dir === 'vertical' ? { marginTop: space } : { marginLeft: space };
}

/** A part's share of its box: LINE gives parts of a row 1 each, parts of a column what they need. */
function grow(node: Node, dir: Dir): React.CSSProperties {
  const flex = node.flex as number | undefined;
  const fallback = dir === 'vertical' ? 0 : 1;
  const value = flex ?? (node.type === 'filler' ? 1 : node.type === 'separator' ? 0 : fallback);
  return value === 0 ? { flex: '0 0 auto' } : { flex: `${value} 1 0`, minWidth: 0 };
}

function placed(node: Node): React.CSSProperties {
  return {
    ...(node.position === 'absolute' ? { position: 'absolute' as const } : { position: 'relative' as const }),
    top: px(node.offsetTop), bottom: px(node.offsetBottom), left: px(node.offsetStart), right: px(node.offsetEnd),
  };
}

function Part({ node, dir, index, spacing }: { node: Node; dir: Dir; index: number; spacing?: string }) {
  const style: React.CSSProperties = { ...grow(node, dir), ...lead(node, index, spacing, dir), ...placed(node) };
  switch (node.type) {
    case 'box': return <Box node={node} style={style} />;
    case 'text': return <Text node={node} style={style} dir={dir} />;
    case 'image': return <Picture node={node} style={style} />;
    case 'separator':
      return <div aria-hidden="true" style={{ ...style, flex: '0 0 auto', alignSelf: 'stretch', background: str(node.color) ?? '#E5E5E5', ...(dir === 'vertical' ? { height: 1 } : { width: 1 }) }} />;
    case 'filler': return <div aria-hidden="true" style={{ ...style, flex: `${(node.flex as number) ?? 1} 1 0` }} />;
    case 'button': return <Button node={node} style={style} />;
    case 'spacer': return <div aria-hidden="true" style={{ ...style, flex: '0 0 auto', height: px(node.size) }} />;
    default: return null;
  }
}

/** The dark foot under the words on a job's photograph. */
function shade(value: unknown): string | undefined {
  const g = value as { type?: string; angle?: string; startColor?: string; centerColor?: string; centerPosition?: string; endColor?: string } | undefined;
  return g?.type === 'linearGradient' ? `linear-gradient(${g.angle}, ${g.startColor}${g.centerColor ? `, ${g.centerColor} ${g.centerPosition ?? '50%'}` : ''}, ${g.endColor})` : undefined;
}

function Box({ node, style }: { node: Node; style?: React.CSSProperties }) {
  const dir = (str(node.layout) ?? 'vertical') as Dir;
  const kids = (node.contents as Node[] | undefined) ?? [];
  const spacing = str(node.spacing);
  const pad = px(node.paddingAll);
  const css: React.CSSProperties = {
    display: 'flex', flexDirection: dir === 'vertical' ? 'column' : 'row', alignItems: dir === 'baseline' ? 'baseline' : (str(node.alignItems) as React.CSSProperties['alignItems']),
    justifyContent: str(node.justifyContent) as React.CSSProperties['justifyContent'],
    padding: pad, paddingTop: px(node.paddingTop) ?? pad, paddingBottom: px(node.paddingBottom) ?? pad,
    paddingLeft: px(node.paddingStart) ?? pad, paddingRight: px(node.paddingEnd) ?? pad,
    background: shade(node.background) ?? str(node.backgroundColor), borderRadius: px(node.cornerRadius),
    borderStyle: node.borderWidth ? 'solid' : undefined, borderWidth: node.borderWidth ? (BORDER[String(node.borderWidth)] ?? String(node.borderWidth)) : undefined,
    borderColor: str(node.borderColor), width: str(node.width), height: str(node.height), maxWidth: str(node.maxWidth),
    overflow: node.cornerRadius ? 'hidden' : undefined, boxSizing: 'border-box', ...style,
  };
  if (node.width) css.flex = '0 0 auto';
  return <div style={css}>{kids.map((child, at) => <Part key={at} node={child} dir={dir} index={at} spacing={spacing} />)}</div>;
}

function Text({ node, style, dir }: { node: Node; style: React.CSSProperties; dir: Dir }) {
  const size = px(node.size ?? 'md', TEXT_SIZE);
  const wrap = node.wrap === true;
  const lines = node.maxLines as number | undefined;
  const css: React.CSSProperties = {
    ...style, fontSize: size, lineHeight: node.size === 'xxs' || node.size === 'xs' ? 1.7 : 1.5, color: str(node.color) ?? '#111111', fontWeight: node.weight === 'bold' ? 700 : 400,
    textAlign: node.align === 'end' ? 'right' : node.align === 'center' ? 'center' : 'left', textDecoration: str(node.decoration) === 'line-through' ? 'line-through' : undefined,
    whiteSpace: wrap ? 'pre-wrap' : 'nowrap', overflow: 'hidden', textOverflow: wrap ? undefined : 'ellipsis', overflowWrap: 'anywhere',
    ...(wrap && lines ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical' as const } : {}),
    ...(dir === 'vertical' && node.flex == null ? { flex: '0 0 auto' } : {}),
    alignSelf: node.gravity === 'center' ? 'center' : node.gravity === 'bottom' ? 'flex-end' : undefined,
  };
  return <div style={css}>{words(node.text)}</div>;
}

function Picture({ node, style }: { node: Node; style: React.CSSProperties }) {
  const size = String(node.size ?? 'md');
  const width = IMAGE_SIZE[size] ?? size;
  const [w, h] = String(node.aspectRatio ?? '1:1').split(':').map(Number);
  const css: React.CSSProperties = { ...style, flex: '0 0 auto', width, maxWidth: '100%', aspectRatio: `${w} / ${h}`, objectFit: node.aspectMode === 'cover' ? 'cover' : 'contain',
    alignSelf: node.align === 'start' ? 'flex-start' : node.align === 'end' ? 'flex-end' : width === '100%' ? 'stretch' : 'center', background: str(node.backgroundColor), display: 'block' };
  // the official 1024 px mascot pictures, from their small copies (landing-v6/mascot)
  return <img src={String(node.url).replace(/^\/line\/mascot-v6-(\w+)\.png$/, '/landing-v6/mascot/$1.webp')} alt="" loading="lazy" decoding="async" style={css} />;
}

function Button({ node, style }: { node: Node; style: React.CSSProperties }) {
  const look = str(node.style) ?? 'link';
  const color = str(node.color);
  const label = (node.action as { label?: string } | undefined)?.label ?? '';
  const filled = look === 'primary' || look === 'secondary';
  const css: React.CSSProperties = {
    ...style, flex: style.flex ?? '0 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: node.height === 'sm' ? 40 : 52, borderRadius: 8,
    padding: '0 8px', fontSize: 16, fontWeight: filled ? 700 : 400, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
    background: look === 'primary' ? (color ?? '#17C950') : look === 'secondary' ? (color ?? '#DCDFE5') : 'transparent',
    color: look === 'primary' ? '#FFFFFF' : look === 'secondary' ? '#111111' : (color ?? '#42659A'),
  };
  return <div style={css}>{words(label)}</div>;
}

/** One block of a bubble (header, hero, body, footer): LINE pads them unless the card says otherwise. */
function Block({ node, name, color, rule }: { node?: Node; name: string; color?: string; rule?: boolean }) {
  if (!node) return null;
  const pad = name === 'footer' ? '10px' : name === 'hero' ? undefined : '20px';
  const box = node.type === 'box' ? { ...node, paddingAll: node.paddingAll ?? pad } : node;
  return (
    <div style={{ background: color, borderTop: rule ? '1px solid #E5E5E5' : undefined, display: 'flex', flexDirection: 'column' }}>
      {box.type === 'box' ? <Box node={box} /> : <Part node={box} dir="vertical" index={0} />}
    </div>
  );
}

/** A bubble: its blocks in order, white and rounded as in LINE. */
export function FlexBubble({ bubble }: { bubble: Node }) {
  const styles = (bubble.styles as Record<string, { backgroundColor?: string; separator?: boolean }> | undefined) ?? {};
  const width = BUBBLE_WIDTH[String(bubble.size ?? 'mega')] ?? 300;
  return (
    <div className="lf6-bubble" style={{ width, maxWidth: '100%', borderRadius: 16, overflow: 'hidden', background: '#FFFFFF', display: 'flex', flexDirection: 'column', flex: '0 0 auto' }}>
      {(['header', 'hero', 'body', 'footer'] as const).map(name => (
        <Block key={name} name={name} node={bubble[name] as Node | undefined} color={styles[name]?.backgroundColor} rule={styles[name]?.separator} />
      ))}
    </div>
  );
}

/** A LINE message: text as LINE's grey-less white bubble, a Flex card as its bubble or a row of them (a carousel). */
export function FlexMessage({ message }: { message: Node }) {
  if (message.type === 'text') return <div className="fx6-says"><div className="fx6-says-text">{words(message.text)}</div></div>;
  if (message.type === 'image') return <img className="lf6-photo is-sent" src={String(message.originalContentUrl)} alt={tr('รูป QR รับเงินตัวอย่าง')} loading="lazy" decoding="async" />;
  const contents = message.contents as Node | undefined;
  if (!contents) return null;
  const alt = <span className="lf6-sr">{words(message.altText)}</span>;
  if (contents.type === 'carousel') {
    return <div className="lf6-carousel">{alt}{(contents.contents as Node[]).map((bubble, at) => <FlexBubble key={at} bubble={bubble} />)}</div>;
  }
  return <>{alt}<FlexBubble bubble={contents} /></>;
}
