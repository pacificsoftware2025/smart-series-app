import React, { useState, useEffect } from 'react';
import { RefreshCw, Download, Search } from 'lucide-react';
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

// Computes clean integer Y-axis ticks (0, step, 2*step, 3*step, 4*step) for order counts
function computeOrderAxisScale(maxValue) {
  const rawMax = Number(maxValue) || 0;
  if (rawMax <= 0) {
    return { max: 4, ticks: [0, 1, 2, 3, 4] };
  }

  const targetStep = rawMax / 4;
  const magnitude = Math.pow(10, Math.floor(Math.log10(targetStep)));
  const normalized = targetStep / magnitude;

  let niceNormalized = 10;
  if (normalized <= 1) {
    niceNormalized = 1;
  } else if (normalized <= 2) {
    niceNormalized = 2;
  } else if (normalized <= 2.5) {
    niceNormalized = 2.5;
  } else if (normalized <= 5) {
    niceNormalized = 5;
  }

  let step = Math.ceil(niceNormalized * magnitude);
  if (step < 1) {
    step = 1;
  }
  const niceMax = step * 4;
  return {
    max: niceMax,
    ticks: [0, step, step * 2, step * 3, niceMax],
  };
}

function truncateLabel(text, maxChars) {
  const clean = String(text || '').trim();
  if (clean.length <= maxChars) {
    return clean;
  }
  return clean.slice(0, maxChars - 1) + '…';
}

// ==============================================================================
// SUB-COMPONENT: LockerOrdersRankingChart
// Vertical bar chart ranking each bound locker machine by total orders.
// ==============================================================================
function LockerOrdersRankingChart(props) {
  const lockers = Array.isArray(props.lockers) ? props.lockers : [];
  const periodLabel = props.periodLabel || 'Last 30 Days';
  const [hoveredIdx, setHoveredIdx] = useState(null);

  // Rank lockers strictly by order count (ties broken by paid count, then revenue)
  const rankedByOrders = lockers.slice().sort(function (a, b) {
    return (
      (Number(b.orderVolume) - Number(a.orderVolume)) ||
      (Number(b.paidTransactions) - Number(a.paidTransactions)) ||
      (Number(b.revenue) - Number(a.revenue))
    );
  });

  let maxOrders = 0;
  let totalPeriodOrders = 0;
  for (let i = 0; i < rankedByOrders.length; i += 1) {
    const count = Number(rankedByOrders[i].orderVolume) || 0;
    totalPeriodOrders += count;
    if (count > maxOrders) {
      maxOrders = count;
    }
  }

  const width = 900;
  const height = 250;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 36;
  const padBottom = 46;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const baselineY = padTop + chartH;

  const scale = computeOrderAxisScale(maxOrders);
  const slotCount = Math.max(1, rankedByOrders.length);
  const slotW = chartW / slotCount;
  const barW = Math.max(24, Math.min(68, slotW * 0.45));

  const bars = rankedByOrders.map(function (item, idx) {
    const orderCount = Number(item.orderVolume) || 0;
    const paidCount = Number(item.paidTransactions) || 0;
    const revAmount = Number(item.revenue) || 0;
    const centerX = padLeft + slotW * idx + slotW / 2;

    let ratioH = 0;
    if (scale.max > 0) {
      ratioH = Math.min(1, Math.max(0, orderCount / scale.max));
    }
    let barH = 0;
    if (orderCount > 0) {
      barH = Math.max(6, ratioH * chartH);
    }

    return {
      idx: idx,
      orderRank: idx + 1,
      stationId: item.stationId,
      stationName: item.stationName || item.stationId,
      orderVolume: orderCount,
      paidTransactions: paidCount,
      revenue: revAmount,
      centerX: centerX,
      barX: centerX - barW / 2,
      barY: baselineY - barH,
      barH: barH,
    };
  });

  let activeBar = null;
  if (hoveredIdx !== null && bars[hoveredIdx]) {
    activeBar = bars[hoveredIdx];
  }

  let tooltipLeftPct = 50;
  if (activeBar) {
    tooltipLeftPct = (activeBar.centerX / width) * 100;
    if (tooltipLeftPct < 14) tooltipLeftPct = 14;
    if (tooltipLeftPct > 86) tooltipLeftPct = 86;
  }

  let maxLabelChars = 28;
  if (bars.length > 8) {
    maxLabelChars = 11;
  } else if (bars.length > 5) {
    maxLabelChars = 15;
  } else if (bars.length > 3) {
    maxLabelChars = 20;
  }

  return (
    <section className="la-panel-card">
      <div className="la-panel-head">
        <div>
          <h3 className="la-panel-title">Locker Orders Ranking</h3>
          <p className="la-panel-sub">
            Total orders ({periodLabel}): <strong>{totalPeriodOrders}</strong>
          </p>
        </div>
      </div>

      {bars.length === 0 ? (
        <div className="la-empty-state">
          No bound locker machines assigned to this operator yet.
        </div>
      ) : (
        <div
          className="la-chart-wrap"
          onMouseLeave={function () { setHoveredIdx(null); }}
        >
          <svg
            viewBox={'0 0 ' + width + ' ' + height}
            className="la-chart-svg"
            role="img"
            aria-label="Locker ranking by orders"
          >
            {/* Horizontal grid lines & Y-axis order ticks */}
            {scale.ticks.map(function (tickVal, idx) {
              const ratio = scale.max > 0 ? tickVal / scale.max : 0;
              const yPos = baselineY - ratio * chartH;
              const lineStroke = idx === 0 ? '#cbd5e1' : '#f1f5f9';
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    y1={yPos}
                    x2={width - padRight}
                    y2={yPos}
                    stroke={lineStroke}
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 10}
                    y={yPos + 4}
                    textAnchor="end"
                    className="la-axis-text"
                  >
                    {tickVal}
                  </text>
                </g>
              );
            })}

            {/* Ranked locker bars */}
            {bars.map(function (bar) {
              const isHovered = hoveredIdx === bar.idx;
              let fillColor = '#0f172a';
              if (bar.orderRank === 1 || isHovered) {
                fillColor = '#ea580c';
              }

              let countY = baselineY - 10;
              if (bar.barH > 0) {
                countY = bar.barY - 8;
              }

              return (
                <g key={bar.stationId}>
                  {/* Exact order count label above bar */}
                  <text
                    x={bar.centerX}
                    y={countY}
                    textAnchor="middle"
                    className={
                      bar.orderRank === 1 || isHovered
                        ? 'la-bar-count is-highlight'
                        : 'la-bar-count'
                    }
                  >
                    {bar.orderVolume}
                  </text>

                  {/* Bar rect (or subtle baseline indicator if 0 orders) */}
                  {bar.barH > 0 && (
                    <rect
                      x={bar.barX}
                      y={bar.barY}
                      width={barW}
                      height={bar.barH}
                      rx="5"
                      fill={fillColor}
                    />
                  )}
                  {bar.barH === 0 && (
                    <rect
                      x={bar.barX}
                      y={baselineY - 3}
                      width={barW}
                      height={3}
                      rx="1.5"
                      fill={isHovered ? '#ea580c' : '#cbd5e1'}
                    />
                  )}

                  {/* X-axis Locker Name + Rank */}
                  <text
                    x={bar.centerX}
                    y={baselineY + 18}
                    textAnchor="middle"
                    className="la-axis-locker-name"
                  >
                    {'#' + bar.orderRank + ' ' + truncateLabel(bar.stationName, maxLabelChars)}
                  </text>
                  <text
                    x={bar.centerX}
                    y={baselineY + 33}
                    textAnchor="middle"
                    className="la-axis-locker-id"
                  >
                    {bar.stationId}
                  </text>

                  {/* Invisible full-column hover target */}
                  <rect
                    x={padLeft + slotW * bar.idx}
                    y={padTop}
                    width={slotW}
                    height={chartH + 36}
                    fill="transparent"
                    style={{ cursor: 'pointer' }}
                    onMouseEnter={function () { setHoveredIdx(bar.idx); }}
                  />
                </g>
              );
            })}
          </svg>

          {activeBar && (
            <div className="la-tooltip" style={{ left: tooltipLeftPct + '%' }}>
              <span className="la-tooltip-title">
                #{activeBar.orderRank} {activeBar.stationName}
              </span>
              <strong className="la-tooltip-val">
                {activeBar.orderVolume} order{activeBar.orderVolume === 1 ? '' : 's'}
              </strong>
              <span className="la-tooltip-sub">
                {activeBar.paidTransactions} paid • {formatCurrencyPhp(activeBar.revenue)}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ==============================================================================
// REACT COMPONENT: LockerAnalyticsTab
// Displays top-selling locker machines and per-locker revenue across time periods.
// Props work like function arguments passed from OperatorView.
// ==============================================================================
export function LockerAnalyticsTab() {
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
      if (result && result.selectedMonth) {
        // Populate the Month dropdown once from the first API response without overwriting
        // a month the operator already picked.
        setSelectedMonth(function (prevMonth) {
          if (prevMonth) {
            return prevMonth;
          }
          return result.selectedMonth;
        });
      }
    } catch (err) {
      setErrorMsg((err && err.message) || 'Unable to load locker analytics.');
    } finally {
      setIsLoading(false);
    }
  }

  // Only include `selectedMonth` in the fetch dependency when viewing 'month' mode.
  // For preset ranges ('today', '7d', '30d', '90d', 'all'), the backend ignores `month`, so
  // auto-populating `selectedMonth` on mount will NOT trigger a redundant second API call.
  let activeMonthForFetch = '';
  if (range === 'month') {
    activeMonthForFetch = selectedMonth;
  }

  // useEffect runs automatically when this tab opens or when the active period filter changes.
  // Think of this like a Vanilla JS change listener that fetches fresh data only when the
  // active query parameters actually change.
  useEffect(function () {
    loadLockerAnalytics(range, activeMonthForFetch);
  }, [range, activeMonthForFetch]);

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
      'OnlineRevenuePHP',
      'ManualRevenuePHP',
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
            onClick={function () { loadLockerAnalytics(range, activeMonthForFetch); }}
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
          {/* TIER 1: Locker Orders Ranking Analytics Chart */}
          <LockerOrdersRankingChart
            lockers={lockers}
            periodLabel={activePeriodLabel}
          />

          {/* TIER 2: Top Performing Locker Summary Card */}
          <section className="la-top-banner-card">
            <div className="la-top-banner-left">
              <div className="la-card-top">
                <span className="la-eyebrow">TOP PERFORMING LOCKER</span>
              </div>
              {topLocker ? (
                <div className="la-top-identity">
                  <div className="la-top-name">{topLocker.stationName}</div>
                  <div className="la-top-sub">{topLocker.stationId}</div>
                </div>
              ) : (
                <div className="la-top-name">—</div>
              )}
            </div>

            <div className="la-top-banner-metrics">
              <div className="la-top-metric-block">
                <span className="la-f-lbl">Revenue</span>
                <div className="la-hero-val is-orange">
                  {topLocker ? formatCurrencyPhp(topLocker.revenue) : '₱0.00'}
                </div>
              </div>
              <div className="la-top-metric-divider" />
              <div className="la-top-metric-block">
                <span className="la-f-lbl">Paid</span>
                <strong className="la-top-metric-val is-emerald">
                  {topLocker ? topLocker.paidTransactions : 0}
                </strong>
              </div>
              <div className="la-top-metric-divider" />
              <div className="la-top-metric-block">
                <span className="la-f-lbl">Orders</span>
                <strong className="la-top-metric-val">
                  {topLocker ? topLocker.orderVolume : 0}
                </strong>
              </div>
            </div>
          </section>

          {/* TIER 3: Detailed Revenue Table of Every Locker Machine */}
          <section className="la-panel-card">
            <div className="la-panel-head">
              <h3 className="la-panel-title">Revenue Breakdown — Every Locker</h3>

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
                      <th className="la-right">Today</th>
                      <th className="la-right">This Month</th>
                      <th className="la-right">Doors Used</th>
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
                          <td className="la-right la-mono">
                            {formatCurrencyPhp(row.todayRevenue)}
                          </td>
                          <td className="la-right la-mono">
                            {formatCurrencyPhp(row.monthRevenue)}
                          </td>
                          <td className="la-right la-mono">
                            {row.occupiedCompartments} / {row.totalCompartments}
                          </td>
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
