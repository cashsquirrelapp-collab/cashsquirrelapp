// The app's own squirrel (components/mascot/Mascot.tsx) holding its clipboard, written out as markup for the บันทึก tile.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { writeFileSync } from 'node:fs';
const xmas = process.argv[3] === 'xmas';
if (xmas) { Object.assign(globalThis, { window: globalThis, document: {}, localStorage: { getItem: () => 'christmas' } }); }
const { Mascot } = await import('../../../frontend/src/components/mascot/Mascot');
const svg = renderToStaticMarkup(<Mascot mood="happy" action="hold-document" prop="clipboard" animated={false} thoughtDots={false} size={600} />);
writeFileSync(process.argv[2], svg);
console.log(svg.length, svg.includes('hat.svg'));
