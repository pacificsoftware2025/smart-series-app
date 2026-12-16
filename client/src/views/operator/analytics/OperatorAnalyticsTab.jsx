import React, { useState, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchOperatorAnalyticsOverview } from '../../../services/api';
import './OperatorAnalyticsTab.css';

function formatCurrencyPhp(amount) {
  const num = Number(amount) || 0;
  return '₱' + num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatAxisCurrency(val) {
  const num = Number(val) || 0;
  return '₱' + num.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function formatAxisCount(val) {
  const num = Number(val) || 0;
  return num.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function formatShortDate(isoDate) {
  if (!isoDate || typeof isoDate !== 'string') {
    return '';
  }
  const parts = isoDate.split('-');
  if (parts.length !== 3) {
    return isoDate;
  }
  const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  if (Number.isNaN(dt.getTime())) {
    return isoDate;
  }
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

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

function computeAxisScale(maxValue, isInteger) {
  const rawMax = Number(maxValue) || 0;
  if (rawMax <= 0) {
    if (isInteger) {
      return { max: 4, ticks: [0, 1, 2, 3, 4] };
    }
    return { max: 100, ticks: [0, 25, 50, 75, 100] };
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

  let step = niceNormalized * magnitude;
  if (isInteger && step < 1) {
    step = 1;
  }
  const niceMax = step * 4;
  return {
    max: niceMax,
    ticks: [0, step, step * 2, step * 3, niceMax],
  };
}

function FleetRingGauge(props) {
  const online = Number(props.online) || 0;
  const total = Number(props.total) || 0;
  let pct = 0;
  if (total > 0) {
    pct = Math.round((online / total) * 100);
  }

  const size = 58;
  const stroke = 6;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <div className="oa-ring-wrap" aria-label={pct + '% online'}>
      <svg width={size} height={size} viewBox={'0 0 ' + size + ' ' + size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#f1f5f9"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#059669"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={'rotate(-90 ' + (size / 2) + ' ' + (size / 2) + ')'}
        />
      </svg>
      <span className="oa-ring-label">{pct}%</span>
    </div>
  );
}

function buildMonotoneCurve(points) {
  if (!points || points.length === 0) {
    return '';
  }
  if (points.length === 1) {
    return 'M ' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
  }

  const n = points.length;
  const slopes = [];
  for (let i = 0; i < n - 1; i += 1) {
    const dx = points[i + 1].x - points[i].x;
    const dy = points[i + 1].y - points[i].y;
    if (dx !== 0) {
      slopes.push(dy / dx);
    } else {
      slopes.push(0);
    }
  }

  const tangents = [slopes[0]];
  for (let i = 1; i < n - 1; i += 1) {
    const m0 = slopes[i - 1];
    const m1 = slopes[i];
    if (m0 * m1 <= 0) {
      tangents.push(0);
    } else {
      tangents.push((m0 + m1) / 2);
    }
  }
  tangents.push(slopes[n - 2]);

  for (let i = 0; i < n - 1; i += 1) {
    if (Math.abs(slopes[i]) < 1e-6) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const mag = Math.hypot(a, b);
      if (mag > 3) {
        const s = 3 / mag;
        tangents[i] = s * a * slopes[i];
        tangents[i + 1] = s * b * slopes[i];
      }
    }
  }

  let d = 'M ' + points[0].x.toFixed(1) + ' ' + points[0].y.toFixed(1);
  for (let i = 0; i < n - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const h = (p1.x - p0.x) / 3;
    const c1x = p0.x + h;
    const c1y = p0.y + tangents[i] * h;
    const c2x = p1.x - h;
    const c2y = p1.y - tangents[i + 1] * h;
    d +=
      ' C ' +
      c1x.toFixed(1) + ' ' + c1y.toFixed(1) + ', ' +
      c2x.toFixed(1) + ' ' + c2y.toFixed(1) + ', ' +
      p1.x.toFixed(1) + ' ' + p1.y.toFixed(1);
  }
  return d;
}

function WideSalesChart(props) {
  const data = props.data || [];
  const daysRange = props.daysRange || 7;
  const onChangeRange = props.onChangeRange;
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const width = 900;
  const height = 240;
  const padLeft = 58;
  const padRight = 32;
  const padTop = 44;
  const padBottom = 32;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const baselineY = padTop + chartH;

  let maxVal = 0;
  let totalSales = 0;
  let peakIdx = data.length > 0 ? data.length - 1 : 0;

  for (let i = 0; i < data.length; i += 1) {
    const val = Number(data[i].salesAmount) || 0;
    totalSales += val;
    if (val > maxVal) {
      maxVal = val;
      peakIdx = i;
    }
  }

  const scale = computeAxisScale(maxVal, false);
  const points = data.map(function (item, idx) {
    let ratioX = 0.5;
    if (data.length > 1) {
      ratioX = idx / (data.length - 1);
    }
    const x = padLeft + ratioX * chartW;
    const val = Number(item.salesAmount) || 0;
    let ratioY = 0;
    if (scale.max > 0) {
      ratioY = Math.min(1, Math.max(0, val / scale.max));
    }
    const y = baselineY - ratioY * chartH;
    return {
      idx: idx,
      x: x,
      y: y,
      date: item.date,
      salesAmount: val,
      paidTransactions: Number(item.paidTransactions) || 0,
    };
  });

  const curvePath = buildMonotoneCurve(points);
  let labelStride = 1;
  if (data.length > 12) {
    labelStride = 5;
  }

  let activeIdx = null;
  if (hoveredIdx !== null && points[hoveredIdx]) {
    activeIdx = hoveredIdx;
  } else if (points.length > 0) {
    if (maxVal > 0) {
      activeIdx = peakIdx;
    } else {
      activeIdx = points.length - 1;
    }
  }
  const activePoint = activeIdx !== null ? points[activeIdx] : null;

  let slotW = chartW;
  if (points.length > 1) {
    slotW = chartW / (points.length - 1);
  }

  let pillText = '₱0';
  if (activePoint) {
    pillText = formatCurrencyPhp(activePoint.salesAmount).replace(/\.00$/, '');
  }
  const pillW = Math.max(66, pillText.length * 8.5 + 24);
  const pillH = 28;
  let pillX = activePoint ? activePoint.x - pillW / 2 : 0;
  if (activePoint) {
    if (pillX < padLeft) pillX = padLeft;
    if (pillX + pillW > width - 6) pillX = width - 6 - pillW;
  }
  const pillY = activePoint ? Math.max(4, activePoint.y - 44) : 4;

  function getRangeBtnClass(targetDays) {
    if (daysRange === targetDays) {
      return 'oa-range-btn is-active';
    }
    return 'oa-range-btn';
  }

  return (
    <section className="oa-chart-card">
      <div className="oa-chart-head">
        <div>
          <h2 className="oa-chart-title">Sales Statistics</h2>
          <p className="oa-chart-sub">
            Period total: <strong className="oa-inline-strong">{formatCurrencyPhp(totalSales)}</strong>
            {activePoint && ` • ${formatShortDate(activePoint.date)}: ${activePoint.paidTransactions} paid`}
          </p>
        </div>

        <div className="oa-range-group" role="group" aria-label="Chart range">
          <button
            type="button"
            className={getRangeBtnClass(7)}
            onClick={function () { onChangeRange(7); }}
          >
            Past 7 days
          </button>
          <button
            type="button"
            className={getRangeBtnClass(30)}
            onClick={function () { onChangeRange(30); }}
          >
            Past 30 days
          </button>
        </div>
      </div>

      <div
        className="oa-chart-wrap"
        onMouseLeave={function () { setHoveredIdx(null); }}
      >
        <svg viewBox={'0 0 ' + width + ' ' + height} className="oa-chart-svg" role="img" aria-label="Sales statistics">
          <defs>
            <filter id="oaPillShadow" x="-30%" y="-30%" width="160%" height="180%">
              <feDropShadow dx="0" dy="3" stdDeviation="3.5" floodColor="#ea580c" floodOpacity="0.28" />
            </filter>
          </defs>

          {scale.ticks.map(function (tickVal, idx) {
            const ratio = scale.max > 0 ? tickVal / scale.max : 0;
            const yPos = baselineY - ratio * chartH;
            return (
              <g key={'h-' + idx}>
                <line
                  x1={padLeft}
                  y1={yPos}
                  x2={width - padRight}
                  y2={yPos}
                  stroke={idx === 0 ? '#cbd5e1' : '#e2e8f0'}
                  strokeDasharray={idx === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text x={padLeft - 10} y={yPos + 4} textAnchor="end" className="oa-axis-text">
                  {formatAxisCurrency(tickVal)}
                </text>
              </g>
            );
          })}

          {points.map(function (pt) {
            const isLast = pt.idx === points.length - 1;
            const showVLine = points.length <= 12 || pt.idx % labelStride === 0 || isLast;
            if (!showVLine) {
              return null;
            }
            return (
              <line
                key={'v-' + pt.date}
                x1={pt.x}
                y1={padTop}
                x2={pt.x}
                y2={baselineY}
                stroke="#e2e8f0"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
            );
          })}

          {activePoint && (
            <line
              x1={activePoint.x}
              y1={8}
              x2={activePoint.x}
              y2={baselineY}
              stroke="#0f172a"
              strokeDasharray="4 4"
              strokeWidth="1.4"
            />
          )}

          {curvePath !== '' && (
            <path
              d={curvePath}
              fill="none"
              stroke="#ea580c"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {activePoint && (
            <g>
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="6.5"
                fill="#ffffff"
                stroke="#ea580c"
                strokeWidth="3.2"
                filter="url(#oaPillShadow)"
              />

              <g filter="url(#oaPillShadow)">
                <rect
                  x={pillX}
                  y={pillY}
                  width={pillW}
                  height={pillH}
                  rx="14"
                  fill="#ea580c"
                />
                <text
                  x={pillX + pillW / 2}
                  y={pillY + 18}
                  textAnchor="middle"
                  className="oa-pill-callout-text"
                >
                  {pillText}
                </text>
              </g>
            </g>
          )}

          {points.map(function (pt) {
            const isLast = pt.idx === points.length - 1;
            const showLabel = pt.idx % labelStride === 0 || isLast;
            const isActive = activeIdx === pt.idx;

            return (
              <g key={'x-' + pt.date}>
                {showLabel && (
                  <text
                    x={pt.x}
                    y={height - 8}
                    textAnchor="middle"
                    className={isActive ? 'oa-axis-text is-active' : 'oa-axis-text'}
                  >
                    {formatShortDate(pt.date)}
                  </text>
                )}

                <rect
                  x={pt.x - slotW / 2}
                  y={0}
                  width={slotW}
                  height={height}
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={function () { setHoveredIdx(pt.idx); }}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

function CompactVolumeChart(props) {
  const data = props.data || [];
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const width = 580;
  const height = 205;
  const padLeft = 42;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 30;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const baselineY = padTop + chartH;

  let maxVal = 0;
  for (let i = 0; i < data.length; i += 1) {
    const val = Number(data[i].orderVolume) || 0;
    if (val > maxVal) {
      maxVal = val;
    }
  }

  const scale = computeAxisScale(maxVal, true);
  const count = data.length || 1;
  const slotW = chartW / count;
  let barW = Math.min(28, slotW * 0.54);
  if (barW < 5) {
    barW = 5;
  }
  let labelStride = 1;
  if (count > 12) {
    labelStride = 5;
  }

  const bars = data.map(function (item, idx) {
    const centerX = padLeft + slotW * idx + slotW / 2;
    const orderVolume = Number(item.orderVolume) || 0;
    const completedOrders = Number(item.completedOrders) || 0;
    let ratioH = 0;
    if (scale.max > 0) {
      ratioH = Math.min(1, Math.max(0, orderVolume / scale.max));
    }
    let barH = 0;
    if (orderVolume > 0) {
      barH = Math.max(4, ratioH * chartH);
    }
    return {
      idx: idx,
      centerX: centerX,
      barX: centerX - barW / 2,
      barY: baselineY - barH,
      barH: barH,
      date: item.date,
      orderVolume: orderVolume,
      completedOrders: completedOrders,
    };
  });

  const activeBar = hoveredIdx !== null && bars[hoveredIdx] ? bars[hoveredIdx] : null;
  let tooltipLeftPct = 50;
  if (activeBar) {
    tooltipLeftPct = (activeBar.centerX / width) * 100;
    if (tooltipLeftPct < 15) tooltipLeftPct = 15;
    if (tooltipLeftPct > 85) tooltipLeftPct = 85;
  }

  return (
    <div
      className="oa-chart-wrap"
      onMouseLeave={function () { setHoveredIdx(null); }}
    >
      <svg viewBox={'0 0 ' + width + ' ' + height} className="oa-chart-svg" role="img" aria-label="Order volume">
        {scale.ticks.map(function (tickVal, idx) {
          const ratio = scale.max > 0 ? tickVal / scale.max : 0;
          const yPos = baselineY - ratio * chartH;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={yPos}
                x2={width - padRight}
                y2={yPos}
                stroke={idx === 0 ? '#cbd5e1' : '#f1f5f9'}
                strokeWidth="1"
              />
              <text x={padLeft - 10} y={yPos + 4} textAnchor="end" className="oa-axis-text">
                {formatAxisCount(tickVal)}
              </text>
            </g>
          );
        })}

        {bars.map(function (bar) {
          const isLast = bar.idx === bars.length - 1;
          const showLabel = bar.idx % labelStride === 0 || isLast;
          const isHovered = hoveredIdx === bar.idx;
          let fillColor = '#0f172a';
          if (isHovered) {
            fillColor = '#ea580c';
          }

          return (
            <g key={bar.date}>
              {showLabel && (
                <text x={bar.centerX} y={height - 6} textAnchor="middle" className="oa-axis-text">
                  {formatShortDate(bar.date)}
                </text>
              )}

              {bar.barH > 0 && (
                <rect
                  x={bar.barX}
                  y={bar.barY}
                  width={barW}
                  height={bar.barH}
                  rx="4"
                  fill={fillColor}
                />
              )}
              {bar.barH === 0 && (
                <rect
                  x={bar.barX}
                  y={baselineY - 2}
                  width={barW}
                  height={2}
                  fill={isHovered ? '#94a3b8' : '#e2e8f0'}
                />
              )}

              <rect
                x={padLeft + slotW * bar.idx}
                y={padTop}
                width={slotW}
                height={chartH + 14}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={function () { setHoveredIdx(bar.idx); }}
              />
            </g>
          );
        })}
      </svg>

      {activeBar && (
        <div className="oa-tooltip" style={{ left: tooltipLeftPct + '%' }}>
          <span className="oa-tooltip-date">{formatShortDate(activeBar.date)}</span>
          <strong className="oa-tooltip-val">{activeBar.orderVolume} orders</strong>
          <span className="oa-tooltip-sub">{activeBar.completedOrders} completed</span>
        </div>
      )}
    </div>
  );
}

// ==============================================================================
// REACT COMPONENT: OperatorAnalyticsTab
// Operator-scoped 3-Tier Analytics Overview synced with the header Station Selector.
//
// In Vanilla JS Analogy:
//   - `props` (`stationId`, `stations`) act like function parameters passed from OperatorView.
//   - `useState` stores reactive values in memory; calling `setAnalytics(...)` triggers a re-render.
//   - `useEffect` watches `[stationId, daysRange, selectedMonth]` and fetches live metrics automatically.
// ==============================================================================
export function OperatorAnalyticsTab(props) {
  const stationId = props.stationId || 'ALL';
  const stations = Array.isArray(props.stations) ? props.stations : [];

  const [analytics, setAnalytics] = useState(null);
  const [daysRange, setDaysRange] = useState(7);
  const [selectedMonth, setSelectedMonth] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  async function loadAnalytics(targetDays, targetMonth, targetStationId) {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const data = await fetchOperatorAnalyticsOverview({
        days: targetDays,
        month: targetMonth,
        stationId: targetStationId || 'ALL',
      });
      setAnalytics(data);
      if (!targetMonth && data && data.selectedMonth) {
        setSelectedMonth(data.selectedMonth);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Unable to load analytics.');
    } finally {
      setIsLoading(false);
    }
  }

  // Re-fetch automatically whenever the header station selector, day range, or month filter changes.
  useEffect(function () {
    loadAnalytics(daysRange, selectedMonth, stationId);
  }, [daysRange, selectedMonth, stationId]);

  const todaySummary = (analytics && analytics.todaySummary) || {
    income: 0,
    paidTransactions: 0,
    refundedOrders: 0,
    orderVolume: 0,
    completedOrders: 0,
  };

  const monthSummary = (analytics && analytics.monthSummary) || {
    income: 0,
    paidTransactions: 0,
    refundedOrders: 0,
    orderVolume: 0,
    completedOrders: 0,
  };

  const dailyStats =
    analytics && Array.isArray(analytics.dailyStats) ? analytics.dailyStats : [];
  const availableMonths =
    analytics && Array.isArray(analytics.availableMonths) ? analytics.availableMonths : [];
  const activeMonthValue = selectedMonth || (analytics && analytics.selectedMonth) || '';

  let periodOrdersTotal = 0;
  for (let i = 0; i < dailyStats.length; i += 1) {
    periodOrdersTotal += Number(dailyStats[i].orderVolume) || 0;
  }

  const totalDoors = analytics ? Number(analytics.totalCompartments) || 0 : 0;
  const availableDoors = analytics ? Number(analytics.availableCompartments) || 0 : 0;
  const occupiedDoors = analytics ? Number(analytics.occupiedCompartments) || 0 : 0;
  const maintDoors = analytics ? Number(analytics.maintenanceCompartments) || 0 : 0;

  let occupiedPct = 0;
  let availablePct = 0;
  let maintPct = 0;
  if (totalDoors > 0) {
    occupiedPct = Math.round((occupiedDoors / totalDoors) * 100);
    availablePct = Math.round((availableDoors / totalDoors) * 100);
    maintPct = Math.max(0, 100 - occupiedPct - availablePct);
  }

  let scopeSubtitle = 'Live locker fleet metrics, revenue totals, and daily order volume across all bound lockers.';
  if (stationId && stationId !== 'ALL') {
    const matchedStation = stations.find(function (st) {
      return st.id === stationId;
    });
    const stationLabel = matchedStation && matchedStation.name ? matchedStation.name : stationId;
    scopeSubtitle = `Live metrics, revenue totals, and order volume for ${stationLabel} (${stationId}).`;
  }

  let refreshLabel = 'Refresh';
  if (isLoading) {
    refreshLabel = 'Syncing...';
  }

  return (
    <div className="oa-page">
      <header className="oa-header-row">
        <div>
          <h2 className="oa-page-title">Analytics Overview</h2>
          <p className="oa-page-subtitle">{scopeSubtitle}</p>
        </div>

        <button
          type="button"
          className="oa-refresh-btn"
          onClick={function () { loadAnalytics(daysRange, selectedMonth, stationId); }}
          disabled={isLoading}
        >
          <RefreshCw size={14} className={isLoading ? 'oa-spin' : ''} />
          <span>{refreshLabel}</span>
        </button>
      </header>

      {errorMsg !== '' && (
        <div className="oa-error-banner" role="alert">
          {errorMsg}
        </div>
      )}

      {isLoading && !analytics && (
        <div className="oa-loading-card">Loading live analytics...</div>
      )}

      {analytics && (
        <div className="oa-stack">
          {/* TIER 1: 3 KPI Cards */}
          <section className="oa-kpi-grid">
            <div className="oa-kpi-card">
              <div className="oa-card-split">
                <div>
                  <span className="oa-eyebrow">TOTAL LOCKER</span>
                  <div className="oa-hero-val">{analytics.totalStations}</div>
                </div>
                <FleetRingGauge
                  online={analytics.onlineStations || 0}
                  total={analytics.totalStations || 0}
                />
              </div>

              <div className="oa-footer-trio">
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Online</span>
                  <strong className="oa-f-val is-emerald">{analytics.onlineStations || 0}</strong>
                </div>
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Offline</span>
                  <strong className="oa-f-val">{analytics.offlineStations || 0}</strong>
                </div>
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Error</span>
                  <strong className="oa-f-val is-red">{analytics.errorStations || 0}</strong>
                </div>
              </div>
            </div>

            <div className="oa-kpi-card">
              <div className="oa-card-top">
                <span className="oa-eyebrow">INCOME TODAY</span>
                <span className="oa-tag-muted">Today</span>
              </div>
              <div className="oa-hero-val is-orange">
                {formatCurrencyPhp(todaySummary.income)}
              </div>

              <div className="oa-footer-trio">
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Orders</span>
                  <strong className="oa-f-val">{todaySummary.orderVolume}</strong>
                </div>
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Paid</span>
                  <strong className="oa-f-val is-emerald">{todaySummary.paidTransactions}</strong>
                </div>
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Refunded</span>
                  <strong className="oa-f-val">{todaySummary.refundedOrders}</strong>
                </div>
              </div>
            </div>

            <div className="oa-kpi-card">
              <div className="oa-card-top">
                <span className="oa-eyebrow">INCOME THIS MONTH</span>
                {availableMonths.length > 0 && (
                  <select
                    value={activeMonthValue}
                    onChange={function (e) { setSelectedMonth(e.target.value); }}
                    className="oa-month-select"
                    aria-label="Filter month"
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
              </div>
              <div className="oa-hero-val">
                {formatCurrencyPhp(monthSummary.income)}
              </div>

              <div className="oa-footer-trio">
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Orders</span>
                  <strong className="oa-f-val">{monthSummary.orderVolume}</strong>
                </div>
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Paid</span>
                  <strong className="oa-f-val is-emerald">{monthSummary.paidTransactions}</strong>
                </div>
                <div className="oa-footer-col">
                  <span className="oa-f-lbl">Refunded</span>
                  <strong className="oa-f-val">{monthSummary.refundedOrders}</strong>
                </div>
              </div>
            </div>
          </section>

          {/* TIER 2: Sales Statistics Curve */}
          <WideSalesChart
            data={dailyStats}
            daysRange={daysRange}
            onChangeRange={setDaysRange}
          />

          {/* TIER 3: Order Volume + Door Utilization */}
          <section className="oa-bottom-grid">
            <div className="oa-chart-card">
              <div className="oa-chart-head">
                <div>
                  <h2 className="oa-chart-title">Order Volume</h2>
                  <p className="oa-chart-sub">
                    Period total: <strong className="oa-inline-strong">{periodOrdersTotal} orders</strong>
                  </p>
                </div>
              </div>

              <CompactVolumeChart data={dailyStats} />
            </div>

            <div className="oa-capacity-card">
              <div className="oa-cap-head">
                <h2 className="oa-chart-title">Door Utilization</h2>
                <span className="oa-cap-ratio">{occupiedDoors} / {totalDoors}</span>
              </div>
              <p className="oa-chart-sub">
                Live compartment status across your selected locker scope
              </p>

              <div className="oa-cap-bar" aria-label="Door capacity bar">
                {occupiedPct > 0 && (
                  <div className="oa-cap-seg-orange" style={{ width: occupiedPct + '%' }} />
                )}
                {availablePct > 0 && (
                  <div className="oa-cap-seg-emerald" style={{ width: availablePct + '%' }} />
                )}
                {maintPct > 0 && (
                  <div className="oa-cap-seg-red" style={{ width: maintPct + '%' }} />
                )}
              </div>

              <div className="oa-cap-list">
                <div className="oa-cap-row">
                  <span className="oa-cap-name">Available Doors</span>
                  <strong className="oa-cap-num is-emerald">{availableDoors}</strong>
                </div>
                <div className="oa-cap-row">
                  <span className="oa-cap-name">Occupied Doors</span>
                  <strong className="oa-cap-num is-orange">{occupiedDoors}</strong>
                </div>
                <div className="oa-cap-row">
                  <span className="oa-cap-name">Maintenance / Disabled</span>
                  <strong className="oa-cap-num is-red">{maintDoors}</strong>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
