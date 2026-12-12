import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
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
  const [editing, setEditing] = useState<{ staffId: string; email: string; role: StaffRole } | null>(null)
  const { canAdmin, isSuper, profile } = useAuth()
  // Only a Super account can hand out or change the Super role.
  const roleChoices: StaffRole[] = isSuper ? ['STAFF', 'ADMIN', 'SUPER'] : ['STAFF', 'ADMIN']
  const [resetStaffId, setResetStaffId] = useState('')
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
    mutationFn: async (payload: { staffId: string; email: string; role: StaffRole }) =>
      updateStaffUser(payload.staffId, { email: payload.email, role: payload.role }),
    onSuccess: async () => {
      setEditing(null)
      toast.success('Staff user updated.')
      await queryClient.invalidateQueries({ queryKey: ['staff-users'] })
    },
  })

  const resetMutation = useMutation({
    mutationFn: async (payload: { staffId: string; password: string }) =>
      resetStaffUserPassword(payload.staffId, { password: payload.password }),
    onSuccess: async () => {
      setResetStaffId('')
      setResetPassword('')
      toast.success('Staff password reset.')
      await queryClient.invalidateQueries({ queryKey: ['staff-users'] })
    },
    onError: (error) => toast.error(error.message),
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
      <section className="panel">
        <h2>Create Staff User</h2>
        <p className="panel-note">Staff sell and take payments. Admin and Super can also reload stock and clear reports.</p>

        <form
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
            <span>First Name</span>
            <input value={newFirstName} onChange={(event) => setNewFirstName(event.target.value)} required />
            <small>{'\u00a0'}</small>
          </label>

          <label className="field">
            <span>Last Name</span>
            <input value={newLastName} onChange={(event) => setNewLastName(event.target.value)} />
            <small>{'\u00a0'}</small>
          </label>

          <label className="field">
            <span>Staff ID</span>
            <input value={newStaffId} onChange={(event) => setNewStaffId(event.target.value)} required />
            <small>{'\u00a0'}</small>
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
            <small>{'\u00a0'}</small>
          </label>

          <label className="field">
            <span>Email (optional)</span>
            <input type="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
            <small>{'\u00a0'}</small>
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
            <small>{'\u00a0'}</small>
          </label>

          <button type="submit" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Creating...' : 'Create User'}
          </button>
        </form>
      </section>
      )}

      {canAdmin && (
      <section className="panel">
        <h2>Reset Staff Password</h2>
        <p className="panel-note">Enter the staff ID and a new password or PIN.</p>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            resetMutation.mutate({ staffId: resetStaffId, password: resetPassword })
          }}
        >
          <label className="field">
            <span>Staff ID</span>
            <input value={resetStaffId} onChange={(event) => setResetStaffId(event.target.value)} required />
            <small>{'\u00a0'}</small>
          </label>

          <label className="field">
            <span>New Password</span>
            <input
              type="password"
              value={resetPassword}
              onChange={(event) => setResetPassword(event.target.value)}
              required
            />
            <small>{'\u00a0'}</small>
          </label>

          <button type="submit" disabled={resetMutation.isPending}>
            {resetMutation.isPending ? 'Updating...' : 'Reset Password'}
          </button>
        </form>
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
                {canAdmin && <th>Actions</th>}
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
                    <td>
                      {!mayManage && <small>Super only</small>}
                      {mayManage && (
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => {
                            updateMutation.reset()
                            setEditing({ staffId, email: String(user.email ?? ''), role })
                          }}
                        >
                          Edit
                        </button>
                      )}{' '}
                      {!mayManage ? null : isActive ? (
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => deactivateMutation.mutate(staffId)}
                          disabled={deactivateMutation.isPending}
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => activateMutation.mutate(staffId)}
                          disabled={activateMutation.isPending}
                        >
                          Activate
                        </button>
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
            <form
              onSubmit={(event) => {
                event.preventDefault()
                updateMutation.mutate(editing)
              }}
            >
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
