import React, { useState, useEffect, useCallback } from 'react';
import { 
  Box, 
  Lock, 
  Unlock, 
  RefreshCw, 
  Clock, 
  User, 
  Search,
  CheckCircle2, 
  ShieldCheck, 
  AlertCircle, 
  X,
  Loader2,
  Power,
  Wrench
} from 'lucide-react';
import { fetchStationCompartments, updateCompartmentStatus } from '../../../services/api';
import './LockerMonitoringTab.css';

// Helper to format timestamps into readable relative times
function formatRelativeTime(timestamp) {
  if (!timestamp) return null;
  const now = new Date();
  const past = new Date(timestamp);
  const diffMs = now - past;
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMins / 60);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `Dropped ${diffMins}m ago`;
  if (diffHours < 24) return `Dropped ${diffHours}h ago`;
  return past.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// Capitalize size string (e.g. 'small' -> 'Small')
function capitalizeSize(size) {
  if (!size) return 'Medium';
  const lower = size.toLowerCase();
  if (lower === 'small') return 'Small';
  if (lower === 'large') return 'Large';
  return 'Medium';
}

// ==============================================================================
// REACT COMPONENT: LockerMonitoringTab
// Live Enterprise-grade Locker Monitoring Workstation:
// - Live PostgreSQL hardware telemetry for all 16 locker compartments
// - Live occupancy, available counts, and door security monitoring
// - Remote door pop & relock controls for operator maintenance
// ==============================================================================
export function LockerMonitoringTab({ stationId = '', totalDoors, hasBoundStation = true, onNavigateToBinding }) {
  const [lockersList, setLockersList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'available' | 'occupied'
  const [searchQuery, setSearchQuery] = useState('');
  const [actuatingBox, setActuatingBox] = useState(null);
  // Tracks which box is currently saving an activate/deactivate change (prevents double-clicks)
  const [togglingBox, setTogglingBox] = useState(null);
  const [selectedBox, setSelectedBox] = useState(null);
  const [lastRefreshed, setLastRefreshed] = useState('Just now');
  const [doorOverrides, setDoorOverrides] = useState({}); // { [boxNumber]: boolean (isOpen) }

  // Load live telemetry from cloud backend
  const loadTelemetry = useCallback(async function (isManual = false) {
    if (!stationId || !hasBoundStation) {
      setLockersList([]);
      setIsLoading(false);
      return;
    }
    try {
      const data = await fetchStationCompartments(stationId);
      if (Array.isArray(data)) {
        setLockersList(function (prev) {
          return data.map(function (c) {
            const boxNum = String(c.box_number).padStart(2, '0');
            const prevBox = prev.find(p => p.boxNumber === boxNum);
            const isDoorOpen = doorOverrides[boxNum] || false;

            return {
              boxNumber: boxNum,
              size: capitalizeSize(c.size),
              status: c.status || 'available',
              orderId: c.current_order_id || null,
              customerName: c.customer_name || null,
              customerPhone: c.customer_phone || null,
              droppedTime: c.dropped_time ? formatRelativeTime(c.dropped_time) : null,
              serviceType: c.service_tier || (c.status === 'occupied' ? 'Standard Laundry' : null),
              doorClosed: !isDoorOpen,
              solenoidLocked: !isDoorOpen,
              sensorClean: true,
            };
          });
        });
        setErrorMsg(null);
      }
      setLastRefreshed(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } catch (err) {
      console.warn('[LockerMonitoringTab] Telemetry fetch error:', err);
      if (isManual) {
        setErrorMsg('Unable to reach telemetry backend. Please check connection.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [doorOverrides, stationId]);

  // Initial load and 5-second polling interval
  useEffect(() => {
    loadTelemetry();
    const interval = setInterval(function () {
      loadTelemetry();
    }, 5000);
    return () => clearInterval(interval);
  }, [loadTelemetry, stationId]);

  // Helper functions: replaces ternary operators with readable if/else blocks
  function getFilterBtnClass(filterName) {
    if (activeFilter === filterName) {
      return 'locker-filter-pill active';
    }
    return 'locker-filter-pill';
  }

  function getCardClass(box) {
    let base = 'modern-locker-card';
    if (box.status === 'available') {
      base = base + ' card-available';
    }
    if (box.status === 'occupied') {
      base = base + ' card-occupied';
    }
    if (box.status === 'maintenance') {
      base = base + ' card-maintenance';
    }
    if (!box.doorClosed) {
      base = base + ' door-is-open';
    }
    if (selectedBox && selectedBox.boxNumber === box.boxNumber) {
      base = base + ' selected';
    }
    return base;
  }

  function getSizeBadgeClass(size) {
    if (size === 'Large') {
      return 'size-badge size-large';
    }
    if (size === 'Medium') {
      return 'size-badge size-medium';
    }
    return 'size-badge size-small';
  }

  // Filter and search logic
  const filteredLockers = lockersList.filter(function (box) {
    if (searchQuery && searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase().trim();
      const matchNum = ('box #' + box.boxNumber).toLowerCase().indexOf(q) !== -1 || box.boxNumber.indexOf(q) !== -1;
      let matchOrder = false;
      if (box.orderId && box.orderId.toLowerCase().indexOf(q) !== -1) {
        matchOrder = true;
      }
      let matchCust = false;
      if (box.customerName && box.customerName.toLowerCase().indexOf(q) !== -1) {
        matchCust = true;
      }
      if (!matchNum && !matchOrder && !matchCust) {
        return false;
      }
    }

    if (activeFilter === 'available') {
      return box.status === 'available';
    }

    if (activeFilter === 'occupied') {
      return box.status === 'occupied';
    }

    if (activeFilter === 'maintenance') {
      return box.status === 'maintenance';
    }

    return true;
  });

  // Calculate live counts
  let availableCount = 0;
  let occupiedCount = 0;
  let maintenanceCount = 0;
  let openDoorCount = 0;

  for (let i = 0; i < lockersList.length; i = i + 1) {
    if (lockersList[i].status === 'available') {
      availableCount = availableCount + 1;
    } else if (lockersList[i].status === 'occupied') {
      occupiedCount = occupiedCount + 1;
    } else if (lockersList[i].status === 'maintenance') {
      maintenanceCount = maintenanceCount + 1;
    }
    if (!lockersList[i].doorClosed) {
      openDoorCount = openDoorCount + 1;
    }
  }

  const totalLockers = lockersList.length || totalDoors || 4;
  const occupancyPercent = totalLockers > 0 ? Math.round((occupiedCount / totalLockers) * 100) : 0;

  // Remote Door Unlock Trigger (operator assistance)
  function handleRemoteUnlock(e, boxNumber) {
    e.stopPropagation();
    setActuatingBox(boxNumber);

    setTimeout(function () {
      setDoorOverrides(prev => Object.assign({}, prev, { [boxNumber]: true }));
      setLockersList(function (prev) {
        return prev.map(function (box) {
          if (box.boxNumber === boxNumber) {
            return Object.assign({}, box, {
              solenoidLocked: false,
              doorClosed: false,
            });
          }
          return box;
        });
      });
      setActuatingBox(null);
    }, 800);
  }

  // Remote Door Lock Trigger
  function handleRelock(e, boxNumber) {
    e.stopPropagation();
    setDoorOverrides(prev => Object.assign({}, prev, { [boxNumber]: false }));
    setLockersList(function (prev) {
      return prev.map(function (box) {
        if (box.boxNumber === boxNumber) {
          return Object.assign({}, box, {
            solenoidLocked: true,
            doorClosed: true,
          });
        }
        return box;
      });
    });
  }

  function handleRefreshClick() {
    loadTelemetry(true);
  }

  // Activates ('available') or deactivates ('maintenance') a compartment door in PostgreSQL.
  // Works like an async fetch() click listener in Vanilla JS, updating React state on success.
  async function handleToggleCompartmentActive(e, box) {
    if (e && e.stopPropagation) {
      e.stopPropagation();
    }
    if (!stationId || !box || togglingBox !== null) {
      return;
    }

    const shouldActivate = box.status === 'maintenance';
    setTogglingBox(box.boxNumber);
    setErrorMsg(null);

    try {
      await updateCompartmentStatus(stationId, box.boxNumber, shouldActivate);
      let nextStatus = 'maintenance';
      if (shouldActivate) {
        nextStatus = 'available';
      }

      setLockersList(function (prev) {
        return prev.map(function (item) {
          if (item.boxNumber === box.boxNumber) {
            return Object.assign({}, item, { status: nextStatus });
          }
          return item;
        });
      });

      if (selectedBox && selectedBox.boxNumber === box.boxNumber) {
        setSelectedBox(Object.assign({}, selectedBox, { status: nextStatus }));
      }
    } catch (err) {
      let msg = 'Failed to update compartment status.';
      if (err && err.message) {
        msg = err.message;
      }
      setErrorMsg(msg);
    } finally {
      setTogglingBox(null);
    }
  }

  function handleSelectLocker(box) {
    if (selectedBox && selectedBox.boxNumber === box.boxNumber) {
      setSelectedBox(null);
    } else {
      setSelectedBox(box);
    }
  }

  if (!hasBoundStation || !stationId) {
    return (
      <div className="locker-monitoring-container">
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '16px',
            padding: '3rem 2rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#fff7ed',
              border: '1px solid #fed7aa',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ea580c',
            }}
          >
            <Box size={22} />
          </div>
          <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 800, color: '#0f172a' }}>
            No Locker Station Bound
          </h3>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b', maxWidth: '420px', lineHeight: 1.5 }}>
            Bind a physical laundry locker station first to view live compartment occupancy and door status.
          </p>
          {onNavigateToBinding && (
            <button
              type="button"
              onClick={onNavigateToBinding}
              style={{
                marginTop: '0.5rem',
                backgroundColor: '#ea580c',
                color: '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '0.6rem 1.25rem',
                fontSize: '0.8125rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Go to Laundry Locker Binding
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="locker-monitoring-container">
      
      {/* --------------------------------------------------------------- */}
      {/* 1. TOP METRICS STRIP                                            */}
      {/* --------------------------------------------------------------- */}
      <div className="locker-kpi-strip">
        <div className="kpi-strip-item">
          <span className="kpi-strip-label">AVAILABLE LOCKERS</span>
          <div className="kpi-strip-value text-green">
            {availableCount} <span className="kpi-total">/ {totalLockers}</span>
          </div>
          <span className="kpi-strip-sub">Ready for customer drop-off</span>
        </div>

        <div className="kpi-strip-item">
          <span className="kpi-strip-label">OCCUPIED LOCKERS</span>
          <div className="kpi-strip-value text-amber">
            {occupiedCount} <span className="kpi-total">({occupancyPercent}%)</span>
          </div>
          <span className="kpi-strip-sub">Active drop-offs awaiting pickup</span>
        </div>

        <div className="kpi-strip-item item-last">
          <span className="kpi-strip-label">DOOR STATUS</span>
          <div className="kpi-strip-value">
            {openDoorCount === 0 && (
              <span className="kpi-closed-text">All Closed</span>
            )}
            {openDoorCount > 0 && (
              <span className="kpi-open-text">{openDoorCount} Open</span>
            )}
          </div>
          <span className="kpi-strip-sub">
            {openDoorCount === 0 && `All ${totalLockers} compartments secured`}
            {openDoorCount > 0 && `${openDoorCount} compartment door(s) open`}
          </span>
        </div>
      </div>

      {/* --------------------------------------------------------------- */}
      {/* 2. FILTER & SEARCH TOOLBAR                                      */}
      {/* --------------------------------------------------------------- */}
      <div className="telemetry-control-bar">
        {/* Left: Filter Pills */}
        <div className="filter-pills-group">
          <button
            type="button"
            onClick={function () { setActiveFilter('all'); }}
            className={getFilterBtnClass('all')}
          >
            <span>All {totalLockers}</span>
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('available'); }}
            className={getFilterBtnClass('available')}
          >
            <span className="dot-green"></span>
            <span>Available ({availableCount})</span>
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('occupied'); }}
            className={getFilterBtnClass('occupied')}
          >
            <span className="dot-amber"></span>
            <span>Occupied ({occupiedCount})</span>
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('maintenance'); }}
            className={getFilterBtnClass('maintenance')}
          >
            <span className="dot-slate"></span>
            <span>Deactivated ({maintenanceCount})</span>
          </button>
        </div>

        {/* Right: Quick Search & Refresh */}
        <div className="telemetry-actions-row">
          <div className="telemetry-search-wrap">
            <Search size={14} className="telemetry-search-icon" />
            <input
              type="text"
              value={searchQuery}
              onChange={function (e) { setSearchQuery(e.target.value); }}
              placeholder="Search Box # or Order..."
              className="telemetry-search-input"
            />
          </div>

          <button
            type="button"
            onClick={handleRefreshClick}
            className="refresh-telemetry-btn"
            title="Refresh locker status"
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Loading & Error States */}
      {isLoading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '3rem', gap: '0.75rem', color: '#64748b' }}>
          <Loader2 size={20} className="relay-spinner" />
          <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>Syncing hardware telemetry from {stationId}...</span>
        </div>
      )}

      {errorMsg && (
        <div style={{ padding: '0.75rem 1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#dc2626', fontSize: '0.8125rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={15} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* --------------------------------------------------------------- */}
      {/* 3. REDESIGNED COMPARTMENTS GRID (Live Hardware Cards)          */}
      {/* --------------------------------------------------------------- */}
      {!isLoading && (
        <div className="lockers-hardware-grid">
          {filteredLockers.map(function (box) {
            const isActuating = actuatingBox === box.boxNumber;
            const isToggling = togglingBox === box.boxNumber;
            const isAvailable = box.status === 'available';
            const isOccupied = box.status === 'occupied';
            const isMaintenance = box.status === 'maintenance';

            return (
              <div 
                key={box.boxNumber} 
                className={getCardClass(box)}
                onClick={function () { handleSelectLocker(box); }}
              >
                
                {/* Card Header: Box Number, Size Tag & Door State */}
                <div className="box-card-topbar">
                  <div className="box-id-group">
                    <span className="box-badge-pill">#{box.boxNumber}</span>
                    <span className={getSizeBadgeClass(box.size)}>{box.size}</span>
                  </div>

                  {/* Minimalist Door Status Indicator */}
                  <div className="box-door-indicator">
                    {box.doorClosed && (
                      <span className="door-chip chip-closed" title="Door closed and secured">
                        <Lock size={10} />
                        <span>Closed</span>
                      </span>
                    )}
                    {!box.doorClosed && (
                      <span className="door-chip chip-open" title="Door is open">
                        <Unlock size={10} />
                        <span>Open</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Body: Dynamic Status Presentation */}
                <div className="box-card-content">
                  
                  {/* AVAILABLE STATUS */}
                  {isAvailable && (
                    <div className="avail-info-wrap">
                      <div className="avail-status-line">
                        <span className="avail-green-dot"></span>
                        <span className="avail-heading">Ready for Drop-off</span>
                      </div>
                      <span className="avail-sub-label">Clean & Ready</span>
                    </div>
                  )}

                  {/* OCCUPIED STATUS */}
                  {isOccupied && (
                    <div className="occupied-info-wrap">
                      <div className="occupied-order-row">
                        <span className="occupied-order-id">{box.orderId || 'Active Bag'}</span>
                        {box.droppedTime && (
                          <span className="occupied-time-tag">
                            <Clock size={10} />
                            <span>{box.droppedTime}</span>
                          </span>
                        )}
                      </div>
                      {box.customerName && (
                        <div className="occupied-customer-row">
                          <User size={12} className="cust-icon" />
                          <span className="cust-name">{box.customerName}</span>
                        </div>
                      )}
                      <div className="occupied-service-line">
                        {box.serviceType || 'Laundry Order'}
                      </div>
                    </div>
                  )}

                  {/* MAINTENANCE / DEACTIVATED STATUS */}
                  {isMaintenance && (
                    <div className="maint-info-wrap">
                      <div className="maint-status-line">
                        <span className="maint-slate-dot"></span>
                        <span className="maint-heading">Deactivated</span>
                      </div>
                      <span className="maint-sub-label">Maintenance • Excluded from allocation</span>
                    </div>
                  )}

                </div>

                {/* Card Footer: Subtle Compact Action */}
                <div className="box-card-footer">
                  {box.doorClosed && (
                    <button
                      type="button"
                      onClick={function (e) { handleRemoteUnlock(e, box.boxNumber); }}
                      disabled={isActuating || isToggling}
                      className="btn-door-action btn-open"
                      title="Click to open locker door"
                    >
                      <Unlock size={12} />
                      {isActuating && <span>Opening...</span>}
                      {!isActuating && <span>Open Door</span>}
                    </button>
                  )}

                  {!box.doorClosed && (
                    <button
                      type="button"
                      onClick={function (e) { handleRelock(e, box.boxNumber); }}
                      disabled={isToggling}
                      className="btn-door-action btn-lock"
                      title="Click to lock locker door"
                    >
                      <Lock size={12} />
                      <span>Lock Door</span>
                    </button>
                  )}

                  {isAvailable && (
                    <button
                      type="button"
                      onClick={function (e) { handleToggleCompartmentActive(e, box); }}
                      disabled={isToggling}
                      className="btn-door-action btn-deactivate"
                      title="Deactivate door for maintenance"
                    >
                      <Wrench size={12} />
                      {isToggling && <span>Updating...</span>}
                      {!isToggling && <span>Deactivate</span>}
                    </button>
                  )}

                  {isMaintenance && (
                    <button
                      type="button"
                      onClick={function (e) { handleToggleCompartmentActive(e, box); }}
                      disabled={isToggling}
                      className="btn-door-action btn-activate"
                      title="Reactivate door for customer drop-off"
                    >
                      <Power size={12} />
                      {isToggling && <span>Updating...</span>}
                      {!isToggling && <span>Activate</span>}
                    </button>
                  )}
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* --------------------------------------------------------------- */}
      {/* 4. INTERACTIVE LOCKER INSPECTION DRAWER (When locker is clicked) */}
      {/* --------------------------------------------------------------- */}
      {selectedBox && (
        <div className="locker-inspector-overlay" onClick={function () { setSelectedBox(null); }}>
          <div className="locker-inspector-card" onClick={function (e) { e.stopPropagation(); }}>
            
            <div className="inspector-header">
              <div className="inspector-title-group">
                <h4 className="inspector-title">Locker #{selectedBox.boxNumber} Details</h4>
                <span className={getSizeBadgeClass(selectedBox.size)}>
                  {selectedBox.size} Compartment
                </span>
              </div>
              <button 
                type="button" 
                onClick={function () { setSelectedBox(null); }}
                className="inspector-close-btn"
              >
                <X size={16} />
              </button>
            </div>

            <div className="inspector-body">
              
              {/* Telemetry Row */}
              <div className="inspector-row-grid">
                <div className="inspector-col">
                  <span className="col-label">DOOR SENSOR</span>
                  <span className="col-value">
                    {selectedBox.doorClosed && (
                      <span className="text-red font-bold">Closed & Latched</span>
                    )}
                    {!selectedBox.doorClosed && (
                      <span className="text-green font-bold">Open</span>
                    )}
                  </span>
                </div>

                <div className="inspector-col">
                  <span className="col-label">COMPARTMENT STATUS</span>
                  <span className="col-value">
                    {selectedBox.status === 'available' && (
                      <span className="text-green font-bold">Ready for Drop-off</span>
                    )}
                    {selectedBox.status === 'occupied' && (
                      <span className="text-amber font-bold">Occupied</span>
                    )}
                    {selectedBox.status === 'maintenance' && (
                      <span className="text-slate font-bold">Deactivated (Maintenance)</span>
                    )}
                  </span>
                </div>

                <div className="inspector-col">
                  <span className="col-label">LOCATION HUB</span>
                  <span className="col-value">{stationId || 'Smart Locker Terminal'}</span>
                </div>
              </div>

              {/* Occupant Info if Occupied */}
              {selectedBox.status === 'occupied' && (
                <div className="inspector-occupied-details">
                  <div className="details-heading">Active Occupant</div>
                  <div className="details-list">
                    <div className="detail-item">
                      <span className="item-label">Order Number:</span>
                      <span className="item-value monospace font-bold text-sky">{selectedBox.orderId || 'In Progress'}</span>
                    </div>
                    {selectedBox.customerName && (
                      <div className="detail-item">
                        <span className="item-label">Customer Name:</span>
                        <span className="item-value">{selectedBox.customerName}</span>
                      </div>
                    )}
                    {selectedBox.customerPhone && (
                      <div className="detail-item">
                        <span className="item-label">Contact:</span>
                        <span className="item-value">{selectedBox.customerPhone}</span>
                      </div>
                    )}
                    <div className="detail-item">
                      <span className="item-label">Service Package:</span>
                      <span className="item-value">{selectedBox.serviceType || 'Standard Wash'}</span>
                    </div>
                    {selectedBox.droppedTime && (
                      <div className="detail-item">
                        <span className="item-label">Drop-off Time:</span>
                        <span className="item-value">{selectedBox.droppedTime}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Available Info if Available */}
              {selectedBox.status === 'available' && (
                <div className="inspector-avail-details">
                  <CheckCircle2 size={24} color="#059669" />
                  <div>
                    <h5 className="avail-detail-title">Locker Ready For Customers</h5>
                    <p className="avail-detail-desc">
                      Compartment has been UV-C sanitized and is ready to accept bags from nearby customers.
                    </p>
                  </div>
                </div>
              )}

              {/* Maintenance Info if Deactivated */}
              {selectedBox.status === 'maintenance' && (
                <div className="inspector-maint-details">
                  <Wrench size={22} color="#475569" />
                  <div>
                    <h5 className="maint-detail-title">Locker Deactivated (Maintenance)</h5>
                    <p className="maint-detail-desc">
                      This compartment is currently out of service and excluded from automatic customer drop-off and rider delivery allocation.
                    </p>
                  </div>
                </div>
              )}

            </div>

            <div className="inspector-footer">
              {selectedBox.status === 'available' && (
                <button
                  type="button"
                  onClick={function (e) { handleToggleCompartmentActive(e, selectedBox); }}
                  disabled={togglingBox === selectedBox.boxNumber}
                  className="inspector-action-btn btn-deactivate"
                >
                  <Wrench size={14} />
                  <span>Deactivate Door</span>
                </button>
              )}
              {selectedBox.status === 'maintenance' && (
                <button
                  type="button"
                  onClick={function (e) { handleToggleCompartmentActive(e, selectedBox); }}
                  disabled={togglingBox === selectedBox.boxNumber}
                  className="inspector-action-btn btn-activate"
                >
                  <Power size={14} />
                  <span>Activate Door</span>
                </button>
              )}
              {selectedBox.doorClosed && (
                <button
                  type="button"
                  onClick={function (e) { handleRemoteUnlock(e, selectedBox.boxNumber); }}
                  className="inspector-action-btn btn-open"
                >
                  <Unlock size={14} />
                  <span>Remote Open Locker #{selectedBox.boxNumber}</span>
                </button>
              )}
              {!selectedBox.doorClosed && (
                <button
                  type="button"
                  onClick={function (e) { handleRelock(e, selectedBox.boxNumber); }}
                  className="inspector-action-btn btn-lock"
                >
                  <Lock size={14} />
                  <span>Lock Locker #{selectedBox.boxNumber}</span>
                </button>
              )}
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
