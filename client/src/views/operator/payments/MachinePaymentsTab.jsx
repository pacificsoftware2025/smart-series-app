import React, { useState } from 'react';
import {
  Box,
  CreditCard,
  ScrollText,
  Settings,
  RefreshCw,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import {
  StationPaymentConfigModal,
  getStationEpaymentBadge,
} from './StationPaymentConfigModal';
import './MachinePaymentsTab.css';

// Props (stations, onRefreshStations, onNavigateToMerchants) are passed from OperatorView like function arguments.
export function MachinePaymentsTab({
  stations = [],
  onRefreshStations,
  onNavigateToMerchants,
}) {
  // useState keeps track of UI state in memory and re-renders the screen whenever a setter runs.
  const [modalStation, setModalStation] = useState(null);
  const [modalInitialTab, setModalInitialTab] = useState('config');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const filteredStations = stations.filter((st) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      String(st.id || '').toLowerCase().includes(q) ||
      String(st.name || '').toLowerCase().includes(q) ||
      String(st.address || '').toLowerCase().includes(q) ||
      String(st.payment_merchant_name || '').toLowerCase().includes(q)
    );
  });

  async function handleManualRefresh() {
    if (!onRefreshStations || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefreshStations();
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <div className="mp-page">
      <div className="mp-header">
        <div>
          <h2 className="mp-title">Machine Payment Configuration</h2>
          <p className="mp-subtitle">
            Link each bound locker station to one of your V5Pay merchant accounts, toggle QRPH ePayments, and inspect payment gateway logs.
          </p>
        </div>

        <div className="mp-header-actions">
          <button
            type="button"
            className="mp-btn-secondary"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
          >
            <RefreshCw size={14} className={isRefreshing ? 'mp-spin' : ''} />
            <span>Refresh</span>
          </button>
          {onNavigateToMerchants && (
            <button
              type="button"
              className="mp-btn-outline"
              onClick={onNavigateToMerchants}
            >
              <CreditCard size={14} />
              <span>Merchant Management</span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>

      {stations.length > 0 && (
        <div className="mp-toolbar">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search locker station ID, name, address, or merchant..."
            className="mp-search-input"
          />
        </div>
      )}

      {/* Conditional rendering using clear JSX blocks (equivalent to if / else if / else) */}
      {stations.length === 0 && (
        <div className="mp-empty-box">
          <Box size={24} className="mp-empty-icon" />
          <h3 className="mp-empty-title">No Bound Locker Stations</h3>
          <p className="mp-empty-sub">
            No locker stations are currently assigned to your operator account. Once a station is bound by your platform administrator, it will appear here for ePayment setup.
          </p>
        </div>
      )}

      {stations.length > 0 && filteredStations.length === 0 && (
        <div className="mp-empty-box">
          <h3 className="mp-empty-title">No Matching Locker Stations</h3>
          <p className="mp-empty-sub">Adjust your search query to locate a station.</p>
        </div>
      )}

      {stations.length > 0 && filteredStations.length > 0 && (
        <div className="mp-grid">
          {filteredStations.map((st) => {
            const badge = getStationEpaymentBadge(st);
            const hasWarn = badge.tone === 'warn';
            const statusText = String(st.status || 'online').toLowerCase() === 'online' ? 'Online' : 'Offline';

            return (
              <div key={st.id} className="mp-card">
                <div className="mp-card-top">
                  <div>
                    <div className="mp-station-code-row">
                      <span className="mp-station-id">{st.id}</span>
                      <span className={statusText === 'Online' ? 'mp-online-dot' : 'mp-offline-dot'}>
                        {statusText}
                      </span>
                    </div>
                    <h3 className="mp-station-name">{st.name || st.id}</h3>
                    {st.address && <p className="mp-station-addr">{st.address}</p>}
                  </div>

                  <span className={`mp-epay-badge is-${badge.tone}`}>
                    {hasWarn && <AlertTriangle size={12} />}
                    <span>{badge.label}</span>
                  </span>
                </div>

                <div className="mp-card-details">
                  <div className="mp-detail-cell">
                    <span className="mp-detail-label">Doors</span>
                    <span className="mp-detail-val">{st.total_compartments || 16} Doors</span>
                  </div>
                  <div className="mp-detail-cell">
                    <span className="mp-detail-label">Bound Merchant</span>
                    <span className="mp-detail-val">
                      {st.payment_merchant_name
                        ? `${st.payment_merchant_name} (${st.payment_merchant_no || 'V5Pay'})`
                        : 'Not Linked'}
                    </span>
                  </div>
                </div>

                <div className="mp-card-footer">
                  <button
                    type="button"
                    className="mp-btn-secondary"
                    onClick={() => {
                      setModalStation(st);
                      setModalInitialTab('logs');
                    }}
                  >
                    <ScrollText size={14} />
                    <span>Recent Logs</span>
                  </button>

                  <button
                    type="button"
                    className="mp-btn-primary"
                    onClick={() => {
                      setModalStation(st);
                      setModalInitialTab('config');
                    }}
                  >
                    <Settings size={14} />
                    <span>Payment Configuration</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalStation && (
        <StationPaymentConfigModal
          station={modalStation}
          initialTab={modalInitialTab}
          showTabs={false}
          onClose={() => setModalStation(null)}
          onSaved={async () => {
            if (onRefreshStations) {
              await onRefreshStations();
            }
            setModalStation(null);
          }}
          onNavigateToMerchants={onNavigateToMerchants}
        />
      )}
    </div>
  );
}
