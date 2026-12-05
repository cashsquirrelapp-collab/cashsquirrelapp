// The Thai reading of an amount ("หนึ่งพันบาทถ้วน"): documents in the app and the substitute receipt in LINE.
export const thaiBahtText = (num: number): string => {
  try {
    if (!Number.isFinite(num)) return '';
    const numbers = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
    const positions = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
    const [integerPart, decimalPart] = Math.abs(num).toFixed(2).split('.');
    if (Number(integerPart) === 0 && Number(decimalPart) === 0) return 'ศูนย์บาทถ้วน';

    const readGroup = (digits: string): string => {
      let out = '';
      const len = digits.length;
      for (let i = 0; i < len; i++) {
        const digit = Number(digits[i]);
        const pos = len - i - 1;
        if (digit === 0) continue;
        let name = numbers[digit];
        if (pos === 1) name = digit === 1 ? '' : digit === 2 ? 'ยี่' : name;
        else if (pos === 0 && digit === 1 && /[1-9]/.test(digits.slice(0, i))) name = 'เอ็ด';
        out += name + positions[pos];
      }
      return out;
    };

    // Split into 6-digit groups joined by "ล้าน" so values of a million and above read correctly
    let baht = '';
    let rest = integerPart.replace(/^0+/, '');
    const groups: string[] = [];
    while (rest.length > 0) {
      groups.unshift(rest.slice(-6));
      rest = rest.slice(0, -6);
    }
    groups.forEach((group, index) => {
      const text = readGroup(group.padStart(group.length, '0'));
      // a lone "1" in the units place of a non-leading group after ล้าน reads เอ็ด (e.g. 1,000,001)
      const fixed = index > 0 && group.replace(/^0+/, '') === '1' ? 'เอ็ด' : text;
      baht += fixed + (index < groups.length - 1 ? 'ล้าน' : '');
    });
    if (baht) baht += 'บาท';

    if (Number(decimalPart) === 0) return baht + 'ถ้วน';
    return baht + readGroup(decimalPart).replace(/^เอ็ด$/, 'หนึ่ง') + 'สตางค์';
  } catch {
    return '';
  }
};
