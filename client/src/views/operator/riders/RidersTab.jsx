import React, { useState, useEffect } from 'react';
import { Truck, Plus, RefreshCw, Copy, X, KeyRound, Trash2 } from 'lucide-react';
import {
  fetchFleetRiders,
  createRiderAccountByOperator,
  updateRiderPasswordByOperator,
  removeRiderByOperator,
} from '../../../services/api';
import './RidersTab.css';

function formatDateTime(value) {
  if (!value) {
    return 'Never';
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return String(value);
  }
  return parsed.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function generateRiderPassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const maxValidByte = Math.floor(256 / chars.length) * chars.length;
  const result = [];
  const buf = new Uint8Array(32);

  while (result.length < length) {
    window.crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && result.length < length; i += 1) {
      if (buf[i] < maxValidByte) {
        result.push(chars[buf[i] % chars.length]);
      }
    }
  }
  return result.join('');
}

// ==============================================================================
// REACT COMPONENT: RidersTab
// Lets an authenticated Operator view delivery riders and create new rider
// accounts without leaving or losing their Operator session.
// ==============================================================================
export function RidersTab() {
  // useState works like a local variable (`let riders = []`) that tells React
  // to re-render the rider table whenever setRiders() is called.
  const [riders, setRiders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Add Rider Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [vehiclePlate, setVehiclePlate] = useState('');
  const [assignedRoute, setAssignedRoute] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Copyable credentials banner after creating or resetting password for a rider
  const [createdRiderCreds, setCreatedRiderCreds] = useState(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Change Password Modal state
  const [pwModalRider, setPwModalRider] = useState(null);
  const [newRiderPassword, setNewRiderPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [pwFormError, setPwFormError] = useState('');
  const [isUpdatingPw, setIsUpdatingPw] = useState(false);

  // Remove Rider Modal state
  const [removeTargetRider, setRemoveTargetRider] = useState(null);
  const [removeError, setRemoveError] = useState('');
  const [isRemoving, setIsRemoving] = useState(false);

  async function loadRiders() {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const list = await fetchFleetRiders();
      setRiders(list);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsLoading(false);
    }
  }

  // useEffect with [] runs once after this tab mounts (like DOMContentLoaded).
  useEffect(function () {
    loadRiders();
  }, []);

  // Automatically dismiss plaintext rider credentials from screen/memory after 60 seconds.
  useEffect(function () {
    if (!createdRiderCreds) {
      return undefined;
    }
    const timerId = setTimeout(function () {
      setCreatedRiderCreds(null);
      setCopiedCreds(false);
    }, 60000);
    return function () {
      clearTimeout(timerId);
    };
  }, [createdRiderCreds]);

  function handleOpenModal() {
    setName('');
    setEmail('');
    setPhone('');
    setPassword(generateRiderPassword());
    setVehiclePlate('');
    setAssignedRoute('');
    setShowPassword(false);
    setFormError('');
    setModalOpen(true);
  }

  function handleCloseModal() {
    if (isCreating) {
      return;
    }
    setModalOpen(false);
    setPassword('');
    setShowPassword(false);
    setFormError('');
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    setFormError('');

    if (!name.trim()) {
      setFormError('Rider full name is required.');
      return;
    }
    if (!email.trim() || email.indexOf('@') === -1) {
      setFormError('A valid email address is required.');
      return;
    }
    if (!password || password.length < 10) {
      setFormError('Password must be at least 10 characters long.');
      return;
    }

    setIsCreating(true);
    try {
      const createdRider = await createRiderAccountByOperator({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password: password,
        vehiclePlate: vehiclePlate.trim(),
        assignedRoute: assignedRoute.trim(),
      });

      setCreatedRiderCreds({
        tag: 'RIDER ACCOUNT CREATED',
        title: 'Share these credentials with your rider',
        pwLabel: 'Temporary Password',
        name: createdRider.name,
        email: createdRider.email,
        password: password,
        vehiclePlate: createdRider.vehiclePlate,
      });
      setCopiedCreds(false);
      setPassword('');
      setShowPassword(false);
      setModalOpen(false);
      await loadRiders();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setIsCreating(false);
    }
  }

  async function handleCopyCreds() {
    if (!createdRiderCreds) {
      return;
    }
    const text =
      "Grab 'n Go Rider Credentials\n" +
      'Name: ' + createdRiderCreds.name + '\n' +
      'Email: ' + createdRiderCreds.email + '\n' +
      'Password: ' + createdRiderCreds.password + '\n' +
      'Vehicle: ' + createdRiderCreds.vehiclePlate;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
    } catch (err) {
      setCopiedCreds(false);
    }
  }

  function handleOpenPwModal(rider) {
    setPwModalRider(rider);
    setNewRiderPassword(generateRiderPassword());
    setShowNewPassword(false);
    setPwFormError('');
  }

  function handleClosePwModal() {
    if (isUpdatingPw) {
      return;
    }
    setPwModalRider(null);
    setNewRiderPassword('');
    setShowNewPassword(false);
    setPwFormError('');
  }

  async function handlePwSubmit(event) {
    event.preventDefault();
    if (!pwModalRider) {
      return;
    }
    setPwFormError('');

    if (!newRiderPassword || newRiderPassword.length < 10) {
      setPwFormError('New password must be at least 10 characters long.');
      return;
    }

    setIsUpdatingPw(true);
    try {
      const updated = await updateRiderPasswordByOperator(pwModalRider.id, newRiderPassword);
      setCreatedRiderCreds({
        tag: 'RIDER PASSWORD UPDATED',
        title: 'Share the new login password with your rider',
        pwLabel: 'New Password',
        name: updated.name,
        email: updated.email,
        password: newRiderPassword,
        vehiclePlate: updated.vehiclePlate || pwModalRider.vehiclePlate || '—',
      });
      setCopiedCreds(false);
      setNewRiderPassword('');
      setShowNewPassword(false);
      setPwModalRider(null);
    } catch (err) {
      setPwFormError(err.message);
    } finally {
      setIsUpdatingPw(false);
    }
  }

  function handleOpenRemoveModal(rider) {
    setRemoveTargetRider(rider);
    setRemoveError('');
  }

  function handleCloseRemoveModal() {
    if (isRemoving) {
      return;
    }
    setRemoveTargetRider(null);
    setRemoveError('');
  }

  async function handleConfirmRemove() {
    if (!removeTargetRider) {
      return;
    }
    setRemoveError('');
    setIsRemoving(true);
    try {
      await removeRiderByOperator(removeTargetRider.id);
      if (createdRiderCreds && createdRiderCreds.email === removeTargetRider.email) {
        setCreatedRiderCreds(null);
      }
      setRemoveTargetRider(null);
      await loadRiders();
    } catch (err) {
      setRemoveError(err.message);
    } finally {
      setIsRemoving(false);
    }
  }

  function getPasswordInputType() {
    if (showPassword) {
      return 'text';
    }
    return 'password';
  }

  function getShowHideText() {
    if (showPassword) {
      return 'Hide';
    }
    return 'Show';
  }

  function getCreateBtnText() {
    if (isCreating) {
      return 'Creating Rider...';
    }
    return 'Create Rider Account';
  }

  function getNewPwInputType() {
    if (showNewPassword) {
      return 'text';
    }
    return 'password';
  }

  function getNewPwShowHideText() {
    if (showNewPassword) {
      return 'Hide';
    }
    return 'Show';
  }

  function getSavePwBtnText() {
    if (isUpdatingPw) {
      return 'Updating...';
    }
    return 'Save Password';
  }

  function getRemoveBtnText() {
    if (isRemoving) {
      return 'Removing...';
    }
    return 'Remove Rider';
  }

  function getCopyBtnText() {
    if (copiedCreds) {
      return 'Copied!';
    }
    return 'Copy Credentials';
  }

  return (
    <div className="riders-tab-wrap">
      <div className="riders-header-row">
        <div>
          <h2 className="riders-heading">Delivery Riders</h2>
          <p className="riders-subheading">
            Manage delivery van riders and create new field driver credentials.
          </p>
        </div>

        <div className="riders-header-actions">
          <button
            type="button"
            className="riders-secondary-btn"
            onClick={function () { loadRiders(); }}
            disabled={isLoading}
          >
            <RefreshCw size={14} className={isLoading ? 'riders-spin' : ''} />
            <span>{isLoading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            className="riders-primary-btn"
            onClick={handleOpenModal}
          >
            <Plus size={15} />
            <span>Add Rider</span>
          </button>
        </div>
      </div>

      {createdRiderCreds && (
        <div className="riders-creds-banner">
          <div className="riders-creds-top">
            <div>
              <span className="riders-creds-tag">{createdRiderCreds.tag || 'RIDER ACCOUNT CREATED'}</span>
              <h3 className="riders-creds-title">{createdRiderCreds.title || 'Share these credentials with your rider'}</h3>
            </div>
            <div className="riders-creds-actions">
              <button
                type="button"
                className="riders-copy-btn"
                onClick={handleCopyCreds}
              >
                <Copy size={13} />
                <span>{getCopyBtnText()}</span>
              </button>
              <button
                type="button"
                className="riders-dismiss-btn"
                onClick={function () { setCreatedRiderCreds(null); }}
                aria-label="Dismiss rider credentials"
              >
                <X size={16} />
              </button>
            </div>
          </div>
          <div className="riders-creds-grid">
            <div className="riders-cred-item">
              <span className="riders-cred-key">Name</span>
              <span className="riders-cred-val">{createdRiderCreds.name}</span>
            </div>
            <div className="riders-cred-item">
              <span className="riders-cred-key">Login Email</span>
              <span className="riders-cred-val mono">{createdRiderCreds.email}</span>
            </div>
            <div className="riders-cred-item">
              <span className="riders-cred-key">{createdRiderCreds.pwLabel || 'Temporary Password'}</span>
              <span className="riders-cred-val mono">{createdRiderCreds.password}</span>
            </div>
          </div>
        </div>
      )}

      {errorMsg !== '' && (
        <div className="riders-error-banner" role="alert">
          {errorMsg}
        </div>
      )}

      <div className="orders-table-card">
        <div className="table-responsive-wrapper">
          {isLoading && riders.length === 0 && (
            <div className="table-state-msg">Loading riders...</div>
          )}

          {!isLoading && riders.length === 0 && (
            <div className="table-state-msg">
              <p className="table-empty-title">No riders registered yet</p>
              <p className="table-empty-sub">Click &quot;Add Rider&quot; to onboard a delivery driver.</p>
            </div>
          )}

          {riders.length > 0 && (
            <table className="facility-data-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Rider</th>
                  <th>Phone</th>
                  <th>Vehicle Plate</th>
                  <th>Assigned Route</th>
                  <th>Status</th>
                  <th>Last Login</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {riders.map(function (r) {
                  let phoneDisplay = '—';
                  if (r.phone) {
                    phoneDisplay = r.phone;
                  }

                  let statusClass = 'order-status-badge badge-green';
                  if (r.status !== 'active') {
                    statusClass = 'order-status-badge badge-amber';
                  }

                  return (
                    <tr key={r.id}>
                      <td className="cell-order-code">#{r.id}</td>
                      <td>
                        <div className="cell-customer-name">{r.name}</div>
                        <div className="cell-date">{r.email}</div>
                      </td>
                      <td>{phoneDisplay}</td>
                      <td>{r.vehiclePlate}</td>
                      <td>{r.assignedRoute}</td>
                      <td>
                        <span className={statusClass}>
                          <span className="badge-dot"></span>
                          <span>{r.status}</span>
                        </span>
                      </td>
                      <td className="cell-date">{formatDateTime(r.lastLoginAt)}</td>
                      <td>
                        <div className="riders-row-actions">
                          <button
                            type="button"
                            className="riders-action-btn"
                            onClick={function () { handleOpenPwModal(r); }}
                          >
                            <KeyRound size={13} />
                            <span>Password</span>
                          </button>
                          <button
                            type="button"
                            className="riders-action-btn is-danger"
                            onClick={function () { handleOpenRemoveModal(r); }}
                          >
                            <Trash2 size={13} />
                            <span>Remove</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="riders-modal-backdrop" role="dialog" aria-modal="true">
          <div className="riders-modal-panel">
            <div className="riders-modal-header">
              <div className="riders-modal-title-wrap">
                <Truck size={18} color="#ea580c" />
                <div>
                  <h3 className="riders-modal-title">Add Delivery Rider</h3>
                  <p className="riders-modal-sub">
                    Create a driver login for pickup &amp; delivery workflows.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="riders-dismiss-btn"
                onClick={handleCloseModal}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {formError !== '' && (
              <div className="riders-modal-error" role="alert">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="riders-modal-form">
              <div className="riders-form-field">
                <label className="riders-form-label" htmlFor="rider-name">Full Name</label>
                <input
                  id="rider-name"
                  type="text"
                  className="riders-form-input"
                  placeholder="Full Name"
                  value={name}
                  onChange={function (e) { setName(e.target.value); }}
                />
              </div>

              <div className="riders-form-field">
                <label className="riders-form-label" htmlFor="rider-email">Email Address</label>
                <input
                  id="rider-email"
                  type="email"
                  className="riders-form-input"
                  placeholder="Email Address"
                  value={email}
                  onChange={function (e) { setEmail(e.target.value); }}
                />
              </div>

              <div className="riders-form-row">
                <div className="riders-form-field">
                  <label className="riders-form-label" htmlFor="rider-phone">Phone (Optional)</label>
                  <input
                    id="rider-phone"
                    type="text"
                    className="riders-form-input"
                    placeholder="Phone (Optional)"
                    value={phone}
                    onChange={function (e) { setPhone(e.target.value); }}
                  />
                </div>

                <div className="riders-form-field">
                  <label className="riders-form-label" htmlFor="rider-plate">Vehicle Plate</label>
                  <input
                    id="rider-plate"
                    type="text"
                    className="riders-form-input"
                    placeholder="Vehicle Plate"
                    value={vehiclePlate}
                    onChange={function (e) { setVehiclePlate(e.target.value); }}
                  />
                </div>
              </div>

              <div className="riders-form-field">
                <label className="riders-form-label" htmlFor="rider-route">Assigned Route</label>
                <input
                  id="rider-route"
                  type="text"
                  className="riders-form-input"
                  placeholder="Assigned Route"
                  value={assignedRoute}
                  onChange={function (e) { setAssignedRoute(e.target.value); }}
                />
              </div>

              <div className="riders-form-field">
                <div className="riders-label-row">
                  <label className="riders-form-label" htmlFor="rider-password">Temporary Password</label>
                  <button
                    type="button"
                    className="riders-gen-btn"
                    onClick={function () { setPassword(generateRiderPassword()); }}
                  >
                    Generate Password
                  </button>
                </div>
                <div className="riders-pw-row">
                  <input
                    id="rider-password"
                    type={getPasswordInputType()}
                    className="riders-form-input"
                    placeholder="Minimum 10 characters"
                    autoComplete="new-password"
                    value={password}
                    onChange={function (e) { setPassword(e.target.value); }}
                  />
                  <button
                    type="button"
                    className="riders-vis-btn"
                    onClick={function () { setShowPassword(!showPassword); }}
                  >
                    {getShowHideText()}
                  </button>
                </div>
              </div>

              <div className="riders-modal-footer">
                <button
                  type="button"
                  className="riders-secondary-btn"
                  onClick={handleCloseModal}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="riders-primary-btn"
                  disabled={isCreating}
                >
                  {getCreateBtnText()}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pwModalRider && (
        <div className="riders-modal-backdrop" role="dialog" aria-modal="true">
          <div className="riders-modal-panel">
            <div className="riders-modal-header">
              <div className="riders-modal-title-wrap">
                <KeyRound size={18} color="#ea580c" />
                <div>
                  <h3 className="riders-modal-title">Change Rider Password</h3>
                  <p className="riders-modal-sub">
                    {pwModalRider.name} ({pwModalRider.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="riders-dismiss-btn"
                onClick={handleClosePwModal}
                aria-label="Close password modal"
              >
                <X size={18} />
              </button>
            </div>

            {pwFormError !== '' && (
              <div className="riders-modal-error" role="alert">
                {pwFormError}
              </div>
            )}

            <form onSubmit={handlePwSubmit} className="riders-modal-form">
              <div className="riders-form-field">
                <div className="riders-label-row">
                  <label className="riders-form-label" htmlFor="rider-new-pw">New Password</label>
                  <button
                    type="button"
                    className="riders-gen-btn"
                    onClick={function () { setNewRiderPassword(generateRiderPassword()); }}
                  >
                    Generate Password
                  </button>
                </div>
                <div className="riders-pw-row">
                  <input
                    id="rider-new-pw"
                    type={getNewPwInputType()}
                    className="riders-form-input"
                    placeholder="Minimum 10 characters"
                    autoComplete="new-password"
                    value={newRiderPassword}
                    onChange={function (e) { setNewRiderPassword(e.target.value); }}
                  />
                  <button
                    type="button"
                    className="riders-vis-btn"
                    onClick={function () { setShowNewPassword(!showNewPassword); }}
                  >
                    {getNewPwShowHideText()}
                  </button>
                </div>
              </div>

              <div className="riders-modal-footer">
                <button
                  type="button"
                  className="riders-secondary-btn"
                  onClick={handleClosePwModal}
                  disabled={isUpdatingPw}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="riders-primary-btn"
                  disabled={isUpdatingPw}
                >
                  {getSavePwBtnText()}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {removeTargetRider && (
        <div className="riders-modal-backdrop" role="dialog" aria-modal="true">
          <div className="riders-modal-panel riders-confirm-panel">
            <div className="riders-modal-header">
              <div className="riders-modal-title-wrap">
                <Trash2 size={18} color="#dc2626" />
                <div>
                  <h3 className="riders-modal-title">Remove Rider</h3>
                  <p className="riders-modal-sub">
                    {removeTargetRider.name} ({removeTargetRider.email})
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="riders-dismiss-btn"
                onClick={handleCloseRemoveModal}
                aria-label="Close remove modal"
              >
                <X size={18} />
              </button>
            </div>

            {removeError !== '' && (
              <div className="riders-modal-error" role="alert">
                {removeError}
              </div>
            )}

            <div className="riders-confirm-body">
              <p className="riders-confirm-text">
                Are you sure you want to remove <strong>{removeTargetRider.name}</strong>? This rider will no longer be able to sign in to the delivery portal.
              </p>
            </div>

            <div className="riders-modal-footer">
              <button
                type="button"
                className="riders-secondary-btn"
                onClick={handleCloseRemoveModal}
                disabled={isRemoving}
              >
                Cancel
              </button>
              <button
                type="button"
                className="riders-danger-btn"
                onClick={handleConfirmRemove}
                disabled={isRemoving}
              >
                {getRemoveBtnText()}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
