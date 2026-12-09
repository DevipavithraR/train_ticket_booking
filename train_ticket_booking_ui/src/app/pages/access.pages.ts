import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api } from '../core/api';
import { Auth } from '../core/auth';
import { Loadable } from '../core/loadable';
import { ApiRule, AuditEntry, Permission, Role, Station, User } from '../core/models';
import { Async, Card, CellDef, Column, DataTable, Field, Modal, PageHeader, StatusChip } from '../design-system';

/** Groups permissions by module, filtered by a search string (matches code, name or module). */
export function groupPermissions(list: readonly Permission[], query: string): { module: string; items: Permission[] }[] {
  const q = query.trim().toLowerCase();
  const map = new Map<string, Permission[]>();
  for (const p of list) {
    if (q && !`${p.permissionCode} ${p.permissionName} ${p.moduleName}`.toLowerCase().includes(q)) continue;
    const key = p.moduleName || 'Other';
    map.set(key, [...(map.get(key) ?? []), p]);
  }
  return [...map].sort(([a], [b]) => a.localeCompare(b)).map(([module, items]) => ({ module, items }));
}

/** Permission checkboxes grouped by module, with a search box. The parent owns what "toggled" does. */
@Component({
  selector: 'app-permission-matrix',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="field" style="max-width:22rem;margin-bottom:var(--space-3)">
      <span class="field-label">Search permissions</span>
      <input class="input" type="search" placeholder="Code, name or module" [ngModel]="query()" (ngModelChange)="query.set($event)" name="permsearch" />
    </label>
    <p class="muted" role="status">{{ shown() }} of {{ permissions().length }} permissions shown, {{ granted().length }} granted</p>
    <div class="stack">
      @for (g of groups(); track g.module) {
        <fieldset class="perm-group">
          <legend>{{ g.module }} <span class="muted">({{ countGranted(g.items) }}/{{ g.items.length }})</span></legend>
          <div class="perm-grid">
            @for (p of g.items; track p.permissionId) {
              <label class="check" [attr.title]="p.permissionName">
                <input type="checkbox" [checked]="granted().includes(p.permissionId)" [disabled]="disabled()" (change)="toggled.emit({ permission: p, checked: $any($event.target).checked, box: $any($event.target) })" />
                <span>{{ p.permissionCode }}</span>
              </label>
            }
          </div>
        </fieldset>
      } @empty { <p class="muted">No permissions match "{{ query() }}".</p> }
    </div>
  `,
})
export class PermissionMatrix {
  readonly permissions = input.required<Permission[]>();
  readonly granted = input<number[]>([]);
  readonly disabled = input(false);
  readonly toggled = output<{ permission: Permission; checked: boolean; box: HTMLInputElement }>();
  protected readonly query = signal('');
  protected readonly groups = computed(() => groupPermissions(this.permissions(), this.query()));
  protected readonly shown = computed(() => this.groups().reduce((n, g) => n + g.items.length, 0));
  protected countGranted(items: Permission[]) {
    return items.filter((p) => this.granted().includes(p.permissionId)).length;
  }
}

@Component({
  imports: [FormsModule, PageHeader, Async, DataTable, CellDef, Card],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Users" description="Account status, roles and the stations a staff member can see." [crumbs]="[{ label: 'Access' }, { label: 'Users' }]" />
    <div class="stack">
      <ui-card>
        <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyIcon="users" emptyTitle="No users">
          <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="Users" [searchable]="true" [pageSize]="10">
            <ng-template uiCell="status" let-u>
              <select class="select select-sm" [attr.aria-label]="'Status of ' + u.fullName" [ngModel]="u.status" (ngModelChange)="setStatus(u, $event)" [disabled]="!auth.can('USER_UPDATE') || u.userId === auth.user()?.userId">
                <option>ACTIVE</option><option>INACTIVE</option><option>BLOCKED</option>
              </select>
            </ng-template>
            <ng-template uiCell="actions" let-u><button type="button" class="btn btn-secondary btn-sm" [attr.aria-label]="'Roles and stations for ' + u.fullName" (click)="open(u)">Roles and stations</button></ng-template>
          </ui-data-table>
        </ui-async>
      </ui-card>

      @if (selected(); as u) {
        <ui-card [title]="u.fullName">
          <div class="stack">
            @if (auth.can('USER_ROLE_READ') && auth.can('ROLE_READ')) {
              <fieldset><legend>Roles</legend>
                <div class="cluster">
                  @for (role of roles(); track role.roleId) {
                    <label class="check"><input type="checkbox" [checked]="userRoles().includes(role.roleId)" [disabled]="!auth.can('USER_ROLE_ASSIGN')" (change)="toggleRole(u, role, $event)" />{{ role.roleName }}</label>
                  }
                </div>
              </fieldset>
            }
            @if (auth.can('USER_UPDATE')) {
              <fieldset><legend>Assigned stations</legend>
                <div class="perm-grid">
                  @for (s of stations(); track s.stationId) { <label class="check"><input type="checkbox" [name]="'st' + s.stationId" [(ngModel)]="assigned[s.stationId]" />{{ s.stationName }}</label> }
                </div>
              </fieldset>
              <div><button type="button" class="btn btn-primary" (click)="saveStations(u)">Save stations</button></div>
            }
          </div>
        </ui-card>
      }
    </div>
  `,
})
export class UsersPage {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly data = new Loadable<User[]>(() => this.api.get<User[]>('/api/users', { quiet: true }));
  protected readonly roles = signal<Role[]>([]);
  protected readonly stations = signal<Station[]>([]);
  protected readonly selected = signal<User | null>(null);
  protected readonly userRoles = signal<number[]>([]);
  protected assigned: Record<number, boolean> = {};
  protected readonly columns: Column<User>[] = [
    { key: 'fullName', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'status', label: 'Status' }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
    if (this.auth.can('ROLE_READ')) void this.api.get<Role[]>('/api/roles').then((r) => this.roles.set(r)).catch(() => undefined);
    if (this.auth.can('STATION_READ')) void this.api.get<Station[]>('/api/stations').then((s) => this.stations.set(s)).catch(() => undefined);
  }

  protected async open(user: User) {
    if (this.auth.can('USER_ROLE_READ')) await this.loadRoles(user);
    const ids = await this.api.get<number[]>(`/api/users/${user.userId}/stations`);
    this.assigned = Object.fromEntries(ids.map((id) => [id, true]));
    this.selected.set(user);
  }

  protected async setStatus(user: User, status: string) {
    try {
      await this.api.change('PUT', `/api/users/${user.userId}/status`, { status });
    } catch { /* toast */ } finally {
      await this.data.load();
    }
  }

  protected async toggleRole(user: User, role: Role, event: Event) {
    const box = event.target as HTMLInputElement;
    try {
      if (box.checked) await this.api.change('POST', `/api/users/${user.userId}/roles`, { roleId: role.roleId });
      else await this.api.change('DELETE', `/api/users/${user.userId}/roles/${role.roleId}`);
    } catch {
      box.checked = !box.checked; // the server refused
    }
    await this.loadRoles(user);
  }

  protected async saveStations(user: User) {
    const stationIds = Object.keys(this.assigned).map(Number).filter((id) => this.assigned[id]);
    await this.api.change('PUT', `/api/users/${user.userId}/stations`, { stationIds }).catch(() => undefined);
  }

  private async loadRoles(user: User) {
    const roles = await this.api.get<Role[]>(`/api/users/${user.userId}/roles`);
    this.userRoles.set(roles.map((r) => r.roleId));
  }
}

@Component({
  imports: [FormsModule, PageHeader, Async, DataTable, CellDef, Card, Field, PermissionMatrix],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Roles" description="Roles bundle permissions. Select a role to see and change what it grants." [crumbs]="[{ label: 'Access' }, { label: 'Roles' }]" />
    <div class="stack">
      <ui-card>
        <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyIcon="shield" emptyTitle="No roles">
          <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="Roles" [pageSize]="10">
            <ng-template uiCell="status" let-r>
              <label class="check"><input type="checkbox" [checked]="r.status" [disabled]="!auth.can('ROLE_UPDATE')" (change)="setActive(r, $event)" />{{ r.status ? 'Active' : 'Inactive' }}</label>
            </ng-template>
            <ng-template uiCell="actions" let-r><button type="button" class="btn btn-secondary btn-sm" [attr.aria-label]="'Permissions of ' + r.roleName" (click)="open(r)">Permissions</button></ng-template>
          </ui-data-table>
        </ui-async>
        @if (auth.can('ROLE_CREATE')) {
          <form class="cluster-end" style="margin-top:var(--space-4)" #form="ngForm" (ngSubmit)="createRole()">
            <ui-field label="New role code" hint="Capitals, digits and underscore" [required]="true"><input class="input" name="code" required pattern="[A-Z][A-Z0-9_]*" [(ngModel)]="newRole.roleCode" /></ui-field>
            <ui-field label="Name" [required]="true"><input class="input" name="name" required [(ngModel)]="newRole.roleName" /></ui-field>
            <button class="btn btn-primary" [disabled]="form.invalid">Create role</button>
          </form>
        }
      </ui-card>

      @if (selected(); as role) {
        <ui-card [title]="'Permissions of ' + role.roleName">
          <app-permission-matrix [permissions]="permissions()" [granted]="granted()" [disabled]="!auth.can('PERMISSION_ASSIGN')" (toggled)="toggle(role, $event.permission, $event.checked, $event.box)" />
        </ui-card>
      }

      @if (auth.can('PERMISSION_CREATE')) {
        <ui-card title="New permission">
          <form class="cluster-end" #pf="ngForm" (ngSubmit)="createPermission()">
            <ui-field label="Code" [required]="true"><input class="input" name="pcode" required pattern="[A-Z][A-Z0-9_]*" [(ngModel)]="newPermission.permissionCode" /></ui-field>
            <ui-field label="Name" [required]="true"><input class="input" name="pname" required [(ngModel)]="newPermission.permissionName" /></ui-field>
            <ui-field label="Module" [required]="true"><input class="input" name="pmodule" required [(ngModel)]="newPermission.moduleName" /></ui-field>
            <button class="btn btn-primary" [disabled]="pf.invalid">Create permission</button>
          </form>
        </ui-card>
      }
    </div>
  `,
})
export class RolesPage {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly data = new Loadable<Role[]>(() => this.api.get<Role[]>('/api/roles', { quiet: true }));
  protected readonly permissions = signal<Permission[]>([]);
  protected readonly selected = signal<Role | null>(null);
  protected readonly granted = signal<number[]>([]);
  protected newRole = { roleCode: '', roleName: '' };
  protected newPermission = { permissionCode: '', permissionName: '', moduleName: '' };
  protected readonly columns: Column<Role>[] = [
    { key: 'roleCode', label: 'Code' }, { key: 'roleName', label: 'Name' }, { key: 'status', label: 'Active', value: (r) => (r.status ? 'Active' : 'Inactive') }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
    void this.loadPermissions();
  }

  protected async open(role: Role) {
    await this.loadGranted(role);
    this.selected.set(role);
  }

  protected async createRole() {
    try {
      await this.api.change('POST', '/api/roles', this.newRole);
      this.newRole = { roleCode: '', roleName: '' };
      await this.data.load();
    } catch { /* toast */ }
  }

  protected async createPermission() {
    try {
      await this.api.change('POST', '/api/permissions', this.newPermission);
      this.newPermission = { permissionCode: '', permissionName: '', moduleName: '' };
      await this.loadPermissions();
    } catch { /* toast */ }
  }

  protected async setActive(role: Role, event: Event) {
    const status = (event.target as HTMLInputElement).checked;
    try {
      await this.api.change('PUT', `/api/roles/${role.roleId}`, { roleName: role.roleName, description: role.description, status });
    } catch { /* toast */ } finally {
      await this.data.load();
    }
  }

  protected async toggle(role: Role, permission: Permission, checked: boolean, box: HTMLInputElement) {
    try {
      if (checked) await this.api.change('POST', `/api/roles/${role.roleId}/permissions`, { permissionIds: [permission.permissionId] });
      else await this.api.change('DELETE', `/api/roles/${role.roleId}/permissions/${permission.permissionId}`);
    } catch {
      box.checked = !checked; // the server refused
    }
    await this.loadGranted(role);
  }

  private async loadPermissions() {
    if (this.auth.can('PERMISSION_READ')) this.permissions.set(await this.api.get<Permission[]>('/api/permissions').catch(() => []));
  }

  private async loadGranted(role: Role) {
    const list = await this.api.get<Permission[]>(`/api/roles/${role.roleId}/permissions`);
    this.granted.set(list.map((p) => p.permissionId));
  }
}

@Component({
  imports: [FormsModule, PageHeader, Async, DataTable, CellDef, Card, StatusChip, Modal, PermissionMatrix],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="API rules" description="A caller needs any one of the listed permissions. A rule with none denies everyone." [crumbs]="[{ label: 'Access' }, { label: 'API rules' }]" />
    <ui-card>
      <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyTitle="No API rules">
        <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="API rules" [searchable]="true" [pageSize]="15">
          <ng-template uiCell="endpoint" let-r><strong class="mono">{{ r.httpMethod }}</strong> <span class="mono" style="word-break:break-all">{{ r.urlPattern }}</span><br /><span class="muted">{{ r.endpointName }}</span></ng-template>
          <ng-template uiCell="status" let-r>@if (r.isPublic) { <ui-status-chip status="ACTIVE" /> } @else { <ui-status-chip [status]="r.status ? 'ACTIVE' : 'INACTIVE'" /> }</ng-template>
          <ng-template uiCell="perms" let-r>@if (r.isPublic) { <span class="muted">Public</span> } @else { {{ r.permissionIds.length }} permission{{ r.permissionIds.length === 1 ? '' : 's' }} }</ng-template>
          <ng-template uiCell="actions" let-r>@if (!r.isPublic) { <button type="button" class="btn btn-secondary btn-sm" [attr.aria-label]="'Edit rule ' + r.endpointName" (click)="edit(r)">{{ auth.can('ENDPOINT_MANAGE') ? 'Edit' : 'View' }}</button> }</ng-template>
        </ui-data-table>
      </ui-async>
    </ui-card>

    <ui-modal [open]="!!editing()" [title]="editing()?.endpointName ?? 'API rule'" (closed)="editing.set(null)">
      @if (editing(); as r) {
        <div class="stack" style="min-width:0">
          <p class="mono" style="margin:0;word-break:break-all"><strong>{{ r.httpMethod }}</strong> {{ r.urlPattern }}</p>
          <label class="check"><input type="checkbox" name="active" [disabled]="!auth.can('ENDPOINT_MANAGE')" [(ngModel)]="draftStatus" />Rule is active</label>
          <app-permission-matrix [permissions]="permissions()" [granted]="draftIds()" [disabled]="!auth.can('ENDPOINT_MANAGE')" (toggled)="toggle($event.permission.permissionId, $event.checked)" />
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-secondary" (click)="editing.set(null)">Close</button>
          @if (auth.can('ENDPOINT_MANAGE')) { <button type="button" class="btn btn-primary" (click)="save(r)">Save rule</button> }
        </div>
      }
    </ui-modal>
  `,
})
export class ApiRulesPage {
  private readonly api = inject(Api);
  protected readonly auth = inject(Auth);
  protected readonly data = new Loadable<ApiRule[]>(() => this.api.get<ApiRule[]>('/api/endpoints', { quiet: true }));
  protected readonly permissions = signal<Permission[]>([]);
  protected readonly editing = signal<ApiRule | null>(null);
  protected readonly draftIds = signal<number[]>([]);
  protected draftStatus = true;
  protected readonly columns: Column<ApiRule>[] = [
    { key: 'endpoint', label: 'Endpoint', value: (r) => `${r.httpMethod} ${r.urlPattern} ${r.endpointName}` },
    { key: 'status', label: 'Active', value: (r) => (r.status ? 'Active' : 'Inactive') },
    { key: 'perms', label: 'Permissions', value: (r) => r.permissionIds.length, numeric: true }, { key: 'actions', label: '', sortable: false },
  ];

  constructor() {
    void this.data.load();
    if (this.auth.can('PERMISSION_READ')) void this.api.get<Permission[]>('/api/permissions').then((p) => this.permissions.set(p)).catch(() => undefined);
  }

  protected edit(rule: ApiRule) {
    this.draftIds.set([...rule.permissionIds]);
    this.draftStatus = rule.status;
    this.editing.set(rule);
  }

  protected toggle(id: number, checked: boolean) {
    this.draftIds.update((l) => (checked ? [...l, id] : l.filter((x) => x !== id)));
  }

  protected async save(rule: ApiRule) {
    try {
      await this.api.change('PUT', `/api/endpoints/${rule.endpointId}`, { status: this.draftStatus, permissionIds: this.draftIds() });
      this.editing.set(null);
      await this.data.load();
    } catch { /* toast */ }
  }
}

@Component({
  imports: [DatePipe, PageHeader, Async, DataTable, CellDef, Card],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ui-page-header title="Audit log" description="Who changed what, newest first." [crumbs]="[{ label: 'Access' }, { label: 'Audit log' }]" />
    <ui-card>
      <ui-async [state]="data.state()" [error]="data.error()" (retry)="data.load()" emptyIcon="activity" emptyTitle="Nothing recorded yet" emptyText="Changes to users, roles and rules are recorded here.">
        <ui-data-table [columns]="columns" [rows]="data.data() ?? []" caption="Audit log" [searchable]="true" [pageSize]="15" [defaultSort]="{ key: 'createdAt', dir: 'desc' }">
          <ng-template uiCell="createdAt" let-a><time [attr.datetime]="a.createdAt">{{ a.createdAt | date: 'd MMM y, HH:mm' }}</time></ng-template>
          <ng-template uiCell="oldValue" let-a><span style="word-break:break-word">{{ a.oldValue }}</span></ng-template>
          <ng-template uiCell="newValue" let-a><span style="word-break:break-word">{{ a.newValue }}</span></ng-template>
        </ui-data-table>
      </ui-async>
    </ui-card>
  `,
})
export class AuditPage {
  private readonly api = inject(Api);
  protected readonly data = new Loadable<AuditEntry[]>(() => this.api.get<AuditEntry[]>('/api/audit', { quiet: true }));
  protected readonly columns: Column<AuditEntry>[] = [
    { key: 'createdAt', label: 'When' }, { key: 'userEmail', label: 'Who' }, { key: 'action', label: 'Action' },
    { key: 'target', label: 'Target', value: (a) => `${a.entityType} ${a.entityId}` }, { key: 'oldValue', label: 'Before' }, { key: 'newValue', label: 'After' },
  ];

  constructor() {
    void this.data.load();
  }
}
