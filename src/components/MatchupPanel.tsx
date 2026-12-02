import { useMemo } from 'react';
import { championImageUrl } from '../data/api';
import type { SetupComputed } from '../data/useSetupComputed';
import { matchup, type EhpAgainst, type MatchupDirection, type MatchupSide } from '../engine/matchup';
import { formatNumber } from './statMeta';

export interface MatchupEnemy {
  id: string;
  /** 1-based position in the enemy list (label "Enemy N"). */
  number: number;
  computed: SetupComputed;
}

interface Props {
  you: SetupComputed;
  enemies: ReadonlyArray<MatchupEnemy>;
  version: string;
}

const pct = (f: number) => `${(f * 100).toFixed(1)}%`;

function abilityStatus(c: SetupComputed): string | null {
  if (c.abilitiesState.status === 'loading') return 'Abilities loading...';
  if (c.abilitiesState.status === 'error') return 'Abilities could not be loaded.';
  return null;
}

function DamageTable({ title, dir, defenderName, status }: { title: string; dir: MatchupDirection; defenderName: string; status: string | null }) {
  const aa = dir.autoAttack;
  const e = dir.defenderEhp;
  return (
    <div className="matchup-block">
      <h4>{title}</h4>
      <p className="muted small">
        {defenderName} armor {formatNumber(e.effectiveArmor)} (x{e.physicalMultiplier.toFixed(2)}), magic resist {formatNumber(e.effectiveMagicResist)} (x{e.magicMultiplier.toFixed(2)}) after penetration.
      </p>
      <div className="matchup-table-wrap">
      <table className="stat-table">
        <thead><tr><th></th><th>Per hit / cast</th><th>DPS</th><th>% of HP</th></tr></thead>
        <tbody>
          <tr>
            <td>Auto attack</td>
            <td className="num">{formatNumber(aa.perHitWithOnHit, 1)}</td>
            <td className="num">{formatNumber(aa.dpsWithOnHit, 1)}</td>
            <td className="num">{pct(aa.fractionOfHpWithOnHit)}</td>
          </tr>
          {dir.spellblade && (
            <tr>
              <td>{dir.spellblade.itemName} proc ({dir.spellblade.damageType}, {dir.spellblade.cooldown} s cooldown)</td>
              <td className="num">{formatNumber(dir.spellblade.perProcAfterResist, 1)}</td>
              <td className="num">-</td>
              <td className="num">{pct(dir.spellblade.fractionOfHp)}</td>
            </tr>
          )}
          {dir.abilities.map((a) => (
            <tr key={a.id}>
              <td>{a.slot} {a.name}{a.group ? ` (${a.group})` : ''}{a.typeUnknown && <span className="muted small" title="Damage type unknown or mixed: not reduced by resists"> *</span>}</td>
              <td className="num">{formatNumber(a.perCastAfterResist, 1)}</td>
              <td className="num">{a.dpsAfterResist === null ? '-' : formatNumber(a.dpsAfterResist, 1)}</td>
              <td className="num">{pct(a.fractionOfHp)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {aa.onHitPerHit > 0 && <p className="muted small">Auto attack includes {formatNumber(aa.onHitAfterResist, 1)} average on-hit damage after resists ({dir.onHitLines.map((l) => l.itemName).join(', ')}); defensive item reductions do not apply to it.</p>}
      {status && <p className="muted small">{status}</p>}
      {dir.abilities.some((a) => a.typeUnknown) && <p className="muted small">* unknown / mixed damage type, not reduced by resists.</p>}
    </div>
  );
}

function EhpList({ title, e }: { title: string; e: EhpAgainst }) {
  return (
    <div className="matchup-block">
      <h4>{title}</h4>
      <dl>
        <dt>Physical</dt><dd>{formatNumber(e.physical)}</dd>
        <dt>Magic</dt><dd>{formatNumber(e.magic)}</dd>
        <dt>True</dt><dd>{formatNumber(e.true)}</dd>
        {(e.physicalWithShields > e.physical || e.magicWithShields > e.magic || e.trueWithShields > e.true) && (
          <>
            <dt>Physical with shields</dt><dd>{formatNumber(e.physicalWithShields)}</dd>
            <dt>Magic with shields</dt><dd>{formatNumber(e.magicWithShields)}</dd>
            <dt>True with shields</dt><dd>{formatNumber(e.trueWithShields)}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

function EnemyCard({ you, enemy, version }: { you: SetupComputed & { side: MatchupSide }; enemy: MatchupEnemy & { computed: { side: MatchupSide } }; version: string }) {
  const { champion, combat, side } = enemy.computed;
  const m = useMemo(() => matchup(you.side, side), [you.side, side]);
  const t = combat!.total;
  const youName = you.champion?.name ?? 'You';
  const enemyName = champion?.name ?? `Enemy ${enemy.number}`;
  return (
    <article className="matchup-card">
      <header className="matchup-head">
        {champion && <img src={championImageUrl(version, champion.image)} alt="" width={40} height={40} />}
        <span>
          <strong>Enemy {enemy.number}: {enemyName}</strong> <span className="muted small">level {enemy.computed.result?.level}{enemy.computed.result && enemy.computed.result.levelBonus > 0 ? ` (+${enemy.computed.result.levelBonus} Rod of Ages)` : ''}</span><br />
          <span className="muted small">HP {formatNumber(t.hp)}, armor {formatNumber(t.armor)}, magic resist {formatNumber(t.magicResist)}</span>
        </span>
      </header>
      <div className="matchup-row">
        <DamageTable title={`${youName} deals to ${enemyName}`} dir={m.aToB} defenderName={enemyName} status={abilityStatus(you)} />
        <EhpList title={`${enemyName} effective HP vs ${youName}`} e={m.aToB.defenderEhp} />
      </div>
      <div className="matchup-row">
        <DamageTable title={`${enemyName} deals to ${youName}`} dir={m.bToA} defenderName={youName} status={abilityStatus(enemy.computed)} />
        <EhpList title={`${youName} effective HP vs ${enemyName}`} e={m.bToA.defenderEhp} />
      </div>
    </article>
  );
}

/** One card per enemy with a champion: damage and effective HP in both directions. Shown only when your champion is picked. */
export function MatchupPanel({ you, enemies, version }: Props) {
  if (!you.side) return null;
  const ready = enemies.filter((e): e is MatchupEnemy & { computed: { side: MatchupSide } } => e.computed.side !== null);
  if (ready.length === 0) return null;
  const youReady = you as SetupComputed & { side: MatchupSide };
  return (
    <section className="matchup-panel">
      <h2>Matchup</h2>
      <p className="muted small">
        Uses the final stats with the enabled situational item effects and the checked ability self-buffs of each side.
        Damage is after resists and penetration; abilities are evaluated one at a time at their set ranks against a target at full health.
      </p>
      {ready.map((e) => (<EnemyCard key={e.id} you={youReady} enemy={e} version={version} />))}
    </section>
  );
}
