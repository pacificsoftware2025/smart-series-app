import React, { useState, useEffect } from 'react';
import { RefreshCw, Download, Search, ArrowUpRight } from 'lucide-react';
import { fetchOperatorLockerAnalytics } from '../../../services/api';
import './LockerAnalyticsTab.css';

// Formats a number as Philippine Peso currency (e.g. ₱1,250.00)
function formatCurrencyPhp(amount) {
  const num = Number(amount) || 0;
  return '₱' + num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// Formats a YYYY-MM key (e.g. '2026-12') into 'Dec 2026'
function formatMonthLabel(monthKey) {
  if (!monthKey || typeof monthKey !== 'string') {
    return 'Current Month';
  }
  const parts = monthKey.split('-');
  if (parts.length !== 2) {
    return monthKey;
  }
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
  if (Number.isNaN(dt.getTime())) {
    return monthKey;
  }
  return dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

// Human-readable label for the selected date range filter
function getRangeLabel(range, selectedMonth) {
  if (range === 'today') return 'Today';
  if (range === '7d') return 'Last 7 Days';
  if (range === '30d') return 'Last 30 Days';
  if (range === '90d') return 'Last 90 Days';
  if (range === 'all') return 'All Time';
  if (range === 'month') return formatMonthLabel(selectedMonth);
  return 'Last 30 Days';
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

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: '90d', label: '90 Days' },
  { key: 'all', label: 'All Time' },
];

// ==============================================================================
// REACT COMPONENT: LockerAnalyticsTab
// Displays top-selling locker machines and per-locker revenue across time periods.
// Props work like function arguments passed from OperatorView.
// ==============================================================================
export function LockerAnalyticsTab(props) {
  const onOpenLockerSales = props.onOpenLockerSales || null;

  // useState stores UI state like local JavaScript variables, automatically re-rendering
  // the page whenever a setter (e.g. setData, setRange) is called.
  const [range, setRange] = useState('30d');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('revenue'); // 'revenue' | 'orders' | 'avg' | 'today' | 'month'

  // Loads live per-locker revenue from Express GET /api/orders/analytics/lockers
  async function loadLockerAnalytics(activeRange, activeMonth) {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const result = await fetchOperatorLockerAnalytics({
        range: activeRange,
        month: activeMonth,
      });
      setData(result);
      if (result && result.selectedMonth && !activeMonth) {
        setSelectedMonth(result.selectedMonth);
      }
    } catch (err) {
      setErrorMsg((err && err.message) || 'Unable to load locker analytics.');
    } finally {
      setIsLoading(false);
    }
  }

  // useEffect runs automatically when this tab opens or when the time range / month changes.
  useEffect(function () {
    loadLockerAnalytics(range, selectedMonth);
  }, [range, selectedMonth]);

  function handleSelectPresetRange(nextKey) {
    setRange(nextKey);
  }

  function handleSelectMonth(monthValue) {
    setSelectedMonth(monthValue);
    setRange('month');
  }

  const summary = (data && data.summary) || {
    totalRevenue: 0,
    v5payRevenue: 0,
    manualRevenue: 0,
    totalPaidTransactions: 0,
    totalOrders: 0,
    completedOrders: 0,
    totalLockers: 0,
    activeLockersWithSales: 0,
    averageRevenuePerLocker: 0,
    topLocker: null,
  };
  const lockers = (data && Array.isArray(data.lockers)) ? data.lockers : [];
  const availableMonths = (data && Array.isArray(data.availableMonths)) ? data.availableMonths : [];

  const activePeriodLabel = getRangeLabel(range, selectedMonth || (data && data.selectedMonth));

  // Highest single-machine revenue in the current period (used to scale the horizontal bars)
  let topBarMax = 0;
  for (let i = 0; i < lockers.length; i += 1) {
    const rev = Number(lockers[i].revenue) || 0;
    if (rev > topBarMax) {
      topBarMax = rev;
    }
  }

  // Filter & sort table rows cleanly without mutating the original ranked array
  const cleanSearch = String(searchQuery || '').trim().toLowerCase();
  const filteredLockers = lockers.filter(function (item) {
    if (!cleanSearch) {
      return true;
    }
    const nameMatch = String(item.stationName || '').toLowerCase().includes(cleanSearch);
    const idMatch = String(item.stationId || '').toLowerCase().includes(cleanSearch);
    const addrMatch = String(item.address || '').toLowerCase().includes(cleanSearch);
    return nameMatch || idMatch || addrMatch;
  });

  const sortedLockers = filteredLockers.slice().sort(function (a, b) {
    if (sortBy === 'orders') {
      return (b.orderVolume - a.orderVolume) || (b.revenue - a.revenue);
    }
    if (sortBy === 'avg') {
      return (b.avgOrderValue - a.avgOrderValue) || (b.revenue - a.revenue);
    }
    if (sortBy === 'today') {
      return (b.todayRevenue - a.todayRevenue) || (b.revenue - a.revenue);
    }
    if (sortBy === 'month') {
      return (b.monthRevenue - a.monthRevenue) || (b.revenue - a.revenue);
    }
    return (b.revenue - a.revenue) || (b.paidTransactions - a.paidTransactions);
  });

  function handleExportCsv() {
    if (sortedLockers.length === 0) {
      return;
    }
    const headers = [
      'Rank',
      'StationID',
      'LockerName',
      'Status',
      'Period',
      'PeriodRevenuePHP',
      'V5PayRevenuePHP',
      'ManualRevenuePHP',
      'RevenueSharePct',
      'PaidTransactions',
      'TotalOrders',
      'AvgOrderPHP',
      'TodayRevenuePHP',
      'ThisMonthRevenuePHP',
      'OccupiedDoors',
      'TotalDoors',
    ];
    const lines = [headers.join(',')];
    for (let i = 0; i < sortedLockers.length; i += 1) {
      const row = sortedLockers[i];
      lines.push(
        [
          escapeCsvCell(row.rank),
          escapeCsvCell(row.stationId),
          escapeCsvCell(row.stationName),
          escapeCsvCell(row.status),
          escapeCsvCell(activePeriodLabel),
          escapeCsvCell(Number(row.revenue || 0).toFixed(2)),
          escapeCsvCell(Number(row.v5payRevenue || 0).toFixed(2)),
          escapeCsvCell(Number(row.manualRevenue || 0).toFixed(2)),
          escapeCsvCell(Number(row.revenueSharePct || 0).toFixed(1) + '%'),
          escapeCsvCell(row.paidTransactions),
          escapeCsvCell(row.orderVolume),
          escapeCsvCell(Number(row.avgOrderValue || 0).toFixed(2)),
          escapeCsvCell(Number(row.todayRevenue || 0).toFixed(2)),
          escapeCsvCell(Number(row.monthRevenue || 0).toFixed(2)),
          escapeCsvCell(row.occupiedCompartments),
          escapeCsvCell(row.totalCompartments),
        ].join(',')
      );
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const todayIso = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.setAttribute('download', 'locker-analytics-' + range + '-' + todayIso + '.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  let refreshLabel = 'Refresh';
  if (isLoading) {
    refreshLabel = 'Syncing...';
  }

  const topLocker = summary.topLocker;

  return (
    <div className="la-page">
      {/* Page Header & Period Filter Controls */}
      <header className="la-header-row">
        <div>
          <h2 className="la-page-title">Locker Analytics</h2>
          <p className="la-page-subtitle">
            Top-selling locker machines and per-locker revenue performance ({activePeriodLabel})
          </p>
        </div>

        <div className="la-header-actions">
          <div className="la-range-group" role="tablist" aria-label="Time period filter">
            {RANGE_OPTIONS.map(function (opt) {
              let btnCls = 'la-range-btn';
              if (range === opt.key) {
                btnCls = 'la-range-btn is-active';
              }
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={range === opt.key}
                  className={btnCls}
                  onClick={function () { handleSelectPresetRange(opt.key); }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {availableMonths.length > 0 && (
            <select
              value={selectedMonth || availableMonths[0]}
              onChange={function (e) { handleSelectMonth(e.target.value); }}
              className={range === 'month' ? 'la-month-select is-active' : 'la-month-select'}
              aria-label="Filter by month"
            >
              {availableMonths.map(function (mKey) {
                return (
                  <option key={mKey} value={mKey}>
                    {formatMonthLabel(mKey)}
                  </option>
                );
              })}
            </select>
          )}

          <button
            type="button"
            className="la-action-btn"
            onClick={handleExportCsv}
            disabled={isLoading || sortedLockers.length === 0}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            className="la-action-btn"
            onClick={function () { loadLockerAnalytics(range, selectedMonth); }}
            disabled={isLoading}
          >
            <RefreshCw size={14} className={isLoading ? 'la-spin' : ''} />
            <span>{refreshLabel}</span>
          </button>
        </div>
      </header>

      {errorMsg !== '' && (
        <div className="la-error-banner" role="alert">
          {errorMsg}
        </div>
      )}

      {isLoading && !data && (
        <div className="la-loading-card">Loading locker revenue rankings...</div>
      )}

      {data && (
        <div className="la-stack">
          {/* TIER 1: 3 Fleet Summary KPI Cards */}
          <section className="la-kpi-grid">
            <div className="la-kpi-card">
              <div className="la-card-top">
                <span className="la-eyebrow">TOP PERFORMING LOCKER</span>
                <span className="la-tag-orange">{activePeriodLabel}</span>
              </div>
              {topLocker ? (
                <div>
                  <div className="la-top-name">{topLocker.stationName}</div>
                  <div className="la-top-sub">{topLocker.stationId}</div>
                  <div className="la-hero-val is-orange">
                    {formatCurrencyPhp(topLocker.revenue)}
                  </div>
                </div>
              ) : (
                <div className="la-hero-val">—</div>
              )}
              <div className="la-footer-trio">
                <div className="la-footer-col">
                  <span className="la-f-lbl">Share</span>
                  <strong className="la-f-val">
                    {topLocker ? topLocker.revenueSharePct + '%' : '0%'}
                  </strong>
                </div>
                <div className="la-footer-col">
                  <span className="la-f-lbl">Paid</span>
                  <strong className="la-f-val is-emerald">
                    {topLocker ? topLocker.paidTransactions : 0}
                  </strong>
                </div>
                <div className="la-footer-col">
                  <span className="la-f-lbl">Orders</span>
                  <strong className="la-f-val">
                    {topLocker ? topLocker.orderVolume : 0}
                  </strong>
                </div>
              </div>
            </div>

            <div className="la-kpi-card">
              <div className="la-card-top">
                <span className="la-eyebrow">TOTAL FLEET REVENUE</span>
                <span className="la-tag-muted">{activePeriodLabel}</span>
              </div>
              <div className="la-hero-val">
                {formatCurrencyPhp(summary.totalRevenue)}
              </div>
              <div className="la-footer-trio">
                <div className="la-footer-col">
                  <span className="la-f-lbl">V5Pay</span>
                  <strong className="la-f-val is-emerald">
                    {formatCurrencyPhp(summary.v5payRevenue)}
                  </strong>
                </div>
                <div className="la-footer-col">
                  <span className="la-f-lbl">Manual</span>
                  <strong className="la-f-val">
                    {formatCurrencyPhp(summary.manualRevenue)}
                  </strong>
                </div>
                <div className="la-footer-col">
                  <span className="la-f-lbl">Paid Txns</span>
                  <strong className="la-f-val">{summary.totalPaidTransactions}</strong>
                </div>
              </div>
            </div>

            <div className="la-kpi-card">
              <div className="la-card-top">
                <span className="la-eyebrow">AVG REVENUE / LOCKER</span>
                <span className="la-tag-muted">{summary.totalLockers} Machines</span>
              </div>
              <div className="la-hero-val">
                {formatCurrencyPhp(summary.averageRevenuePerLocker)}
              </div>
              <div className="la-footer-trio">
                <div className="la-footer-col">
                  <span className="la-f-lbl">With Sales</span>
                  <strong className="la-f-val is-emerald">{summary.activeLockersWithSales}</strong>
                </div>
                <div className="la-footer-col">
                  <span className="la-f-lbl">Orders</span>
                  <strong className="la-f-val">{summary.totalOrders}</strong>
                </div>
                <div className="la-footer-col">
                  <span className="la-f-lbl">Completed</span>
                  <strong className="la-f-val">{summary.completedOrders}</strong>
                </div>
              </div>
            </div>
          </section>

          {/* TIER 2: Top Sales per Locker Machine (Horizontal Ranked Bar Chart) */}
          <section className="la-panel-card">
            <div className="la-panel-head">
              <div>
                <h3 className="la-panel-title">Top Sales by Locker Machine</h3>
                <p className="la-panel-sub">
                  Ranked by paid revenue during <strong>{activePeriodLabel}</strong> across all {lockers.length} bound locker{lockers.length === 1 ? '' : 's'}
                </p>
              </div>
            </div>

            {lockers.length === 0 ? (
              <div className="la-empty-state">
                No bound locker machines assigned to this operator yet.
              </div>
            ) : (
              <div className="la-rank-list">
                {lockers.map(function (item) {
                  let barWidthPct = 0;
                  if (topBarMax > 0 && item.revenue > 0) {
                    barWidthPct = Math.max(4, Math.round((item.revenue / topBarMax) * 100));
                  }

                  let statusDotCls = 'la-status-dot is-offline';
                  if (item.status === 'online') {
                    statusDotCls = 'la-status-dot is-online';
                  } else if (item.status === 'maintenance') {
                    statusDotCls = 'la-status-dot is-maint';
                  }

                  let rankBadgeCls = 'la-rank-badge';
                  if (item.rank === 1 && item.revenue > 0) {
                    rankBadgeCls = 'la-rank-badge is-first';
                  }

                  return (
                    <div key={item.stationId} className="la-rank-row">
                      <div className="la-rank-meta">
                        <span className={rankBadgeCls}>#{item.rank}</span>
                        <div className="la-rank-identity">
                          <div className="la-rank-name-row">
                            <span className={statusDotCls} />
                            <strong className="la-rank-name">{item.stationName}</strong>
                            <span className="la-rank-id">{item.stationId}</span>
                          </div>
                          <span className="la-rank-stats">
                            {item.paidTransactions} paid • {item.orderVolume} order{item.orderVolume === 1 ? '' : 's'} • Avg {formatCurrencyPhp(item.avgOrderValue)}
                          </span>
                        </div>
                      </div>

                      <div className="la-rank-bar-col">
                        <div className="la-rank-bar-track">
                          <div
                            className={item.rank === 1 ? 'la-rank-bar-fill is-top' : 'la-rank-bar-fill'}
                            style={{ width: barWidthPct + '%' }}
                          />
                        </div>
                      </div>

                      <div className="la-rank-amount-col">
                        <strong className="la-rank-amount">{formatCurrencyPhp(item.revenue)}</strong>
                        <span className="la-rank-share">{item.revenueSharePct}% of fleet</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* TIER 3: Detailed Revenue Table of Every Locker Machine */}
          <section className="la-panel-card">
            <div className="la-panel-head">
              <div>
                <h3 className="la-panel-title">Revenue Breakdown — Every Locker</h3>
                <p className="la-panel-sub">
                  Compare period sales, today&apos;s earnings, monthly totals, and live door occupancy per machine
                </p>
              </div>

              <div className="la-table-tools">
                <div className="la-search-wrap">
                  <Search size={14} className="la-search-icon" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={function (e) { setSearchQuery(e.target.value); }}
                    placeholder="Filter locker name or ID..."
                    className="la-search-input"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={function (e) { setSortBy(e.target.value); }}
                  className="la-sort-select"
                  aria-label="Sort lockers by"
                >
                  <option value="revenue">Sort: Period Revenue</option>
                  <option value="orders">Sort: Order Volume</option>
                  <option value="avg">Sort: Avg Ticket</option>
                  <option value="today">Sort: Today Revenue</option>
                  <option value="month">Sort: This Month</option>
                </select>
              </div>
            </div>

            {sortedLockers.length === 0 ? (
              <div className="la-empty-state">
                No lockers match your current search filter.
              </div>
            ) : (
              <div className="la-table-wrap">
                <table className="la-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Locker Machine</th>
                      <th>Status</th>
                      <th className="la-right">{activePeriodLabel} Revenue</th>
                      <th className="la-right">Share</th>
                      <th className="la-right">Paid / Orders</th>
                      <th className="la-right">Avg Ticket</th>
                      <th className="la-right">Today</th>
                      <th className="la-right">This Month</th>
                      <th className="la-right">Doors Used</th>
                      {onOpenLockerSales && <th className="la-right">Trend</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedLockers.map(function (row) {
                      let statusPillCls = 'la-status-pill is-offline';
                      let statusText = 'Offline';
                      if (row.status === 'online') {
                        statusPillCls = 'la-status-pill is-online';
                        statusText = 'Online';
                      } else if (row.status === 'maintenance') {
                        statusPillCls = 'la-status-pill is-maint';
                        statusText = 'Maintenance';
                      }

                      return (
                        <tr key={row.stationId}>
                          <td className="la-mono la-bold">#{row.rank}</td>
                          <td>
                            <div className="la-cell-name">{row.stationName}</div>
                            <div className="la-cell-sub la-mono">{row.stationId}</div>
                          </td>
                          <td>
                            <span className={statusPillCls}>{statusText}</span>
                          </td>
                          <td className="la-right la-bold la-orange">
                            {formatCurrencyPhp(row.revenue)}
                          </td>
                          <td className="la-right la-mono">{row.revenueSharePct}%</td>
                          <td className="la-right la-mono">
                            {row.paidTransactions} / {row.orderVolume}
                          </td>
                          <td className="la-right la-mono">
                            {formatCurrencyPhp(row.avgOrderValue)}
                          </td>
                          <td className="la-right la-mono">
                            {formatCurrencyPhp(row.todayRevenue)}
                          </td>
                          <td className="la-right la-mono">
                            {formatCurrencyPhp(row.monthRevenue)}
                          </td>
                          <td className="la-right la-mono">
                            {row.occupiedCompartments} / {row.totalCompartments}
                          </td>
                          {onOpenLockerSales && (
                            <td className="la-right">
                              <button
                                type="button"
                                className="la-view-btn"
                                onClick={function () { onOpenLockerSales(row.stationId); }}
                              >
                                <span>Sales</span>
                                <ArrowUpRight size={13} />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
