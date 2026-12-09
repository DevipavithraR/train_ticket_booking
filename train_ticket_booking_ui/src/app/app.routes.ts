import { Routes } from '@angular/router';
import { requires } from './core/auth';


export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/auth.pages').then((m) => m.LoginPage) },
  { path: 'register', loadComponent: () => import('./pages/auth.pages').then((m) => m.RegisterPage) },
  { path: 'forgot-password', loadComponent: () => import('./pages/auth.pages').then((m) => m.ForgotPasswordPage) },
  { path: 'reset-password', loadComponent: () => import('./pages/auth.pages').then((m) => m.ResetPasswordPage) },
  { path: '', loadComponent: () => import('./pages/search.page').then((m) => m.SearchPage), canActivate: [requires()] },
  { path: 'book', loadComponent: () => import('./pages/book.page').then((m) => m.BookPage), canActivate: [requires('BOOKING_CREATE')] },
  { path: 'bookings', loadComponent: () => import('./pages/bookings.pages').then((m) => m.BookingListPage), canActivate: [requires('BOOKING_READ')] },
  { path: 'bookings/:id', loadComponent: () => import('./pages/bookings.pages').then((m) => m.TicketPage), canActivate: [requires('BOOKING_READ')] },
  { path: 'notifications', loadComponent: () => import('./pages/notifications.page').then((m) => m.NotificationsPage), canActivate: [requires('NOTIFICATION_READ')] },
  { path: 'profile', loadComponent: () => import('./pages/profile.page').then((m) => m.ProfilePage), canActivate: [requires('PROFILE_MANAGE')] },
  {
    path: 'manage/bookings',
    loadComponent: () => import('./pages/bookings.pages').then((m) => m.BookingListPage),
    data: { managed: true },
    canActivate: [requires('BOOKING_ACCESS_ALL', 'BOOKING_ACCESS_STATION')],
  },
  { path: 'manage/dashboard', loadComponent: () => import('./pages/dashboard.page').then((m) => m.DashboardPage), canActivate: [requires('REPORT_READ')] },
  { path: 'manage/stations', loadComponent: () => import('./pages/railway.pages').then((m) => m.StationsPage), canActivate: [requires('STATION_CREATE', 'STATION_UPDATE')] },
  { path: 'manage/trains', loadComponent: () => import('./pages/railway.pages').then((m) => m.TrainsPage), canActivate: [requires('TRAIN_CREATE', 'TRAIN_UPDATE', 'SCHEDULE_MANAGE')] },
  { path: 'manage/fares', loadComponent: () => import('./pages/railway.pages').then((m) => m.FaresPage), canActivate: [requires('FARE_MANAGE')] },
  { path: 'manage/runs', loadComponent: () => import('./pages/ops.pages').then((m) => m.RunsPage), canActivate: [requires('RUN_MANAGE')] },
  { path: 'manage/outbox', loadComponent: () => import('./pages/ops.pages').then((m) => m.OutboxPage), canActivate: [requires('OUTBOX_MANAGE')] },
  { path: 'manage/refunds', loadComponent: () => import('./pages/finance.pages').then((m) => m.RefundsPage), canActivate: [requires('PAYMENT_READ')] },
  { path: 'manage/reports', loadComponent: () => import('./pages/finance.pages').then((m) => m.ReportsPage), canActivate: [requires('REPORT_READ')] },
  { path: 'manage/users', loadComponent: () => import('./pages/access.pages').then((m) => m.UsersPage), canActivate: [requires('USER_READ')] },
  { path: 'manage/roles', loadComponent: () => import('./pages/access.pages').then((m) => m.RolesPage), canActivate: [requires('ROLE_READ')] },
  { path: 'manage/api-rules', loadComponent: () => import('./pages/access.pages').then((m) => m.ApiRulesPage), canActivate: [requires('ENDPOINT_READ')] },
  { path: 'manage/audit', loadComponent: () => import('./pages/access.pages').then((m) => m.AuditPage), canActivate: [requires('AUDIT_READ')] },
  { path: '**', redirectTo: '' },
];
