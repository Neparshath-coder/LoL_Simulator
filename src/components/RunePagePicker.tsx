import { useState } from 'react';
import { runeIconUrl } from '../data/api';
import {
  STAT_SHARDS, shardFromData, pickPrimaryRune, pickSecondaryRune, pickShard, plainText, setPrimaryTree, setSecondaryTree, shardAmountText,
  type RunePage, type ShardData, type StatShard,
} from '../engine/runes';
import { statClass } from './statMeta';
import { resolveRuneText, type RuneTextContext } from '../engine/runeText';
import type { Rune, RuneTree, StatBlock } from '../types';

export interface RunePickerContext {
  championName: string;
  level: number;
  total: StatBlock;
  base: StatBlock;
  /** Resolved adaptive type of the current build (same as the build calculation). */
  adaptive: 'ad' | 'ap';
  /** Shard numbers and their source (Community Dragon; constant fallback while loading). Omitted = fallback constants. */
  shardData?: ShardData;
}

interface Props {
  runeTrees: RuneTree[];
  context?: RunePickerContext | null;
  page: RunePage;
  onChange: (page: RunePage) => void;
}

const SHARD_ROW_LABELS = ['Offense', 'Flex', 'Defense'];
const ROW_LABELS = ['Keystone', 'Row 1', 'Row 2', 'Row 3'];

function RuneTooltip({ rune, context, id }: { rune: Rune; context: RunePickerContext | null; id: string }) {
  const textCtx: RuneTextContext | null = context ? { level: context.level, total: context.total, base: context.base } : null;
  const lines = resolveRuneText(rune.longDesc, textCtx);
  return (
    <div className="rune-tip" role="tooltip" id={id}>
      <strong className="rune-tip-name">{rune.name}</strong>
      {lines.map((l, i) => (
        <div key={i} className="rune-tip-line">
          <p>{l.segments.map((g, k) => <span key={k} className={statClass(g.kind)}>{g.text}</span>)}</p>
          {l.notes.map((n, j) => <p key={j} className={`rune-tip-note ${statClass(n.kind)}`}>{n.text}</p>)}
          {l.total !== null && context && (
            <p className="rune-tip-total"><strong>{`≈ ${l.total.toFixed(1)} total at level ${context.level}`}</strong></p>
          )}
        </div>
      ))}
      <p className="rune-tip-foot">
        {context
          ? `Values for ${context.championName} at level ${context.level} with the current build. Level ranges are linear (approx.).`
          : 'Pick a champion to see the values.'}
      </p>
    </div>
  );
}

function shardSourceNote(shardId: string, data: ShardData): string {
  if (data.source === 'fallback' || !shardFromData(shardId, data)) return 'Fallback value (Community Dragon data not loaded).';
  return data.source === 'latest' ? 'Value from Community Dragon (latest; no data for this patch yet).' : 'Value from Community Dragon.';
}

function ShardTooltip({ shard, context, id }: { shard: StatShard; context: RunePickerContext | null; id: string }) {
  const amount = shardAmountText(shard.id, context?.level ?? 1, context?.adaptive ?? null, context?.shardData?.values);
  return (
    <div className="rune-tip" role="tooltip" id={id}>
      <strong className="rune-tip-name">{shard.name}</strong>
      {amount && <p className={statClass(amount.kind)}>{amount.text}</p>}
      {context?.shardData && <p className="muted small">{shardSourceNote(shard.id, context.shardData)}</p>}
    </div>
  );
}

export function RunePagePicker({ runeTrees, page, onChange, context = null }: Props) {
  const [hint, setHint] = useState('');
  const [activeId, setActiveId] = useState<number | string | null>(null);
  // Only tree switches unmount runes, so only they clear the active tooltip.
  const change = (p: RunePage) => { setActiveId(null); onChange(p); };
  const primary = runeTrees.find((t) => t.id === page.primaryTreeId);
  const secondary = runeTrees.find((t) => t.id === page.secondaryTreeId);

  const describe = (r: Rune) => `${r.name}: ${plainText(r.shortDesc)}`;

  const treeButtons = (selectedId: number | null, exclude: number | null, onPick: (id: number) => void, label: string) => (
    <div className="rune-trees" role="group" aria-label={label}>
      {runeTrees.filter((t) => t.id !== exclude).map((t) => (
        <button
          key={t.id}
          type="button"
          className="rune-btn"
          aria-pressed={t.id === selectedId}
          aria-label={t.name}
          title={t.name}
          onClick={() => onPick(t.id)}
        >
          <img src={runeIconUrl(t.icon)} alt="" width={32} height={32} />
        </button>
      ))}
    </div>
  );

  const runeButton = (r: Rune, selected: boolean, onPick: () => void) => (
    <span
      key={r.id}
      className="rune-wrap"
      onMouseEnter={() => setActiveId(r.id)}
      onMouseLeave={() => setActiveId((a) => (a === r.id ? null : a))}
      onFocus={() => setActiveId(r.id)}
      onBlur={() => setActiveId((a) => (a === r.id ? null : a))}
      onKeyDown={(e) => { if (e.key === 'Escape') setActiveId(null); }}
    >
      <button
        type="button"
        className="rune-btn"
        aria-pressed={selected}
        aria-label={r.name}
        aria-describedby={activeId === r.id ? `rune-tip-${r.id}` : undefined}
        title={describe(r)}
        onClick={onPick}
        onMouseEnter={() => setHint(describe(r))}
        onFocus={() => setHint(describe(r))}
      >
        <img src={runeIconUrl(r.icon)} alt="" width={40} height={40} loading="lazy" />
      </button>
      {activeId === r.id && <RuneTooltip rune={r} context={context} id={`rune-tip-${r.id}`} />}
    </span>
  );

  return (
    <details className="rune-picker" onToggle={() => setActiveId(null)}>
      <summary>Runes</summary>
      <div className="rune-columns">
        <div className="rune-column">
          <h3>Primary tree</h3>
          {runeTrees.length === 0 && <p className="muted small">Runes unavailable</p>}
          {treeButtons(page.primaryTreeId, null, (id) => change(setPrimaryTree(page, id)), 'Primary tree')}
          {primary && primary.slots.slice(0, 4).map((slot, i) => (
            <div key={i} className="rune-row" role="group" aria-label={`Primary ${ROW_LABELS[i]}`}>
              {slot.map((r) => runeButton(
                r,
                i === 0 ? page.keystoneId === r.id : page.primaryRuneIds[i - 1] === r.id,
                () => onChange(pickPrimaryRune(page, primary, i, r.id)),
              ))}
            </div>
          ))}
          {!primary && runeTrees.length > 0 && <p className="muted small">Choose a primary tree.</p>}
        </div>

        <div className="rune-column">
          <h3>Secondary tree</h3>
          {treeButtons(page.secondaryTreeId, page.primaryTreeId, (id) => change(setSecondaryTree(page, id)), 'Secondary tree')}
          {secondary && secondary.slots.slice(1, 4).map((slot, i) => (
            <div key={i} className="rune-row" role="group" aria-label={`Secondary ${ROW_LABELS[i + 1]}`}>
              {slot.map((r) => runeButton(
                r,
                page.secondaryRuneIds.includes(r.id),
                () => onChange(pickSecondaryRune(page, secondary, r.id)),
              ))}
            </div>
          ))}
          {!secondary && runeTrees.length > 0 && <p className="muted small">Choose a secondary tree.</p>}
        </div>

        <div className="rune-column">
          <h3>Stat shards</h3>
          {STAT_SHARDS.map((row, i) => (
            <div key={i} className="rune-row" role="group" aria-label={`${SHARD_ROW_LABELS[i]} shard`}>
              {row.map((s) => {
                const key = `shard-${i}-${s.id}`;
                return (
                  <span
                    key={s.id}
                    className="rune-wrap"
                    onMouseEnter={() => setActiveId(key)}
                    onMouseLeave={() => setActiveId((a) => (a === key ? null : a))}
                    onFocus={() => setActiveId(key)}
                    onBlur={() => setActiveId((a) => (a === key ? null : a))}
                    onKeyDown={(e) => { if (e.key === 'Escape') setActiveId(null); }}
                  >
                    <button
                      type="button"
                      className="shard-btn"
                      aria-pressed={page.shardIds[i] === s.id}
                      aria-label={s.name}
                      aria-describedby={activeId === key ? `rune-tip-${key}` : undefined}
                      title={s.name}
                      onClick={() => onChange(pickShard(page, i, s.id))}
                    >
                      <img src={runeIconUrl(s.icon)} alt="" width={32} height={32} loading="lazy" />
                    </button>
                    {activeId === key && <ShardTooltip shard={s} context={context} id={`rune-tip-${key}`} />}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p className="rune-hint muted small">{hint || 'Hover or focus a rune to read its description.'}</p>
    </details>
  );
}
