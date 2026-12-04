// How many pages a PDF has, read from its own bytes without opening it (owner, 2026-12-04: "PDF ด้วยนะกันไว้หน่อย คนใช้ฟรี
// อาจจะใช้เยอะ"): every page costs เลขา about as much as a picture, so a PDF counts one bill per page and each plan reads
// at most PLAN_LIMITS[tier].pdfPagesPerFile pages of one file. The larger of two plain readings is taken, so a PDF that
// hides its page objects in compressed streams is still counted by its page tree's /Count: never fewer pages than it has
// when either reading finds them, and 1 when neither does.

export function pdfPageCount(base64: string): number {
  const text = Buffer.from(base64, 'base64').toString('latin1');
  const pageObjects = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
  let treeCount = 0;
  for (const match of text.matchAll(/\/Type\s*\/Pages(?![a-zA-Z])[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages(?![a-zA-Z])/g)) {
    const value = Number(match[1] ?? match[2]);
    if (Number.isFinite(value) && value > treeCount && value < 100_000) treeCount = value;
  }
  return Math.max(1, pageObjects, treeCount);
}
