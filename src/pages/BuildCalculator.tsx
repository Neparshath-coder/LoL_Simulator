import { Fragment, useMemo, useState } from 'react';
import { ChampionPicker } from '../components/ChampionPicker';
import { ItemPicker } from '../components/ItemPicker';
import { RunePagePicker } from '../components/RunePagePicker';
import { AbilityBuildPanel, DEFAULT_TARGET, type AbilityTargetState } from '../components/AbilityBuildPanel';
import { StacksPanel } from '../components/StacksPanel';
import { ItemEffectsPanel } from '../components/ItemEffectsPanel';
import { RolePicker } from '../components/RolePicker';
import { LevelSlider } from '../components/LevelSlider';
import { formatNumber, formatValue, STAT_COLOR, STAT_ROWS, statClass } from '../components/statMeta';
import { championImageUrl, itemImageUrl, runeIconUrl } from '../data/api';
import { useChampionAbilities } from '../data/abilities';
import { useGameData } from '../data/useGameData';
import type { AbilityContext } from '../engine/abilities';
import { applyAbilityBuffs, abilityBuffContribution } from '../engine/abilityBuffs';
import { defaultRanks, toTargetInputs, type RankedSlot } from '../engine/abilityView';
import { calculateBuild } from '../engine/build';
import { isConsumable, isElixir } from '../engine/itemFilters';
import { differs, emptyItemEffectInputs, itemEffectSliders } from '../engine/itemEffects';
import { canPickItem, maxLevelForRole, pickItem, rearrangeSlotsForRole } from '../engine/roles';
import { adaptiveType, emptyRunePage, findRune } from '../engine/runes';
import { emptyStackInputs, stackableRunes } from '../engine/stacks';
import { STAT_KEYS } from '../engine/stats';
import type { Item, Role } from '../types';

const SLOTS = 6;
/** Bot role: index of the extra boots slot. */
const BOOTS_SLOT = 6;
/** Picker target for the separate elixir slot. */
const ELIXIR_SLOT = 7;
const pct1 = (f: number) => `${(f * 100).toFixed(1)}%`;
/** Shows the situational value after an arrow when it differs from the normal one. */
const withSit = (normal: string, sit: string, a: number, b: number) => (differs(a, b) ? `${normal} → ${sit} sit.` : normal);
const cd = (normal: number, sit: number) => withSit(pct1(normal), pct1(sit), normal, sit);
const num0 = (normal: number, sit: number) => withSit(formatNumber(normal), formatNumber(sit), normal, sit);
const isBoots = (i: Item) => i.tags.includes('Boots');

export function BuildCalculator() {
  const { champions, items, runeTrees, roleQuests, version } = useGameData();
  const [champId, setChampId] = useState<string | null>(null);
  const [champPickerOpen, setChampPickerOpen] = useState(false);
  const [level, setLevel] = useState(11);
  const [slots, setSlots] = useState<(Item | null)[]>(Array(SLOTS + 1).fill(null));
  const [role, setRole] = useState<Role>('none');
  const [inJungle, setInJungle] = useState(false);
  const [runePage, setRunePage] = useState(emptyRunePage);
  const [stackInputs, setStackInputs] = useState(emptyStackInputs);
  const [itemEffectInputs, setItemEffectInputs] = useState(emptyItemEffectInputs);
  const [pickerFor, setPickerFor] = useState<number | null>(null);
  const [elixir, setElixir] = useState<Item | null>(null);
  const [abilityRanks, setAbilityRanks] = useState<Record<RankedSlot, number>>(() => defaultRanks(11));
  const [abilityTarget, setAbilityTarget] = useState<AbilityTargetState>(DEFAULT_TARGET);
  const [checkedBuffs, setCheckedBuffs] = useState<ReadonlySet<string>>(new Set());

  const champion = champId ? champions.find((c) => c.id === champId) : undefined;
  const visibleSlots = role === 'bot' ? slots : slots.slice(0, SLOTS);
  const chosen = [...visibleSlots.filter((s): s is Item => s !== null), ...(elixir ? [elixir] : [])];
  const roleItems = useMemo(() => items.filter((i) => canPickItem(i, role)), [items, role]);
  const usableItems = useMemo(() => roleItems.filter((i) => !isConsumable(i)), [roleItems]);
  const elixirItems = useMemo(() => roleItems.filter(isElixir), [roleItems]);
  const bootItems = useMemo(() => usableItems.filter(isBoots), [usableItems]);
  const mainItemsBot = useMemo(() => usableItems.filter((i) => !isBoots(i)), [usableItems]);
  const maxLevel = maxLevelForRole(role);
  const result = useMemo(
    () => (champion ? calculateBuild(champion, level, chosen, runePage, { inputs: stackInputs, runeTrees }, { role, midBonusPercent: roleQuests.midBonusPercent, inJungle }, itemEffectInputs) : null),
    [champion, level, slots, elixir, role, inJungle, roleQuests, runePage, stackInputs, runeTrees, itemEffectInputs],
  );

  const abilitiesState = useChampionAbilities(champId);
  const abilityCtx = useMemo<AbilityContext | null>(
    () => (result ? { base: result.base, total: result.total, level: result.level, attackSpeed: result.attackSpeed, target: toTargetInputs(abilityTarget), stacks: abilityTarget.stacks } : null),
    [result, abilityTarget],
  );
  const withBuffs = useMemo(() => {
    if (!result || !abilityCtx || !abilitiesState.data || checkedBuffs.size === 0) return null;
    const contribution = abilityBuffContribution(abilitiesState.data.abilities, abilityRanks, abilityCtx, checkedBuffs);
    return STAT_KEYS.some((k) => contribution[k] !== 0) ? applyAbilityBuffs(result, contribution) : null;
  }, [result, abilityCtx, abilitiesState.data, abilityRanks, checkedBuffs]);
  const toggleBuff = (key: string, on: boolean) => setCheckedBuffs((s) => { const n = new Set(s); if (on) n.add(key); else n.delete(key); return n; });
  const pickChampion = (id: string) => {
    if (id !== champId) { setAbilityRanks(defaultRanks(level)); setCheckedBuffs(new Set()); }
    setChampId(id);
  };

  const showRunes = result ? STAT_KEYS.some((k) => result.runes[k] !== 0) : false;
  const showRole = result ? STAT_KEYS.some((k) => result.role[k] !== 0) : false;
  const showStacks = result ? STAT_KEYS.some((k) => result.stacks[k] !== 0) : false;
  const showSituational = result ? STAT_KEYS.some((k) => differs(result.situational[k], 0)) : false;
  const effectSliders = useMemo(() => (champion ? itemEffectSliders(chosen, champion) : []), [champion, slots, elixir, role]);
  const sliders = useMemo(() => stackableRunes(runePage, runeTrees), [runePage, runeTrees]);
  const keystone = findRune(runeTrees, runePage.keystoneId);

  const amps: [string, number][] = result
    ? ([
        ['Damage', result.situationalExtras.damageAmp],
        ['Ability damage', result.situationalExtras.abilityDamageAmp],
        ['Attack damage', result.situationalExtras.attackDamageAmp],
        ['Heal and shield (self / outgoing)', result.situationalExtras.healShieldAmp],
        ['Heals and shields received', result.situationalExtras.incomingHealShieldAmp],
        ['Basic cooldown progression', result.situationalExtras.basicCooldownProgression],
      ] as [string, number][]).filter(([, v]) => v !== 0)
    : [];

  const changeRole = (next: Role) => {
    setRole(next);
    setLevel((l) => Math.min(l, maxLevelForRole(next)));
    setSlots((s) => rearrangeSlotsForRole(s, role, next, SLOTS));
  };

  const setSlot = (i: number, item: Item | null) => setSlots((s) => s.map((x, j) => (j === i ? item : x)));

  /** Picks an item; a role trigger item (with role None) also switches the role, computed from one snapshot. */
  const pick = (i: number, item: Item) => {
    const r = pickItem(slots, i, item, role, SLOTS);
    setSlots(r.slots);
    if (r.role !== role) {
      setRole(r.role);
      setLevel((l) => Math.min(l, maxLevelForRole(r.role)));
    }
  };

  return (
    <section>
      <h1>Build calculator</h1>
      <div className="toolbar">
        <button type="button" className="champ-select" onClick={() => setChampPickerOpen(true)} title={champion ? 'Click to change champion' : 'Pick a champion'}>
          {champion ? (
            <>
              <img src={championImageUrl(version!, champion.image)} alt="" width={40} height={40} />
              <span><strong>{champion.name}</strong><br /><span className="muted small">click to change</span></span>
            </>
          ) : 'Pick a champion'}
        </button>
        <LevelSlider level={level} onChange={setLevel} max={maxLevel} />
      </div>
      {champPickerOpen && (
        <ChampionPicker
          champions={champions}
          version={version!}
          onClose={() => setChampPickerOpen(false)}
          onPick={(c) => { pickChampion(c.id); setChampPickerOpen(false); }}
        />
      )}

      <RolePicker role={role} onRoleChange={changeRole} inJungle={inJungle} onInJungleChange={setInJungle} quests={roleQuests} />

      <div className="slots">
        {(role === 'bot' ? slots : slots.slice(0, SLOTS)).map((item, i) => (
          <div key={i} className="slot">
            <button className="slot-btn" onClick={() => setPickerFor(i)} title={item ? item.name : 'Choose item'}>
              {item ? <img src={itemImageUrl(version!, item.image)} alt={item.name} width={48} height={48} /> : <span>+</span>}
            </button>
            <span className="small">{item ? item.name : i === BOOTS_SLOT ? 'Boots' : 'Empty'}</span>
            {item && <button className="link" onClick={() => setSlot(i, null)}>Clear</button>}
          </div>
        ))}
        <div className="slot">
          <button className="slot-btn" onClick={() => setPickerFor(ELIXIR_SLOT)} title={elixir ? elixir.name : 'Choose elixir'}>
            {elixir ? <img src={itemImageUrl(version!, elixir.image)} alt={elixir.name} width={48} height={48} /> : <span>+</span>}
          </button>
          <span className="small">{elixir ? elixir.name : 'Elixir'}</span>
          {elixir && <button className="link" onClick={() => setElixir(null)}>Clear</button>}
        </div>
      </div>
      {pickerFor !== null && (
        <ItemPicker
          items={pickerFor === ELIXIR_SLOT ? elixirItems : pickerFor === BOOTS_SLOT ? bootItems : role === 'bot' ? mainItemsBot : usableItems}
          version={version!}
          onClose={() => setPickerFor(null)}
          onPick={(item) => { if (pickerFor === ELIXIR_SLOT) setElixir(item); else pick(pickerFor, item); setPickerFor(null); }}
        />
      )}

      <RunePagePicker
        runeTrees={runeTrees}
        page={runePage}
        onChange={setRunePage}
        context={champion && result ? { championName: champion.name, level: result.level, total: result.total, base: result.base, adaptive: adaptiveType(champion, result.items) } : null}
      />

      <StacksPanel inputs={stackInputs} onChange={setStackInputs} sliders={sliders} effects={result?.stackEffects ?? []} />

      <ItemEffectsPanel inputs={itemEffectInputs} onChange={setItemEffectInputs} sliders={effectSliders} lines={result?.itemEffects ?? []} />

      {!champion && <p className="muted">Pick a champion to see the stats.</p>}

      {result && (
        <>
          <div className="panels">
            <table className="stat-table">
              <thead><tr><th>Stat</th><th>Base (lvl {result.level})</th><th>From items</th>{showRole && <th>From role</th>}{showRunes && <th>From runes</th>}{showStacks && <th>From stacks</th>}<th>Total</th>{withBuffs && <th>From abilities</th>}{withBuffs && <th>Total (with abilities)</th>}{showSituational && <th>Situational</th>}{showSituational && <th>Total (situational)</th>}</tr></thead>
              <tbody>
                {STAT_ROWS.filter((r) => result.base[r.key] !== 0 || result.items[r.key] !== 0 || result.runes[r.key] !== 0 || result.stacks[r.key] !== 0 || result.role[r.key] !== 0 || result.total[r.key] !== 0 || differs(result.situational[r.key], 0) || (withBuffs?.buff[r.key] ?? 0) !== 0).map((r) => (
                  <tr key={r.key}>
                    <td className={statClass(STAT_COLOR[r.key])}>{r.label}</td>
                    <td className="num">{formatValue(result.base[r.key], r.format)}</td>
                    <td className="num">{result.items[r.key] === 0 ? '-' : formatValue(result.items[r.key], r.format)}</td>
                    {showRole && <td className="num">{result.role[r.key] === 0 ? '-' : formatValue(result.role[r.key], r.format)}</td>}
                    {showRunes && <td className="num">{result.runes[r.key] === 0 ? '-' : formatValue(result.runes[r.key], r.format)}</td>}
                    {showStacks && <td className="num">{result.stacks[r.key] === 0 ? '-' : formatValue(result.stacks[r.key], r.format)}</td>}
                    <td className="num strong">{formatValue(result.total[r.key], r.format)}</td>
                    {withBuffs && <td className="num">{withBuffs.buff[r.key] === 0 ? '-' : formatValue(withBuffs.buff[r.key], r.format)}</td>}
                    {withBuffs && <td className="num strong">{formatValue(withBuffs.total[r.key], r.format)}</td>}
                    {showSituational && <td className="num">{differs(result.situational[r.key], 0) ? formatValue(result.situational[r.key], r.format) : '-'}</td>}
                    {showSituational && <td className="num strong">{formatValue(result.situationalTotal[r.key], r.format)}</td>}
                  </tr>
                ))}
                <tr>
                  <td className={statClass('as')}>Attack speed (attacks/s, approx.)</td>
                  <td className="num">{formatNumber(result.baseAttackSpeed, 3)}</td>
                  <td className="num">-</td>
                  {showRole && <td className="num">-</td>}
                  {showRunes && <td className="num">-</td>}
                  {showStacks && <td className="num">-</td>}
                  <td className="num strong">
                    {formatNumber(result.attackSpeed, 3)}
                    {result.attackSpeedUncapped > result.attackSpeed && <span className="muted small"> (capped, {formatNumber(result.attackSpeedUncapped, 2)})</span>}
                  </td>
                  {withBuffs && <td className="num">{differs(withBuffs.attackSpeedDelta, 0) ? formatNumber(withBuffs.attackSpeedDelta, 3) : '-'}</td>}
                  {withBuffs && <td className="num strong">{formatNumber(withBuffs.attackSpeed, 3)}</td>}
                  {showSituational && <td className="num">{differs(result.situationalAttackSpeedDelta, 0) ? formatNumber(result.situationalAttackSpeedDelta, 3) : '-'}</td>}
                  {showSituational && <td className="num strong">{formatNumber(result.situationalAttackSpeed, 3)}</td>}
                </tr>
              </tbody>
            </table>

            <aside className="metrics">
              {keystone && (
                <div className="keystone-summary">
                  <img src={runeIconUrl(keystone.icon)} alt="" width={40} height={40} />
                  <span><span className="muted small">Keystone</span><br /><strong>{keystone.name}</strong></span>
                </div>
              )}
              <h2>Derived</h2>
              <dl>
                <dt>Effective HP (physical)</dt><dd>{num0(result.derived.ehpPhysical, result.situationalDerived.ehpPhysical)}</dd>
                <dt>Effective HP (magic)</dt><dd>{num0(result.derived.ehpMagic, result.situationalDerived.ehpMagic)}</dd>
                <dt>Physical damage reduction</dt><dd>{cd(result.derived.damageReductionPhysical, result.situationalDerived.damageReductionPhysical)}</dd>
                <dt>Magic damage reduction</dt><dd>{cd(result.derived.damageReductionMagic, result.situationalDerived.damageReductionMagic)}</dd>
                <dt>Auto-attack DPS</dt><dd>{withSit(formatNumber(result.derived.autoAttackDps, 1), formatNumber(result.situationalDerived.autoAttackDps, 1), result.derived.autoAttackDps, result.situationalDerived.autoAttackDps)}</dd>
                <dt>Total gold</dt><dd>{formatNumber(result.totalGold)}</dd>
              </dl>
              {result.moveSpeedUncapped > result.total.moveSpeed && (
                <p className="muted small">Move speed soft-capped (raw {formatNumber(result.moveSpeedUncapped)}).</p>
              )}
              <h2>Cooldowns</h2>
              <dl>
                <dt>Basic ability cooldown reduction</dt><dd>{cd(result.derived.basicCooldownReduction, result.situationalDerived.basicCooldownReduction)}</dd>
                <dt>Ultimate cooldown reduction</dt><dd>{cd(result.derived.ultimateCooldownReduction, result.situationalDerived.ultimateCooldownReduction)}</dd>
                <dt>Summoner spell cooldown reduction</dt><dd>{cd(result.derived.summonerCooldownReduction, result.situationalDerived.summonerCooldownReduction)}</dd>
              </dl>
              {amps.length > 0 && (
                <>
                  <h2>Damage and heal modifiers</h2>
                  <dl>{amps.map(([label, v]) => (<Fragment key={label}><dt>{label}</dt><dd>+{(v * 100).toFixed(1)}%</dd></Fragment>))}</dl>
                </>
              )}
              {result.shields.length > 0 && (
                <>
                  <h2>Shields</h2>
                  <ul className="shield-list">
                    {result.shields.map((sh) => (
                      <li key={sh.id}>
                        <strong>{sh.itemName}</strong> ({sh.type === 'all' ? 'all damage' : sh.type}): {formatNumber(sh.raw)}
                        {sh.scaled ? <> &rarr; <strong>{formatNumber(sh.final)}</strong></> : ' (not scaled)'}
                      </li>
                    ))}
                  </ul>
                  <dl>
                    <dt>Effective HP with shields (physical)</dt><dd>{formatNumber(result.situationalDerived.ehpPhysicalWithShields)}</dd>
                    <dt>Effective HP with shields (magic)</dt><dd>{formatNumber(result.situationalDerived.ehpMagicWithShields)}</dd>
                  </dl>
                  <p className="muted small">Assumes every enabled shield is up at once, with the situational stats.</p>
                </>
              )}
              <p className="muted small">Theoretical values; only the passives and actives listed in Item passives are modelled (damage-only passives and heals are not).</p>
              <p className="muted small">Only stat shards, Revitalize and stacking runes (see Stacks) change the numbers; other runes are shown but not modelled.</p>
            </aside>
          </div>
          {abilityCtx && (
            <AbilityBuildPanel
              state={abilitiesState} version={version!} level={result.level} ctx={abilityCtx}
              ranks={abilityRanks} onRanksChange={setAbilityRanks}
              target={abilityTarget} onTargetChange={setAbilityTarget}
              checkedBuffs={checkedBuffs} onToggleBuff={toggleBuff}
            />
          )}
        </>
      )}
    </section>
  );
}
