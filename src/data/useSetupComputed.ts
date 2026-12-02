import { useMemo } from 'react';
import type { Champion, StatBlock } from '../types';
import type { BuildWithAbilityBuffs } from '../engine/abilityBuffs';
import type { BuildResult } from '../engine/build';
import { calculateSetup, setupBuffContribution, setupOnHitInputs, withAbilityBuffs, type BuildSetup } from '../engine/buildSetup';
import { applyChampionStatOverrides } from '../engine/champion';
import { combatStats, makeSide, type CombatStats, type MatchupSide } from '../engine/matchup';
import { useChampionAbilities, type ChampionAbilitiesState } from './abilities';
import { useGameData } from './useGameData';

/** Everything computed for one setup. All values are memoised per setup field, so an unchanged setup is not recomputed. */
export interface SetupComputed {
  champion: Champion | undefined;
  result: BuildResult | null;
  abilitiesState: ChampionAbilitiesState;
  /** Checked ability self-buffs as stats (zeros without any). */
  contribution: StatBlock | null;
  withBuffs: BuildWithAbilityBuffs | null;
  combat: CombatStats | null;
  /** Input of the matchup; null without a champion. */
  side: MatchupSide | null;
}

/**
 * Computes one setup (null = no setup, everything empty). Hooks cannot run in a variable-length loop, so the page
 * calls this a fixed number of times (you + 5 enemy slots); the ability loading uses the shared session cache.
 */
export function useSetupComputed(setup: BuildSetup | null): SetupComputed {
  const { champions, runeTrees, roleQuests, shardData } = useGameData();
  const champId = setup?.champId ?? null;
  const ddChampion = useMemo(() => (champId ? champions.find((c) => c.id === champId) : undefined), [champions, champId]);
  const abilitiesState = useChampionAbilities(champId);
  // Data Dragon reports 0 attack damage per level: merge the Community Dragon values once they are loaded.
  const overrides = abilitiesState.data?.statOverrides;
  const champion = useMemo(() => (ddChampion ? applyChampionStatOverrides(ddChampion, overrides) : undefined), [ddChampion, overrides]);
  const result = useMemo(
    () => (champion && setup ? calculateSetup(setup, champion, runeTrees, roleQuests.midBonusPercent, shardData.values) : null),
    [champion, setup?.level, setup?.slots, setup?.elixir, setup?.role, setup?.roleQuestCompleted, setup?.inJungle, setup?.runePage, setup?.stackInputs, setup?.itemEffectInputs, runeTrees, roleQuests, shardData],
  );
  const abilities = abilitiesState.data?.abilities ?? null;
  const contribution = useMemo(
    () => (result && setup ? setupBuffContribution(setup, result, abilities) : null),
    [result, abilities, setup?.abilityRanks, setup?.checkedBuffs, setup?.target],
  );
  const withBuffs = useMemo(() => (result && contribution ? withAbilityBuffs(result, contribution) : null), [result, contribution]);
  const combat = useMemo(() => (result && contribution ? combatStats(result, contribution) : null), [result, contribution]);
  const side = useMemo(
    () => (result && combat && setup && champion ? makeSide(result, combat, abilities, setup.abilityRanks, setup.target.stacks, setupOnHitInputs(setup, champion)) : null),
    [result, combat, abilities, champion, setup?.abilityRanks, setup?.target.stacks, setup?.slots, setup?.elixir, setup?.role, setup?.roleQuestCompleted, setup?.itemEffectInputs],
  );
  return { champion, result, abilitiesState, contribution, withBuffs, combat, side };
}
