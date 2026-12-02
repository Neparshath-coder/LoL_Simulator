import { ROLES } from '../engine/roles';
import { roleIconUrl } from '../data/api';
import type { Role, RoleQuestData } from '../types';

interface Props {
  role: Role;
  onRoleChange: (role: Role) => void;
  inJungle: boolean;
  onInJungleChange: (v: boolean) => void;
  questCompleted: boolean;
  onQuestCompletedChange: (v: boolean) => void;
  quests: RoleQuestData;
}

export function RolePicker({ role, onRoleChange, inJungle, onInJungleChange, questCompleted, onQuestCompletedChange, quests }: Props) {
  const lines = role === 'none' ? [] : quests.rewards[role];
  return (
    <div className="role-picker">
      <div className="role-picker-row">
        <span>Role</span>
        <div className="role-buttons" role="radiogroup" aria-label="Role">
          {ROLES.map((r) => {
            const selected = r.id === role;
            const icon = roleIconUrl(r.id);
            return (
              <button
                key={r.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={r.label}
                title={r.label}
                className={selected ? 'role-btn selected' : 'role-btn'}
                onClick={() => onRoleChange(r.id)}
              >
                {icon ? (
                  <img src={icon} alt="" width={28} height={28} loading="lazy" />
                ) : (
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="8" />
                    <line x1="6.3" y1="17.7" x2="17.7" y2="6.3" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {role !== 'none' && (
        <label className="small">
          <input type="checkbox" checked={questCompleted} onChange={(e) => onQuestCompletedChange(e.target.checked)} /> Quest completed
        </label>
      )}
      {role === 'jungle' && (
        <label className="small">
          <input type="checkbox" checked={inJungle} onChange={(e) => onInJungleChange(e.target.checked)} /> In jungle / river
        </label>
      )}
      {role === 'mid' && quests.midBonusPercent === null && (
        <p className="warning-box small">Could not read the Mid quest bonus from Data Dragon; its AD/AP bonus is not applied.</p>
      )}
      {lines.length > 0 && (
        <ul className="muted small role-rewards">
          {lines.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      )}
    </div>
  );
}
