// The tricks on the E key. grab: which hand goes where on the board. flip/spin: degrees the trick turns by itself.
// Hand spots are in board space: x = toe side (snowboard) or right (ski), z = -front .. +back.
export const TRICKS = {
  board: [
    { id: 'indy', name: 'Indy', pts: 180, hand: 0, at: [0.13, 0.03, 0.04], tuck: 1 },
    { id: 'melon', name: 'Melon', pts: 200, hand: 1, at: [-0.13, 0.03, -0.06], tuck: 1, twist: 0.35 },
    { id: 'method', name: 'Method', pts: 320, hand: 1, at: [-0.13, 0.03, -0.2], tuck: 0.8, arch: 1 },
    { id: 'nose', name: 'Nosegrab', pts: 240, hand: 1, at: [0.03, 0.1, -0.76], tuck: 1, tilt: 0.42 },
    { id: 'tail', name: 'Tailgrab', pts: 240, hand: 0, at: [0.03, 0.1, 0.76], tuck: 1, tilt: -0.42 },
    { id: 'back', name: 'Backflip', pts: 700, flip: 360, tuck: 0.75 },
    { id: 'front', name: 'Frontflip', pts: 750, flip: -360, tuck: 0.8 },
    { id: 'cork', name: 'Cork 720', pts: 1200, flip: 360, spin: 720, hand: 1, at: [-0.13, 0.03, -0.06], tuck: 0.9, need: 1.4 },
  ],
  ski: [
    { id: 'safety', name: 'Safety', pts: 180, hand: 0, at: [0.17, 0.03, 0.12], tuck: 1 },
    { id: 'mute', name: 'Mute', pts: 230, hand: 0, at: [-0.22, 0.04, -0.3], tuck: 1, cross: 0.35 },
    { id: 'japan', name: 'Japan', pts: 280, hand: 1, at: [0.2, 0.04, 0.18], tuck: 1, cross: 0.3 },
    { id: 'tail', name: 'Tailgrab', pts: 260, hand: 0, at: [0.17, 0.1, 0.8], tuck: 1, tilt: -0.5 },
    { id: 'eagle', name: 'Spread Eagle', pts: 200, eagle: 1, tuck: 0 },
    { id: 'daffy', name: 'Daffy', pts: 260, daffy: 1, tuck: 0 },
    { id: 'back', name: 'Backflip', pts: 700, flip: 360, tuck: 0.75 },
    { id: 'cork', name: 'Cork 720', pts: 1200, flip: 360, spin: 720, hand: 0, at: [0.17, 0.03, 0.12], tuck: 0.9, need: 1.4 },
  ],
};
export const spinPoints = d => ({ 180: 150, 360: 400, 540: 750, 720: 1200, 900: 1700, 1080: 2400, 1260: 3200, 1440: 4200 }[d] || (d > 1440 ? 5000 : 0));
