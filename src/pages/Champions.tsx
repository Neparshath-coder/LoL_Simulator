import { useMemo, useState } from 'react';
import { AbilityList } from '../components/AbilityList';
import { LevelSlider } from '../components/LevelSlider';
import { formatNumber, STAT_COLOR, statClass } from '../components/statMeta';
import { championImageUrl } from '../data/api';
import { useChampionAbilities } from '../data/abilities';
import { useGameData } from '../data/useGameData';
import { championAbilityContext } from '../engine/abilityView';
import { searchChampions } from '../engine/fuzzySearch';
import { ATTACK_SPEED_CAP, applyChampionStatOverrides, attackSpeed, attackSpeedRatioOf, championStatsAtLevel } from '../engine/champion';
import type { Champion, StatKey } from '../types';

export function Champions({ selectedId }: { selectedId?: string }) {
  const { champions, version } = useGameData();
  const selected = selectedId ? champions.find((c) => c.id === selectedId) : undefined;
  if (selectedId && !selected) {
    return <p>Champion "{selectedId}" not found. <a href="#/champions">Back to list</a></p>;
  }
  if (selected) return <ChampionDetail champion={selected} version={version!} />;
  return <ChampionGrid champions={champions} version={version!} />;
}

function ChampionGrid({ champions, version }: { champions: Champion[]; version: string }) {
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const tags = useMemo(() => [...new Set(champions.flatMap((c) => c.tags))].sort(), [champions]);
  const shown = searchChampions(champions, query).filter((c) => !tag || c.tags.includes(tag));
  return (
    <section>
      <h1>Champions</h1>
      <div className="toolbar">
        <input placeholder="Search champions" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Role filter">
          <option value="">All roles</option>
          {tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <span className="muted">{shown.length} champions</span>
      </div>
      <div className="grid">
        {shown.map((c) => (
          <a key={c.id} className="card" href={`#/champions/${c.id}`}>
            <img src={championImageUrl(version, c.image)} alt="" width={64} height={64} loading="lazy" />
            <span>{c.name}</span>
          </a>
        ))}
      </div>
    </section>
  );
}

function ChampionDetail({ champion: ddChampion, version }: { champion: Champion; version: string }) {
  const [level, setLevel] = useState(1);
  const abilities = useChampionAbilities(ddChampion.id);
  const champion = useMemo(() => applyChampionStatOverrides(ddChampion, abilities.data?.statOverrides), [ddChampion, abilities.data]);
  const stats = championStatsAtLevel(champion, level);
  const { base, perLevel } = champion.stats;
  const baseAs = base.attackSpeed;
  const abilityCtx = useMemo(() => championAbilityContext(champion, level), [champion, level]);

  const rows: { key: StatKey; label: string; value: string; base: string; growth: string }[] = [
    row('Health', 'hp', stats.hp, base.hp, perLevel.hp),
    row('Health regen / 5s', 'hpRegen', stats.hpRegen, base.hpRegen, perLevel.hpRegen, 1),
    row('Mana', 'mana', stats.mana, base.mana, perLevel.mana),
    row('Mana regen / 5s', 'manaRegen', stats.manaRegen, base.manaRegen, perLevel.manaRegen, 1),
    row('Armor', 'armor', stats.armor, base.armor, perLevel.armor, 1),
    row('Magic resist', 'magicResist', stats.magicResist, base.magicResist, perLevel.magicResist, 1),
    row('Attack damage', 'attackDamage', stats.attackDamage, base.attackDamage, perLevel.attackDamage, 1),
    {
      key: 'bonusAttackSpeed',
      label: 'Attack speed',
      value: formatNumber(attackSpeed(baseAs, stats.bonusAttackSpeed, ATTACK_SPEED_CAP, attackSpeedRatioOf(champion)), 3),
      base: formatNumber(baseAs, 3),
      growth: `+${formatNumber(perLevel.attackSpeed * 100, 2)}%`,
    },
    row('Move speed', 'moveSpeed', stats.moveSpeed, base.moveSpeed, 0),
    row('Attack range', 'attackRange', stats.attackRange, base.attackRange, 0),
  ];

  return (
    <section>
      <p><a href="#/champions">&larr; All champions</a></p>
      <div className="champ-head">
        <img src={championImageUrl(version, champion.image)} alt="" width={96} height={96} />
        <div>
          <h1>{champion.name}</h1>
          <p className="muted">{champion.title} &middot; {champion.tags.join(', ')}</p>
        </div>
      </div>
      <LevelSlider level={level} onChange={setLevel} />
      <table className="stat-table">
        <thead><tr><th>Stat</th><th>Level {level}</th><th>Base</th><th>Per level</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}><td className={statClass(STAT_COLOR[r.key])}>{r.label}</td><td className="num strong">{r.value}</td><td className="num">{r.base}</td><td className="num">{r.growth}</td></tr>
          ))}
        </tbody>
      </table>
      {abilities.status === 'loading' && <p className="muted small">Loading level growth from Community Dragon&hellip;</p>}
      {abilities.status === 'error' && <p className="muted small">Attack damage growth unavailable (Data Dragon reports 0) and attack speed uses base attack speed as ratio.</p>}
      {abilities.status === 'ready' && champion.stats.base.attackSpeedRatio === undefined && (
        <p className="muted small">Attack speed ratio unavailable: base attack speed is used as the ratio (approximation).</p>
      )}
      <h2>Abilities</h2>
      <p className="muted small">
        Every value is shown for all ranks. Damage, scalings and DPS use the champion's base stats at level {level} without items; DPS lists one number per rank
        (damage of one cast divided by the cooldown, or the charge recharge time when that is longer).
      </p>
      <AbilityList state={abilities} version={version} ctx={abilityCtx} />
    </section>
  );
}

function row(label: string, key: StatKey, value: number, base: number, growth: number, digits = 0) {
  return {
    key,
    label,
    value: formatNumber(value, digits),
    base: formatNumber(base, digits),
    growth: growth === 0 ? '-' : `+${formatNumber(growth, 2)}`,
  };
}
