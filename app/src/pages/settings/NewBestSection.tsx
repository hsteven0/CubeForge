import { type CelebrationId, CELEBRATIONS } from '../../celebrations/names.ts';
import { stopCelebration, wantsLessMotion } from '../../celebrations/player.ts';
import { Toggle } from '../../components/controls.tsx';
import { changeSettings, useApp } from '../../state/appStore.ts';
import { celebrate } from '../../state/celebrate.ts';

const GROUPS = [['From the timer', CELEBRATIONS.timer], ['Across the whole window', CELEBRATIONS.window]] as const;

export function NewBestSection() {
  const { celebrate: isOn, celebration } = useApp((s) => s.settings);
  return (
    <section>
      <h2>New best time</h2>
      <Toggle label="Celebrate it" note="A short celebration when you beat the best single of a session. It starts with the 6th solve of each session." on={isOn} onChange={(on) => { changeSettings({ celebrate: on }); if (!on) stopCelebration(); }} />
      {isOn && GROUPS.map(([group, styles]) => (
        <div key={group} className="celebrations" role="group" aria-label={group}>
          <b className="label">{group}</b>
          <div>
            {Object.entries(styles).map(([id, name]) => (
              <button key={id} aria-pressed={id === celebration} onClick={(e) => { changeSettings({ celebration: id as CelebrationId }); celebrate(id as CelebrationId, e.currentTarget); }}>{name}</button>
            ))}
          </div>
        </div>
      ))}
      {isOn && wantsLessMotion() && <p className="after">This computer is set to show fewer animations, so only the text shows.</p>}
    </section>
  );
}
