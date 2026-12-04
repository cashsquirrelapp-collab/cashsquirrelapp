// The app's own headset squirrel (components/mascot/Mascot.tsx), written out as markup for the LINE menu picture.
// With `xmas` it wears the app's own Christmas hat, as the app draws it during the season (features/season).
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { writeFileSync } from 'node:fs';
const xmas = process.argv[3] === 'xmas';
if (xmas) { Object.assign(globalThis, { window: globalThis, document: {}, localStorage: { getItem: () => 'christmas' } }); }
const { Mascot } = await import('../../../frontend/src/components/mascot/Mascot');
const svg = renderToStaticMarkup(<Mascot gear="headset" mood="happy" action="wave" animated={false} thoughtDots={false} size={600} />);
writeFileSync(process.argv[2], svg);
console.log(svg.length, svg.includes('hat.svg'));
