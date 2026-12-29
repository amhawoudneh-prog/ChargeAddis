import type {AppView, UserRole} from '../types/evcs';

const HOME_VIEW: Record<UserRole, AppView> = {
  driver: 'discover',
  attendant: 'attendant',
  admin: 'admin',
};

const VIEW_ROLES: Record<AppView, UserRole[]> = {
  discover: ['driver'],
  queue: ['driver'],
  session: ['driver'],
  attendant: ['attendant'],
  admin: ['admin'],
  profile: ['driver', 'attendant', 'admin'],
};

export function defaultViewForRole(role: UserRole): AppView {
  return HOME_VIEW[role];
}

export function canAccessView(role: UserRole, view: AppView): boolean {
  return VIEW_ROLES[view].includes(role);
}
