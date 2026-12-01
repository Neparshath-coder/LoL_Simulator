import { MAX_LEVEL, MIN_LEVEL } from '../engine/champion';

export function LevelSlider({ level, onChange, max = MAX_LEVEL }: { level: number; onChange: (l: number) => void; max?: number }) {
  return (
    <label className="level-slider">
      Level <strong>{level}</strong>
      <input
        type="range"
        min={MIN_LEVEL}
        max={max}
        value={level}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
