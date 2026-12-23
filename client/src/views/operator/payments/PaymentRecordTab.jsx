import React, { useState, useEffect } from 'react';
import {
  RefreshCw,
  Download,
  Search,
  AlertTriangle,
  X,
  ChevronLeft,
  ChevronRight,
  Receipt,
} from 'lucide-react';
import { fetchOperatorPaymentRecords } from '../../../services/api';
import './PaymentRecordTab.css';

function formatMoneyPhp(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return '₱0.00';
  return '₱' + num.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateTime(dateStr) {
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

function getStatusBadgeMeta(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'paid') {
    return { cls: 'pr-status-pill is-paid', label: 'Paid' };
  }
  if (s === 'waiting') {
    return { cls: 'pr-status-pill is-waiting', label: 'Waiting' };
  }
  if (s === 'processing') {
    return { cls: 'pr-status-pill is-waiting', label: 'Processing' };
  }
  if (s === 'expired') {
    return { cls: 'pr-status-pill is-expired', label: 'Expired' };
  }
  if (s === 'failed') {
    return { cls: 'pr-status-pill is-failed', label: 'Failed' };
  }
  return { cls: 'pr-status-pill is-waiting', label: status || 'Unknown' };
}

function formatModeLabel(mode) {
  const lower = String(mode || '').toLowerCase();
  if (lower === 'live') {
    return 'Live';
  }
  if (lower === 'manual') {
    return 'Manual Override';
  }
  return 'Sandbox';
}

function formatPaymentMethodLabel(method) {
  const lower = String(method || '').toLowerCase();
  if (lower === 'gcash_manual') return 'Direct GCash';
  if (lower === 'maya_manual') return 'Direct Maya';
  if (lower === 'bank_manual') return 'Bank Transfer';
  if (lower === 'cash') return 'Cash';
  if (lower === 'qrph') return 'QRPH';
  return (method || 'QRPH').toUpperCase();
}

function escapeCsvCell(raw) {
  let text = String(raw === null || raw === undefined ? '' : raw);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = "'" + text;
  }
  if (text.includes('"') || text.includes(',') || text.includes('\n')) {
    return '"' + text.replace(/"/g, '""') + '"';
  }
  return text;
}

const PAGE_SIZE = 10;

function buildPageNumbers(currentPage, totalPages) {
  const total = Math.max(1, Number(totalPages || 1));
  const current = Math.min(Math.max(1, Number(currentPage || 1)), total);
  const pages = [];
  let start = Math.max(1, current - 2);
  let end = Math.min(total, start + 4);
  if (end - start < 4) {
    start = Math.max(1, end - 4);
  }
  for (let i = start; i <= end; i += 1) {
    pages.push(i);
  }
  return pages;
}

// Props (stations) work like function arguments passed from OperatorView.
export function PaymentRecordTab({ stations = [] }) {
  // useState works like local memory variables, except calling the setter (e.g. setRecords)
  // tells React to re-render the table and KPIs on screen automatically.
  const [summary, setSummary] = useState({
    totalCollected: 0,
    paidCount: 0,
    pendingCount: 0,
    failedOrExpiredCount: 0,
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [records, setRecords] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [stationFilter, setStationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  // Selected row modal
  const [selectedRecord, setSelectedRecord] = useState(null);

  // useEffect acts like a watcher/listener: when searchInput changes, wait 300ms
  // before updating debouncedSearch (classic debounce). Return function cleans up old timer.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Plain async helper function (like calling fetch() in Vanilla JS) to query our Express API.
  async function loadRecords() {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const result = await fetchOperatorPaymentRecords({
        stationId: stationFilter,
        status: statusFilter,
        search: debouncedSearch,
        startDate,
        endDate,
        page,
        limit: PAGE_SIZE,
      });
      setSummary(result.summary || {
        totalCollected: 0,
        paidCount: 0,
        pendingCount: 0,
        failedOrExpiredCount: 0,
      });
      setPagination(result.pagination || {
        page: 1,
        limit: PAGE_SIZE,
        total: 0,
        totalPages: 1,
      });
      setRecords(Array.isArray(result.records) ? result.records : []);
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load payment records.');
    } finally {
      setIsLoading(false);
    }
  }

  // Re-run loadRecords automatically whenever any filter or the active page changes.
  useEffect(() => {
    loadRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stationFilter, statusFilter, debouncedSearch, startDate, endDate, page]);

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStationFilter('');
    setStatusFilter('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  }

  function handleExportCsv() {
    if (!records || records.length === 0) return;

    const headers = [
      'DateTime',
      'OrderID',
      'StationID',
      'StationName',
      'CustomerName',
      'Provider',
      'Mode',
      'MerchantName',
      'MerchantOrderNo',
      'ProviderTransId',
      'ReferenceNumber',
      'AmountPHP',
      'Status',
      'PaidAt',
      'Summary',
    ];

    const lines = [headers.join(',')];
    for (const r of records) {
      lines.push(
        [
          escapeCsvCell(r.paidAt || r.createdAt || ''),
          escapeCsvCell(r.orderId || ''),
          escapeCsvCell(r.stationId || ''),
          escapeCsvCell(r.stationName || ''),
          escapeCsvCell(r.customerName || ''),
          escapeCsvCell(r.provider || ''),
          escapeCsvCell(r.mode || ''),
          escapeCsvCell(r.merchantName || ''),
          escapeCsvCell(r.merchantOrderNo || ''),
          escapeCsvCell(r.providerTransId || ''),
          escapeCsvCell(r.referenceNumber || ''),
          escapeCsvCell(Number(r.amount || 0).toFixed(2)),
          escapeCsvCell(r.status || ''),
          escapeCsvCell(r.paidAt || ''),
          escapeCsvCell(r.summary || ''),
        ].join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute('download', `payment-records-${today}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const hasActiveFilters = Boolean(
    searchInput || stationFilter || statusFilter || startDate || endDate
  );

  return (
    <div className="pr-page">
      <div className="pr-header">
        <div>
          <h2 className="pr-title">Payment Record</h2>
          <p className="pr-subtitle">
            Track all QRPH payment transactions, settlements, and checkout attempts across your lockers.
          </p>
        </div>

        <div className="pr-header-actions">
          <button
            type="button"
            className="pr-btn-secondary"
            onClick={loadRecords}
            disabled={isLoading}
          >
            <RefreshCw size={14} className={isLoading ? 'pr-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="pr-btn-primary"
            onClick={handleExportCsv}
            disabled={records.length === 0}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* 4 Compact KPI Cards */}
      <div className="pr-kpi-grid">
        <div className="pr-kpi-card">
          <span className="pr-kpi-label">TOTAL COLLECTED</span>
          <span className="pr-kpi-val is-green">{formatMoneyPhp(summary.totalCollected)}</span>
          <span className="pr-kpi-sub">Verified finalized payments</span>
        </div>
        <div className="pr-kpi-card">
          <span className="pr-kpi-label">PAID TRANSACTIONS</span>
          <span className="pr-kpi-val">{summary.paidCount}</span>
          <span className="pr-kpi-sub">Settled QRPH &amp; ledger orders</span>
        </div>
        <div className="pr-kpi-card">
          <span className="pr-kpi-label">PENDING / WAITING</span>
          <span className="pr-kpi-val is-blue">{summary.pendingCount}</span>
          <span className="pr-kpi-sub">Active QRPH checkout sessions</span>
        </div>
        <div className="pr-kpi-card">
          <span className="pr-kpi-label">FAILED / EXPIRED</span>
          <span className="pr-kpi-val is-amber">{summary.failedOrExpiredCount}</span>
          <span className="pr-kpi-sub">Uncompleted QR checkout attempts</span>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="pr-filter-bar">
        <div className="pr-search-wrap">
          <Search size={14} className="pr-search-icon" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Order ID, Order Reference, Customer..."
            className="pr-search-input"
          />
        </div>

        <select
          value={stationFilter}
          onChange={(e) => {
            setStationFilter(e.target.value);
            setPage(1);
          }}
          className="pr-select"
        >
          <option value="">All Lockers</option>
          {stations.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name || st.id} ({st.id})
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="pr-select"
        >
          <option value="">All Status</option>
          <option value="paid">Paid</option>
          <option value="waiting">Waiting</option>
          <option value="processing">Processing</option>
          <option value="failed">Failed</option>
          <option value="expired">Expired</option>
        </select>

        <div className="pr-date-group">
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
            aria-label="Start Date"
            className="pr-date-input"
          />
          <span className="pr-date-sep">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
            aria-label="End Date"
            className="pr-date-input"
          />
        </div>

        {hasActiveFilters && (
          <button type="button" className="pr-clear-btn" onClick={handleClearFilters}>
            Clear Filters
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="pr-alert-error">
          <AlertTriangle size={16} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Records Table (uses plain conditional blocks instead of chained ternaries) */}
      <div className="pr-table-card">
        {isLoading && (
          <div className="pr-state-box">Loading payment records...</div>
        )}

        {!isLoading && records.length === 0 && (
          <div className="pr-state-box">
            <Receipt size={26} className="pr-empty-icon" />
            <div className="pr-empty-title">No Payment Records Found</div>
            <div className="pr-empty-sub">
              {hasActiveFilters
                ? 'Try clearing or widening your filter selection.'
                : 'Completed transactions and QRPH checkout attempts will appear here.'}
            </div>
          </div>
        )}

        {!isLoading && records.length > 0 && (
          <div className="pr-table-scroll">
            <table className="pr-table">
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Order ID</th>
                  <th>Locker</th>
                  <th>Customer</th>
                  <th>Order Reference</th>
                  <th className="pr-align-right">Amount</th>
                  <th>Status</th>
                  <th className="pr-align-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {records.map((rec) => {
                  const statusMeta = getStatusBadgeMeta(rec.status);
                  const primaryTime = rec.paidAt || rec.createdAt;
                  const orderRefText = rec.merchantOrderNo || rec.referenceNumber || '—';

                  return (
                    <tr key={rec.recordId} className="pr-row">
                      <td className="pr-cell-time">{formatDateTime(primaryTime)}</td>
                      <td className="pr-mono pr-cell-bold">{rec.orderId}</td>
                      <td>
                        <div className="pr-locker-name">{rec.stationName || rec.stationId}</div>
                        <div className="pr-locker-id pr-mono">{rec.stationId}</div>
                      </td>
                      <td>
                        <div className="pr-cust-name">{rec.customerName || 'Customer'}</div>
                        {rec.customerPhone && (
                          <div className="pr-cust-phone">{rec.customerPhone}</div>
                        )}
                      </td>
                      <td className="pr-mono">{orderRefText}</td>
                      <td className="pr-align-right pr-cell-amt">
                        {formatMoneyPhp(rec.amount)}
                      </td>
                      <td>
                        <span className={statusMeta.cls}>{statusMeta.label}</span>
                      </td>
                      <td className="pr-align-right">
                        <button
                          type="button"
                          className="pr-details-btn"
                          onClick={() => setSelectedRecord(rec)}
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {!isLoading && pagination.total > 0 && (() => {
          const pageLimit = Number(pagination.limit || PAGE_SIZE);
          const startRow = (pagination.page - 1) * pageLimit + 1;
          const endRow = Math.min(pagination.page * pageLimit, pagination.total);
          const pageNumbers = buildPageNumbers(pagination.page, pagination.totalPages);

          return (
            <div className="pr-pagination-bar">
              <span className="pr-pagination-info">
                Showing {startRow}–{endRow} of {pagination.total} record
                {pagination.total === 1 ? '' : 's'} (Page {pagination.page} of {pagination.totalPages})
              </span>

              <div className="pr-pagination-btns">
                <button
                  type="button"
                  className="pr-page-btn"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={14} />
                  <span>Prev</span>
                </button>

                {pageNumbers.map((num) => (
                  <button
                    key={num}
                    type="button"
                    className={
                      num === pagination.page
                        ? 'pr-page-btn pr-page-num is-active'
                        : 'pr-page-btn pr-page-num'
                    }
                    onClick={() => setPage(num)}
                  >
                    {num}
                  </button>
                ))}

                <button
                  type="button"
                  className="pr-page-btn"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Payment Record Detail Modal */}
      {selectedRecord && (
        <div className="pr-modal-backdrop" onClick={() => setSelectedRecord(null)}>
          <div className="pr-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="pr-modal-head">
              <div>
                <h3 className="pr-modal-title">Payment Record Details</h3>
                <p className="pr-modal-sub pr-mono">{selectedRecord.orderId}</p>
              </div>
              <button
                type="button"
                className="pr-modal-x"
                onClick={() => setSelectedRecord(null)}
                aria-label="Close payment details"
              >
                <X size={16} />
              </button>
            </div>

            <div className="pr-modal-body">
              <div className="pr-detail-grid">
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">STATUS</span>
                  <span className={getStatusBadgeMeta(selectedRecord.status).cls}>
                    {getStatusBadgeMeta(selectedRecord.status).label}
                  </span>
                </div>
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">AMOUNT</span>
                  <span className="pr-detail-val pr-detail-amt">
                    {formatMoneyPhp(selectedRecord.amount)}
                  </span>
                </div>
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">STATION</span>
                  <span className="pr-detail-val">
                    {selectedRecord.stationName} ({selectedRecord.stationId})
                  </span>
                </div>
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">PAYMENT METHOD &amp; MODE</span>
                  <span className="pr-detail-val">
                    {formatPaymentMethodLabel(selectedRecord.paymentMethod)} • {formatModeLabel(selectedRecord.mode)}
                  </span>
                </div>
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">MERCHANT ACCOUNT</span>
                  <span className="pr-detail-val">{selectedRecord.merchantName || '—'}</span>
                </div>
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">CUSTOMER</span>
                  <span className="pr-detail-val">
                    {selectedRecord.customerName}
                    {selectedRecord.customerPhone ? ` (${selectedRecord.customerPhone})` : ''}
                  </span>
                </div>
                <div className="pr-detail-cell pr-detail-full">
                  <span className="pr-detail-lbl">ORDER REFERENCE NO</span>
                  <span className="pr-detail-val pr-mono">{selectedRecord.merchantOrderNo || '—'}</span>
                </div>
                <div className="pr-detail-cell pr-detail-full">
                  <span className="pr-detail-lbl">TRANSACTION ID</span>
                  <span className="pr-detail-val pr-mono">
                    {selectedRecord.providerTransId || selectedRecord.referenceNumber || '—'}
                  </span>
                </div>
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">CREATED AT</span>
                  <span className="pr-detail-val">{formatDateTime(selectedRecord.createdAt)}</span>
                </div>
                <div className="pr-detail-cell">
                  <span className="pr-detail-lbl">PAID AT</span>
                  <span className="pr-detail-val">{formatDateTime(selectedRecord.paidAt)}</span>
                </div>
                <div className="pr-detail-cell pr-detail-full">
                  <span className="pr-detail-lbl">EXPIRES AT</span>
                  <span className="pr-detail-val">{formatDateTime(selectedRecord.expiresAt)}</span>
                </div>
                {Boolean(selectedRecord.summary) && (
                  <div className="pr-detail-cell pr-detail-full">
                    <span className="pr-detail-lbl">AUDIT SUMMARY / NOTE</span>
                    <span className="pr-detail-val">{selectedRecord.summary}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="pr-modal-footer">
              <button
                type="button"
                className="pr-btn-secondary"
                onClick={() => setSelectedRecord(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
