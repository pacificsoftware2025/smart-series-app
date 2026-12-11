import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { 
  Box, 
  TrendingUp, 
  Activity, 
  LogOut, 
  CircleDot,
  ArrowRight,
  Search,
  LayoutDashboard,
  HelpCircle,
  ChevronDown,
  ArrowUpRight,
  RotateCw,
  Plus,
  Loader2,
  Link2,
  Waves,
  Tag,
  Check,
  Truck
} from 'lucide-react';
import { WashingBillingTab } from './intake/WashingBillingTab';
import { InWashTab } from './inwash/InWashTab';
import { LockerMonitoringTab } from './hardware/LockerMonitoringTab';
import { LaundryLockerBindingTab } from './binding/LaundryLockerBindingTab';
import { ServicePricingTab } from './pricing/ServicePricingTab';
import { RidersTab } from './riders/RidersTab';
import { fetchOrders, fetchStationCompartments, fetchLockerStations } from '../../services/api';
import './OperatorView.css';

// Helper to format ISO timestamp into readable string
function formatOrderDate(dateStr) {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (err) {
    return dateStr;
  }
}

// Maps backend order status to clean presentation label
function formatStatusLabel(status) {
  switch (status) {
    case 'dropped_off':
      return 'Pending for Pickup';
    case 'in_transit':
      return 'In Transit';
    case 'in_wash':
      return 'In Wash';
    case 'ready_for_delivery':
      return 'Ready for Delivery';
    case 'ready_for_pickup':
      return 'Ready for Pickup';
    case 'completed':
      return 'Completed';
    default:
      return status ? status.replace(/_/g, ' ') : 'Pending';
  }
}

// ==============================================================================
// REACT COMPONENT: OperatorView
// Modern enterprise SaaS workstation connected live to PostgreSQL:
// 1. Dashboard (Live cloud KPI cards + Real Orders Table)
// 2. Washing & Billing (Scale Weighing, Live Database Update)
// 3. Locker Monitoring (16-Box Live Hardware Telemetry Grid)
// ==============================================================================
export function OperatorView() {
  const auth = useAuth();
  const user = auth.user;
  const logout = auth.logout;
  const updateOrderStatus = auth.updateOrderStatus;

  // Active view: 'dashboard' | 'washing' | 'lockers'
  const [activeNav, setActiveNav] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [tableFilter, setTableFilter] = useState('all'); // 'all' | 'pending_pickup' | 'in_wash' | 'completed'

  // Live state from API (stations resolved dynamically via locker_stations.operator_id)
  const [ordersList, setOrdersList] = useState([]);
  const [compartmentsList, setCompartmentsList] = useState([]);
  const [fleetStations, setFleetStations] = useState([]);
  const [activeStationId, setActiveStationId] = useState('');
  const [isStationMenuOpen, setIsStationMenuOpen] = useState(false);
  const stationMenuRef = useRef(null);
  const [isLoading, setIsLoading] = useState(true);

  // Close custom station dropdown when clicking outside
  useEffect(function () {
    function handleOutsideClick(event) {
      if (stationMenuRef.current && !stationMenuRef.current.contains(event.target)) {
        setIsStationMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return function () {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, []);

  // Poll live orders, compartments for the active station, and fleet list
  const loadDashboardData = useCallback(async function () {
    try {
      let currentOpId = null;
      if (user && user.id) {
        currentOpId = user.id;
      } else if (user && user.operatorId) {
        currentOpId = user.operatorId;
      }

      const results = await Promise.all([
        fetchOrders(null, currentOpId),
        fetchLockerStations(currentOpId),
      ]);
      const orders = results[0];
      const stations = results[1];

      if (Array.isArray(orders)) {
        setOrdersList(orders);
      }

      if (Array.isArray(stations) && stations.length > 0) {
        setFleetStations(stations);
        let stationToQuery = activeStationId;
        const isAllMode = activeStationId === 'ALL';
        const exists = stations.some(function (s) {
          return s.id === activeStationId;
        });
        if (!isAllMode && !exists) {
          stationToQuery = stations[0].id;
          setActiveStationId(stationToQuery);
        }

        if (isAllMode) {
          const allCompsArrays = await Promise.all(
            stations.map(function (st) {
              return fetchStationCompartments(st.id);
            })
          );
          const mergedComps = [];
          for (let c = 0; c < allCompsArrays.length; c += 1) {
            if (Array.isArray(allCompsArrays[c])) {
              for (let j = 0; j < allCompsArrays[c].length; j += 1) {
                mergedComps.push(allCompsArrays[c][j]);
              }
            }
          }
          setCompartmentsList(mergedComps);
        } else if (stationToQuery) {
          const comps = await fetchStationCompartments(stationToQuery);
          if (Array.isArray(comps)) {
            setCompartmentsList(comps);
          }
        }
      } else {
        // No locker stations bound to this operator: clear station & compartment state
        setFleetStations([]);
        setActiveStationId('');
        setCompartmentsList([]);
      }
    } catch (err) {
      console.warn('[OperatorView] Error syncing dashboard data:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activeStationId, user]);

  useEffect(() => {
    loadDashboardData();
    const interval = setInterval(loadDashboardData, 5000);
    return () => clearInterval(interval);
  }, [loadDashboardData]);

  // Active station resolution & dynamic capacity (strictly from live bound stations, zero fake defaults)
  const isAllStationsSelected = activeStationId === 'ALL';
  let currentStation = null;
  if (fleetStations.length > 0) {
    const matched = fleetStations.find(function (s) {
      return s.id === activeStationId;
    });
    if (matched) {
      currentStation = matched;
    } else {
      currentStation = fleetStations[0];
    }
  }

  const hasBoundStation = fleetStations.length > 0;

  // Scope orders & KPIs to the selected locker station (or all stations when 'ALL' is chosen)
  let scopedOrders = ordersList;
  if (hasBoundStation && !isAllStationsSelected && currentStation && currentStation.id) {
    scopedOrders = ordersList.filter(function (o) {
      return o.station_id === currentStation.id;
    });
  }

  // Dynamic order counts from live database (scoped to selected station or All)
  let pendingPickupCount = 0;
  let inTransitCount = 0;
  let inWashCount = 0;
  let completedCount = 0;
  let totalRevenue = 0;
  let pendingBillingCount = 0;

  for (let i = 0; i < scopedOrders.length; i++) {
    const o = scopedOrders[i];
    if (o.status === 'dropped_off') pendingPickupCount++;
    if (o.status === 'in_transit') inTransitCount++;
    if (o.status === 'in_wash') inWashCount++;
    if (o.status === 'completed') completedCount++;
    if (o.status === 'in_transit') {
      pendingBillingCount++;
    }
    if (o.amount && (o.is_paid === true || o.status === 'completed')) {
      totalRevenue += parseFloat(o.amount) || 0;
    }
  }

  const activeOrdersCount = scopedOrders.filter(function (o) {
    return o.status !== 'completed';
  }).length;

  let totalFleetDoors = 0;
  for (let f = 0; f < fleetStations.length; f += 1) {
    if (fleetStations[f].total_compartments) {
      totalFleetDoors += Number(fleetStations[f].total_compartments);
    }
  }

  let totalLockers = 0;
  if (hasBoundStation) {
    if (isAllStationsSelected) {
      if (totalFleetDoors > 0) {
        totalLockers = totalFleetDoors;
      } else {
        totalLockers = compartmentsList.length;
      }
    } else if (currentStation && currentStation.total_compartments) {
      totalLockers = Number(currentStation.total_compartments);
    } else {
      totalLockers = compartmentsList.length;
    }
  }

  let occupiedLockers = 0;
  if (hasBoundStation) {
    occupiedLockers = compartmentsList.filter(function (c) {
      return c.status === 'occupied';
    }).length;
  }

  // Helper functions: replaces ternary operators with readable if/else blocks
  function getNavLinkClass(navId) {
    if (activeNav === navId) {
      return 'sidebar-nav-item active';
    }
    return 'sidebar-nav-item';
  }

  function getTableFilterClass(filterName) {
    if (tableFilter === filterName) {
      return 'table-tab-btn active';
    }
    return 'table-tab-btn';
  }

  function getStatusBadgeClass(status) {
    if (status === 'in_wash') {
      return 'order-status-badge badge-purple';
    }
    if (status === 'in_transit') {
      return 'order-status-badge badge-blue';
    }
    if (status === 'dropped_off') {
      return 'order-status-badge badge-amber';
    }
    if (status === 'ready_for_delivery') {
      return 'order-status-badge badge-orange';
    }
    if (status === 'ready_for_pickup') {
      return 'order-status-badge badge-orange';
    }
    if (status === 'completed') {
      return 'order-status-badge badge-green';
    }
    return 'order-status-badge badge-gray';
  }

  // Operator user profile attributes fetched dynamically from AuthContext (user.name, user.email, user.initials)
  let operatorName = 'Operator';
  if (user && user.name) {
    operatorName = user.name;
  }

  let operatorEmail = '';
  if (user && user.email) {
    operatorEmail = user.email;
  }

  let operatorInitials = 'OP';
  if (user && user.initials) {
    operatorInitials = user.initials;
  } else if (operatorName.trim().length >= 2) {
    const nameParts = operatorName.trim().split(' ');
    if (nameParts.length >= 2) {
      operatorInitials = (nameParts[0][0] + nameParts[1][0]).toUpperCase();
    } else {
      operatorInitials = operatorName.trim().substring(0, 2).toUpperCase();
    }
  }

  let activeStationLabel = 'No Locker Bound';
  if (hasBoundStation) {
    if (isAllStationsSelected) {
      activeStationLabel = 'All Stations (' + fleetStations.length + ')';
    } else if (currentStation && currentStation.name) {
      activeStationLabel = currentStation.name;
    } else if (currentStation) {
      activeStationLabel = currentStation.id;
    }
  }

  function handleLockerCardClick() {
    if (hasBoundStation) {
      setActiveNav('lockers');
    } else {
      setActiveNav('binding');
    }
  }

  function getLockerBadgeClass() {
    if (hasBoundStation) {
      return 'triad-badge badge-green';
    }
    return 'triad-badge badge-orange';
  }

  function getLockerDotClass() {
    if (hasBoundStation) {
      return 'triad-dot dot-green';
    }
    return 'triad-dot dot-orange';
  }

  // Callback when a bag is confirmed and started washing
  function handleStatusChange(orderId, newStatus, extraData) {
    loadDashboardData();
    if (updateOrderStatus) {
      updateOrderStatus(orderId, newStatus, extraData);
    }
  }

  // Filter recent orders based on selected station, search & tab
  const filteredOrders = scopedOrders.filter(function (order) {
    if (searchQuery && searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const matchId = order.id ? order.id.toLowerCase().indexOf(q) !== -1 : false;
      const matchCust = order.customer_name ? order.customer_name.toLowerCase().indexOf(q) !== -1 : false;
      const boxStr = String(order.dropoff_box_number || order.compartment_number || '');
      const matchBox = boxStr.indexOf(q) !== -1;
      if (!matchId && !matchCust && !matchBox) {
        return false;
      }
    }

    if (tableFilter === 'pending_pickup') {
      return order.status === 'dropped_off';
    }

    if (tableFilter === 'in_wash') {
      return order.status === 'in_wash';
    }

    if (tableFilter === 'completed') {
      return order.status === 'completed';
    }

    return true;
  });

  return (
    <div className="operator-saas-layout">
      
      {/* --------------------------------------------------------------- */}
      {/* LEFT SIDEBAR NAVIGATION                                         */}
      {/* --------------------------------------------------------------- */}
      <aside className="operator-left-sidebar">
        
        {/* Top: User Profile Card */}
        <div className="sidebar-profile-card">
          <div className="sidebar-avatar-wrap">
            <span className="sidebar-avatar-text">{operatorInitials}</span>
          </div>
          <div className="sidebar-profile-info">
            <span className="sidebar-user-name">{operatorName}</span>
            {operatorEmail !== '' && (
              <span className="sidebar-user-station">{operatorEmail}</span>
            )}
          </div>
          <div className="sidebar-user-chevron">
            <ChevronDown size={14} />
          </div>
        </div>

        {/* Quick Search Field */}
        <div className="sidebar-search-box">
          <Search size={14} className="sidebar-search-icon" />
          <input
            type="text"
            value={searchQuery}
            onChange={function (e) { setSearchQuery(e.target.value); }}
            placeholder="Search orders, tags..."
            className="sidebar-search-input"
          />
          <span className="sidebar-search-shortcut">/</span>
        </div>

        {/* Main Navigation Links */}
        <nav className="sidebar-nav-list">
          
          <button
            type="button"
            onClick={function () { setActiveNav('dashboard'); }}
            className={getNavLinkClass('dashboard')}
          >
            <LayoutDashboard size={16} />
            <span>Dashboard</span>
          </button>

          <button
            type="button"
            onClick={function () { setActiveNav('washing'); }}
            className={getNavLinkClass('washing')}
          >
            <RotateCw size={16} />
            <span>Washing & Billing</span>
            {pendingBillingCount > 0 && <span className="sidebar-item-pill">{pendingBillingCount}</span>}
          </button>

          <button
            type="button"
            onClick={function () { setActiveNav('in_wash'); }}
            className={getNavLinkClass('in_wash')}
          >
            <Waves size={16} />
            <span>In Wash</span>
            {inWashCount > 0 && <span className="sidebar-item-pill pill-orange">{inWashCount}</span>}
          </button>

          <button
            type="button"
            onClick={function () { setActiveNav('lockers'); }}
            className={getNavLinkClass('lockers')}
          >
            <Box size={16} />
            <span>Locker Monitoring</span>
            {hasBoundStation && totalLockers > 0 && (
              <span className="sidebar-item-pill pill-gray">{totalLockers}</span>
            )}
          </button>

          <button
            type="button"
            onClick={function () { setActiveNav('binding'); }}
            className={getNavLinkClass('binding')}
          >
            <Link2 size={16} />
            <span>Laundry Locker Binding</span>
          </button>

          <button
            type="button"
            onClick={function () { setActiveNav('pricing'); }}
            className={getNavLinkClass('pricing')}
          >
            <Tag size={16} />
            <span>Service & Pricing</span>
          </button>

          <button
            type="button"
            onClick={function () { setActiveNav('riders'); }}
            className={getNavLinkClass('riders')}
          >
            <Truck size={16} />
            <span>Riders</span>
          </button>

        </nav>

        {/* Bottom Pinned Footer: Help & Exit */}
        <div className="sidebar-footer">
          <div className="sidebar-footer-item">
            <HelpCircle size={15} />
            <span>Help & Guides</span>
          </div>
          <button
            type="button"
            onClick={logout}
            className="sidebar-logout-btn"
          >
            <LogOut size={15} />
            <span>Exit Portal</span>
          </button>
        </div>

      </aside>

      {/* --------------------------------------------------------------- */}
      {/* RIGHT MAIN CONTENT CANVAS                                       */}
      {/* --------------------------------------------------------------- */}
      <main className="operator-main-canvas">
        
        {/* Top Header Row with Station Identity & Quick Actions */}
        <header className="canvas-header-row">
          <div className="canvas-header-left">
            <div className="canvas-title-group">
              {hasBoundStation && (
                <div className="canvas-station-select-wrapper" ref={stationMenuRef}>
                  {(function () {
                    let currentName = 'Station';
                    let currentId = activeStationId;
                    let currentDoors = 16;

                    if (isAllStationsSelected) {
                      currentName = 'All Stations';
                      currentId = 'ALL';
                      if (totalFleetDoors > 0) {
                        currentDoors = totalFleetDoors;
                      } else {
                        currentDoors = totalLockers;
                      }
                    } else if (currentStation) {
                      if (currentStation.name) {
                        currentName = currentStation.name;
                      } else if (currentStation.id) {
                        currentName = currentStation.id;
                      }
                      if (currentStation.id) {
                        currentId = currentStation.id;
                      }
                      if (currentStation.total_compartments) {
                        currentDoors = currentStation.total_compartments;
                      }
                    }

                    let triggerClass = 'canvas-station-trigger';
                    let chevronClass = 'canvas-station-dropdown-icon';
                    if (isStationMenuOpen) {
                      triggerClass = 'canvas-station-trigger is-open';
                      chevronClass = 'canvas-station-dropdown-icon is-open';
                    }

                    return (
                      <button
                        type="button"
                        onClick={function () { setIsStationMenuOpen(!isStationMenuOpen); }}
                        className={triggerClass}
                        aria-label="Select Station"
                        aria-expanded={isStationMenuOpen}
                      >
                        <span className="canvas-station-name">{currentName}</span>
                        <span className="canvas-station-code">{currentId}</span>
                        <span className="canvas-station-doors">{currentDoors} Doors</span>
                        <ChevronDown size={15} className={chevronClass} />
                      </button>
                    );
                  })()}

                  {isStationMenuOpen && (
                    <div className="canvas-station-menu" role="listbox">
                      {(function () {
                        let allOptionClass = 'canvas-station-option';
                        if (isAllStationsSelected) {
                          allOptionClass = 'canvas-station-option is-selected';
                        }
                        return (
                          <button
                            key="ALL"
                            type="button"
                            role="option"
                            aria-selected={isAllStationsSelected}
                            className={allOptionClass}
                            onClick={function () {
                              setActiveStationId('ALL');
                              setIsStationMenuOpen(false);
                            }}
                          >
                            <div className="canvas-station-option-info">
                              <span className="canvas-station-option-name">All Stations</span>
                              <span className="canvas-station-option-meta">
                                ALL • {totalFleetDoors} Doors across {fleetStations.length} stations
                              </span>
                            </div>
                            {isAllStationsSelected && <Check size={14} color="#ea580c" />}
                          </button>
                        );
                      })()}

                      {fleetStations.map(function (st) {
                        let doorCount = 16;
                        if (st.total_compartments) {
                          doorCount = st.total_compartments;
                        }
                        let displayLabel = st.id;
                        if (st.name) {
                          displayLabel = st.name;
                        }
                        const isSelected = st.id === activeStationId;
                        let optionClass = 'canvas-station-option';
                        if (isSelected) {
                          optionClass = 'canvas-station-option is-selected';
                        }

                        return (
                          <button
                            key={st.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className={optionClass}
                            onClick={function () {
                              setActiveStationId(st.id);
                              setIsStationMenuOpen(false);
                            }}
                          >
                            <div className="canvas-station-option-info">
                              <span className="canvas-station-option-name">{displayLabel}</span>
                              <span className="canvas-station-option-meta">
                                {st.id} • {doorCount} Doors
                              </span>
                            </div>
                            {isSelected && <Check size={14} color="#ea580c" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
              {!hasBoundStation && (
                <button
                  type="button"
                  onClick={function () { setActiveNav('binding'); }}
                  className="canvas-unbound-station-btn"
                >
                  <span>No Locker Bound</span>
                  <span className="canvas-bind-pill">Bind Station</span>
                </button>
              )}
            </div>
          </div>

          <div className="canvas-header-actions">
            <button
              type="button"
              onClick={function () { setActiveNav('washing'); }}
              className="canvas-action-pill-btn"
            >
              <Plus size={14} />
              <span>New Order (F2)</span>
            </button>
          </div>
        </header>

        {/* ------------------------------------------------------------- */}
        {/* TOP METRICS SUMMARY STRIP (Dashboard Tab Only)                */}
        {/* ------------------------------------------------------------- */}
        {activeNav === 'dashboard' && (
          <section className="top-metrics-card-strip">
            
            <div className="metric-strip-item">
              <span className="metric-strip-label">Total Revenue</span>
              <div className="metric-strip-value">
                ₱{totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>

            <div className="metric-strip-item">
              <span className="metric-strip-label">Active Orders</span>
              <div className="metric-strip-value">
                {activeOrdersCount}
              </div>
            </div>

            <div className="metric-strip-item">
              <span className="metric-strip-label">Locker Occupancy</span>
              {hasBoundStation && (
                <div className="metric-strip-value">
                  {occupiedLockers} of {totalLockers}
                </div>
              )}
              {!hasBoundStation && (
                <button
                  type="button"
                  onClick={function () { setActiveNav('binding'); }}
                  className="metric-unbound-btn"
                >
                  No Locker Bound
                </button>
              )}
            </div>

            <div className="metric-strip-item item-last">
              <span className="metric-strip-label">Completed Orders</span>
              <div className="metric-strip-value">
                {completedCount}
              </div>
            </div>

          </section>
        )}

        {/* ------------------------------------------------------------- */}
        {/* CONDITIONAL MAIN CONTENT BASED ON SELECTED SIDEBAR NAVIGATION */}
        {/* ------------------------------------------------------------- */}

        {/* VIEW 1: DASHBOARD OVERVIEW (Metric Cards & Live Orders Table) */}
        {activeNav === 'dashboard' && (
          <div className="dashboard-view-content">
            
            {/* Middle Section: Operations Overview */}
            <div className="section-title-row">
              <div>
                <h3 className="section-main-heading">Operations</h3>
                <p className="section-sub-heading">
                  Real-time status of lockers, washing lines, and van transit.
                </p>
              </div>
            </div>

            {/* 3 Department Cards (No decorative symbols/arrows) */}
            <div className="metrics-triad-grid">
              <div
                className="triad-card is-accent-green"
                onClick={handleLockerCardClick}
              >
                <div className="triad-card-top">
                  <span className="triad-metric-label">LOCKER STATUS</span>
                  <span className="triad-station-tag">{activeStationLabel}</span>
                </div>
                {hasBoundStation && (
                  <div className="triad-main-number">{occupiedLockers} Occupied</div>
                )}
                {!hasBoundStation && (
                  <div className="triad-unbound-number">Locker Binding Required</div>
                )}
                <span className="triad-action-hint">Open Locker Monitoring</span>
              </div>

              <div
                className="triad-card is-accent-orange"
                onClick={function () { setActiveNav('washing'); }}
              >
                <div className="triad-card-top">
                  <span className="triad-metric-label">WASHING &amp; DRYING</span>
                  <span className="triad-station-tag">Facility</span>
                </div>
                <div className="triad-main-number">{inWashCount} Bags</div>
                <span className="triad-action-hint">Open Washing &amp; Billing</span>
              </div>

              <div
                className="triad-card is-accent-slate"
                onClick={function () { setActiveNav('in_wash'); }}
              >
                <div className="triad-card-top">
                  <span className="triad-metric-label">VAN DELIVERIES</span>
                  <span className="triad-station-tag">Route</span>
                </div>
                <div className="triad-main-number">{inTransitCount} In Transit</div>
                <span className="triad-action-hint">View In Wash &amp; Dispatch</span>
              </div>
            </div>

            {/* Bottom Data Table Section */}
            <div className="orders-table-card">
              
              {/* Table Subtabs */}
              <div className="table-tabs-bar">
                <div className="table-tabs-left">
                  <button
                    type="button"
                    onClick={function () { setTableFilter('all'); }}
                    className={getTableFilterClass('all')}
                  >
                    <span>All Orders ({scopedOrders.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('pending_pickup'); }}
                    className={getTableFilterClass('pending_pickup')}
                  >
                    <span>Pending for Pickup ({pendingPickupCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('in_wash'); }}
                    className={getTableFilterClass('in_wash')}
                  >
                    <span>In Wash ({inWashCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('completed'); }}
                    className={getTableFilterClass('completed')}
                  >
                    <span>Completed ({completedCount})</span>
                  </button>
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={function (e) { setSearchQuery(e.target.value); }}
                  placeholder="Search Order #, Customer, or Box..."
                  className="table-inline-search"
                />
              </div>

              {/* Data Table */}
              <div className="table-responsive-wrapper">
                {isLoading && (
                  <div className="table-state-msg">
                    Loading live orders...
                  </div>
                )}

                {!isLoading && filteredOrders.length === 0 && (
                  <div className="table-state-msg">
                    <p className="table-empty-title">No orders found</p>
                    <p className="table-empty-sub">No orders currently match the selected filter.</p>
                  </div>
                )}

                {!isLoading && filteredOrders.length > 0 && (
                  <table className="facility-data-table">
                    <thead>
                      <tr>
                        <th>Order ID</th>
                        <th>Customer</th>
                        <th>Locker / Station</th>
                        <th>Service Package</th>
                        <th>Date / Time</th>
                        <th>Weight</th>
                        <th>Amount</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map(function (order) {
                        const boxNum = order.dropoff_box_number || order.compartment_number || '—';
                        let weightDisplay = 'Pending';
                        if (order.weight_kg) {
                          weightDisplay = order.weight_kg + ' kg';
                        }
                        let amountDisplay = 'Pending';
                        if (order.amount) {
                          amountDisplay = '₱' + parseFloat(order.amount).toFixed(2);
                        }

                        return (
                          <tr key={order.id}>
                            <td className="cell-order-code">{order.id}</td>
                            <td className="cell-customer-name">{order.customer_name || 'Customer'}</td>
                            <td className="cell-station">Box #{boxNum} ({order.station_id || '—'})</td>
                            <td className="cell-service">{order.service_tier || 'Wash, Dry & Fold'}</td>
                            <td className="cell-date">{formatOrderDate(order.created_at)}</td>
                            <td className="cell-weight">{weightDisplay}</td>
                            <td className="cell-amount">{amountDisplay}</td>
                            <td>
                              <span className={getStatusBadgeClass(order.status)}>
                                <span className="badge-dot"></span>
                                <span>{formatStatusLabel(order.status)}</span>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

            </div>

          </div>
        )}

        {/* VIEW 2: WASHING & BILLING WORKBENCH */}
        {activeNav === 'washing' && (
          <WashingBillingTab 
            onStatusChange={handleStatusChange} 
            onNavigateToInWash={function () { setActiveNav('in_wash'); }}
            onNavigateToPricing={function () { setActiveNav('pricing'); }}
          />
        )}

        {/* VIEW 3: IN WASH TAB */}
        {activeNav === 'in_wash' && (
          <InWashTab 
            onNavigateToBilling={function () { setActiveNav('washing'); }}
            onStatusChange={handleStatusChange}
          />
        )}

        {/* VIEW 3: LOCKER MONITORING HARDWARE GRID */}
        {activeNav === 'lockers' && (function () {
          let monitorStationId = '';
          let monitorDoors = totalLockers;
          if (currentStation) {
            monitorStationId = currentStation.id;
            if (currentStation.total_compartments) {
              monitorDoors = Number(currentStation.total_compartments);
            }
          }
          return (
            <LockerMonitoringTab 
              stationId={monitorStationId} 
              totalDoors={monitorDoors}
              hasBoundStation={hasBoundStation}
              onNavigateToBinding={function () { setActiveNav('binding'); }}
            />
          );
        })()}

        {/* VIEW 4: LAUNDRY LOCKER BINDING & PROVISIONING */}
        {activeNav === 'binding' && (
          <LaundryLockerBindingTab 
            onNavigateToMonitoring={function (targetStationId) {
              if (targetStationId) {
                setActiveStationId(targetStationId);
              }
              setActiveNav('lockers');
            }}
            onFleetChanged={function () {
              loadDashboardData();
            }}
          />
        )}

        {/* VIEW 5: SERVICE & PRICING SETTINGS */}
        {activeNav === 'pricing' && (
          <ServicePricingTab />
        )}

        {/* VIEW 6: RIDERS MANAGEMENT */}
        {activeNav === 'riders' && (
          <RidersTab />
        )}

      </main>

    </div>
  );
}
