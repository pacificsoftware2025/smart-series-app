import React, { useState, useEffect } from 'react';
import {
  Save,
  RefreshCw,
  Phone,
  Mail,
  ShieldCheck,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import {
  fetchCurrentOperatorProfile,
  updateCurrentOperatorSettings,
} from '../../../services/api';
import './OperatorSettingsTab.css';

function formatValidUntil(dateStr) {
  if (!dateStr) {
    return 'No Expiry Set';
  }
  try {
    const dt = new Date(dateStr);
    if (Number.isNaN(dt.getTime())) {
      return String(dateStr);
    }
    return dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return String(dateStr);
  }
}

// ==============================================================================
// REACT COMPONENT: OperatorSettingsTab
// Manages live Operator Information & Kiosk Hotline settings (saved in PostgreSQL
// and synced dynamically to every bound kiosk tablet's Info modal), alongside
// static Email Notification previews and Account Overview cards.
// ==============================================================================
export function OperatorSettingsTab(props) {
  const stations = Array.isArray(props.stations) ? props.stations : [];
  const smsGatewayEnabled = Boolean(props.smsGatewayEnabled);

  const auth = useAuth();
  const user = auth.user;
  const syncOperatorProfile = auth.syncOperatorProfile;

  // Live editable fields stored in PostgreSQL `operators` table
  const [name, setName] = useState((user && user.name) || '');
  const [username, setUsername] = useState((user && user.username) || '');
  const [email, setEmail] = useState((user && user.email) || '');
  const [phone, setPhone] = useState((user && user.phone) || '');
  const [hotlineNumber, setHotlineNumber] = useState((user && user.hotlineNumber) || '');
  const [supportHours, setSupportHours] = useState((user && user.supportHours) || '');
  const [businessAddress, setBusinessAddress] = useState((user && user.businessAddress) || '');
  const [validUntil, setValidUntil] = useState((user && user.validUntil) || null);
  const [accountStatus, setAccountStatus] = useState((user && user.status) || 'active');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Static preview toggles for Email Notifications (UI preview only for now)
  const [emailPrefs, setEmailPrefs] = useState({
    dailySalesDigest: true,
    lockerOfflineAlerts: true,
    paymentGatewayFailures: true,
    manualReleaseAudit: false,
  });

  // Static preview operational preference (UI preview only for now)
  const [pickupReminderHours, setPickupReminderHours] = useState('48');

  async function loadLatestProfile() {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const profile = await fetchCurrentOperatorProfile();
      if (profile) {
        setName(profile.name || '');
        setUsername(profile.username || '');
        setEmail(profile.email || '');
        setPhone(profile.phone || '');
        setHotlineNumber(profile.hotlineNumber || '');
        setSupportHours(profile.supportHours || '');
        setBusinessAddress(profile.businessAddress || '');
        setValidUntil(profile.validUntil || null);
        setAccountStatus(profile.status || 'active');
        if (syncOperatorProfile) {
          syncOperatorProfile(profile);
        }
      }
    } catch (err) {
      setErrorMsg((err && err.message) || 'Unable to load operator settings.');
    } finally {
      setIsLoading(false);
    }
  }

  // Runs once when Operator Settings tab opens (like DOMContentLoaded in Vanilla JS)
  useEffect(function () {
    loadLatestProfile();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSaveSettings(event) {
    if (event && event.preventDefault) {
      event.preventDefault();
    }
    if (isSaving) {
      return;
    }

    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim();

    if (cleanName.length < 2) {
      setErrorMsg('Operator / Shop Name must be at least 2 characters.');
      setSuccessMsg('');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      setSuccessMsg('');
      return;
    }

    setIsSaving(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await updateCurrentOperatorSettings({
        name: cleanName,
        email: cleanEmail,
        phone: phone,
        hotlineNumber: hotlineNumber,
        supportHours: supportHours,
        businessAddress: businessAddress,
      });

      if (res && res.operator && syncOperatorProfile) {
        syncOperatorProfile(res.operator);
      }

      setSuccessMsg(
        'Settings saved! Your updated hotline and mobile number will sync to all bound kiosks within 3 seconds.'
      );
    } catch (err) {
      setErrorMsg((err && err.message) || 'Failed to save operator settings.');
    } finally {
      setIsSaving(false);
    }
  }

  function handleToggleEmailPref(key) {
    setEmailPrefs(function (prev) {
      return {
        ...prev,
        [key]: !prev[key],
      };
    });
  }

  let onlineStationsCount = 0;
  for (let i = 0; i < stations.length; i += 1) {
    if (stations[i] && stations[i].status === 'online') {
      onlineStationsCount += 1;
    }
  }

  const previewHotline = String(hotlineNumber || '').trim() || 'Not set yet';
  const previewMobile = String(phone || '').trim() || 'Not set yet';
  const previewHours = String(supportHours || '').trim() || 'Daily, 7:00 AM – 10:00 PM';
  const previewShopName = String(name || '').trim() || 'Your Laundry Shop';

  let saveButtonLabel = 'Save Operator Settings';
  if (isSaving) {
    saveButtonLabel = 'Saving Settings...';
  }

  return (
    <div className="os-page">
      <header className="os-header-row">
        <div>
          <h2 className="os-page-title">Operator Settings</h2>
          <p className="os-page-subtitle">
            Manage operator details, live kiosk customer support hotlines, and account preferences
          </p>
        </div>

        <button
          type="button"
          className="os-refresh-btn"
          onClick={loadLatestProfile}
          disabled={isLoading || isSaving}
        >
          <RefreshCw size={14} className={isLoading ? 'os-spin' : ''} />
          <span>{isLoading ? 'Loading...' : 'Refresh'}</span>
        </button>
      </header>

      {errorMsg !== '' && (
        <div className="os-alert is-error" role="alert">
          <AlertTriangle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg !== '' && (
        <div className="os-alert is-success" role="status">
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="os-grid">
        {/* LEFT COLUMN: LIVE EDITABLE SETTINGS FORM */}
        <form className="os-col-main" onSubmit={handleSaveSettings}>
          {/* CARD 1: OPERATOR INFORMATION SETTINGS */}
          <section className="os-card">
            <div className="os-card-head">
              <div className="os-card-title-row">
                <Building2 size={16} className="os-card-icon" />
                <h3 className="os-card-title">Information Settings</h3>
              </div>
              <span className="os-badge-live">Live Sync</span>
            </div>

            <div className="os-form-grid-2">
              <div className="os-field">
                <label className="os-label" htmlFor="os-name">
                  Operator / Shop Name <span className="os-req">*</span>
                </label>
                <input
                  id="os-name"
                  type="text"
                  className="os-input"
                  value={name}
                  onChange={function (e) { setName(e.target.value); }}
                  placeholder="e.g. Grab n Go Laundry — Makati"
                  maxLength={150}
                  disabled={isLoading || isSaving}
                  required
                />
              </div>

              <div className="os-field">
                <label className="os-label" htmlFor="os-username">
                  Login Username
                </label>
                <input
                  id="os-username"
                  type="text"
                  className="os-input is-readonly"
                  value={username || '—'}
                  disabled
                />
              </div>
            </div>

            <div className="os-form-grid-2">
              <div className="os-field">
                <label className="os-label" htmlFor="os-email">
                  Account Email <span className="os-req">*</span>
                </label>
                <input
                  id="os-email"
                  type="email"
                  className="os-input"
                  value={email}
                  onChange={function (e) { setEmail(e.target.value); }}
                  placeholder="operator@example.com"
                  maxLength={150}
                  disabled={isLoading || isSaving}
                  required
                />
              </div>

              <div className="os-field">
                <label className="os-label" htmlFor="os-address">
                  Business / Branch Address
                </label>
                <input
                  id="os-address"
                  type="text"
                  className="os-input"
                  value={businessAddress}
                  onChange={function (e) { setBusinessAddress(e.target.value); }}
                  placeholder="e.g. Unit 2B, Ground Floor, Central Mall"
                  maxLength={300}
                  disabled={isLoading || isSaving}
                />
              </div>
            </div>
          </section>

          {/* CARD 2: CUSTOMER SUPPORT & HOTLINE NUMBERS (SYNCS TO KIOSK INFO MODAL) */}
          <section className="os-card">
            <div className="os-card-head">
              <div className="os-card-title-row">
                <Phone size={16} className="os-card-icon" />
                <h3 className="os-card-title">Hotline &amp; Mobile Numbers</h3>
              </div>
              <span className="os-badge-orange">Displayed on Kiosk &quot;i&quot; Button</span>
            </div>

            <div className="os-form-grid-2">
              <div className="os-field">
                <label className="os-label" htmlFor="os-hotline">
                  Customer Support Hotline
                </label>
                <input
                  id="os-hotline"
                  type="text"
                  className="os-input os-mono"
                  value={hotlineNumber}
                  onChange={function (e) { setHotlineNumber(e.target.value); }}
                  placeholder="e.g. (02) 8923-4567"
                  maxLength={40}
                  disabled={isLoading || isSaving}
                />
                <span className="os-helper">Primary landline or toll-free customer care number</span>
              </div>

              <div className="os-field">
                <label className="os-label" htmlFor="os-phone">
                  Operator Mobile Number
                </label>
                <input
                  id="os-phone"
                  type="text"
                  className="os-input os-mono"
                  value={phone}
                  onChange={function (e) { setPhone(e.target.value); }}
                  placeholder="e.g. 0917-123-4567"
                  maxLength={20}
                  disabled={isLoading || isSaving}
                />
                <span className="os-helper">Mobile / Viber / SMS support number shown on kiosk</span>
              </div>
            </div>

            <div className="os-field">
              <label className="os-label" htmlFor="os-hours">
                Customer Support Hours
              </label>
              <input
                id="os-hours"
                type="text"
                className="os-input"
                value={supportHours}
                onChange={function (e) { setSupportHours(e.target.value); }}
                placeholder="e.g. Daily, 7:00 AM – 10:00 PM"
                maxLength={120}
                disabled={isLoading || isSaving}
              />
            </div>

            {/* Live Kiosk Info Modal Preview */}
            <div className="os-kiosk-preview">
              <div className="os-kiosk-preview-head">
                <Info size={14} />
                <span>Live Preview — Kiosk &quot;i&quot; Support Popup</span>
              </div>
              <div className="os-kiosk-preview-body">
                <div className="os-preview-shop">{previewShopName}</div>
                <div className="os-preview-numbers">
                  <div>
                    <span className="os-preview-lbl">HOTLINE</span>
                    <strong className="os-preview-val os-mono">{previewHotline}</strong>
                  </div>
                  <div>
                    <span className="os-preview-lbl">MOBILE</span>
                    <strong className="os-preview-val os-mono">{previewMobile}</strong>
                  </div>
                  <div>
                    <span className="os-preview-lbl">HOURS</span>
                    <strong className="os-preview-val">{previewHours}</strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="os-form-footer">
              <button
                type="submit"
                className="os-save-btn"
                disabled={isLoading || isSaving}
              >
                <Save size={15} />
                <span>{saveButtonLabel}</span>
              </button>
            </div>
          </section>
        </form>

        {/* RIGHT COLUMN: EMAIL NOTIFICATIONS (STATIC) + ACCOUNT OVERVIEW */}
        <div className="os-col-side">
          {/* CARD 3: EMAIL NOTIFICATIONS (STATIC PREVIEW FOR NOW) */}
          <section className="os-card">
            <div className="os-card-head">
              <div className="os-card-title-row">
                <Mail size={16} className="os-card-icon" />
                <h3 className="os-card-title">Email Notifications</h3>
              </div>
              <span className="os-badge-muted">Static Preview</span>
            </div>

            <p className="os-side-note">
              Preview notification preferences below. Automated email dispatch can be enabled in a future update.
            </p>

            <div className="os-toggle-list">
              <div className="os-toggle-row">
                <div>
                  <div className="os-toggle-title">Daily Sales &amp; Revenue Digest</div>
                  <div className="os-toggle-sub">Receive an end-of-day summary of paid locker sales</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={emailPrefs.dailySalesDigest}
                  className={emailPrefs.dailySalesDigest ? 'os-switch is-on' : 'os-switch'}
                  onClick={function () { handleToggleEmailPref('dailySalesDigest'); }}
                >
                  <span className="os-switch-thumb" />
                </button>
              </div>

              <div className="os-toggle-row">
                <div>
                  <div className="os-toggle-title">Locker Offline &amp; Door Fault Alerts</div>
                  <div className="os-toggle-sub">Notify immediately when a kiosk stops reporting heartbeat</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={emailPrefs.lockerOfflineAlerts}
                  className={emailPrefs.lockerOfflineAlerts ? 'os-switch is-on' : 'os-switch'}
                  onClick={function () { handleToggleEmailPref('lockerOfflineAlerts'); }}
                >
                  <span className="os-switch-thumb" />
                </button>
              </div>

              <div className="os-toggle-row">
                <div>
                  <div className="os-toggle-title">Payment Gateway Failure Alerts</div>
                  <div className="os-toggle-sub">Alert when consecutive QR payment requests fail</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={emailPrefs.paymentGatewayFailures}
                  className={emailPrefs.paymentGatewayFailures ? 'os-switch is-on' : 'os-switch'}
                  onClick={function () { handleToggleEmailPref('paymentGatewayFailures'); }}
                >
                  <span className="os-switch-thumb" />
                </button>
              </div>

              <div className="os-toggle-row">
                <div>
                  <div className="os-toggle-title">Manual Pay &amp; Unlock Audit Copy</div>
                  <div className="os-toggle-sub">Email receipt whenever an order is settled manually</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={emailPrefs.manualReleaseAudit}
                  className={emailPrefs.manualReleaseAudit ? 'os-switch is-on' : 'os-switch'}
                  onClick={function () { handleToggleEmailPref('manualReleaseAudit'); }}
                >
                  <span className="os-switch-thumb" />
                </button>
              </div>
            </div>
          </section>

          {/* CARD 4: ACCOUNT, SUBSCRIPTION & OPERATIONS OVERVIEW */}
          <section className="os-card">
            <div className="os-card-head">
              <div className="os-card-title-row">
                <ShieldCheck size={16} className="os-card-icon" />
                <h3 className="os-card-title">Account &amp; Operations</h3>
              </div>
              <span className={accountStatus === 'active' ? 'os-badge-live' : 'os-badge-muted'}>
                {accountStatus === 'active' ? 'Active' : accountStatus}
              </span>
            </div>

            <div className="os-info-list">
              <div className="os-info-row">
                <span className="os-info-lbl">Subscription Valid Until</span>
                <strong className="os-info-val">{formatValidUntil(validUntil)}</strong>
              </div>
              <div className="os-info-row">
                <span className="os-info-lbl">Bound Lockers</span>
                <strong className="os-info-val">
                  {stations.length} total ({onlineStationsCount} online)
                </strong>
              </div>
              <div className="os-info-row">
                <span className="os-info-lbl">SMS Customer Alerts</span>
                <strong className={smsGatewayEnabled ? 'os-info-val is-emerald' : 'os-info-val'}>
                  {smsGatewayEnabled ? 'Enabled' : 'Disabled (Manual PIN)'}
                </strong>
              </div>
            </div>

            <div className="os-divider" />

            <div className="os-field">
              <label className="os-label" htmlFor="os-hold-hours">
                Unclaimed Laundry Reminder Window <span className="os-inline-muted">(Preview)</span>
              </label>
              <select
                id="os-hold-hours"
                className="os-input"
                value={pickupReminderHours}
                onChange={function (e) { setPickupReminderHours(e.target.value); }}
              >
                <option value="24">After 24 Hours</option>
                <option value="48">After 48 Hours (Recommended)</option>
                <option value="72">After 72 Hours</option>
              </select>
            </div>

            <p className="os-security-note">
              Need to reset your operator password or update subscription validity? Contact your Platform Super Admin.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
