import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(useGSAP, ScrollTrigger);

// The landing's motion (owner, 2026-12-22: "อยากให้มีแอนิเมชันด้วย แบบหน้า iPhone ของ Apple ที่แต่ละฉากค่อยๆ ขยับเข้ามาตอนเลื่อนจอ ให้กระรอกตัวเดิม
// ขยับได้ด้วย เน้นดูดีบนมือถือก่อน"). Two rules keep the review of the same day true (a heading that came up half and went, an example that
// stood empty for seconds): what comes in follows the finger and is settled by the middle of the screen, and words never fade.
export const MOTION = '(prefers-reduced-motion: no-preference)';
export const ON_PHONES = `${MOTION} and (max-width: 743px)`;
export const ON_WIDE = `${MOTION} and (min-width: 744px)`;
export { gsap, ScrollTrigger, useGSAP };
