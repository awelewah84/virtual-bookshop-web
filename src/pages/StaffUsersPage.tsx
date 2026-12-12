import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { RowActionsMenu } from '../components/RowActionsMenu'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import {
  activateStaffUser,
  createStaffUser,
  deactivateStaffUser,
  listStaffUsers,
  resetStaffUserPassword,
  updateStaffUser,
} from '../lib/api'
import type { StaffRole, StaffUser } from '../types/api'

const ROLE_LABELS: Record<StaffRole, string> = { SUPER: 'Super', ADMIN: 'Admin', STAFF: 'Staff' }
const formatWhen = (value: unknown) => (value ? new Date(String(value)).toLocaleString('en-GB') : 'Never')
const roleOf = (user: StaffUser): StaffRole => (user.role === 'SUPER' || user.role === 'ADMIN' ? user.role : 'STAFF')

export function StaffUsersPage() {
  const queryClient = useQueryClient()
  const toast = useToast()
  const usersQuery = useQuery({ queryKey: ['staff-users'], queryFn: listStaffUsers })

  const [newFirstName, setNewFirstName] = useState('')
  const [newLastName, setNewLastName] = useState('')
  const [newStaffId, setNewStaffId] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newRole, setNewRole] = useState<StaffRole>('STAFF')
  const [editing, setEditing] = useState<{
    user: StaffUser
    staffId: string
    firstName: string
    lastName: string
    email: string
    role: StaffRole
  } | null>(null)
  const [resetting, setResetting] = useState<{ staffId: string; name: string } | null>(null)
  const { canAdmin, isSuper, profile } = useAuth()
  // Only a Super account can hand out or change the Super role.
  const roleChoices: StaffRole[] = isSuper ? ['STAFF', 'ADMIN', 'SUPER'] : ['STAFF', 'ADMIN']
  const [resetPassword, setResetPassword] = useState('')

  const createMutation = useMutation({
    mutationFn: createStaffUser,
    onSuccess: async () => {
      setNewFirstName('')
      setNewLastName('')
      setNewStaffId('')
      setNewPassword('')
      setNewEmail('')
      setNewRole('STAFF')
      toast.success('Staff user created.')
      await queryClient.invalidateQueries({ queryKey: ['staff-users'] })
    },
    onError: (error) => toast.error(error.message),
  })

  const updateMutation = useMutation({
    mutationFn: async (payload: { staffId: string; firstName: string; lastName: string; email: string; role: StaffRole }) =>
      updateStaffUser(payload.staffId, {
        firstName: payload.firstName.trim(),
        lastName: payload.lastName.trim(),
        email: payload.email.trim(),
        role: payload.role,
      }),
    onSuccess: async () => {
      setEditing(null)
      toast.success('Staff user updated.')
      await queryClient.invalidateQueries({ queryKey: ['staff-users'] })
    },
  })

  const resetMutation = useMutation({
    mutationFn: async (payload: { staffId: string; password: string }) =>
      resetStaffUserPassword(payload.staffId, { password: payload.password }),
    onSuccess: async (_result, payload) => {
      setResetting(null)
      setResetPassword('')
      toast.success(`Password reset for ${payload.staffId}.`)
      await queryClient.invalidateQueries({ queryKey: ['staff-users'] })
    },
  })

  const deactivateMutation = useMutation({
    mutationFn: deactivateStaffUser,
    onSuccess: async () => {
      toast.success('Staff user deactivated.')
      await queryClient.invalidateQueries({ queryKey: ['staff-users'] })
    },
    onError: (error) => toast.error(error.message),
  })

  const activateMutation = useMutation({
    mutationFn: activateStaffUser,
    onSuccess: async () => {
      toast.success('Staff user activated.')
      await queryClient.invalidateQueries({ queryKey: ['staff-users'] })
    },
    onError: (error) => toast.error(error.message),
  })

  return (
    <div className="panel-grid">
      {!canAdmin && (
        <section className="panel panel-span-full">
          <h2>Staff Users</h2>
          <p className="panel-note">
            Only Admin and Super accounts can add staff, reset passwords or change roles. You are signed in as{' '}
            <strong>{ROLE_LABELS[roleOf(profile ?? {})]}</strong>.
          </p>
        </section>
      )}

      {canAdmin && (
      <section className="panel panel-span-full">
        <h2>Create Staff User</h2>
        <p className="panel-note">Staff sell and take payments. Admin and Super can also reload stock and clear reports.</p>

        <form
          className="staff-create-form"
          onSubmit={(event) => {
            event.preventDefault()
            const firstName = newFirstName.trim()
            const lastName = newLastName.trim()
            const staffId = newStaffId.trim()
            const password = newPassword.trim()

            if (!firstName || !staffId || !password) {
              toast.error('First name, staff ID, and password are required.')
              return
            }

            createMutation.mutate({ firstName, lastName, staffId, password, email: newEmail.trim() || undefined, role: newRole })
          }}
        >
          <label className="field">
            <span>First name</span>
            <input
              value={newFirstName}
              autoComplete="off"
              onChange={(event) => setNewFirstName(event.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Last name</span>
            <input value={newLastName} autoComplete="off" onChange={(event) => setNewLastName(event.target.value)} />
          </label>

          <label className="field">
            <span>Staff ID</span>
            <input
              value={newStaffId}
              autoComplete="off"
              placeholder="e.g. j.smith"
              onChange={(event) => setNewStaffId(event.target.value)}
              required
            />
          </label>

          <label className="field">
            <span>Password or PIN</span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </label>

          <label className="field staff-create-email">
            <span>Email (optional)</span>
            <input type="email" autoComplete="off" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
          </label>

          <label className="field">
            <span>Role</span>
            <select value={newRole} onChange={(event) => setNewRole(event.target.value as StaffRole)}>
              {roleChoices.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className="staff-create-submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Creating...' : 'Create User'}
          </button>
        </form>
        <p className="panel-note staff-create-hint">
          Password: a PIN of at least 6 digits, or at least 8 characters with letters and numbers.
        </p>
      </section>
      )}

      <section className="panel panel-span-full">
        <h2>Staff Users</h2>
        <p className="panel-note">Current staff directory and account status.</p>

        {usersQuery.isError && <div className="error-banner">{usersQuery.error.message}</div>}

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Staff ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Last Login</th>
                {canAdmin && <th className="staff-actions-head"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {(usersQuery.data ?? []).length === 0 && (
                <tr>
                  <td colSpan={canAdmin ? 7 : 6}>No staff users found.</td>
                </tr>
              )}

              {(usersQuery.data ?? []).map((user, index) => {
                const staffId = String(user.staffId ?? `staff-${index}`)
                const isActive = Boolean(user.isActive)
                const lastLogin = user.lastLogin ? new Date(String(user.lastLogin)).toLocaleString() : '-'
                const firstName = String(user.firstName ?? '').trim()
                const lastName = String(user.lastName ?? '').trim()
                const displayName = `${firstName} ${lastName}`.trim() || '-'
                const role = roleOf(user)
                const mayManage = isSuper || role !== 'SUPER'

                return (
                  <tr key={staffId}>
                    <td>{staffId}</td>
                    <td>{displayName}</td>
                    <td className="staff-email">{user.email ? String(user.email) : '-'}</td>
                    <td>
                      <span className={`role-badge role-${role.toLowerCase()}`}>{ROLE_LABELS[role]}</span>
                    </td>
                    <td>{isActive ? 'Active' : 'Inactive'}</td>
                    <td>{lastLogin}</td>
                    {canAdmin && (
                    <td className="staff-actions">
                      {mayManage ? (
                        <RowActionsMenu
                          label={`Actions for ${staffId}`}
                          actions={[
                            {
                              label: 'Edit details',
                              onSelect: () => {
                                updateMutation.reset()
                                setEditing({ user, staffId, firstName, lastName, email: String(user.email ?? ''), role })
                              },
                            },
                            {
                              label: 'Reset password',
                              onSelect: () => {
                                resetMutation.reset()
                                setResetPassword('')
                                setResetting({ staffId, name: displayName })
                              },
                            },
                            isActive
                              ? {
                                  label: 'Deactivate',
                                  danger: true,
                                  disabled: deactivateMutation.isPending,
                                  onSelect: () => deactivateMutation.mutate(staffId),
                                }
                              : {
                                  label: 'Activate',
                                  disabled: activateMutation.isPending,
                                  onSelect: () => activateMutation.mutate(staffId),
                                },
                          ]}
                        />
                      ) : (
                        <small>Super only</small>
                      )}
                    </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      {resetting && (
        <div className="modal-backdrop" role="presentation" onClick={() => setResetting(null)}>
          <section
            className="panel modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label={`Reset password for ${resetting.staffId}`}
            onClick={(event) => event.stopPropagation()}
          >
            <h2>Reset password</h2>
            <p className="panel-note">
              For <strong>{resetting.name}</strong> ({resetting.staffId}). Use a PIN of at least 6 digits, or a password
              of at least 8 characters with letters and numbers.
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                resetMutation.mutate({ staffId: resetting.staffId, password: resetPassword.trim() })
              }}
            >
              <label className="field">
                <span>New password or PIN</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={resetPassword}
                  onChange={(event) => setResetPassword(event.target.value)}
                  required
                />
              </label>

              {resetMutation.isError && <div className="error-banner">{resetMutation.error.message}</div>}

              <div className="reservation-actions">
                <button type="submit" disabled={resetMutation.isPending || !resetPassword.trim()}>
                  {resetMutation.isPending ? 'Saving...' : 'Reset password'}
                </button>
                <button type="button" className="ghost" onClick={() => setResetting(null)}>
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editing && (
        <div className="modal-backdrop" role="presentation" onClick={() => setEditing(null)}>
          <section
            className="panel modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label={`Edit ${editing.staffId}`}
            onClick={(event) => event.stopPropagation()}
          >
            <h2>Edit {editing.staffId}</h2>

            <dl className="detail-list staff-detail-list">
              <div>
                <dt>Staff ID</dt>
                <dd>{editing.staffId}</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd>{editing.user.isActive ? 'Active' : 'Inactive'}</dd>
              </div>
              <div>
                <dt>Last login</dt>
                <dd>{formatWhen(editing.user.lastLogin)}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatWhen(editing.user.createdAt)}</dd>
              </div>
            </dl>

            <form
              onSubmit={(event) => {
                event.preventDefault()
                updateMutation.mutate(editing)
              }}
            >
              <label className="field">
                <span>First name</span>
                <input
                  value={editing.firstName}
                  required
                  onChange={(event) => setEditing({ ...editing, firstName: event.target.value })}
                />
              </label>

              <label className="field">
                <span>Last name</span>
                <input
                  value={editing.lastName}
                  onChange={(event) => setEditing({ ...editing, lastName: event.target.value })}
                />
              </label>

              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  value={editing.email}
                  onChange={(event) => setEditing({ ...editing, email: event.target.value })}
                />
              </label>

              <label className="field">
                <span>Role</span>
                <select
                  value={editing.role}
                  onChange={(event) => setEditing({ ...editing, role: event.target.value as StaffRole })}
                >
                  {roleChoices.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </label>
              <p className="panel-note">
                Admin and Super can reload stock, clear the previous report and manage staff. Only Super can make
                another Super.
              </p>

              {updateMutation.isError && <div className="error-banner">{updateMutation.error.message}</div>}

              <div className="reservation-actions">
                <button type="submit" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? 'Saving...' : 'Save'}
                </button>
                <button type="button" className="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
