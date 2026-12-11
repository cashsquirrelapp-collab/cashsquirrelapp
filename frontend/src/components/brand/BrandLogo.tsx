import React from 'react';
import './brand.css';

/** Official tail symbol; the squirrel character remains a separate mascot. */
export function BrandLogo({ size = 32, className = '', inverse = false }: { size?: number; className?: string; inverse?: boolean }) {
  return <span aria-hidden="true" className={`krarok-brand-symbol inline-flex shrink-0 ${className}`}>
    <img src={`/brand/logo01-v1/symbol-${inverse ? 'white' : 'ci'}.svg`} width={size} height={size} alt="" style={{ width: size, height: size, objectFit: 'contain' }} />
  </span>;
}

/**
 * The brand is Krarok in every language (owner, 2026-12-11: the name กระรอกตุนเงิน ties the app to money alone, and
 * LINE asks the account name to match the brand). One word in the wordmark's Prompt, one colour beside the orange mark.
 */
export function BrandLockup({ size = 32, className = '', inverse = false }: { size?: number; className?: string; latin?: boolean; inverse?: boolean }) {
  return <span className={`krarok-brand-lockup inline-flex items-center${inverse ? ' krarok-brand-inverse' : ''} ${className}`} style={{ gap: Math.round(size * 0.26) }}>
    <BrandLogo size={size} inverse={inverse} />
    <span className="krarok-brand-name whitespace-nowrap leading-none text-brand-text" style={{ fontFamily: "'Prompt', 'IBM Plex Sans Thai', sans-serif", fontWeight: 600, fontSize: Math.round(size * 0.56), letterSpacing: '-0.015em' }}>
      Krarok
    </span>
  </span>;
}
