import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  Plus,
  Edit3,
  Trash2,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  RefreshCw,
  X,
  Link2,
} from 'lucide-react';
import {
  fetchOperatorMerchants,
  createOperatorMerchant,
  updateOperatorMerchant,
  deleteOperatorMerchant,
  testOperatorMerchant,
} from '../../../services/api';
import './MerchantManagementTab.css';

function formatTimestamp(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(dateStr);
  }
}

const INITIAL_FORM = {
  provider: 'v5pay',
  mode: 'sandbox',
  merchantNo: '',
  appKey: '',
  secretKey: '',
  merchantName: '',
  signType: 'HMAC-SHA256',
  isEnabled: true,
};

// Props (onMerchantsChanged) act like a callback function argument passed from OperatorView.
export function MerchantManagementTab({ onMerchantsChanged }) {
  // useState stores data in memory like a local variable, and calling its setter
  // tells React to re-render the screen automatically with the updated state.
  const [merchants, setMerchants] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [formState, setFormState] = useState(INITIAL_FORM);
  const [showSecret, setShowSecret] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Toggle / Test / Delete per-card state
  const [togglingId, setTogglingId] = useState(null);
  const [testingId, setTestingId] = useState(null);
  const [testResults, setTestResults] = useState({});
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Plain async helper function (like fetch() in Vanilla JS) to load bound merchant accounts.
  async function loadMerchants() {
    setIsLoading(true);
    setPageError('');
    try {
      const list = await fetchOperatorMerchants();
      setMerchants(list);
    } catch (err) {
      setPageError(err.message || 'Unable to load merchant accounts.');
    } finally {
      setIsLoading(false);
    }
  }

  // useEffect with an empty [] dependency array acts like DOMContentLoaded — runs once on mount.
  useEffect(() => {
    loadMerchants();
  }, []);

  function openCreateModal() {
    setEditingAccount(null);
    setFormState(INITIAL_FORM);
    setShowSecret(false);
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(account) {
    setEditingAccount(account);
    setFormState({
      provider: account.provider || 'v5pay',
      mode: account.mode || 'sandbox',
      merchantNo: account.merchantNo || '',
      appKey: account.appKey || '',
      secretKey: '',
      merchantName: account.merchantName || '',
      signType: account.signType || 'HMAC-SHA256',
      isEnabled: Boolean(account.isEnabled),
    });
    setShowSecret(false);
    setFormError('');
    setModalOpen(true);
  }

  function closeModal() {
    if (isSaving) return;
    setModalOpen(false);
    setEditingAccount(null);
    setFormState(INITIAL_FORM);
    setShowSecret(false);
    setFormError('');
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setFormError('');

    const cleanMerchantNo = String(formState.merchantNo || '').trim();
    const cleanAppKey = String(formState.appKey || '').trim();
    const cleanMerchantName = String(formState.merchantName || '').trim();
    const cleanSecretKey = String(formState.secretKey || '').trim();

    if (!cleanMerchantNo) {
      setFormError('Store ID / Merchant No is required.');
      return;
    }
    if (!cleanAppKey) {
      setFormError('Merchant Application Key is required.');
      return;
    }
    if (!editingAccount && !cleanSecretKey) {
      setFormError('Merchant Secret Key is required when binding a new merchant account.');
      return;
    }
    if (!cleanMerchantName) {
      setFormError('Merchant Name is required.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingAccount) {
        const updatePayload = {
          mode: formState.mode,
          merchantName: cleanMerchantName,
          merchantNo: cleanMerchantNo,
          appKey: cleanAppKey,
          signType: formState.signType,
          isEnabled: Boolean(formState.isEnabled),
        };
        if (cleanSecretKey !== '') {
          updatePayload.secretKey = cleanSecretKey;
        }
        await updateOperatorMerchant(editingAccount.id, updatePayload);
      } else {
        await createOperatorMerchant({
          provider: 'v5pay',
          mode: formState.mode,
          merchantName: cleanMerchantName,
          merchantNo: cleanMerchantNo,
          appKey: cleanAppKey,
          secretKey: cleanSecretKey,
          signType: formState.signType,
          isEnabled: Boolean(formState.isEnabled),
        });
      }

      setModalOpen(false);
      setEditingAccount(null);
      setFormState(INITIAL_FORM);
      setShowSecret(false);
      await loadMerchants();
      if (onMerchantsChanged) {
        onMerchantsChanged();
      }
    } catch (err) {
      setFormError(err.message || 'Failed to save merchant account.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleEnabled(account) {
    if (togglingId === account.id) return;
    setTogglingId(account.id);
    setPageError('');
    try {
      const updated = await updateOperatorMerchant(account.id, {
        isEnabled: !account.isEnabled,
      });
      setMerchants((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      if (onMerchantsChanged) {
        onMerchantsChanged();
      }
    } catch (err) {
      setPageError(err.message || 'Failed to update merchant toggle.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleTestConnection(account) {
    if (testingId === account.id) return;
    setTestingId(account.id);
    setPageError('');
    try {
      const result = await testOperatorMerchant(account.id);
      setTestResults((prev) => ({ ...prev, [account.id]: result }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [account.id]: {
          connected: false,
          message: err.message || 'Connection test failed.',
        },
      }));
    } finally {
      setTestingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteAccount || isDeleting) return;
    setIsDeleting(true);
    setPageError('');
    try {
      await deleteOperatorMerchant(confirmDeleteAccount.id);
      setConfirmDeleteAccount(null);
      await loadMerchants();
      if (onMerchantsChanged) {
        onMerchantsChanged();
      }
    } catch (err) {
      setPageError(err.message || 'Failed to delete merchant account.');
      setConfirmDeleteAccount(null);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="mm-page">
      <div className="mm-header">
        <div>
          <h2 className="mm-title">Merchant Management</h2>
          <p className="mm-subtitle">
            Bind payment merchant accounts once per operator, test credentials, and link them to locker stations.
          </p>
        </div>

        <div className="mm-header-actions">
          <button
            type="button"
            className="mm-btn-secondary"
            onClick={loadMerchants}
            disabled={isLoading}
          >
            <RefreshCw size={14} className={isLoading ? 'mm-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="mm-btn-primary"
            onClick={openCreateModal}
          >
            <Plus size={15} />
            <span>Bind Merchant Account</span>
          </button>
        </div>
      </div>

      {pageError && (
        <div className="mm-alert mm-alert-error">
          <AlertTriangle size={16} />
          <span>{pageError}</span>
        </div>
      )}

      {isLoading && (
        <div className="mm-empty-card">
          <p className="mm-empty-title">Loading merchant accounts...</p>
        </div>
      )}

      {!isLoading && merchants.length === 0 && (
        <div className="mm-empty-card">
          <div className="mm-empty-icon">
            <CreditCard size={24} />
          </div>
          <h3 className="mm-empty-title">No Merchant Accounts Yet</h3>
          <p className="mm-empty-sub">
            Bind your Philippines QRPH merchant credentials here before enabling cashless payments on your locker stations.
          </p>
          <button type="button" className="mm-btn-primary" onClick={openCreateModal}>
            <Plus size={15} />
            <span>Bind Merchant Account</span>
          </button>
        </div>
      )}

      {!isLoading && merchants.length > 0 && (
        <div className="mm-cards-grid">
          {merchants.map((m) => {
            const testRes = testResults[m.id];
            const isToggling = togglingId === m.id;
            const isTesting = testingId === m.id;

            return (
              <div key={m.id} className="mm-card">
                <div className="mm-card-head">
                  <div className="mm-card-title-block">
                    <h3 className="mm-card-merchant-name">{m.merchantName}</h3>
                  </div>

                  <div className="mm-card-controls">
                    <label className="mm-switch-wrap" title="Enable or disable this merchant account">
                      <span className="mm-switch-label">Enabling</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={m.isEnabled}
                        disabled={isToggling}
                        onClick={() => handleToggleEnabled(m)}
                        className={m.isEnabled ? 'mm-switch is-on' : 'mm-switch'}
                      >
                        <span className="mm-switch-thumb" />
                      </button>
                    </label>
                  </div>
                </div>

                <div className="mm-card-meta-grid">
                  <div className="mm-meta-item">
                    <span className="mm-meta-label">Merchant ID</span>
                    <span className="mm-meta-value mm-mono">{m.merchantNo}</span>
                  </div>
                  <div className="mm-meta-item">
                    <span className="mm-meta-label">Merchant Name</span>
                    <span className="mm-meta-value">{m.merchantName}</span>
                  </div>
                  <div className="mm-meta-item">
                    <span className="mm-meta-label">Creation Time</span>
                    <span className="mm-meta-value">{formatTimestamp(m.createdAt)}</span>
                  </div>
                  <div className="mm-meta-item">
                    <span className="mm-meta-label">Modification Time</span>
                    <span className="mm-meta-value">{formatTimestamp(m.updatedAt)}</span>
                  </div>
                  <div className="mm-meta-item mm-meta-full">
                    <span className="mm-meta-label">Linked Lockers</span>
                    <span className="mm-meta-value mm-linked-count">
                      <Link2 size={13} />
                      <span>{m.linkedStationCount || 0} locker(s)</span>
                    </span>
                  </div>
                </div>

                {testRes && (
                  <div className={testRes.connected ? 'mm-test-banner is-ok' : 'mm-test-banner is-fail'}>
                    <div className="mm-test-banner-icon">
                      {testRes.connected ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                    </div>
                    <div className="mm-test-banner-body">
                      <div className="mm-test-banner-title">
                        {testRes.connected ? 'Gateway Connection Verified' : 'Gateway Connection Failed'}
                        {testRes.code ? ` (Code ${testRes.code})` : ''}
                      </div>
                      <div className="mm-test-banner-msg">{testRes.message}</div>
                      {testRes.connected && (
                        <div className="mm-test-banner-tags">
                          <span className={testRes.hasQrphGcash ? 'mm-qrph-chip is-active' : 'mm-qrph-chip is-missing'}>
                            {testRes.hasQrphGcash
                              ? 'QRPH_GCASH Active'
                              : 'QRPH_GCASH Not Found in payinList'}
                          </span>
                          {Array.isArray(testRes.payinProducts) && testRes.payinProducts.length > 0 && (
                            <span className="mm-products-note">
                              {testRes.payinProducts.length} payin product(s) available
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="mm-card-footer">
                  <button
                    type="button"
                    className="mm-btn-test"
                    disabled={isTesting}
                    onClick={() => handleTestConnection(m)}
                  >
                    <Zap size={14} />
                    <span>{isTesting ? 'Testing...' : 'Test Connection'}</span>
                  </button>

                  <div className="mm-card-footer-right">
                    <button
                      type="button"
                      className="mm-btn-icon-text"
                      onClick={() => openEditModal(m)}
                    >
                      <Edit3 size={14} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="mm-btn-danger-outline"
                      onClick={() => setConfirmDeleteAccount(m)}
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Bind / Edit V5Pay Merchant Modal */}
      {modalOpen && (
        <div className="mm-modal-backdrop" onClick={closeModal}>
          <div className="mm-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="mm-modal-head">
              <div>
                <h3 className="mm-modal-title">
                  {editingAccount ? 'Edit Merchant Account' : 'Configure Payment Platform'}
                </h3>
                <p className="mm-modal-sub">
                  Bind your merchant credentials cleanly. Secrets are AES-256-GCM encrypted on the server.
                </p>
              </div>
              <button type="button" className="mm-modal-x" onClick={closeModal} aria-label="Close modal">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="mm-modal-form">
              {formError && (
                <div className="mm-alert mm-alert-error">
                  <AlertTriangle size={15} />
                  <span>{formError}</span>
                </div>
              )}

              <div className="mm-form-row-2">
                <div className="mm-field">
                  <label className="mm-label">Payment Institution</label>
                  <input
                    type="text"
                    value="V5Pay"
                    disabled
                    className="mm-input mm-input-readonly"
                  />
                </div>

                <div className="mm-field">
                  <label className="mm-label">Environment Mode</label>
                  <select
                    value={formState.mode}
                    onChange={(e) => setFormState({ ...formState, mode: e.target.value })}
                    className="mm-select"
                  >
                    <option value="sandbox">Sandbox (UAT)</option>
                    <option value="live">Live (Production)</option>
                  </select>
                </div>
              </div>

              <div className="mm-field">
                <label className="mm-label">
                  Store ID / Merchant No <span className="mm-req">*</span>
                </label>
                <input
                  type="text"
                  value={formState.merchantNo}
                  onChange={(e) => setFormState({ ...formState, merchantNo: e.target.value })}
                  placeholder="Merchant No"
                  className="mm-input mm-mono"
                  required
                />
                <span className="mm-helper">From Merchant Portal → Homepage</span>
              </div>

              <div className="mm-field">
                <label className="mm-label">
                  Merchant Application Key <span className="mm-req">*</span>
                </label>
                <input
                  type="text"
                  value={formState.appKey}
                  onChange={(e) => setFormState({ ...formState, appKey: e.target.value })}
                  placeholder="App Key"
                  className="mm-input mm-mono"
                  required
                />
                <span className="mm-helper">From Merchant Portal → Application → Application list</span>
              </div>

              <div className="mm-field">
                <label className="mm-label">
                  Merchant Secret {!editingAccount && <span className="mm-req">*</span>}
                </label>
                <div className="mm-secret-wrap">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    value={formState.secretKey}
                    onChange={(e) => setFormState({ ...formState, secretKey: e.target.value })}
                    placeholder={
                      editingAccount
                        ? 'Leave blank to keep existing secret'
                        : 'Secret Key'
                    }
                    className="mm-input mm-mono mm-input-secret"
                    autoComplete="new-password"
                    required={!editingAccount}
                  />
                  <button
                    type="button"
                    className="mm-eye-btn"
                    onClick={() => setShowSecret(!showSecret)}
                    aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                  >
                    {showSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <span className="mm-helper">From Merchant Portal → Application → Secret Config</span>
              </div>

              <div className="mm-field">
                <label className="mm-label">
                  Merchant Name <span className="mm-req">*</span>
                </label>
                <input
                  type="text"
                  value={formState.merchantName}
                  onChange={(e) => setFormState({ ...formState, merchantName: e.target.value })}
                  placeholder="Merchant Name (e.g. SGK)"
                  className="mm-input"
                  required
                />
              </div>

              <div className="mm-field">
                <label className="mm-label">Signature Type</label>
                <select
                  value={formState.signType}
                  onChange={(e) => setFormState({ ...formState, signType: e.target.value })}
                  className="mm-select"
                >
                  <option value="HMAC-SHA256">HMAC-SHA256 (Recommended)</option>
                  <option value="MD5">MD5 (Legacy)</option>
                </select>
                <span className="mm-helper">Must match V5Pay Merchant Portal → Application → Secret Config</span>
              </div>

              <div className="mm-modal-footer">
                <button type="button" className="mm-btn-secondary" onClick={closeModal} disabled={isSaving}>
                  Cancel
                </button>
                {(() => {
                  let submitLabel = 'Bind Merchant Account';
                  if (isSaving) {
                    submitLabel = 'Saving...';
                  } else if (editingAccount) {
                    submitLabel = 'Save Changes';
                  }
                  return (
                    <button type="submit" className="mm-btn-primary" disabled={isSaving}>
                      {submitLabel}
                    </button>
                  );
                })()}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteAccount && (
        <div className="mm-modal-backdrop" onClick={() => !isDeleting && setConfirmDeleteAccount(null)}>
          <div className="mm-modal-sheet mm-modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="mm-modal-head">
              <h3 className="mm-modal-title">Delete Merchant Account</h3>
              <button
                type="button"
                className="mm-modal-x"
                onClick={() => !isDeleting && setConfirmDeleteAccount(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="mm-modal-form">
              <p className="mm-confirm-text">
                Are you sure you want to delete <strong>{confirmDeleteAccount.merchantName}</strong> ({confirmDeleteAccount.merchantNo})?
              </p>
              {Number(confirmDeleteAccount.linkedStationCount) > 0 && (
                <div className="mm-alert mm-alert-warn">
                  <AlertTriangle size={16} />
                  <span>
                    Warning: This merchant account is currently linked to{' '}
                    <strong>{confirmDeleteAccount.linkedStationCount}</strong> locker station(s). Deleting it
                    will detach those lockers and turn OFF ePayment on them immediately.
                  </span>
                </div>
              )}
              <div className="mm-modal-footer">
                <button
                  type="button"
                  className="mm-btn-secondary"
                  disabled={isDeleting}
                  onClick={() => setConfirmDeleteAccount(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="mm-btn-danger"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                >
                  {isDeleting ? 'Deleting...' : 'Delete Merchant'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
