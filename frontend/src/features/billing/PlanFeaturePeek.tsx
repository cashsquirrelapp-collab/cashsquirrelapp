// The plans page's window for one plan line (owner, 2026-12-08: the landing's plan cards open an example for every line,
// "เวลาเราอินเข้าไปแล้วมันจะมีโปรมีพลัส ... ทำให้มันดูฟังก์ชันได้เหมือนกัน"): the same window as the landing
// (marketing/v6/FeatureExamples.tsx), what the line does, what each plan gets (shared/plans.ts) and a real-looking example.
// Loaded only when a line is pressed, drawn over the whole app (not inside the page card) and above its sheets.
import React from 'react';
import { createPortal } from 'react-dom';
import type { PlanTier } from '../../../../shared/plans';
import { FeaturePeek } from '../marketing/v6/FeatureExamples';
import '../marketing/v6/chatStage.css';

export default function PlanFeaturePeek({ tier, index, onMove, onClose, ctaLabel, onCta }: {
  tier: PlanTier; index: number; onMove: (index: number) => void; onClose: () => void; ctaLabel?: string; onCta?: () => void;
}) {
  return createPortal(
    <div className="pf-peek-layer" data-real-money><FeaturePeek tier={tier} index={index} onMove={onMove} onClose={onClose} ctaLabel={ctaLabel} onCta={onCta} /></div>,
    document.body,
  );
}
