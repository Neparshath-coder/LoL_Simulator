import { MAX_LEVEL, MIN_LEVEL } from '../engine/champion';

export function LevelSlider({ level, onChange }: { level: number; onChange: (l: number) => void }) {
  return (
    <label className="level-slider">
      Level <strong>{level}</strong>
      <input
        type="range"
        min={MIN_LEVEL}
        max={MAX_LEVEL}
        value={level}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
