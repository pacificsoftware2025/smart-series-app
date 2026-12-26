import React, { useState, useEffect, useCallback, useRef } from 'react';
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

function makeDoorKey(targetStationId, boxNumber) {
  return String(targetStationId || '').toUpperCase() + ':' + String(boxNumber || '').padStart(2, '0');
}

// ==============================================================================
// REACT COMPONENT: LockerMonitoringTab
// Clean, symbol-free Locker Monitoring Workstation:
// - Live PostgreSQL hardware telemetry for single or all bound locker stations
// - Sharp corners matching the Operator Dashboard
// - Zero decorative symbols/icons, zero emojis, zero ternary operators
// ==============================================================================
export function LockerMonitoringTab({
  stationId = '',
  totalDoors,
  hasBoundStation = true,
  stations = [],
  isAllStations = false,
  onRefreshStations = null,
  onNavigateToMerchants = null,
  onOpenManualReleaseOrder = null,
}) {
  const [lockersList, setLockersList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  // Tracks manual clicks on "Refresh Telemetry" so background 5s polling stays silent
  // and clicking the button shows immediate "Refreshing..." feedback without hiding cards.
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'available' | 'occupied' | 'maintenance'
  const [searchQuery, setSearchQuery] = useState('');
  const [actuatingBox, setActuatingBox] = useState(null);
  const [togglingBox, setTogglingBox] = useState(null);
  const [selectedBox, setSelectedBox] = useState(null);
  const [confirmOpenBox, setConfirmOpenBox] = useState(null);
  // Short-lived optimistic remote-open markers (cleared automatically once the tablet's
  // physical RS485 door sensor reports back to PostgreSQL, or after 10s as a safety fallback).
  const pendingRemoteOpensRef = useRef({});

  function getTargetStations() {
    if (isAllStations && Array.isArray(stations) && stations.length > 0) {
      return stations;
    }
    if (stationId && stationId !== 'ALL') {
      const matched = Array.isArray(stations)
        ? stations.find(function (st) { return st.id === stationId; })
        : null;
      if (matched) {
        return [matched];
      }
      return [{ id: stationId, name: 'Station ' + stationId }];
    }
    return [];
  }

  // Load live telemetry from cloud backend (supports single station or all bound stations)
  const loadTelemetry = useCallback(async function (isManual = false) {
    const targets = getTargetStations();
    if (!hasBoundStation || targets.length === 0) {
      setLockersList([]);
      setIsLoading(false);
      return;
    }

    try {
      const results = await Promise.all(
        targets.map(function (st) {
          return fetchStationCompartments(st.id).then(function (rows) {
            return { station: st, rows: Array.isArray(rows) ? rows : [] };
          });
        })
      );

      const merged = [];
      for (let i = 0; i < results.length; i += 1) {
        const stObj = results[i].station;
        const rows = results[i].rows;
        const stName = stObj.name || ('Station ' + stObj.id);

        for (let j = 0; j < rows.length; j += 1) {
          const c = rows[j];
          const boxNum = String(c.box_number).padStart(2, '0');
          const dKey = makeDoorKey(stObj.id, boxNum);
          const hardwareDoorOpen = Boolean(c.is_door_open);
          const sensorUpdatedAt = c.door_sensor_updated_at || null;

          // Default strictly to the live physical RS485 door latch sensor from PostgreSQL.
          // Only hold an optimistic OPEN badge briefly while a Remote Open command is in flight.
          let isDoorOpen = hardwareDoorOpen;
          const pendingRemote = pendingRemoteOpensRef.current[dKey];
          if (pendingRemote) {
            const hasNewerSensorReading = Boolean(
              sensorUpdatedAt && sensorUpdatedAt !== pendingRemote.baselineUpdatedAt
            );
            const hasExpired = Date.now() > pendingRemote.expiresAt;
            if (hardwareDoorOpen || hasNewerSensorReading || hasExpired) {
              delete pendingRemoteOpensRef.current[dKey];
              isDoorOpen = hardwareDoorOpen;
            } else {
              isDoorOpen = true;
            }
          }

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

          merged.push({
            doorKey: dKey,
            stationId: stObj.id,
            stationName: stName,
            boxNumber: boxNum,
            size: capitalizeSize(c.size),
            status: c.status || 'available',
            orderId: c.current_order_id || null,
            orderStatus: c.order_status || null,
            orderIsPaid: Boolean(c.order_is_paid),
            orderAmount: c.order_amount ? Number(c.order_amount) : 0,
            customerName: c.customer_name || null,
            customerPhone: c.customer_phone || null,
            droppedTime: formattedDropped,
            serviceType: resolvedService,
            doorClosed: !isDoorOpen,
            solenoidLocked: !isDoorOpen,
            doorSensorUpdatedAt: sensorUpdatedAt,
            sensorClean: true,
          });
        }
      }

      setLockersList(merged);
      setSelectedBox(function (prev) {
        if (!prev) {
          return null;
        }
        const refreshed = merged.find(function (item) {
          return item.doorKey === prev.doorKey;
        });
        return refreshed || prev;
      });
      setErrorMsg(null);
    } catch (err) {
      console.warn('[LockerMonitoringTab] Telemetry fetch error:', err);
      if (isManual) {
        setErrorMsg('Unable to reach telemetry backend. Please check connection.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [stationId, stations, isAllStations, hasBoundStation]);

  // Initial load and 5-second polling interval
  useEffect(function () {
    loadTelemetry();
    const interval = setInterval(function () {
      loadTelemetry();
    }, 5000);
    return function () {
      clearInterval(interval);
    };
  }, [loadTelemetry, stationId, isAllStations]);

  useEffect(function () {
    setSelectedBox(null);
  }, [stationId, isAllStations]);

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
    if (selectedBox && selectedBox.doorKey === box.doorKey) {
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
      let matchStation = false;
      if (box.stationId && box.stationId.toLowerCase().indexOf(q) !== -1) {
        matchStation = true;
      }
      if (box.stationName && box.stationName.toLowerCase().indexOf(q) !== -1) {
        matchStation = true;
      }
      if (!matchNum && !matchOrder && !matchCust && !matchStation) {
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

  // Prompts confirmation before remotely unlocking an occupied compartment holding customer items
  function handleRequestRemoteUnlock(e, box) {
    if (e && e.stopPropagation) {
      e.stopPropagation();
    }
    if (!box || !hasBoundStation || actuatingBox !== null) {
      return;
    }
    if (box.status === 'occupied') {
      setConfirmOpenBox(box);
      return;
    }
    executeRemoteUnlock(box);
  }

  // Remote Door Unlock Trigger (queues SDK openBox command on physical kiosk)
  async function executeRemoteUnlock(box) {
    if (!box || !hasBoundStation || actuatingBox !== null) {
      return;
    }

    const targetStationId = box.stationId || stationId;
    const normBox = String(box.boxNumber || '').trim().padStart(2, '0');
    const dKey = makeDoorKey(targetStationId, normBox);
    const targetBox = lockersList.find(function (b) {
      return b.doorKey === dKey;
    });

    if (!targetBox) {
      setErrorMsg(`Door #${normBox} does not exist on locker ${targetStationId}.`);
      return;
    }

    setConfirmOpenBox(null);
    setActuatingBox(dKey);
    setErrorMsg(null);

    try {
      await requestRemoteOpenBox(targetStationId, normBox, targetBox.orderId || null);

      pendingRemoteOpensRef.current[dKey] = {
        baselineUpdatedAt: targetBox.doorSensorUpdatedAt || null,
        expiresAt: Date.now() + 10000,
      };
      setLockersList(function (prev) {
        return prev.map(function (item) {
          if (item.doorKey === dKey) {
            return Object.assign({}, item, {
              solenoidLocked: false,
              doorClosed: false,
            });
          }
          return item;
        });
      });
      setSelectedBox(function (prev) {
        if (prev && prev.doorKey === dKey) {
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

  async function handleRefreshClick() {
    if (isManualRefreshing) {
      return;
    }
    setIsManualRefreshing(true);
    try {
      const tasks = [loadTelemetry(true)];
      if (onRefreshStations) {
        tasks.push(onRefreshStations());
      }
      await Promise.all(tasks);
    } finally {
      setIsManualRefreshing(false);
    }
  }

  // Activates ('available') or deactivates ('maintenance') a compartment door in PostgreSQL
  async function handleToggleCompartmentActive(e, box) {
    if (e && e.stopPropagation) {
      e.stopPropagation();
    }
    if (!box || togglingBox !== null) {
      return;
    }

    const targetStationId = box.stationId || stationId;
    const dKey = makeDoorKey(targetStationId, box.boxNumber);
    const shouldActivate = box.status === 'maintenance';
    setTogglingBox(dKey);
    setErrorMsg(null);

    try {
      await updateCompartmentStatus(targetStationId, box.boxNumber, shouldActivate);
      let nextStatus = 'maintenance';
      if (shouldActivate) {
        nextStatus = 'available';
      }

      setLockersList(function (prev) {
        return prev.map(function (item) {
          if (item.doorKey === dKey) {
            return Object.assign({}, item, { status: nextStatus });
          }
          return item;
        });
      });

      if (selectedBox && selectedBox.doorKey === dKey) {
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
    if (selectedBox && selectedBox.doorKey === box.doorKey) {
      setSelectedBox(null);
    } else {
      setSelectedBox(box);
    }
  }

  if (!hasBoundStation || !stationId) {
    return (
      <div className="lm-page">
        <div className="lm-state-box">
          <h3 className="lm-state-title">No Locker Station Assigned</h3>
          <p className="lm-state-sub">
            No locker station is currently bound to this operator account. Contact your platform administrator to assign a locker station.
          </p>
        </div>
      </div>
    );
  }

  const targetStationsList = getTargetStations();

  function renderDoorCard(box) {
    const isActuating = actuatingBox === box.doorKey;
    const isToggling = togglingBox === box.doorKey;
    const isAvailable = box.status === 'available';
    const isOccupied = box.status === 'occupied';
    const isMaintenance = box.status === 'maintenance';

    return (
      <div
        key={box.doorKey}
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
            <span className="lm-door-tag tag-closed">DOOR CLOSED</span>
          )}
          {!box.doorClosed && (
            <span className="lm-door-tag tag-open">DOOR OPEN</span>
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
              onClick={function (e) { handleRequestRemoteUnlock(e, box); }}
              disabled={isActuating || isToggling}
              className="lm-card-btn"
            >
              {isActuating && <span>Opening...</span>}
              {!isActuating && <span>Open Door</span>}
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
  }

  let subtitleText = `Live compartment status, occupancy, and door controls for station ${stationId}`;
  if (isAllStations) {
    subtitleText = `Live compartment status, occupancy, and door controls across all ${targetStationsList.length} stations`;
  }

  let searchPlaceholder = 'Search Box #, Order #, or Customer...';
  if (isAllStations) {
    searchPlaceholder = 'Search Station, Box #, Order #, or Customer...';
  }

  return (
    <div className="lm-page">
      {/* 1. HEADER */}
      <div className="lm-header">
        <div>
          <h2 className="lm-title">Locker Monitoring</h2>
          <p className="lm-subtitle">{subtitleText}</p>
        </div>

        <div className="lm-header-actions">
          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={isLoading || isManualRefreshing}
            className="lm-btn-secondary"
          >
            {(isLoading || isManualRefreshing) && <span>Refreshing...</span>}
            {!isLoading && !isManualRefreshing && <span>Refresh Telemetry</span>}
          </button>
        </div>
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
          placeholder={searchPlaceholder}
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
          <p className="lm-state-sub">Loading compartments across bound locker station(s).</p>
        </div>
      )}

      {/* 4. COMPARTMENTS GRID (GROUPED BY STATION WHEN ALL STATIONS SELECTED) */}
      {!isLoading && filteredLockers.length === 0 && (
        <div className="lm-state-box">
          <p className="lm-state-title">No Matching Doors</p>
          <p className="lm-state-sub">No compartments match your current filter or search.</p>
        </div>
      )}

      {!isLoading && filteredLockers.length > 0 && isAllStations && (
        <div className="lm-station-sections">
          {targetStationsList.map(function (stObj, stIdx) {
            const stationFiltered = filteredLockers.filter(function (b) {
              return b.stationId === stObj.id;
            });
            if (stationFiltered.length === 0) {
              return null;
            }

            const stationAll = lockersList.filter(function (b) {
              return b.stationId === stObj.id;
            });
            let stAvail = 0;
            let stOcc = 0;
            for (let k = 0; k < stationAll.length; k += 1) {
              if (stationAll[k].status === 'available') stAvail += 1;
              else if (stationAll[k].status === 'occupied') stOcc += 1;
            }

            return (
              <div key={stObj.id} className="lm-station-section">
                <div className="lm-station-section-head">
                  <div className="lm-station-section-left">
                    <span className="lm-station-index-tag">LOCKER {stIdx + 1}</span>
                    <div className="lm-station-name-wrap">
                      <h3 className="lm-station-section-title">{stObj.name || ('Station ' + stObj.id)}</h3>
                      {stObj.address && (
                        <p className="lm-station-section-addr">{stObj.address}</p>
                      )}
                    </div>
                  </div>
                  <div className="lm-station-section-stats">
                    <span className="lm-station-stat-chip is-avail">{stAvail} / {stationAll.length} avail</span>
                    <span className="lm-station-stat-chip is-occ">{stOcc} occupied</span>
                  </div>
                </div>

                <div className="lm-grid">
                  {stationFiltered.map(renderDoorCard)}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!isLoading && filteredLockers.length > 0 && !isAllStations && (
        <div className="lm-grid">
          {filteredLockers.map(renderDoorCard)}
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
                    {selectedBox.doorClosed && 'DOOR CLOSED'}
                    {!selectedBox.doorClosed && 'DOOR OPEN'}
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
                  <span className="lm-modal-val">{selectedBox.stationId || stationId}</span>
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
                  disabled={togglingBox === selectedBox.doorKey}
                  className="lm-card-btn is-orange-outline"
                >
                  Deactivate Door
                </button>
              )}
              {selectedBox.status === 'maintenance' && (
                <button
                  type="button"
                  onClick={function (e) { handleToggleCompartmentActive(e, selectedBox); }}
                  disabled={togglingBox === selectedBox.doorKey}
                  className="lm-card-btn is-green-solid"
                >
                  Activate Door
                </button>
              )}
              {selectedBox.doorClosed && (
                <button
                  type="button"
                  onClick={function (e) { handleRequestRemoteUnlock(e, selectedBox); }}
                  disabled={actuatingBox === selectedBox.doorKey || togglingBox !== null}
                  className="lm-btn-primary"
                >
                  {actuatingBox === selectedBox.doorKey && <span>Opening...</span>}
                  {actuatingBox !== selectedBox.doorKey && <span>Remote Open #{selectedBox.boxNumber}</span>}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. CONFIRMATION MODAL FOR OCCUPIED COMPARTMENT REMOTE OPEN */}
      {confirmOpenBox && (
        <div className="lm-modal-overlay" onClick={function () { setConfirmOpenBox(null); }}>
          <div className="lm-modal-card" onClick={function (e) { e.stopPropagation(); }}>
            <div className="lm-modal-head">
              <div className="lm-modal-title-group">
                <h4 className="lm-modal-title">Confirm Remote Open — Box #{confirmOpenBox.boxNumber}</h4>
                <span className="lm-size-tag">Occupied Compartment</span>
              </div>
              <button
                type="button"
                onClick={function () { setConfirmOpenBox(null); }}
                className="lm-modal-close"
              >
                Cancel
              </button>
            </div>
            <div className="lm-modal-body">
              <p style={{ margin: '0 0 10px 0', lineHeight: 1.5 }}>
                Compartment <strong>#{confirmOpenBox.boxNumber}</strong> at{' '}
                <strong>{confirmOpenBox.stationId || stationId}</strong> currently contains customer items
                {confirmOpenBox.orderId ? ` (Order ${confirmOpenBox.orderId})` : ''}.
              </p>

              {confirmOpenBox.orderStatus === 'ready_for_pickup' &&
                !confirmOpenBox.orderIsPaid &&
                confirmOpenBox.orderId && (
                  <div
                    style={{
                      margin: '0 0 12px 0',
                      padding: '10px 12px',
                      backgroundColor: '#fff7ed',
                      border: '1px solid #fdba74',
                      borderLeft: '3px solid #ea580c',
                      borderRadius: '5px',
                      color: '#7c2d12',
                      fontSize: '13px',
                      lineHeight: 1.5,
                    }}
                  >
                    <strong>Unpaid Ready-to-Claim Order ({confirmOpenBox.orderAmount > 0 ? '₱' + confirmOpenBox.orderAmount.toFixed(2) : 'Unpaid'}):</strong>{' '}
                    Plain Remote Open will <strong>not</strong> record payment, complete the order, or free the compartment record. If the customer paid directly outside online QR (e.g. direct GCash/Maya/Cash), use <strong>Manual Pay &amp; Unlock</strong> instead.
                  </div>
                )}

              <p style={{ margin: 0, color: '#b45309', fontSize: '13px', lineHeight: 1.5 }}>
                Solenoid doors stay unlatched once popped open remotely. Only proceed if authorized staff or the customer is physically present at the locker.
              </p>
            </div>
            <div className="lm-modal-foot">
              <button
                type="button"
                onClick={function () { setConfirmOpenBox(null); }}
                className="lm-card-btn"
              >
                Cancel
              </button>
              {confirmOpenBox.orderStatus === 'ready_for_pickup' &&
                !confirmOpenBox.orderIsPaid &&
                confirmOpenBox.orderId &&
                typeof onOpenManualReleaseOrder === 'function' && (
                  <button
                    type="button"
                    onClick={function () {
                      const targetOrderId = confirmOpenBox.orderId;
                      setConfirmOpenBox(null);
                      setSelectedBox(null);
                      onOpenManualReleaseOrder(targetOrderId);
                    }}
                    className="lm-btn-primary"
                  >
                    Manual Pay &amp; Unlock
                  </button>
                )}
              <button
                type="button"
                onClick={function () { executeRemoteUnlock(confirmOpenBox); }}
                disabled={actuatingBox !== null}
                className={
                  confirmOpenBox.orderStatus === 'ready_for_pickup' &&
                  !confirmOpenBox.orderIsPaid &&
                  confirmOpenBox.orderId
                    ? 'lm-card-btn is-orange-outline'
                    : 'lm-btn-primary'
                }
              >
                {confirmOpenBox.orderStatus === 'ready_for_pickup' &&
                !confirmOpenBox.orderIsPaid &&
                confirmOpenBox.orderId
                  ? 'Maintenance Open Only'
                  : 'Confirm Open #' + confirmOpenBox.boxNumber}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
