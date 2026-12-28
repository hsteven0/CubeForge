import { useApp } from '../state/appStore.ts';

/** Where digits have equal widths by themselves, the text stays plain text. */
const isPlain = (font: unknown) => font === null;

/** Writes a time that changes many times a second. With another font than Archivo, each digit gets a place as wide as the widest one. */
export function writeDigits(place: HTMLElement, text: string, font: unknown): void {
  if (isPlain(font)) {
    place.textContent = text;
    return;
  }
  // Only what changed is written, so the page has little to do.
  while (place.childNodes.length > text.length) place.lastChild!.remove();
  for (let i = 0; i < text.length; i++) {
    const sign = text[i];
    const isDigit = sign >= '0' && sign <= '9';
    let part = place.childNodes[i] as HTMLElement | undefined;
    if (!(part instanceof HTMLElement) || (part.className === 'digit') !== isDigit) {
      const made = document.createElement(isDigit ? 'i' : 'span');
      if (isDigit) made.className = 'digit';
      if (part) part.replaceWith(made);
      else place.append(made);
      part = made;
    }
    if (part.textContent !== sign) part.textContent = sign;
  }
}

export function Digits({ text }: { text: string }) {
  const font = useApp((s) => s.settings.font);
  if (isPlain(font)) return text;
  return [...text].map((sign, i) => (sign >= '0' && sign <= '9' ? <i key={i} className="digit">{sign}</i> : sign));
}
