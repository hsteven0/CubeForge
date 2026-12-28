import { tooAlike } from '../../cube/alike.ts';
import { type Color, COLORS } from '../../cube/colors.ts';
import { stickerColors } from '../../state/appearance.ts';
import { changeSettings, useApp } from '../../state/appStore.ts';
import type { Stickers } from '../../state/look.ts';

const CHOICES: [Stickers, string, string][] = [
  ['standard', 'Standard', 'Like a normal cube'],
  ['contrast', 'More contrast', 'Easier to tell apart, also if you are color blind'],
  ['own', 'Your own', 'Match your real cube'],
];

export function StickerColorsSection() {
  const { stickers, ownColors } = useApp((s) => s.settings);
  const colorOf = (choice: Stickers, color: Color) => (choice === 'own' && ownColors ? ownColors[color] : `var(--cube-${choice === 'contrast' ? 'contrast' : 'standard'}-${color.toLowerCase()})`);
  const alike = ownColors && tooAlike(ownColors);
  return (
    <section>
      <h2>Sticker colors</h2>
      <div className="sticker-choices">
        {CHOICES.map(([id, name, about]) => (
          // Your own ones begin with the colors from before.
          <button key={id} aria-pressed={id === stickers} onClick={() => changeSettings({ stickers: id, ...(id === 'own' && !ownColors && { ownColors: stickerColors() }) })}>
            <span className="six">{COLORS.map((c) => <i key={c} style={{ background: colorOf(id, c) }} />)}</span>
            {name}
            <small>{about}</small>
          </button>
        ))}
      </div>
      {stickers === 'own' && ownColors && (
        <>
          <div className="own-colors">
            {COLORS.map((c) => (
              <label key={c}>
                <input type="color" value={ownColors[c]} onChange={(e) => changeSettings({ ownColors: { ...ownColors, [c]: e.target.value.toLowerCase() } })} />
                {c}
              </label>
            ))}
          </div>
          <p className="too-alike" role="status">{alike && `${alike[0]} and ${alike[1].toLowerCase()} look almost the same.`}</p>
          <button className="button small" onClick={() => changeSettings({ ownColors: stickerColors('standard') })}>Start over</button>
        </>
      )}
    </section>
  );
}
