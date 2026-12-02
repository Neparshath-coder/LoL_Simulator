import { useCallback, useState } from 'react';
import { BuildEditor } from '../components/BuildEditor';
import { MatchupPanel } from '../components/MatchupPanel';
import { championImageUrl } from '../data/api';
import { useSetupComputed, type SetupComputed } from '../data/useSetupComputed';
import { useGameData } from '../data/useGameData';
import {
  CUSTOM_TARGET, MAX_ENEMIES, YOU_ID, addEnemy, emptyBuildSetup, removeEnemy, resolveTarget, type BuildSetup,
} from '../engine/buildSetup';

export function BuildCalculator() {
  const { version } = useGameData();
  const [you, setYou] = useState<BuildSetup>(() => emptyBuildSetup(YOU_ID));
  const [enemies, setEnemies] = useState<BuildSetup[]>([]);
  const [selected, setSelected] = useState<string>(YOU_ID);
  const [statsOpen, setStatsOpen] = useState(true);

  // Hooks cannot run in a loop of varying length: you + a fixed number of enemy slots (MAX_ENEMIES), empty slots compute nothing.
  const youC = useSetupComputed(you);
  const e0 = useSetupComputed(enemies[0] ?? null);
  const e1 = useSetupComputed(enemies[1] ?? null);
  const e2 = useSetupComputed(enemies[2] ?? null);
  const e3 = useSetupComputed(enemies[3] ?? null);
  const e4 = useSetupComputed(enemies[4] ?? null);
  const enemyComputed: SetupComputed[] = [e0, e1, e2, e3, e4].slice(0, MAX_ENEMIES);

  const selectedIndex = selected === YOU_ID ? -1 : enemies.findIndex((e) => e.id === selected);
  const editingYou = selectedIndex < 0;
  const setup = editingYou ? you : enemies[selectedIndex]!;
  const computed = editingYou ? youC : enemyComputed[selectedIndex]!;

  const update = useCallback((id: string, fn: (s: BuildSetup) => BuildSetup) => {
    if (id === YOU_ID) setYou(fn);
    else setEnemies((list) => list.map((e) => (e.id === id ? fn(e) : e)));
  }, []);

  const enemyLabel = (i: number) => `Enemy ${i + 1}: ${enemyComputed[i]?.champion?.name ?? 'empty'}`;
  const targetOptions = editingYou
    ? enemies.map((e, i) => ({ id: e.id, label: enemyLabel(i) })).filter((_, i) => enemyComputed[i]?.combat)
    : youC.combat ? [{ id: YOU_ID, label: `You: ${youC.champion?.name ?? ''}` }] : [];
  const selectedTarget = setup.targetSource === CUSTOM_TARGET ? null : (setup.targetSource === YOU_ID ? youC : enemyComputed[enemies.findIndex((e) => e.id === setup.targetSource)]) ?? null;
  const target = resolveTarget(setup, selectedTarget?.combat ?? null);

  const add = () => {
    if (enemies.length >= MAX_ENEMIES) return;
    const next = addEnemy(enemies);
    setEnemies(next);
    setSelected(next[next.length - 1]!.id);
  };
  const remove = (id: string) => {
    const r = removeEnemy(you, enemies, id);
    setYou(r.you);
    setEnemies(r.enemies);
    if (selected === id) setSelected(YOU_ID);
  };

  return (
    <section>
      <h1>Build calculator</h1>
      <div className="setup-tabs" role="group" aria-label="Build setups">
        <button type="button" aria-pressed={editingYou} className={`setup-tab${editingYou ? ' active' : ''}`} onClick={() => setSelected(YOU_ID)}>
          {youC.champion && <img src={championImageUrl(version!, youC.champion.image)} alt="" width={24} height={24} />}
          You{youC.champion ? `: ${youC.champion.name}` : ''}
        </button>
        {enemies.map((e, i) => (
          <span key={e.id} className={`setup-tab-wrap${e.id === selected ? ' active' : ''}`}>
            <button type="button" aria-pressed={e.id === selected} className={`setup-tab${e.id === selected ? ' active' : ''}`} onClick={() => setSelected(e.id)}>
              {enemyComputed[i]?.champion && <img src={championImageUrl(version!, enemyComputed[i]!.champion!.image)} alt="" width={24} height={24} />}
              {enemyComputed[i]?.champion ? enemyComputed[i]!.champion!.name : `Enemy ${i + 1}`}
            </button>
            <button type="button" className="tab-remove" title="Remove enemy" aria-label={`Remove enemy ${i + 1}${enemyComputed[i]?.champion ? ` (${enemyComputed[i]!.champion!.name})` : ''}`} onClick={() => remove(e.id)}>&times;</button>
          </span>
        ))}
        {enemies.length < MAX_ENEMIES && (
          <button type="button" className="setup-tab add" onClick={add}>+ Add enemy</button>
        )}
      </div>

      <BuildEditor
        key={setup.id}
        setup={setup}
        onChange={(fn) => update(setup.id, fn)}
        computed={computed}
        target={target}
        targetOptions={targetOptions}
        onTargetSourceChange={(id) => update(setup.id, (s) => ({ ...s, targetSource: id }))}
        statsOpen={statsOpen}
        onStatsOpenChange={setStatsOpen}
      />

      <MatchupPanel
        you={youC}
        enemies={enemies.map((e, i) => ({ id: e.id, number: i + 1, computed: enemyComputed[i]! }))}
        version={version!}
      />
    </section>
  );
}
