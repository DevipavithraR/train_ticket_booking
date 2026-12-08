import { Routes } from '@angular/router';
import { requires } from './core/auth';
import { ApiRulesPage, AuditPage, RolesPage, UsersPage } from './pages/access.pages';
import { LoginPage, RegisterPage } from './pages/auth.pages';
import { BookPage, BookingListPage, BookingPage, SearchPage } from './pages/booking.pages';
import { RefundsPage, ReportsPage } from './pages/finance.pages';
import { FaresPage, StationsPage, TrainsPage } from './pages/railway.pages';

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: 'register', component: RegisterPage },
  { path: '', component: SearchPage, canActivate: [requires()] },
  { path: 'book', component: BookPage, canActivate: [requires('BOOKING_CREATE')] },
  { path: 'bookings', component: BookingListPage, canActivate: [requires('BOOKING_READ')] },
  { path: 'bookings/:id', component: BookingPage, canActivate: [requires('BOOKING_READ')] },
  {
    path: 'manage/bookings',
    component: BookingListPage,
    data: { managed: true },
    canActivate: [requires('BOOKING_ACCESS_ALL', 'BOOKING_ACCESS_STATION')],
  },
  { path: 'manage/stations', component: StationsPage, canActivate: [requires('STATION_CREATE', 'STATION_UPDATE')] },
  {
    path: 'manage/trains',
    component: TrainsPage,
    canActivate: [requires('TRAIN_CREATE', 'TRAIN_UPDATE', 'SCHEDULE_MANAGE')],
  },
  { path: 'manage/fares', component: FaresPage, canActivate: [requires('FARE_MANAGE')] },
  { path: 'manage/refunds', component: RefundsPage, canActivate: [requires('PAYMENT_READ')] },
  { path: 'manage/reports', component: ReportsPage, canActivate: [requires('REPORT_READ')] },
  { path: 'manage/users', component: UsersPage, canActivate: [requires('USER_READ')] },
  { path: 'manage/roles', component: RolesPage, canActivate: [requires('ROLE_READ')] },
  { path: 'manage/api-rules', component: ApiRulesPage, canActivate: [requires('ENDPOINT_READ')] },
  { path: 'manage/audit', component: AuditPage, canActivate: [requires('AUDIT_READ')] },
  { path: '**', redirectTo: '' },
];
