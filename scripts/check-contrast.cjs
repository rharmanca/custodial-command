// scripts/check-contrast.cjs — run: node scripts/check-contrast.cjs
// WCAG 2.1 relative luminance contrast checker for token pairs
// Exits with code 1 if any pair fails WCAG AA (4.5:1), code 0 if all pass

function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

function linearize(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function luminance(r, g, b) {
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function ratio(c1, c2) {
  const [bright, dark] = c1 > c2 ? [c1, c2] : [c2, c1];
  return (bright + 0.05) / (dark + 0.05);
}

let passes = 0;
let failures = 0;

function check(label, [h1, s1, l1], [h2, s2, l2], threshold = 4.5) {
  const lum1 = luminance(...hslToRgb(h1, s1, l1));
  const lum2 = luminance(...hslToRgb(h2, s2, l2));
  const r = ratio(lum1, lum2);
  const pass = r >= threshold ? 'AA PASS' : r >= 3.0 ? 'UI/LARGE PASS' : '*** FAIL ***';
  const result = r >= threshold;
  if (result) {
    passes++;
  } else {
    failures++;
  }
  console.log(`${pass.padEnd(14)} ${r.toFixed(2)}:1  ${label}`);
}

// Token pairs to verify — v5.0 Bold Cobalt palette values
check('primary / primary-fg',         [220, 80, 30], [42, 48, 96]);
check('accent / accent-fg',           [24, 90, 34],  [42, 48, 96]);
check('capture-accent / cream',       [24, 90, 34],  [42, 48, 96]);
check('review-accent / cream',        [200, 85, 28], [42, 48, 96]);
check('analyze-accent / cream',       [155, 70, 26], [42, 48, 96]);
check('success / success-fg',         [140, 60, 28], [42, 48, 96]);
check('warning / warning-fg',         [35, 85, 48],  [25, 20, 18]);
check('destructive / destructive-fg', [5, 80, 42],   [42, 48, 96]);
check('background / foreground',      [40, 30, 95],  [25, 20, 18]);
check('card / card-foreground',       [42, 30, 97],  [25, 20, 18]);
check('capture-bg / foreground',      [24, 85, 91],  [25, 20, 18]);
check('review-bg / foreground',       [200, 55, 89], [25, 20, 18]);
check('analyze-bg / foreground',      [155, 50, 89], [25, 20, 18]);

// RatingPills 5-stop ramp — selected (white text on filled bg)
check('rating-1-filled / white',    [0, 72, 51],   [0, 0, 100]);     // red-600 #dc2626 → white
check('rating-2-filled / white',    [17, 88, 40],  [0, 0, 100]);     // orange-700 #c2410c → white
check('rating-3-filled / white',    [26, 90, 37],  [0, 0, 100]);     // amber-700 #b45309 → white
check('rating-4-filled / white',    [86, 78, 27],  [0, 0, 100]);     // lime-700 #4d7c0f → white
check('rating-5-filled / white',    [142, 72, 29], [0, 0, 100]);     // green-700 #15803d → white
// RatingPills 5-stop ramp — unselected (colored text on bg-background ~#f8f5ed)
check('rating-1-text / background', [0, 74, 42],   [40, 30, 95]);    // red-700 #b91c1c → bg
check('rating-2-text / background', [17, 88, 40],  [40, 30, 95]);    // orange-700 #c2410c → bg
check('rating-3-text / background', [26, 90, 37],  [40, 30, 95]);    // amber-700 #b45309 → bg
check('rating-4-text / background', [86, 78, 27],  [40, 30, 95]);    // lime-700 #4d7c0f → bg
check('rating-5-text / background', [142, 72, 29], [40, 30, 95]);    // green-700 #15803d → bg

console.log('');
console.log(`Summary: ${passes} passed, ${failures} failed`);

if (failures > 0) {
  console.error(`WCAG AA check FAILED — ${failures} pair(s) do not meet 4.5:1 contrast ratio`);
  process.exit(1);
} else {
  console.log('All token pairs meet WCAG AA (4.5:1) contrast requirement');
  process.exit(0);
}
