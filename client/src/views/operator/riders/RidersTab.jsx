import React, { useState, useEffect } from 'react';
import { Truck, Plus, RefreshCw, Copy, X } from 'lucide-react';
import { fetchFleetRiders, createRiderAccountByOperator } from '../../../services/api';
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

function generateRiderPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i += 1) {
    const idx = Math.floor(Math.random() * chars.length);
    out = out + chars[idx];
  }
  return out;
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
  const [assignedRoute, setAssignedRoute] = useState('Metro Central Route');
  const [showPassword, setShowPassword] = useState(true);
  const [formError, setFormError] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  // Copyable credentials banner after creating a rider
  const [createdRiderCreds, setCreatedRiderCreds] = useState(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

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

  function handleOpenModal() {
    setName('');
    setEmail('');
    setPhone('');
    setPassword(generateRiderPassword());
    setVehiclePlate('');
    setAssignedRoute('Metro Central Route');
    setShowPassword(true);
    setFormError('');
    setModalOpen(true);
  }

  function handleCloseModal() {
    setModalOpen(false);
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
    if (!password || password.length < 6) {
      setFormError('Password must be at least 6 characters long.');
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
        name: createdRider.name,
        email: createdRider.email,
        password: password,
        vehiclePlate: createdRider.vehiclePlate,
      });
      setCopiedCreds(false);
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
            onClick={loadRiders}
            disabled={isLoading}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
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
              <span className="riders-creds-tag">RIDER ACCOUNT CREATED</span>
              <h3 className="riders-creds-title">Share these credentials with your rider</h3>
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
              <span className="riders-cred-key">Temporary Password</span>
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
                  placeholder="e.g. Marco Valdes"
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
                  placeholder="rider@smartlocker.ph"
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
                    placeholder="+639185557788"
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
                    placeholder="Van #04 (ABC-1234)"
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
                  placeholder="Metro Central Route"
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
                    placeholder="Minimum 6 characters"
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
    </div>
  );
}
