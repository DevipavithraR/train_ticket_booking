export interface NavItem { path: string; label: string; icon: string; any: string[]; exact?: boolean; }
export interface NavGroup { title: string; items: NavItem[]; }

/** Single source for what the navigation shows. Items appear only when the user holds one of `any`. */
export const CUSTOMER_LINKS: NavItem[] = [
  { path: '/', label: 'Search trains', icon: 'search', any: ['TRAIN_READ'], exact: true },
  { path: '/bookings', label: 'My bookings', icon: 'ticket', any: ['BOOKING_READ'] },
];

export const STAFF_GROUPS: NavGroup[] = [
  {
    title: 'Operations',
    items: [
      { path: '/manage/dashboard', label: 'Dashboard', icon: 'dashboard', any: ['REPORT_READ'] },
      { path: '/manage/stations', label: 'Stations', icon: 'pin', any: ['STATION_CREATE', 'STATION_UPDATE'] },
      { path: '/manage/trains', label: 'Trains', icon: 'train', any: ['TRAIN_CREATE', 'TRAIN_UPDATE', 'SCHEDULE_MANAGE'] },
      { path: '/manage/runs', label: 'Train runs', icon: 'calendar', any: ['RUN_MANAGE'] },
      { path: '/manage/outbox', label: 'Failed events', icon: 'alert', any: ['OUTBOX_MANAGE'] },
    ],
  },
  {
    title: 'Bookings',
    items: [
      { path: '/', label: 'Search trains', icon: 'search', any: ['TRAIN_READ'], exact: true },
      { path: '/bookings', label: 'My bookings', icon: 'ticket', any: ['BOOKING_READ'] },
      { path: '/manage/bookings', label: 'All bookings', icon: 'layers', any: ['BOOKING_ACCESS_ALL', 'BOOKING_ACCESS_STATION'] },
    ],
  },
  {
    title: 'Finance',
    items: [
      { path: '/manage/fares', label: 'Fares', icon: 'rupee', any: ['FARE_MANAGE'] },
      { path: '/manage/refunds', label: 'Refunds', icon: 'refresh', any: ['PAYMENT_READ'] },
      { path: '/manage/reports', label: 'Reports', icon: 'file', any: ['REPORT_READ'] },
    ],
  },
  {
    title: 'Access',
    items: [
      { path: '/manage/users', label: 'Users', icon: 'users', any: ['USER_READ'] },
      { path: '/manage/roles', label: 'Roles', icon: 'shield', any: ['ROLE_READ'] },
      { path: '/manage/api-rules', label: 'API rules', icon: 'key', any: ['ENDPOINT_READ'] },
      { path: '/manage/audit', label: 'Audit log', icon: 'activity', any: ['AUDIT_READ'] },
    ],
  },
];

export function visibleGroups(can: (...p: string[]) => boolean): NavGroup[] {
  return STAFF_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => can(...i.any)) })).filter((g) => g.items.length);
}

/** Staff = has at least one /manage item (the shared Bookings links alone do not make a staff user). */
export function isStaff(can: (...p: string[]) => boolean): boolean {
  return visibleGroups(can).some((g) => g.items.some((i) => i.path.startsWith('/manage')));
}
