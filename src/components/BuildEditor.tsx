import { Fragment, useMemo, useState } from 'react';
import { ChampionPicker } from './ChampionPicker';
import { ItemPicker } from './ItemPicker';
import { RunePagePicker } from './RunePagePicker';
import { AbilityBuildPanel } from './AbilityBuildPanel';
import { StacksPanel } from './StacksPanel';
import { ItemEffectsPanel } from './ItemEffectsPanel';
import { RolePicker } from './RolePicker';
import { LevelSlider } from './LevelSlider';
import { formatNumber, formatValue, STAT_COLOR, STAT_ROWS, statClass } from './statMeta';
import { championImageUrl, itemImageUrl, runeIconUrl } from '../data/api';
import type { SetupComputed } from '../data/useSetupComputed';
import { useGameData } from '../data/useGameData';
import type { AbilityContext } from '../engine/abilities';
import { toTargetInputs } from '../engine/abilityView';
import {
  BOOTS_SLOT, ELIXIR_SLOT, MAIN_SLOTS, changeRole, clearSetupSlot, setRoleQuestCompleted, pickSetupChampion, pickSetupItem, setupItems, toggleSetupBuff,
  type AbilityTargetState, type BuildSetup,
} from '../engine/buildSetup';
import { isConsumable, isElixir } from '../engine/itemFilters';
import { onHitMetrics } from '../engine/build';
import { ITEM, differs, isMelee, itemEffectSliders } from '../engine/itemEffects';
import { pickBlockReason } from '../engine/itemRules';
import { canPickItem, hasBotBootsSlot, maxLevelForRole, questBlockReason } from '../engine/roles';
import { adaptiveType, findRune } from '../engine/runes';
import { buildInputsNeeded, conditionInputsNeeded, stackableRunes } from '../engine/stacks';
import { STAT_KEYS } from '../engine/stats';
import type { Item } from '../types';

const SLOTS = MAIN_SLOTS;
/** Kraken Slayer: its on-hit is a proc every third attack. */
const KRAKEN_ID = ITEM.kraken;
const pct1 = (f: number) => `${(f * 100).toFixed(1)}%`;
/** Shows the situational value after an arrow when it differs from the normal one. */
const withSit = (normal: string, sit: string, a: number, b: number) => (differs(a, b) ? `${normal} → ${sit} sit.` : normal);
const cd = (normal: number, sit: number) => withSit(pct1(normal), pct1(sit), normal, sit);
const num0 = (normal: number, sit: number) => withSit(formatNumber(normal), formatNumber(sit), normal, sit);
const isBoots = (i: Item) => i.tags.includes('Boots');

interface Props {
  setup: BuildSetup;
  /** Functional update of this setup (avoids stale state). */
  onChange: (update: (s: BuildSetup) => BuildSetup) => void;
  computed: SetupComputed;
  /** Effective ability target (armor / MR / max HP from the selected setup when one is chosen). */
  target: AbilityTargetState;
  /** Setups of the other side that can be picked as ability target. */
  targetOptions: ReadonlyArray<{ id: string; label: string }>;
  onTargetSourceChange: (id: string) => void;
  /** Whether the "Stats and abilities" section is expanded (state lives in the parent because the editor remounts per setup). */
  statsOpen: boolean;
  onStatsOpenChange: (open: boolean) => void;
}

/** Editor of one build setup (yours or an enemy's): champion, level, role, items, runes, stacks, item effects, stats, derived metrics, abilities. */
export function BuildEditor({ setup, onChange, computed, target, targetOptions, onTargetSourceChange, statsOpen, onStatsOpenChange }: Props) {
  const { champions, items, runeTrees, roleQuests, version, shardData } = useGameData();
  const [champPickerOpen, setChampPickerOpen] = useState(false);
  const [pickerFor, setPickerFor] = useState<number | null>(null);
  const { champion, result, abilitiesState, withBuffs } = computed;
  const { level, slots, elixir, role, roleQuestCompleted, inJungle, runePage, stackInputs, itemEffectInputs } = setup;

  const chosen = useMemo(() => setupItems(setup), [slots, elixir, role, roleQuestCompleted]);
  const roleItems = useMemo(() => items.filter((i) => canPickItem(i, role)), [items, role]);
  const usableItems = useMemo(() => roleItems.filter((i) => !isConsumable(i)), [roleItems]);
  const elixirItems = useMemo(() => roleItems.filter(isElixir), [roleItems]);
  const bootItems = useMemo(() => usableItems.filter(isBoots), [usableItems]);
  const mainItemsBot = useMemo(() => usableItems.filter((i) => !isBoots(i)), [usableItems]);
  const maxLevel = maxLevelForRole(role, roleQuestCompleted);
  const botSlot = hasBotBootsSlot(role, roleQuestCompleted);

  const abilityCtx = useMemo<AbilityContext | null>(
    () => (result ? { base: result.base, total: result.total, level: result.level, attackSpeed: result.attackSpeed, target: toTargetInputs(target), stacks: target.stacks } : null),
    [result, target],
  );

  // On-hit damage against the effective target (the selected enemy or the custom target), with the normal stats.
  const onHit = useMemo(
    () => (result && champion ? onHitMetrics(chosen, result.total, result.base, result.level, result.attackSpeed, isMelee(champion), itemEffectInputs, toTargetInputs(target)) : null),
    [result, champion, chosen, itemEffectInputs, target],
  );

  const showRunes = result ? STAT_KEYS.some((k) => result.runes[k] !== 0) : false;
  const showRole = result ? STAT_KEYS.some((k) => result.role[k] !== 0) : false;
  const showStacks = result ? STAT_KEYS.some((k) => result.stacks[k] !== 0) : false;
  const showSituational = result ? STAT_KEYS.some((k) => differs(result.situational[k], 0)) : false;
  const effectSliders = useMemo(() => (champion ? itemEffectSliders(chosen, champion) : []), [champion, chosen]);
  const sliders = useMemo(() => stackableRunes(runePage, runeTrees), [runePage, runeTrees]);
  const needs = useMemo(() => buildInputsNeeded(champion, chosen), [champion, chosen]);
  const conditions = useMemo(() => conditionInputsNeeded(runePage, runeTrees), [runePage, runeTrees]);
  const keystone = findRune(runeTrees, runePage.keystoneId);

  const amps: [string, number][] = result
    ? ([
        ['Damage', result.situationalExtras.damageAmp],
        ['Ability damage', result.situationalExtras.abilityDamageAmp],
        ['Attack damage', result.situationalExtras.attackDamageAmp],
        ['Heal and shield (self / outgoing)', result.situationalExtras.healShieldAmp],
        ['Heals and shields received', result.situationalExtras.incomingHealShieldAmp],
        ['Basic cooldown progression', result.situationalExtras.basicCooldownProgression],
        ['Damage from attacks taken (reduction)', -result.situationalExtras.attackDamageReduction],
        ['Critical strike damage taken (reduction)', -result.situationalExtras.critDamageReduction],
        ['Enemy armor (reduction before penetration)', -result.situationalExtras.targetArmorReduction],
        ['Enemy magic damage taken', result.situationalExtras.targetMagicDamageTaken],
        ['Enemy attack speed (slow)', -result.situationalExtras.targetAttackSpeedSlow],
      ] as [string, number][]).filter(([, v]) => v !== 0)
    : [];

  return (
    <div className="build-editor">
        <div className="toolbar">
          <button type="button" className="champ-select" onClick={() => setChampPickerOpen(true)} title={champion ? 'Click to change champion' : 'Pick a champion'}>
            {champion ? (
              <>
                <img src={championImageUrl(version!, champion.image)} alt="" width={40} height={40} />
                <span><strong>{champion.name}</strong><br /><span className="muted small">click to change</span></span>
              </>
            ) : 'Pick a champion'}
          </button>
          <LevelSlider level={level} onChange={(l) => onChange((s) => ({ ...s, level: l }))} max={maxLevel} />
          {result && result.levelBonus > 0 && <span className="muted small">(+{result.levelBonus} Rod of Ages: level {result.level})</span>}
        </div>
        {champPickerOpen && (
          <ChampionPicker
            champions={champions}
            version={version!}
            onClose={() => setChampPickerOpen(false)}
            onPick={(c) => { onChange((s) => pickSetupChampion(s, c.id)); setChampPickerOpen(false); }}
          />
        )}

        <RolePicker role={role} onRoleChange={(r) => onChange((s) => changeRole(s, r))} inJungle={inJungle} onInJungleChange={(v) => onChange((s) => ({ ...s, inJungle: v }))} questCompleted={roleQuestCompleted} onQuestCompletedChange={(v) => onChange((s) => setRoleQuestCompleted(s, v))} quests={roleQuests} />

        <div className="slots">
          {(botSlot ? slots : slots.slice(0, SLOTS)).map((item, i) => (
            <div key={i} className="slot">
              <button className="slot-btn" onClick={() => setPickerFor(i)} title={item ? item.name : 'Choose item'}>
                {item ? <img src={itemImageUrl(version!, item.image)} alt={item.name} width={48} height={48} /> : <span>+</span>}
              </button>
              <span className="small">{item ? item.name : i === BOOTS_SLOT ? 'Boots' : 'Empty'}</span>
              {item && <button className="link" onClick={() => onChange((s) => clearSetupSlot(s, i))}>Clear</button>}
            </div>
          ))}
          <div className="slot">
            <button className="slot-btn" onClick={() => setPickerFor(ELIXIR_SLOT)} title={elixir ? elixir.name : 'Choose elixir'}>
              {elixir ? <img src={itemImageUrl(version!, elixir.image)} alt={elixir.name} width={48} height={48} /> : <span>+</span>}
            </button>
            <span className="small">{elixir ? elixir.name : 'Elixir'}</span>
            {elixir && <button className="link" onClick={() => onChange((s) => clearSetupSlot(s, ELIXIR_SLOT))}>Clear</button>}
          </div>
        </div>
        {pickerFor !== null && (
          <ItemPicker
            items={pickerFor === ELIXIR_SLOT ? elixirItems : pickerFor === BOOTS_SLOT ? bootItems : botSlot ? mainItemsBot : usableItems}
            version={version!}
            blockReason={pickerFor === ELIXIR_SLOT ? undefined : (item) => pickBlockReason(item, slots, pickerFor) ?? questBlockReason(item, role, roleQuestCompleted)}
            onClose={() => setPickerFor(null)}
            onPick={(item) => { const slot = pickerFor; onChange((s) => pickSetupItem(s, slot, item)); setPickerFor(null); }}
          />
        )}

        <RunePagePicker
          runeTrees={runeTrees}
          page={runePage}
          onChange={(p) => onChange((s) => ({ ...s, runePage: p }))}
          context={champion && result ? { championName: champion.name, level: result.level, total: result.total, base: result.base, adaptive: adaptiveType(champion, result.items), shardData } : null}
        />

        <StacksPanel inputs={stackInputs} onChange={(v) => onChange((s) => ({ ...s, stackInputs: v }))} sliders={sliders} effects={result?.stackEffects ?? []} conditions={conditions} needs={needs} />
        {result && result.runeNotes.length > 0 && (
          <ul className="muted small rune-notes">
            {result.runeNotes.map((n) => <li key={n.name}><strong>{n.name}</strong>: {n.summary}</li>)}
          </ul>
        )}

        <ItemEffectsPanel inputs={itemEffectInputs} onChange={(v) => onChange((s) => ({ ...s, itemEffectInputs: v }))} sliders={effectSliders} lines={result?.itemEffects ?? []} />

        {!champion && <p className="muted">Pick a champion to see the stats.</p>}

        {result && (
          <details className="stats-section" open={statsOpen} onToggle={(e) => { if (e.currentTarget.open !== statsOpen) onStatsOpenChange(e.currentTarget.open); }}>
            <summary>Stats and abilities</summary>
            <div className="panels">
              {abilitiesState.status === 'loading' && <p className="muted small">Loading level growth from Community Dragon&hellip;</p>}
              {abilitiesState.status === 'error' && <p className="muted small">Attack damage growth unavailable (Data Dragon reports 0).</p>}
              <table className="stat-table">
                <thead><tr><th>Stat</th><th>Base (lvl {result.level}{result.levelBonus > 0 ? `, +${result.levelBonus} Rod of Ages` : ''})</th><th>From items</th>{showRole && <th>From role</th>}{showRunes && <th>From runes</th>}{showStacks && <th>From stacks</th>}<th>Total</th>{withBuffs && <th>From abilities</th>}{withBuffs && <th>Total (with abilities)</th>}{showSituational && <th>Situational</th>}{showSituational && <th>Total (situational)</th>}</tr></thead>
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
                    <td className={statClass('as')}>Attack speed (attacks/s)</td>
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
                  {onHit && onHit.lines.length > 0 && onHit.vsTarget && (
                  <>
                    <dt>Auto-attack DPS with on-hit (before resists)</dt><dd>{formatNumber(onHit.autoAttackDpsWithOnHit, 1)}</dd>
                    <dt>Auto-attack DPS with on-hit (vs target)</dt><dd>{formatNumber(onHit.vsTarget.dps, 1)}</dd>
                  </>
                )}
                <dt>Total gold</dt><dd>{formatNumber(result.totalGold)}</dd>
                </dl>
                {result.moveSpeedUncapped > result.total.moveSpeed && (
                  <p className="muted small">Move speed soft-capped (raw {formatNumber(result.moveSpeedUncapped)}).</p>
                )}
                {onHit && (onHit.lines.length > 0 || onHit.spellblade) && (
                  <>
                    <h2>On-hit</h2>
                    {onHit.lines.length > 0 && (
                      <ul className="shield-list">
                        {onHit.lines.map((l) => (
                          <li key={l.itemId}>
                            <strong>{l.itemName}</strong> ({l.name}, {l.damageType}): {l.itemId === KRAKEN_ID ? <>{formatNumber(l.perHit, 1)} every 3rd attack, average <strong>{formatNumber(l.avgPerHit, 1)}</strong></> : <>{formatNumber(l.perHit, 1)} per hit{differs(l.avgPerHit, l.perHit) && <>, average <strong>{formatNumber(l.avgPerHit, 1)}</strong> (Phantom Hit)</>}</>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {onHit.lines.length > 0 && (
                      <dl><dt>Average on-hit per attack</dt><dd>{formatNumber(onHit.onHitPerHit, 1)}{onHit.vsTarget ? ` (${formatNumber(onHit.vsTarget.onHitPerHit, 1)} vs target)` : ''}</dd></dl>
                    )}
                    {onHit.spellblade && (
                      <p className="small">Spellblade ({onHit.spellblade.itemName}): {formatNumber(onHit.spellblade.perProc, 1)} {onHit.spellblade.damageType} per proc{onHit.vsTarget && onHit.vsTarget.spellbladePerProc !== null ? ` (${formatNumber(onHit.vsTarget.spellbladePerProc, 1)} vs target)` : ''}, {onHit.spellblade.cooldown} s cooldown</p>
                    )}
                    <p className="muted small">On-hit damage is not multiplied by crits; Spellblade is not part of the DPS. The target is the one chosen for the abilities below.</p>
                  </>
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
                    <dl>{amps.map(([label, v]) => (<Fragment key={label}><dt>{label}</dt><dd>{v > 0 ? '+' : ''}{(v * 100).toFixed(1)}%</dd></Fragment>))}</dl>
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
                          {sh.lowHealth && result.situationalExtras.lowHealthHealShieldAmp > 0 && <span className="muted small"> +Revitalize</span>}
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
                {result.heals.length > 0 && (
                  <>
                    <h2>Heals</h2>
                    <ul className="shield-list">
                      {result.heals.map((h) => (
                        <li key={h.id}>
                          <strong>{h.itemName}</strong> ({h.name}): {formatNumber(h.raw)} &rarr; <strong>{formatNumber(h.final)}</strong>
                          {h.lowHealth && result.situationalExtras.lowHealthHealShieldAmp > 0 && <span className="muted small"> +Revitalize</span>}
                        </li>
                      ))}
                    </ul>
                    <dl>
                      <dt>Effective HP with shields and heals (physical)</dt><dd>{formatNumber(result.situationalDerived.ehpPhysicalWithShieldsAndHeals)}</dd>
                      <dt>Effective HP with shields and heals (magic)</dt><dd>{formatNumber(result.situationalDerived.ehpMagicWithShieldsAndHeals)}</dd>
                    </dl>
                    <p className="muted small">Assumes the whole heal lands during the fight, with the situational stats.</p>
                  </>
                )}
                <p className="muted small">Theoretical values; only the passives and actives listed in Item passives are modelled (damage-only passives are not).</p>
                <p className="muted small">Only stat shards, Revitalize and stacking runes (see Stacks) change the numbers; other runes are shown but not modelled.</p>
              </aside>
            </div>
            {abilityCtx && (
              <AbilityBuildPanel
                state={abilitiesState} version={version!} level={level} ctx={abilityCtx}
                ranks={setup.abilityRanks} onRanksChange={(r) => onChange((s) => ({ ...s, abilityRanks: r }))}
                target={target} onTargetChange={(patch) => onChange((s) => ({ ...s, target: { ...s.target, ...patch } }))}
                targetOptions={targetOptions} targetSource={setup.targetSource} onTargetSourceChange={onTargetSourceChange}
                checkedBuffs={setup.checkedBuffs} onToggleBuff={(k, on) => onChange((s) => toggleSetupBuff(s, k, on))}
              />
            )}
          </details>
        )}
    </div>
  );
}
