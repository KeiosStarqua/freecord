export const color = [
  '#b5a0fc',
  '#ffa6bd',
  '#6edccc',
  '#ffbb74',
  '#91b5ff',
  '#de9ff6',
  '#f69383',
  '#95cf8c',
];
// Eight hand-drawn miniature profile illustrations
const shapes = [
  '<path fill="#392b61" d="M6 41Q0 18 14 12L11 5 22 9 33 5 32 12Q49 12 43 42Z"/><rect x="9" y="17" width="30" height="20" rx="10" fill="#f1e7ff"/><circle cx="18" cy="27" r="3"/><circle cx="30" cy="27" r="3"/><path d="M21 31q3 3 6 0" stroke="#6b559d" fill="none" stroke-width="2"/>',
  '<ellipse cx="14" cy="15" rx="6" ry="13" fill="#ffeded" transform="rotate(-17 14 15)"/><ellipse cx="32" cy="15" rx="6" ry="14" fill="#ffeded" transform="rotate(17 32 15)"/><ellipse cx="24" cy="32" rx="18" ry="16" fill="#fff6ec"/><circle cx="17" cy="29" r="2.3"/><circle cx="31" cy="29" r="2.3"/><path d="M21 33h6l-3 3Z" fill="#cc667e"/><path d="M9 34h6m18 0h6" stroke="#ffa7af" stroke-width="3"/>',
  '<path d="M11 37Q0 19 13 10L11 4 29 8 38 3 40 17Q50 38 33 43H8Z" fill="#154855"/><path fill="#76f5d9" d="M9 18l12 6-6 3zM37 18l-11 6 6 3Z"/><path fill="#ffe88d" d="M21 28h6l-3 5Z"/>',
  '<path d="M6 30 7 5 19 14Q26 12 30 14L42 4 41 31Q34 46 24 45T6 30" fill="#f16d38"/><path d="M6 25 24 35 42 25Q38 44 24 45T6 25" fill="#fff0d0"/><circle cx="15" cy="23" r="3"/><circle cx="33" cy="23" r="3"/><path d="M19 31h10l-5 6Z"/>',
  '<path d="M23 9v7" stroke="#27324d" stroke-width="3"/><circle cx="23" cy="8" r="4" fill="#fcf7c8"/><rect x="6" y="14" width="36" height="28" rx="12" fill="#eef7ff"/><rect x="10" y="18" width="28" height="18" rx="9" fill="#233867"/><path d="M17 24v6m14-6v6" stroke="#8af7f9" stroke-width="4"/>',
  '<path d="M5 45V23Q4 5 24 6T43 23V45L33 39 24 45 15 39Z" fill="#fff0ff"/><ellipse cx="18" cy="22" rx="3" ry="5"/><ellipse cx="30" cy="22" rx="3" ry="5"/><path d="M20 29q4 7 8 0" fill="#e98794"/>',
  '<circle cx="13" cy="14" r="9" fill="#793d46"/><circle cx="35" cy="14" r="9" fill="#793d46"/><circle cx="24" cy="28" r="18" fill="#9c5851"/><ellipse cx="24" cy="34" rx="10" ry="8" fill="#ffc496"/><circle cx="16" cy="23" r="3"/><circle cx="32" cy="23" r="3"/><circle cx="24" cy="31" r="3"/>',
  '<circle cx="13" cy="17" r="9" fill="#5a9f59"/><circle cx="35" cy="17" r="9" fill="#5a9f59"/><ellipse cx="24" cy="29" rx="20" ry="15" fill="#e4f7ae"/><circle cx="13" cy="17" r="4"/><circle cx="35" cy="17" r="4"/><path d="M15 29q9 8 18 0" stroke="#51905d" stroke-width="3" fill="none"/>',
];
export const face = (i: number): string =>
  `<svg viewBox="0 0 48 48" fill="#292338" aria-hidden="true"><rect width="48" height="48" fill="${color[i]}"/>${shapes[i]}</svg>`;
