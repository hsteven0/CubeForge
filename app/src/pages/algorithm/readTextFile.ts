/** Far more than any list of algorithms. It keeps a movie dropped by mistake out of the text box. */
const BIGGEST = 1_000_000;

export async function readTextFile(file: File): Promise<{ text: string } | { problem: string }> {
  if (file.size > BIGGEST) return { problem: `${file.name} is too big for a list of algorithms.` };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Notepad can also save text in this other format, which starts with these two bytes.
    const isUtf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
    const text = new TextDecoder(isUtf16 ? 'utf-16le' : 'utf-8').decode(bytes);
    return text.includes('\0') ? { problem: `${file.name} is not a text file.` } : { text };
  } catch {
    return { problem: `CubeForge couldn't read ${file.name}.` };
  }
}
