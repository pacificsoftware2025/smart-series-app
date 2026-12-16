import React, { useState, useEffect } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  CreditCard,
  ArrowRight,
  ScrollText,
} from 'lucide-react';
import {
  fetchOperatorMerchants,
  updateStationPaymentConfig,
  fetchOperatorStationPaymentLogs,
} from '../../../services/api';
import './StationPaymentConfigModal.css';

export function getStationEpaymentBadge(station) {
  if (!station || !station.epayment_enabled) {
    return {
      tone: 'off',
      label: 'ePayment: OFF',
    };
  }

  if (!station.payment_account_id) {
    return {
      tone: 'warn',
      label: 'ePayment: ON (No Merchant Linked)',
    };
  }

  const merchantLabel = station.payment_merchant_name || 'V5Pay';
  const modeLabel =
    String(station.payment_mode || 'sandbox').toLowerCase() === 'live'
      ? 'Live'
      : 'Sandbox';

  if (station.payment_account_enabled === false) {
    return {
      tone: 'warn',
      label: `ePayment: ON (${merchantLabel} • Account Disabled)`,
    };
  }

  return {
    tone: 'on',
    label: `ePayment: ON (${merchantLabel} • ${modeLabel})`,
  };
}

function formatLogTime(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return String(dateStr);
  }
}

// Props work like function arguments passed from MachinePaymentsTab.
export function StationPaymentConfigModal({
  station,
  initialTab = 'config',
  showTabs = true,
  onClose,
  onSaved,
  onNavigateToMerchants,
}) {
  // useState works like local memory variables that automatically re-render the modal on change.
  const [activeTab, setActiveTab] = useState(initialTab);
  const [merchants, setMerchants] = useState([]);
  const [isLoadingMerchants, setIsLoadingMerchants] = useState(true);

  const [epaymentEnabled, setEpaymentEnabled] = useState(Boolean(station && station.epayment_enabled));
  const [selectedAccountId, setSelectedAccountId] = useState(
    station && station.payment_account_id ? String(station.payment_account_id) : ''
  );
  const [isSaving, setIsSaving] = useState(false);
  const [configError, setConfigError] = useState('');
  const [configSuccess, setConfigSuccess] = useState('');

  // Logs state
  const [logs, setLogs] = useState([]);
  const [logStatusFilter, setLogStatusFilter] = useState('');
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);
  const [logsError, setLogsError] = useState('');

  // Plain async helper functions (like calling fetch() in Vanilla JS).
  async function loadMerchants() {
    setIsLoadingMerchants(true);
    try {
      const list = await fetchOperatorMerchants();
      setMerchants(list);
    } catch (err) {
      setConfigError(err.message || 'Unable to load your V5Pay merchant accounts.');
    } finally {
      setIsLoadingMerchants(false);
    }
  }

  async function loadLogs() {
    if (!station || !station.id) return;
    setIsLoadingLogs(true);
    setLogsError('');
    try {
      const res = await fetchOperatorStationPaymentLogs(station.id, {
        status: logStatusFilter,
        limit: 50,
      });
      setLogs(Array.isArray(res.logs) ? res.logs : []);
    } catch (err) {
      setLogsError(err.message || 'Unable to load payment logs for this station.');
    } finally {
      setIsLoadingLogs(false);
    }
  }

  // useEffect watches dependencies (like an event listener) and fetches data when tab/filter changes.
  useEffect(() => {
    if (activeTab === 'config') {
      loadMerchants();
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab === 'logs') {
      loadLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, station, logStatusFilter]);

  if (!station) return null;

  const modalTitleSuffix =
    activeTab === 'logs' ? 'Recent Payment Logs' : 'Payment Configuration';

  const selectedAccount = merchants.find((m) => String(m.id) === String(selectedAccountId));
  const saveDisabled = isSaving || (epaymentEnabled && !selectedAccountId);

  async function handleSave(e) {
    e.preventDefault();
    setConfigError('');
    setConfigSuccess('');

    if (epaymentEnabled && !selectedAccountId) {
      setConfigError('Select a bound V5Pay merchant account before enabling ePayment.');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateStationPaymentConfig(station.id, {
        epaymentEnabled: Boolean(epaymentEnabled),
        paymentAccountId: selectedAccountId ? Number(selectedAccountId) : null,
      });
      setConfigSuccess('Locker payment configuration saved.');
      if (onSaved) {
        onSaved(updated);
      }
    } catch (err) {
      setConfigError(err.message || 'Failed to update payment configuration.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="spc-modal-backdrop" onClick={() => !isSaving && onClose()}>
      <div className="spc-modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="spc-modal-head">
          <div>
            <h3 className="spc-modal-title">
              {station.name || station.id} — {modalTitleSuffix}
            </h3>
            <p className="spc-modal-sub">
              Station ID: <span className="spc-mono">{station.id}</span>
            </p>
          </div>
          <button
            type="button"
            className="spc-modal-x"
            onClick={() => !isSaving && onClose()}
            aria-label="Close payment configuration modal"
          >
            <X size={16} />
          </button>
        </div>

        {showTabs && (
          <div className="spc-modal-tabs">
            <button
              type="button"
              className={activeTab === 'config' ? 'spc-tab-btn is-active' : 'spc-tab-btn'}
              onClick={() => setActiveTab('config')}
            >
              <CreditCard size={14} />
              <span>Configuration</span>
            </button>
            <button
              type="button"
              className={activeTab === 'logs' ? 'spc-tab-btn is-active' : 'spc-tab-btn'}
              onClick={() => setActiveTab('logs')}
            >
              <ScrollText size={14} />
              <span>Recent Payment Logs</span>
            </button>
          </div>
        )}

        {activeTab === 'config' && (
          <form onSubmit={handleSave} className="spc-modal-body">
            {configError && (
              <div className="spc-alert spc-alert-error">
                <AlertTriangle size={15} />
                <span>{configError}</span>
              </div>
            )}

            {configSuccess && (
              <div className="spc-alert spc-alert-ok">
                <CheckCircle2 size={15} />
                <span>{configSuccess}</span>
              </div>
            )}

            <div className="spc-toggle-box">
              <div>
                <div className="spc-toggle-title">Enable ePayment on this Locker</div>
                <div className="spc-toggle-sub">
                  When ON, customers will see a live V5Pay QRPH code during pickup checkout.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={epaymentEnabled}
                onClick={() => setEpaymentEnabled(!epaymentEnabled)}
                className={epaymentEnabled ? 'spc-switch is-on' : 'spc-switch'}
              >
                <span className="spc-switch-thumb" />
              </button>
            </div>

            <div className="spc-field">
              <label className="spc-label">V5Pay Merchant Account</label>
              {isLoadingMerchants && (
                <div className="spc-loading-line">Loading your V5Pay merchant accounts...</div>
              )}

              {!isLoadingMerchants && merchants.length === 0 && (
                <div className="spc-no-merchant-box">
                  <p className="spc-no-merchant-text">
                    No V5Pay merchant accounts are bound yet. Bind a merchant account first in Merchant Management.
                  </p>
                  {onNavigateToMerchants && (
                    <button
                      type="button"
                      className="spc-link-btn"
                      onClick={() => {
                        onClose();
                        onNavigateToMerchants();
                      }}
                    >
                      <span>Go to Merchant Management</span>
                      <ArrowRight size={14} />
                    </button>
                  )}
                </div>
              )}

              {!isLoadingMerchants && merchants.length > 0 && (
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="spc-select"
                >
                  <option value="">-- Unlinked (No V5Pay Account) --</option>
                  {merchants.map((m) => {
                    const modeText = String(m.mode || '').toLowerCase() === 'live' ? 'Live' : 'Sandbox';
                    const enabledText = m.isEnabled ? '' : ' • Disabled';
                    return (
                      <option key={m.id} value={String(m.id)}>
                        {m.merchantName} ({m.merchantNo} • {modeText}{enabledText})
                      </option>
                    );
                  })}
                </select>
              )}
            </div>

            {epaymentEnabled && selectedAccount && !selectedAccount.isEnabled && (
              <div className="spc-alert spc-alert-warn">
                <AlertTriangle size={15} />
                <span>
                  This merchant account is currently disabled in Merchant Management. Customers will not receive live QRPH codes until you enable it.
                </span>
              </div>
            )}

            <div className="spc-modal-footer">
              <button
                type="button"
                className="spc-btn-secondary"
                onClick={onClose}
                disabled={isSaving}
              >
                Close
              </button>
              <button
                type="submit"
                className="spc-btn-primary"
                disabled={saveDisabled}
              >
                {isSaving ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          </form>
        )}

        {activeTab === 'logs' && (
          <div className="spc-modal-body">
            <div className="spc-logs-toolbar">
              <div className="spc-logs-filters">
                {[
                  { id: '', label: 'All' },
                  { id: 'success', label: 'Success' },
                  { id: 'failed', label: 'Failed' },
                ].map((f) => (
                  <button
                    key={f.id || 'all'}
                    type="button"
                    className={logStatusFilter === f.id ? 'spc-filter-pill is-active' : 'spc-filter-pill'}
                    onClick={() => setLogStatusFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="spc-btn-secondary spc-btn-sm"
                onClick={loadLogs}
                disabled={isLoadingLogs}
              >
                <RefreshCw size={13} className={isLoadingLogs ? 'spc-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {logsError && (
              <div className="spc-alert spc-alert-error">
                <AlertTriangle size={15} />
                <span>{logsError}</span>
              </div>
            )}

            {isLoadingLogs && (
              <div className="spc-logs-empty">Loading payment logs...</div>
            )}

            {!isLoadingLogs && logs.length === 0 && (
              <div className="spc-logs-empty">
                No V5Pay payment events recorded for {station.id} yet.
              </div>
            )}

            {!isLoadingLogs && logs.length > 0 && (
              <div className="spc-logs-list">
                {logs.map((log) => {
                  const isOk = log.status === 'success';
                  return (
                    <div key={log.id} className="spc-log-row">
                      <div className="spc-log-top">
                        <span className={isOk ? 'spc-log-badge is-ok' : 'spc-log-badge is-fail'}>
                          {log.status}
                        </span>
                        <span className="spc-log-event">{log.eventType}</span>
                        <span className="spc-log-mode">{log.mode}</span>
                        {log.orderId && <span className="spc-log-order spc-mono">{log.orderId}</span>}
                        {log.httpStatus && <span className="spc-log-http">HTTP {log.httpStatus}</span>}
                        <span className="spc-log-time">{formatLogTime(log.createdAt)}</span>
                      </div>
                      <div className="spc-log-summary">{log.responseSummary || '—'}</div>
                      {log.referenceId && (
                        <div className="spc-log-ref spc-mono">Ref: {log.referenceId}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
