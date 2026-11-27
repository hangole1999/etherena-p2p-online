// Layout the original embedded DefineFont2 glyphs without a device-font substitute.
export function embeddedLines(symbol, font, value) {
  if (!symbol.outlines || !font?.advances?.length) return null;
  const scale = symbol.height / 1024;
  const available = symbol.bounds[1] - symbol.bounds[0] - 4 - symbol.left - symbol.right;
  const source = String(value ?? '').replace(/\r\n?/g, '\n');
  const lines = symbol.multiline ? source.split('\n') : [source.replace(/\n/g, '')];
  const output = [];
  let y = symbol.bounds[2] + 2 + font.ascent * scale;
  for (const line of lines) {
    // The game's embedded fields are single-line; preserve advances instead of
    // Canvas fillText's previous horizontal squeeze when text exceeds its box.
    const glyphs = [];
    let width = 0;
    for (const char of line) {
      const index = font.codes.indexOf(char.charCodeAt(0));
      if (index < 0) continue;
      glyphs.push({ index, x: width });
      width += font.advances[index] * scale;
    }
    const left = symbol.bounds[0] + 2 + symbol.left;
    const x = left + (symbol.align === 1 ? available - width : symbol.align === 2 ? (available - width) / 2 : symbol.indent);
    output.push({ x, y, glyphs, width, scale: scale * 20 });
    y += (font.ascent + font.descent) * scale + symbol.leading;
  }
  return output;
}
