import React from 'react';
import { isChristmas } from './season';
import './season.css';

const art = (name: string) => `/season/${name}`;
const Img = ({ name, className }: { name: string; className: string }) => <img src={art(name)} className={className} alt="" draggable={false} />;
const Flakes = ({ at, name }: { at: readonly (readonly [string, string, number])[]; name: string }) => <>{at.map(([x, y, size], index) =>
  <img key={index} src={art(`${name}.svg`)} className="xm-flake" style={{ left: x, top: y, width: size, height: size }} alt="" draggable={false} />)}</>;

/** Behind every page of the app on computers and iPads with the sidebar: flakes, trees and snow on the ground. The string of lights along the top was taken off (owner, 2026-12-04: "เอาไฟคริสต์มาสออก"). */
export function ChristmasShell() {
  if (!isChristmas()) return null;
  return (
    <div className="xm-shell" aria-hidden="true">
      <Flakes name="flake" at={[['42%', '2.500%', 22], ['48%', '6.500%', 26], ['58%', '2%', 44], ['66%', '7.500%', 22], ['53%', '3%', 14], ['97.500%', '40%', 22], ['98%', '62%', 20], ['17.500%', '74%', 20]]} />
      <Img name="tree.svg" className="xm-tree is-right" /><Img name="tree-snow.svg" className="xm-tree is-right-up" /><Img name="tree.svg" className="xm-tree is-left" />
      <span className="xm-ground" />
      <Img name="gift-red.svg" className="xm-gift is-right" />
    </div>
  );
}

/** On the sidebar: a few pale flakes beside the words; nothing on the logo (owner, 2026-12-02). */
export function ChristmasSidebar() {
  if (!isChristmas()) return null;
  return (
    <div className="xm-sidebar" aria-hidden="true">
      <Flakes name="flake" at={[['70%', '70px', 30], ['64%', '232px', 26], ['70%', '392px', 32], ['82%', '560px', 24]]} />
    </div>
  );
}

/** The overview's banner: red, snow on its top, and the squirrel with a present between the trees. */
export function ChristmasBanner() {
  if (!isChristmas()) return null;
  return (
    <div className="xm-banner" aria-hidden="true">
      <span className="xm-banner-sky">
        <i className="xm-hill is-1" /><i className="xm-hill is-2" />
        <Flakes name="flake-white" at={[['28%', '58%', 22], ['34%', '16%', 16], ['38.500%', '38%', 42], ['45%', '66%', 14], ['50%', '20%', 24], ['55%', '46%', 14]]} />
      </span>
      <span className="xm-banner-cap" />
      <span className="xm-banner-ground" />
      <Img name="gift-blue.svg" className="xm-b-gift1" /><Img name="tree.svg" className="xm-b-tree" /><Img name="tree-small.svg" className="xm-b-tree2" />
      <Img name="santa-gift.webp" className="xm-b-santa" /><Img name="gift-gold.svg" className="xm-b-gift2" />
    </div>
  );
}

/** Phones: in the overview's red header, the squirrel with its present between the logo and the bell. */
export function ChristmasPhoneTop() {
  if (!isChristmas()) return null;
  return (
    <span className="xm-phone-top" aria-hidden="true">
      <Flakes name="flake-white" at={[['46%', '10%', 11], ['75%', '50%', 13], ['97%', '40%', 9]]} />
      <Img name="tree-small.svg" className="xm-p-tree" /><Img name="santa-gift.webp" className="xm-p-santa" />
    </span>
  );
}

/** Phones: snow, trees and a present along the bottom, behind the bar. */
export function ChristmasPhone() {
  if (!isChristmas()) return null;
  return (
    <div className="xm-phone" aria-hidden="true">
      <Img name="tree.svg" className="xm-p-left" /><Img name="tree-small.svg" className="xm-p-left2" /><Img name="gift-red.svg" className="xm-p-gift" /><Img name="tree-snow.svg" className="xm-p-right" />
    </div>
  );
}

/** The landing's first screen. */
export function ChristmasLanding() {
  if (!isChristmas()) return null;
  return (
    <div className="xm-land" aria-hidden="true">
      <span className="xm-hills" />
      <Flakes name="flake-grey" at={[['8.500%', '24%', 54], ['93.500%', '17%', 40], ['20%', '64%', 60], ['13%', '76%', 40], ['69.500%', '73%', 54], ['87.500%', '85%', 40]]} />
      {([['4%', '15%', 22], ['14.500%', '33%', 22], ['89.500%', '24%', 16], ['28.800%', '67%', 16], ['70%', '93%', 14]] as const).map(([x, y, size], index) => <img key={index} src={art('spark.svg')} className="xm-flake is-spark" style={{ left: x, top: y, width: size, height: size }} alt="" draggable={false} />)}
      <Img name="santa-laptop.webp" className="xm-l-santa" />
      <Img name="gift-red.svg" className="xm-l-gift" /><Img name="tree-snow.svg" className="xm-l-tree" />
      <span className="xm-l-snow">{Array.from({ length: 26 }, (_, index) => <i key={index} style={{ left: `${(index * 37 + 5) % 100}%`, width: 3 + (index % 4) * 1.5, height: 3 + (index % 4) * 1.5, animationDuration: `${13 + (index * 7) % 12}s`, animationDelay: `${-((index * 5) % 23)}s` }} />)}</span>
    </div>
  );
}
