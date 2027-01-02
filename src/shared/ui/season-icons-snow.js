import { TONES, RIM, pic, eyes, snowIcon } from './season-draw.js';

export const snowIcons = [
  snowIcon(0, (dark) => (dark ? TONES.dark : TONES.light), (c, x, y) => pic(c, x, y, (f, o, l) => {
    l('#6b4226', 'M-8 -13 L-18 -20 M-15 -18 L-19 -16 M8 -13 L18 -20 M15 -18 L19 -16', 1.7); o('#ffffff', 0, -8, 10, 9); o('#ffffff', 0, -23, 7.3); f('#e2403f', 'M-7 -18.5 Q0 -14.5 7 -18.5 L7 -15.5 Q0 -11.5 -7 -15.5Z M2 -14 L7 -14 L7.5 -6 L3 -6Z'); eyes(o, 0, -25, 1.1, 2.6); f('#ff8a24', 'M0 -23.5 L9 -21.5 L0 -20.8Z', null);
    f('#2f7fd0', 'M-7.5 -26 Q-7 -36 0 -36 Q7 -36 7.5 -26Z'); f('#ffffff', 'M-8.5 -28 H8.5 V-24.8 H-8.5Z'); o('#ffffff', 0, -37, 2.8); for (const v of [-10, -5]) o('#23202e', 0, v, 1.1, 1.1, 0, null); }), { dim: true }),
  snowIcon(1, (dark) => (dark ? TONES.dark : TONES.light), (c, x, y) => pic(c, x, y, (f, o, l) => {
    l('#8f5a2b', 'M-14 -2 V-13 M-1 -2 V-13 M12 -2 V-13', 2.4); l('#d8dde6', 'M-21 -1.5 H15 Q24 -2 23 -12', 2.6); f('#c98545', 'M-20 -17 H18 V-12.5 H-20Z'); f('#e2403f', 'M-13 -21 Q-1 -24 11 -21 L12 -11 Q-1 -9 -14 -11Z'); l('#ffffff', 'M-13.5 -16 Q-1 -18.5 11.5 -16', 1.8); l('#f0d9a8', 'M22 -12 Q30 -18 26 -26', 1.3); }), { dim: true }),
  snowIcon(2, (dark) => (dark ? TONES.dark : TONES.light), (c, x, y) => pic(c, x, y, (f, o) => {
    o('#ff9a2e', -5, -1, 5, 2.2); o('#ff9a2e', 5, -1, 5, 2.2); o('#2b3350', -11, -14, 3.4, 9, .45, RIM); o('#2b3350', 11, -14, 3.4, 9, -.45, RIM); o('#2b3350', 0, -16, 11.5, 16, 0, RIM); o('#ffffff', 0, -12, 8, 11.5, 0, null); o('#ffffff', -3.4, -25, 4, 4.4, 0, null); o('#ffffff', 3.4, -25, 4, 4.4, 0, null); eyes(o, 0, -25, 1.3, 2.8);
    f('#ff9a2e', 'M-3 -22.5 H3 L0 -18.5Z', null); f('#e2403f', 'M-9.5 -19 Q0 -14 9.5 -19 L9.5 -15.5 Q0 -10.5 -9.5 -15.5Z M-7 -14.5 L-2 -13 L-4 -5 L-8.5 -6.5Z'); }), { dim: true }),
  snowIcon(3, (dark) => (dark ? TONES.dark : TONES.light), (c, x, y) => pic(c, x, y, (f, o, l) => {
    for (const [dx, dy, col] of [[-8, -3, '#bfe0f5'], [6, 0, '#ffffff']]) { c.save(); c.translate(dx, dy); l('#9fb0c2', 'M-11 -1.5 H11 Q15 -2 14.5 -6 M-7 -2 V-7 M7 -2 V-7', 2); f(col, 'M-9 -7 V-28 H3 V-19 Q12 -17 13 -11 Q13 -7 11 -7Z'); f('#2f7fd0', 'M-10 -31 H4 V-26.5 H-10Z'); l('#e2403f', 'M-1 -24 L4 -22.5 M-1 -20.5 L5 -18.5 M1 -17 L7 -15.5', 1.4); c.restore(); } }), { dim: true }),
  snowIcon(4, (dark) => (dark ? TONES.dark : TONES.light), (c, x, y) => pic(c, x, y, (f, o, l) => {
    f('#f4fbff', 'M-21 0 A21 23 0 0 1 21 0Z', 'rgba(60,100,150,.7)', 1.1); l('rgba(90,140,190,.75)', 'M-19.5 -8 H19.5 M-14.5 -16 H14.5 M-11 -8 V-16 M0 -8 V-16 M11 -8 V-16 M-6 -16 V-22 M6 -16 V-22 M-16 0 V-8 M16 0 V-8', 1); f('#dcefff', 'M-10 0 V-6 A10 9 0 0 1 10 -6 V0Z', 'rgba(60,100,150,.7)'); f('#24456e', 'M-6.5 0 V-5.5 A6.5 6 0 0 1 6.5 -5.5 V0Z', null); }), { dim: true }),
  snowIcon(5, (dark) => (dark ? TONES.dark : TONES.light), (c, x, y) => pic(c, x, y, (f, o, l) => {
    l('#8a5a2b', 'M-3 -5 V0 M4 -5 V0 M-6 0 H-1 M1 0 H7', 1.5); f('#7d5a40', 'M-9 -12 L-22 -8 L-19 -14Z'); o('#96704f', 0, -13, 12, 10); o('#f0672f', 4, -13, 8.4, 8.4, 0, null); o('#fff3e4', 2, -7, 6, 3.4, 0, null); o('#7d5a40', -5, -12, 6, 4, .35); o('#96704f', 5, -23, 7.4); o('#f0672f', 8, -21, 4.8, 5, 0, null); o('#23202e', 7, -24.5, 1.3, 1.3, 0, null); f('#ffc72e', 'M12 -24 L18 -22 L12 -20.5Z');
    f('#2f7fd0', 'M-2 -19 Q5 -13 12 -17 L12 -13.5 Q5 -10 -3 -15.5Z M-2 -15 L2 -13.5 L-1 -6 L-5 -8Z'); f('#e2403f', 'M-2 -26 Q0 -34 7 -33 Q13 -32 12.5 -27Z'); o('#ffffff', 6, -34.5, 2.5); }), { dim: true }),
];
