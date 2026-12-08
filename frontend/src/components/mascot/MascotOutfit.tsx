import React from 'react';

// The plan outfits from the plan cards (owner, 2026-12-05), drawn as clothes over the unchanged squirrel like its
// headset and Santa hat: the squirrel's own shapes are never redrawn. They sit inside the body group, under the paws,
// so the walk, the jump and the poses move them with the body.
//  plus: round glasses, a white shirt and collar with an orange striped tie, a staff badge.
//  pro:  dark sunglasses, a dark suit with a gold tie and a gold pocket square.
export type MascotOutfitName = 'plus' | 'pro';

// The top edge of the shirt and the jacket: a round shoulder at each side of the body, so the sleeves start inside the
// clothes (owner, 2026-12-09: "แขนตัวทุกอย่างต้องเชื่อมกันไม่ตัด"), and under the cheeks to the collar.
const NECKLINE = 'M26 58.4C27.6 56.4 29.2 54.6 31.2 54.6C33 54.6 34.4 56.2 35.6 57.3C36.8 58.2 38.4 58.1 40.4 57.9Q50 56.4 59.6 57.9C61.6 58.1 63.2 58.2 64.4 57.3C65.6 56.2 67 54.6 68.8 54.6C70.8 54.6 72.4 56.4 74 58.4';

/** shades: Pro's sunglasses, always on (owner, 2026-12-05: "แว่นดำหายไปไหน"); off only while the arrival holds its own pair.
 *  shoulders: the round shoulders the sleeves grow from; false keeps the straight edge, for a chest-up picture with no
 *  arms (the phone's ask box, unchanged). */
export function MascotOutfit({ outfit, uid, shades = true, shoulders = true }: { outfit: MascotOutfitName; uid: string; shades?: boolean; shoulders?: boolean }) {
  if (outfit === 'plus') {
    const shirt = `${uid}-shirt`;
    return (
      <g className="mo-outfit mo-plus">
        {/* White shirt over the lower body and the shoulders, cut to the body's own outline, so the white sleeves join it */}
        <defs><clipPath id={shirt}><circle cx="50" cy="52" r="22" /></clipPath></defs>
        <g clipPath={`url(#${shirt})`}>
          <path d={`${shoulders ? NECKLINE : 'M26 59 Q50 55.5 74 59'}L74 80L26 80Z`} fill="#FFF8F0" />
          <path d={shoulders ? NECKLINE : 'M26 59 Q50 55.5 74 59'} stroke="#EADBCB" strokeWidth="0.7" fill="none" />
          <path d="M50 72 L50 80" stroke="#EADBCB" strokeWidth="0.6" />
          <circle cx="50" cy="74.6" r="0.6" fill="#D9C6B2" /><circle cx="50" cy="77.4" r="0.6" fill="#D9C6B2" />
        </g>
        {/* Collar and tie under the chin */}
        <path d="M43.6 58.2 L50 61.2 L47.4 64.6 Z" fill="#FFFFFF" stroke="#E7DCCD" strokeWidth="0.5" strokeLinejoin="round" />
        <path d="M56.4 58.2 L50 61.2 L52.6 64.6 Z" fill="#FFFFFF" stroke="#E7DCCD" strokeWidth="0.5" strokeLinejoin="round" />
        <path d="M50 60.6 L48.3 62.6 L49.1 70.6 L50 72.2 L50.9 70.6 L51.7 62.6 Z" fill="#E65F2B" />
        <path d="M48.7 64.8 L51.3 63.6 M48.9 67.6 L51.2 66.4 M49.1 70.2 L51 69.2" stroke="#B8441A" strokeWidth="0.7" strokeLinecap="round" />
        {/* Staff badge */}
        <rect x="54.6" y="64.2" width="4.6" height="5.6" rx="0.8" fill="#FFFFFF" stroke="#E65F2B" strokeWidth="0.6" />
        <rect x="54.6" y="64.2" width="4.6" height="1.6" rx="0.6" fill="#E65F2B" />
        {/* Round glasses */}
        <g fill="none" stroke="#4A2A18" strokeWidth="1.25" strokeLinecap="round">
          <circle cx="41" cy="46" r="5.2" fill="#FFFFFF" fillOpacity="0.14" />
          <circle cx="59" cy="46" r="5.2" fill="#FFFFFF" fillOpacity="0.14" />
          <path d="M46.2 45.6 Q50 44 53.8 45.6" />
          <path d="M35.8 45.2 L32.6 44.2 M64.2 45.2 L67.4 44.2" />
        </g>
      </g>
    );
  }
  const clip = `${uid}-suit`;
  return (
    <g className="mo-outfit mo-pro">
      <defs><clipPath id={clip}><circle cx="50" cy="52" r="22" /></clipPath></defs>
      {/* Suit jacket over the lower body and the shoulders, cut to the body's own outline */}
      <g clipPath={`url(#${clip})`}>
        <path d={`${shoulders ? NECKLINE : 'M26 59 Q50 55 74 59'}L74 80L26 80Z`} fill="#3A2A22" />
        <path d="M44.4 57.6 L50 70.4 L55.6 57.6 Z" fill="#FFF7EC" />
        <path d="M44.4 57.6 L50 70.4 L42.2 64.4 Z" fill="#2A1D17" />
        <path d="M55.6 57.6 L50 70.4 L57.8 64.4 Z" fill="#2A1D17" />
        <circle cx="50" cy="72.4" r="0.8" fill="#16100C" />
        <circle cx="50" cy="75.6" r="0.8" fill="#16100C" />
        <path d="M36.6 63.4 L41.2 62.6 L40.4 64.4 Z" fill="#F2C14E" />
      </g>
      <path d="M50 59.4 L48.6 61 L49.3 67.8 L50 69.4 L50.7 67.8 L51.4 61 Z" fill="#F2C14E" />
      <path d="M48.9 63.4 L51.1 62.4 M49.1 66 L50.9 65.1" stroke="#C99520" strokeWidth="0.6" strokeLinecap="round" />
      {/* Sunglasses */}
      {shades && <g className="mo-shades">
      <rect x="35.2" y="42.6" width="11.4" height="7.2" rx="2.4" fill="#1C1817" />
      <rect x="53.4" y="42.6" width="11.4" height="7.2" rx="2.4" fill="#1C1817" />
      <path d="M33.6 43.4 L66.4 43.4" stroke="#1C1817" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M37.4 48.4 L41.6 43.8 M55.6 48.4 L59.8 43.8" stroke="#FFFFFF" strokeOpacity="0.32" strokeWidth="1.1" strokeLinecap="round" />
      </g>}
    </g>
  );
}
