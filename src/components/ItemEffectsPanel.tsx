import { useEffect, useRef, useState } from 'react';
import { clampSlider, sliderValue, type ItemEffectInputs, type ItemEffectLine, type ItemEffectSlider } from '../engine/itemEffects';

interface Props {
  inputs: ItemEffectInputs;
  onChange: (inputs: ItemEffectInputs) => void;
  sliders: ItemEffectSlider[];
  lines: ItemEffectLine[];
}

function Tags({ line }: { line: ItemEffectLine }) {
  return (
    <>
      {line.approx && ' (approx.)'}
      {line.source === 'wiki' && ' (wiki value)'}
    </>
  );
}

/** Number input that may be empty while typing. */
function NumberField({ slider, value, onChange }: { slider: ItemEffectSlider; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => { setText((t) => (Number(t) === value && t !== '' ? t : String(value))); }, [value]);
  return (
    <input
      type="number" min={slider.min} max={slider.max} step={1} value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(clampSlider(slider, Number(e.target.value)));
      }}
      onBlur={() => setText(String(value))}
    />
  );
}

export function ItemEffectsPanel({ inputs, onChange, sliders, lines }: Props) {
  const relevant = lines.length > 0;
  const [open, setOpen] = useState(relevant);
  const wasRelevant = useRef(relevant);
  useEffect(() => {
    if (relevant && !wasRelevant.current) setOpen(true);
    wasRelevant.current = relevant;
  }, [relevant]);
  const permanent = lines.filter((l) => l.kind === 'permanent');
  const situational = lines.filter((l) => l.kind === 'situational');
  const setSlider = (id: string, v: number) => onChange({ ...inputs, sliders: { ...inputs.sliders, [id]: v } });

  return (
    <details className="stacks-panel" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Item passives</summary>
      {sliders.map((s) => {
        const value = sliderValue(inputs, s);
        return (
          <label key={s.id} className="stack-slider">
            <span>{s.label} <strong>{value} / {s.max}</strong></span>
            {s.id === 'heartsteel'
              ? <NumberField slider={s} value={value} onChange={(n) => setSlider(s.id, n)} />
              : <input type="range" min={s.min} max={s.max} step={1} value={value} onChange={(e) => setSlider(s.id, Number(e.target.value))} />}
          </label>
        );
      })}
      {permanent.length > 0 && (
        <>
          <h3 className="effects-heading">Permanent</h3>
          <ul className="stack-effects">
            {permanent.map((l) => (
              <li key={l.id}><strong>{l.itemName}: {l.name}</strong> {l.summary}<Tags line={l} /></li>
            ))}
          </ul>
        </>
      )}
      {situational.length > 0 && (
        <>
          <h3 className="effects-heading">Situational (shown in the Situational columns)</h3>
          <ul className="stack-effects effect-checks">
            {situational.map((l) => (
              <li key={l.id} className={l.enabled ? '' : 'muted'}>
                <label className="check">
                  <input
                    type="checkbox" checked={l.enabled}
                    onChange={(e) => onChange({ ...inputs, enabled: { ...inputs.enabled, [l.id]: e.target.checked } })}
                  />{' '}
                  <strong>{l.itemName}: {l.name}</strong> {l.summary}<Tags line={l} />
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      {lines.length === 0 && (
        <p className="muted small">
          Items with passives or actives (Sterak&apos;s Gage, Rabadon&apos;s Deathcap, Maw of Malmortius, Actualizer, ...) are listed here once they are in the build.
          Permanent effects are part of the From items column; situational effects get their own columns and shields their own list.
        </p>
      )}
    </details>
  );
}
