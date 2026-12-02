// The app's own headset squirrel (components/mascot/Mascot.tsx), written out as an SVG file for the LINE menu picture.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { writeFileSync } from 'node:fs';
import { Mascot } from '../../../frontend/src/components/mascot/Mascot';
const svg = renderToStaticMarkup(<Mascot gear="headset" mood="happy" action="wave" animated={false} thoughtDots={false} size={600} />);
writeFileSync(process.argv[2], svg);
console.log(svg.length, svg.slice(0, 120));
