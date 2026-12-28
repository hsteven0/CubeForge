/** Reads a CSV file by the rules of RFC 4180, for checking what the app writes. */
export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const all = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < all.length; i++) {
    const c = all[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (all[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\r' && all[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; } else cell += c;
  }
  return rows;
}
