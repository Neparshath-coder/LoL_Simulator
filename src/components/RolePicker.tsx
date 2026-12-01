import { ROLES } from '../engine/roles';
import type { Role, RoleQuestData } from '../types';

interface Props {
  role: Role;
  onRoleChange: (role: Role) => void;
  inJungle: boolean;
  onInJungleChange: (v: boolean) => void;
  quests: RoleQuestData;
}

export function RolePicker({ role, onRoleChange, inJungle, onInJungleChange, quests }: Props) {
  const lines = role === 'none' ? [] : quests.rewards[role];
  return (
    <div className="role-picker">
      <label>
        Role{' '}
        <select value={role} onChange={(e) => onRoleChange(e.target.value as Role)} aria-label="Role">
          {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </label>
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
