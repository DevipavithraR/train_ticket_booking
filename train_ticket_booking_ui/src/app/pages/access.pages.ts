import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { ApiRule, AuditEntry, Permission, Role, Station, User } from '../core/models';

@Component({
  imports: [FormsModule],
  template: `
    <div class="card table-wrap">
      <h1>Users</h1>
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Status</th><th></th></tr></thead>
        <tbody>
          @for (u of users(); track u.userId) {
            <tr><td>{{ u.fullName }}</td><td>{{ u.email }}</td>
              <td>
                <select aria-label="Status" [ngModel]="u.status" (ngModelChange)="setStatus(u, $event)" [disabled]="!auth.can('USER_UPDATE') || u.userId === auth.user()?.userId">
                  <option>ACTIVE</option><option>INACTIVE</option><option>BLOCKED</option>
                </select>
              </td>
              <td><button class="secondary" (click)="open(u)">Roles and stations</button></td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (selected(); as u) {
      <div class="card">
        <h2>{{ u.fullName }}</h2>
        @if (auth.can('USER_ROLE_READ') && auth.can('ROLE_READ')) {
          <h2>Roles</h2>
          <div class="chips">
            @for (role of roles(); track role.roleId) {
              <label class="check">
                <input type="checkbox" [checked]="userRoles().includes(role.roleId)" [disabled]="!auth.can('USER_ROLE_ASSIGN')" (change)="toggleRole(u, role, $event)" />
                {{ role.roleName }}
              </label>
            }
          </div>
        }
        @if (auth.can('USER_UPDATE')) {
          <h2>Assigned stations</h2>
          <div class="chips">
            @for (s of stations(); track s.stationId) {
              <label class="check"><input type="checkbox" [(ngModel)]="assigned[s.stationId]" /> {{ s.stationName }}</label>
            }
          </div>
          <p><button (click)="saveStations(u)">Save stations</button></p>
        }
      </div>
    }
  `,
})
export class UsersPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly users = signal<User[]>([]);
  readonly roles = signal<Role[]>([]);
  readonly stations = signal<Station[]>([]);
  readonly selected = signal<User | null>(null);
  readonly userRoles = signal<number[]>([]);
  assigned: Record<number, boolean> = {};

  async ngOnInit() {
    await this.load();
    if (this.auth.can('ROLE_READ')) this.roles.set(await this.api.get<Role[]>('/api/roles'));
    if (this.auth.can('STATION_READ')) this.stations.set(await this.api.get<Station[]>('/api/stations'));
  }

  async open(user: User) {
    if (this.auth.can('USER_ROLE_READ')) await this.loadRoles(user);
    const ids = await this.api.get<number[]>(`/api/users/${user.userId}/stations`);
    this.assigned = Object.fromEntries(ids.map((id) => [id, true]));
    this.selected.set(user);
  }

  async setStatus(user: User, status: string) {
    try {
      await this.api.change('PUT', `/api/users/${user.userId}/status`, { status });
    } finally {
      await this.load();
    }
  }

  async toggleRole(user: User, role: Role, event: Event) {
    const box = event.target as HTMLInputElement;
    try {
      if (box.checked) {
        await this.api.change('POST', `/api/users/${user.userId}/roles`, { roleId: role.roleId });
      } else {
        await this.api.change('DELETE', `/api/users/${user.userId}/roles/${role.roleId}`);
      }
    } catch {
      box.checked = !box.checked; // the server refused
    }
    await this.loadRoles(user);
  }

  async saveStations(user: User) {
    const stationIds = Object.keys(this.assigned).map(Number).filter((id) => this.assigned[id]);
    await this.api.change('PUT', `/api/users/${user.userId}/stations`, { stationIds });
  }

  private async load() {
    this.users.set(await this.api.get<User[]>('/api/users'));
  }

  private async loadRoles(user: User) {
    const roles = await this.api.get<Role[]>(`/api/users/${user.userId}/roles`);
    this.userRoles.set(roles.map((r) => r.roleId));
  }
}

@Component({
  imports: [FormsModule],
  template: `
    <div class="card">
      <h1>Roles</h1>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Code</th><th>Name</th><th>Active</th><th></th></tr></thead>
          <tbody>
            @for (r of roles(); track r.roleId) {
              <tr><td>{{ r.roleCode }}</td><td>{{ r.roleName }}</td>
                <td><input type="checkbox" [checked]="r.status" [disabled]="!auth.can('ROLE_UPDATE')" (change)="setActive(r, $event)" [attr.aria-label]="'Active: ' + r.roleName" /></td>
                <td><button class="secondary" (click)="open(r)">Permissions</button></td></tr>
            }
          </tbody>
        </table>
      </div>
      @if (auth.can('ROLE_CREATE')) {
        <form class="row" #form="ngForm" (ngSubmit)="createRole()">
          <label>New role code <input name="code" required pattern="[A-Z][A-Z0-9_]*" [(ngModel)]="newRole.roleCode" /></label>
          <label>Name <input name="name" required [(ngModel)]="newRole.roleName" /></label>
          <button [disabled]="form.invalid">Create role</button>
        </form>
      }
    </div>

    @if (selected(); as role) {
      <div class="card">
        <h2>Permissions of {{ role.roleName }}</h2>
        <div class="chips">
          @for (p of permissions(); track p.permissionId) {
            <label class="check">
              <input type="checkbox" [checked]="granted().includes(p.permissionId)" [disabled]="!auth.can('PERMISSION_ASSIGN')" (change)="toggle(role, p, $event)" />
              {{ p.permissionCode }}
            </label>
          }
        </div>
      </div>
    }

    @if (auth.can('PERMISSION_CREATE')) {
      <form class="card" #form="ngForm" (ngSubmit)="createPermission()">
        <h2>New permission</h2>
        <div class="row">
          <label>Code <input name="code" required pattern="[A-Z][A-Z0-9_]*" [(ngModel)]="newPermission.permissionCode" /></label>
          <label>Name <input name="name" required [(ngModel)]="newPermission.permissionName" /></label>
          <label>Module <input name="module" required [(ngModel)]="newPermission.moduleName" /></label>
          <button [disabled]="form.invalid">Create permission</button>
        </div>
      </form>
    }
  `,
})
export class RolesPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly roles = signal<Role[]>([]);
  readonly permissions = signal<Permission[]>([]);
  readonly selected = signal<Role | null>(null);
  readonly granted = signal<number[]>([]);
  newRole = { roleCode: '', roleName: '' };
  newPermission = { permissionCode: '', permissionName: '', moduleName: '' };

  async ngOnInit() {
    await this.load();
    await this.loadPermissions();
  }

  async open(role: Role) {
    await this.loadGranted(role);
    this.selected.set(role);
  }

  async createRole() {
    await this.api.change('POST', '/api/roles', this.newRole);
    this.newRole = { roleCode: '', roleName: '' };
    await this.load();
  }

  async createPermission() {
    await this.api.change('POST', '/api/permissions', this.newPermission);
    this.newPermission = { permissionCode: '', permissionName: '', moduleName: '' };
    await this.loadPermissions();
  }

  async setActive(role: Role, event: Event) {
    const status = (event.target as HTMLInputElement).checked;
    try {
      await this.api.change('PUT', `/api/roles/${role.roleId}`, {
        roleName: role.roleName,
        description: role.description,
        status,
      });
    } finally {
      await this.load();
    }
  }

  async toggle(role: Role, permission: Permission, event: Event) {
    const box = event.target as HTMLInputElement;
    try {
      if (box.checked) {
        await this.api.change('POST', `/api/roles/${role.roleId}/permissions`, {
          permissionIds: [permission.permissionId],
        });
      } else {
        await this.api.change('DELETE', `/api/roles/${role.roleId}/permissions/${permission.permissionId}`);
      }
    } catch {
      box.checked = !box.checked; // the server refused
    }
    await this.loadGranted(role);
  }

  private async load() {
    this.roles.set(await this.api.get<Role[]>('/api/roles'));
  }

  private async loadPermissions() {
    if (this.auth.can('PERMISSION_READ')) {
      this.permissions.set(await this.api.get<Permission[]>('/api/permissions'));
    }
  }

  private async loadGranted(role: Role) {
    const list = await this.api.get<Permission[]>(`/api/roles/${role.roleId}/permissions`);
    this.granted.set(list.map((p) => p.permissionId));
  }
}

@Component({
  imports: [FormsModule],
  template: `
    <div class="card table-wrap">
      <h1>API rules</h1>
      <p class="muted">A caller needs any one of the listed permissions. A rule with none denies everyone.</p>
      <table>
        <thead><tr><th>Endpoint</th><th>Active</th><th>Permissions</th><th></th></tr></thead>
        <tbody>
          @for (r of rules(); track r.endpointId) {
            <tr>
              <td><strong>{{ r.httpMethod }}</strong> {{ r.urlPattern }}<br /><span class="muted">{{ r.endpointName }}</span></td>
              @if (r.isPublic) {
                <td>Yes</td><td class="muted">Public</td><td></td>
              } @else {
                <td><input type="checkbox" [(ngModel)]="r.status" [disabled]="!auth.can('ENDPOINT_MANAGE')" [attr.aria-label]="'Active: ' + r.endpointName" /></td>
                <td>
                  <select multiple size="3" [(ngModel)]="r.permissionIds" [disabled]="!auth.can('ENDPOINT_MANAGE')" [attr.aria-label]="'Permissions: ' + r.endpointName">
                    @for (p of permissions(); track p.permissionId) { <option [ngValue]="p.permissionId">{{ p.permissionCode }}</option> }
                  </select>
                </td>
                <td>@if (auth.can('ENDPOINT_MANAGE')) { <button (click)="save(r)">Save</button> }</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class ApiRulesPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  readonly rules = signal<ApiRule[]>([]);
  readonly permissions = signal<Permission[]>([]);

  async ngOnInit() {
    if (this.auth.can('PERMISSION_READ')) {
      this.permissions.set(await this.api.get<Permission[]>('/api/permissions'));
    }
    this.rules.set(await this.api.get<ApiRule[]>('/api/endpoints'));
  }

  async save(rule: ApiRule) {
    await this.api.change('PUT', `/api/endpoints/${rule.endpointId}`, {
      status: rule.status,
      permissionIds: rule.permissionIds,
    });
  }
}

@Component({
  imports: [DatePipe],
  template: `
    <div class="card table-wrap">
      <h1>Audit log</h1>
      <table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Before</th><th>After</th></tr></thead>
        <tbody>
          @for (a of entries(); track a.auditId) {
            <tr><td>{{ a.createdAt | date: 'd MMM, HH:mm' }}</td><td>{{ a.userEmail }}</td><td>{{ a.action }}</td><td>{{ a.entityType }} {{ a.entityId }}</td><td>{{ a.oldValue }}</td><td>{{ a.newValue }}</td></tr>
          } @empty {
            <tr><td colspan="6" class="muted">Nothing recorded yet.</td></tr>
          }
        </tbody>
      </table>
    </div>
  `,
})
export class AuditPage implements OnInit {
  private readonly api = inject(Api);
  readonly entries = signal<AuditEntry[]>([]);

  async ngOnInit() {
    this.entries.set(await this.api.get<AuditEntry[]>('/api/audit'));
  }
}
