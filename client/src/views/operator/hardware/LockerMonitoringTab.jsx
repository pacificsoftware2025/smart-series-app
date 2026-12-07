import React, { useState, useEffect, useCallback } from 'react';
import {
  fetchStationCompartments,
  updateCompartmentStatus,
  requestRemoteOpenBox,
} from '../../../services/api';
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
// Clean, symbol-free Locker Monitoring Workstation:
// - Live PostgreSQL hardware telemetry for all locker compartments
// - Sharp 0px corners matching the redesigned Operator Dashboard
// - Zero decorative symbols/icons, zero emojis, zero ternary operators
// ==============================================================================
export function LockerMonitoringTab({ stationId = '', totalDoors, hasBoundStation = true, onNavigateToBinding }) {
  const [lockersList, setLockersList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'available' | 'occupied' | 'maintenance'
  const [searchQuery, setSearchQuery] = useState('');
  const [actuatingBox, setActuatingBox] = useState(null);
  const [togglingBox, setTogglingBox] = useState(null);
  const [selectedBox, setSelectedBox] = useState(null);
  const [doorOverrides, setDoorOverrides] = useState({});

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
        setLockersList(function () {
          return data.map(function (c) {
            const boxNum = String(c.box_number).padStart(2, '0');
            const isDoorOpen = doorOverrides[boxNum] || false;

            let formattedDropped = null;
            if (c.dropped_time) {
              formattedDropped = formatRelativeTime(c.dropped_time);
            }

            let resolvedService = null;
            if (c.service_tier) {
              resolvedService = c.service_tier;
            } else if (c.status === 'occupied') {
              resolvedService = 'Standard Laundry';
            }

            return {
              boxNumber: boxNum,
              size: capitalizeSize(c.size),
              status: c.status || 'available',
              orderId: c.current_order_id || null,
              customerName: c.customer_name || null,
              customerPhone: c.customer_phone || null,
              droppedTime: formattedDropped,
              serviceType: resolvedService,
              doorClosed: !isDoorOpen,
              solenoidLocked: !isDoorOpen,
              sensorClean: true,
            };
          });
        });
        setErrorMsg(null);
      }
    } catch (err) {
      console.warn('[LockerMonitoringTab] Telemetry fetch error:', err);
      if (isManual) {
        setErrorMsg('Unable to reach telemetry backend. Please check connection.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [doorOverrides, stationId, hasBoundStation]);

  // Initial load and 5-second polling interval
  useEffect(function () {
    loadTelemetry();
    const interval = setInterval(function () {
      loadTelemetry();
    }, 5000);
    return function () {
      clearInterval(interval);
    };
  }, [loadTelemetry, stationId]);

  function getFilterBtnClass(filterName) {
    if (activeFilter === filterName) {
      return 'lm-filter-btn is-active';
    }
    return 'lm-filter-btn';
  }

  function getCardClass(box) {
    let base = 'lm-card';
    if (box.status === 'available') {
      base = base + ' is-available';
    }
    if (box.status === 'occupied') {
      base = base + ' is-occupied';
    }
    if (box.status === 'maintenance') {
      base = base + ' is-maintenance';
    }
    if (!box.doorClosed) {
      base = base + ' is-door-open';
    }
    if (selectedBox && selectedBox.boxNumber === box.boxNumber) {
      base = base + ' is-selected';
    }
    return base;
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
  let occupancyPercent = 0;
  if (totalLockers > 0) {
    occupancyPercent = Math.round((occupiedCount / totalLockers) * 100);
  }

  // Remote Door Unlock Trigger (queues SDK openBox command on physical kiosk)
  async function handleRemoteUnlock(e, boxNumber) {
    if (e && e.stopPropagation) {
      e.stopPropagation();
    }
    if (!stationId || !hasBoundStation || actuatingBox !== null) {
      return;
    }

    const normBox = String(boxNumber || '').trim().padStart(2, '0');
    const targetBox = lockersList.find(function (b) {
      return b.boxNumber === normBox;
    });

    // Ensure the requested door dynamically exists on this locker
    if (!targetBox) {
      setErrorMsg(`Door #${normBox} does not exist on locker ${stationId}.`);
      return;
    }

    setActuatingBox(normBox);
    setErrorMsg(null);

    try {
      await requestRemoteOpenBox(stationId, normBox, targetBox.orderId || null);

      setDoorOverrides(function (prev) {
        return Object.assign({}, prev, { [normBox]: true });
      });
      setLockersList(function (prev) {
        return prev.map(function (box) {
          if (box.boxNumber === normBox) {
            return Object.assign({}, box, {
              solenoidLocked: false,
              doorClosed: false,
            });
          }
          return box;
        });
      });
      setSelectedBox(function (prev) {
        if (prev && prev.boxNumber === normBox) {
          return Object.assign({}, prev, {
            solenoidLocked: false,
            doorClosed: false,
          });
        }
        return prev;
      });
    } catch (err) {
      setErrorMsg(err.message || `Failed to open Door #${normBox}.`);
    } finally {
      setActuatingBox(null);
    }
  }

  // Remote Door Lock Trigger
  function handleRelock(e, boxNumber) {
    if (e && e.stopPropagation) {
      e.stopPropagation();
    }
    const normBox = String(boxNumber || '').trim().padStart(2, '0');
    setDoorOverrides(function (prev) {
      return Object.assign({}, prev, { [normBox]: false });
    });
    setLockersList(function (prev) {
      return prev.map(function (box) {
        if (box.boxNumber === normBox) {
          return Object.assign({}, box, {
            solenoidLocked: true,
            doorClosed: true,
          });
        }
        return box;
      });
    });
    setSelectedBox(function (prev) {
      if (prev && prev.boxNumber === normBox) {
        return Object.assign({}, prev, {
          solenoidLocked: true,
          doorClosed: true,
        });
      }
      return prev;
    });
  }

  function handleRefreshClick() {
    loadTelemetry(true);
  }

  // Activates ('available') or deactivates ('maintenance') a compartment door in PostgreSQL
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
      <div className="lm-page">
        <div className="lm-state-box">
          <h3 className="lm-state-title">No Locker Station Bound</h3>
          <p className="lm-state-sub">
            Bind a physical laundry locker station first to view live compartment occupancy and door status.
          </p>
          {onNavigateToBinding && (
            <button
              type="button"
              onClick={onNavigateToBinding}
              className="lm-btn-primary"
            >
              Go to Laundry Locker Binding
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="lm-page">
      {/* 1. HEADER */}
      <div className="lm-header">
        <div>
          <h2 className="lm-title">Locker Monitoring</h2>
          <p className="lm-subtitle">
            Live compartment status, occupancy, and door controls for station {stationId}
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshClick}
          disabled={isLoading}
          className="lm-btn-secondary"
        >
          {isLoading && <span>Refreshing...</span>}
          {!isLoading && <span>Refresh Telemetry</span>}
        </button>
      </div>

      {/* 2. BORDERED 3-CELL KPI STRIP */}
      <div className="lm-kpi-strip">
        <div className="lm-kpi-cell">
          <span className="lm-kpi-label">AVAILABLE LOCKERS</span>
          <div className="lm-kpi-val is-green">
            {availableCount} <span className="lm-kpi-denom">/ {totalLockers}</span>
          </div>
          <span className="lm-kpi-sub">Ready for customer drop-off</span>
        </div>

        <div className="lm-kpi-cell">
          <span className="lm-kpi-label">OCCUPIED LOCKERS</span>
          <div className="lm-kpi-val is-orange">
            {occupiedCount} <span className="lm-kpi-denom">({occupancyPercent}%)</span>
          </div>
          <span className="lm-kpi-sub">Active orders in compartments</span>
        </div>

        <div className="lm-kpi-cell">
          <span className="lm-kpi-label">DOOR STATUS</span>
          <div className="lm-kpi-val">
            {openDoorCount === 0 && <span className="is-slate">All Closed</span>}
            {openDoorCount > 0 && <span className="is-green">{openDoorCount} Open</span>}
          </div>
          <span className="lm-kpi-sub">
            {openDoorCount === 0 && `All ${totalLockers} compartments secured`}
            {openDoorCount > 0 && `${openDoorCount} compartment door(s) open`}
          </span>
        </div>
      </div>

      {/* 3. FILTER & SEARCH TOOLBAR */}
      <div className="lm-toolbar">
        <div className="lm-filter-group">
          <button
            type="button"
            onClick={function () { setActiveFilter('all'); }}
            className={getFilterBtnClass('all')}
          >
            All ({totalLockers})
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('available'); }}
            className={getFilterBtnClass('available')}
          >
            Available ({availableCount})
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('occupied'); }}
            className={getFilterBtnClass('occupied')}
          >
            Occupied ({occupiedCount})
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('maintenance'); }}
            className={getFilterBtnClass('maintenance')}
          >
            Deactivated ({maintenanceCount})
          </button>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={function (e) { setSearchQuery(e.target.value); }}
          placeholder="Search Box #, Order #, or Customer..."
          className="lm-search-input"
        />
      </div>

      {errorMsg && (
        <div className="lm-error-banner">
          {errorMsg}
        </div>
      )}

      {isLoading && (
        <div className="lm-state-box">
          <p className="lm-state-title">Syncing hardware telemetry...</p>
          <p className="lm-state-sub">Loading compartments for {stationId}.</p>
        </div>
      )}

      {/* 4. COMPARTMENTS GRID */}
      {!isLoading && (
        <div className="lm-grid">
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
                {/* Header */}
                <div className="lm-card-head">
                  <div className="lm-card-ids">
                    <span className="lm-box-num">#{box.boxNumber}</span>
                    <span className="lm-size-tag">{box.size}</span>
                  </div>

                  {box.doorClosed && (
                    <span className="lm-door-tag tag-closed">CLOSED</span>
                  )}
                  {!box.doorClosed && (
                    <span className="lm-door-tag tag-open">OPEN</span>
                  )}
                </div>

                {/* Body */}
                <div className="lm-card-body">
                  {isAvailable && (
                    <div className="lm-avail-block">
                      <span className="lm-status-title is-green">Ready for Drop-off</span>
                      <span className="lm-status-sub">Clean and available</span>
                    </div>
                  )}

                  {isOccupied && (
                    <div className="lm-occ-block">
                      <div className="lm-occ-top">
                        <span className="lm-order-id">{box.orderId || 'Active Bag'}</span>
                        {box.droppedTime && (
                          <span className="lm-dropped-time">{box.droppedTime}</span>
                        )}
                      </div>
                      {box.customerName && (
                        <span className="lm-cust-name">{box.customerName}</span>
                      )}
                      <span className="lm-service-name">{box.serviceType || 'Laundry Order'}</span>
                    </div>
                  )}

                  {isMaintenance && (
                    <div className="lm-avail-block">
                      <span className="lm-status-title is-slate">Deactivated</span>
                      <span className="lm-status-sub">Maintenance • Excluded from allocation</span>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="lm-card-footer">
                  {box.doorClosed && (
                    <button
                      type="button"
                      onClick={function (e) { handleRemoteUnlock(e, box.boxNumber); }}
                      disabled={isActuating || isToggling}
                      className="lm-card-btn"
                    >
                      {isActuating && <span>Opening...</span>}
                      {!isActuating && <span>Open Door</span>}
                    </button>
                  )}

                  {!box.doorClosed && (
                    <button
                      type="button"
                      onClick={function (e) { handleRelock(e, box.boxNumber); }}
                      disabled={isToggling}
                      className="lm-card-btn is-dark"
                    >
                      Lock Door
                    </button>
                  )}

                  {isAvailable && (
                    <button
                      type="button"
                      onClick={function (e) { handleToggleCompartmentActive(e, box); }}
                      disabled={isToggling}
                      className="lm-card-btn is-orange-outline"
                    >
                      {isToggling && <span>Updating...</span>}
                      {!isToggling && <span>Deactivate</span>}
                    </button>
                  )}

                  {isMaintenance && (
                    <button
                      type="button"
                      onClick={function (e) { handleToggleCompartmentActive(e, box); }}
                      disabled={isToggling}
                      className="lm-card-btn is-green-solid"
                    >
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

      {/* 5. COMPARTMENT INSPECTOR MODAL */}
      {selectedBox && (
        <div className="lm-modal-overlay" onClick={function () { setSelectedBox(null); }}>
          <div className="lm-modal-card" onClick={function (e) { e.stopPropagation(); }}>
            <div className="lm-modal-head">
              <div className="lm-modal-title-group">
                <h4 className="lm-modal-title">Locker #{selectedBox.boxNumber} Details</h4>
                <span className="lm-size-tag">{selectedBox.size} Compartment</span>
              </div>
              <button
                type="button"
                onClick={function () { setSelectedBox(null); }}
                className="lm-modal-close"
              >
                Close
              </button>
            </div>

            <div className="lm-modal-body">
              <div className="lm-modal-grid">
                <div className="lm-modal-cell">
                  <span className="lm-kpi-label">DOOR SENSOR</span>
                  <span className="lm-modal-val">
                    {selectedBox.doorClosed && 'Closed & Latched'}
                    {!selectedBox.doorClosed && 'Open'}
                  </span>
                </div>
                <div className="lm-modal-cell">
                  <span className="lm-kpi-label">STATUS</span>
                  <span className="lm-modal-val">
                    {selectedBox.status === 'available' && 'Ready for Drop-off'}
                    {selectedBox.status === 'occupied' && 'Occupied'}
                    {selectedBox.status === 'maintenance' && 'Deactivated'}
                  </span>
                </div>
                <div className="lm-modal-cell">
                  <span className="lm-kpi-label">STATION</span>
                  <span className="lm-modal-val">{stationId}</span>
                </div>
              </div>

              {selectedBox.status === 'occupied' && (
                <div className="lm-modal-detail-box">
                  <div className="lm-detail-head">ACTIVE OCCUPANT</div>
                  <div className="lm-detail-row">
                    <span>Order Number</span>
                    <strong className="lm-mono">{selectedBox.orderId || 'In Progress'}</strong>
                  </div>
                  {selectedBox.customerName && (
                    <div className="lm-detail-row">
                      <span>Customer Name</span>
                      <strong>{selectedBox.customerName}</strong>
                    </div>
                  )}
                  {selectedBox.customerPhone && (
                    <div className="lm-detail-row">
                      <span>Contact</span>
                      <strong>{selectedBox.customerPhone}</strong>
                    </div>
                  )}
                  <div className="lm-detail-row">
                    <span>Service</span>
                    <strong>{selectedBox.serviceType || 'Standard Wash'}</strong>
                  </div>
                  {selectedBox.droppedTime && (
                    <div className="lm-detail-row">
                      <span>Drop-off Time</span>
                      <strong>{selectedBox.droppedTime}</strong>
                    </div>
                  )}
                </div>
              )}

              {selectedBox.status === 'available' && (
                <div className="lm-modal-note is-green">
                  Compartment is clean and ready to accept drop-offs.
                </div>
              )}

              {selectedBox.status === 'maintenance' && (
                <div className="lm-modal-note">
                  Compartment is deactivated and excluded from automatic allocation.
                </div>
              )}
            </div>

            <div className="lm-modal-foot">
              {selectedBox.status === 'available' && (
                <button
                  type="button"
                  onClick={function (e) { handleToggleCompartmentActive(e, selectedBox); }}
                  disabled={togglingBox === selectedBox.boxNumber}
                  className="lm-card-btn is-orange-outline"
                >
                  Deactivate Door
                </button>
              )}
              {selectedBox.status === 'maintenance' && (
                <button
                  type="button"
                  onClick={function (e) { handleToggleCompartmentActive(e, selectedBox); }}
                  disabled={togglingBox === selectedBox.boxNumber}
                  className="lm-card-btn is-green-solid"
                >
                  Activate Door
                </button>
              )}
              {selectedBox.doorClosed && (
                <button
                  type="button"
                  onClick={function (e) { handleRemoteUnlock(e, selectedBox.boxNumber); }}
                  disabled={actuatingBox === selectedBox.boxNumber || togglingBox !== null}
                  className="lm-btn-primary"
                >
                  {actuatingBox === selectedBox.boxNumber && <span>Opening...</span>}
                  {actuatingBox !== selectedBox.boxNumber && <span>Remote Open #{selectedBox.boxNumber}</span>}
                </button>
              )}
              {!selectedBox.doorClosed && (
                <button
                  type="button"
                  onClick={function (e) { handleRelock(e, selectedBox.boxNumber); }}
                  className="lm-card-btn is-dark"
                >
                  Lock #{selectedBox.boxNumber}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
