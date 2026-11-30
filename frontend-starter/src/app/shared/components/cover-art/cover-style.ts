/** [background, shape, text]: warm greys, golds and a few muted accents. */
const PALETTES = [
  ['#2b2a27', '#c9a24b', '#f1ece1'],
  ['#c9a24b', '#1f1e1c', '#1f1e1c'],
  ['#e1dbcf', '#7d6226', '#1f1e1c'],
  ['#233a45', '#d9b45a', '#f1ece1'],
  ['#5a2f27', '#e2c476', '#f1ece1'],
  ['#31453a', '#d8cfb8', '#f1ece1'],
  ['#3d3350', '#d9a85a', '#f1ece1'],
  ['#8a4b2a', '#f1ece1', '#fdf8ee'],
];

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619) >>> 0;
  return value;
}

/** CSS of the generated sleeve of a track: always the same for a given id. */
export function coverStyle(id: string): { background: string; color: string } {
  const h = hash(id);
  const [back, shape, color] = PALETTES[h % PALETTES.length];
  const x = 20 + ((h >>> 4) % 65);
  const y = 20 + ((h >>> 11) % 55);
  const size = 18 + ((h >>> 17) % 22);
  const angle = (h >>> 22) % 180;
  const patterns = [
    `radial-gradient(circle at ${x}% ${y}%, ${shape} 0 ${size}%, transparent ${size + 0.5}%)`,
    `repeating-radial-gradient(circle at ${x}% ${y}%, ${shape}aa 0 3%, transparent 3% ${6 + (size % 7)}%)`,
    `repeating-linear-gradient(${angle}deg, ${shape}99 0 ${4 + (size % 9)}%, transparent 0 ${12 + (size % 11)}%)`,
    `conic-gradient(from ${angle}deg at ${x}% ${y}%, ${shape} 0 ${size}%, transparent 0 50%, ${shape}88 0 ${50 + size}%, transparent 0)`,
  ];
  return { background: `${patterns[(h >>> 8) % patterns.length]}, ${back}`, color };
}
