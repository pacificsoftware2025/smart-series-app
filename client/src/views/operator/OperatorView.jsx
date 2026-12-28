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
  Loader2,
  Waves,
  Tag,
  Check,
  Truck,
  Eye,
  X,
  CreditCard,
  Copy,
  Film,
  BarChart3,
  Settings
} from 'lucide-react';
import { WashingBillingTab } from './intake/WashingBillingTab';
import { InWashTab } from './inwash/InWashTab';
import { LockerMonitoringTab } from './hardware/LockerMonitoringTab';
import { ServicePricingTab } from './pricing/ServicePricingTab';
import { RidersTab } from './riders/RidersTab';
import { MerchantManagementTab } from './payments/MerchantManagementTab';
import { MachinePaymentsTab } from './payments/MachinePaymentsTab';
import { PaymentRecordTab } from './payments/PaymentRecordTab';
import { MediaAdsTab } from './media/MediaAdsTab';
import { OperatorAnalyticsTab } from './analytics/OperatorAnalyticsTab';
import { LockerAnalyticsTab } from './analytics/LockerAnalyticsTab';
import { OperatorSettingsTab } from './settings/OperatorSettingsTab';
import {
  fetchOrdersWithMeta,
  fetchOrderById,
  fetchStationCompartments,
  fetchLockerStations,
  manualReleaseOrder,
} from '../../services/api';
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

// Converts an ISO timestamp into local YYYY-MM-DD key matching <input type="date">
function toLocalDateKey(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    const dy = String(d.getDate()).padStart(2, '0');
    return yr + '-' + mo + '-' + dy;
  } catch (err) {
    return '';
  }
}

// Maps order status to numeric lifecycle step (1..6)
function getOrderStepIndex(status) {
  switch (status) {
    case 'dropped_off':
      return 1;
    case 'in_transit':
      return 2;
    case 'in_wash':
      return 3;
    case 'ready_for_delivery':
      return 4;
    case 'ready_for_pickup':
      return 5;
    case 'completed':
      return 6;
    default:
      return 1;
  }
}

// Builds the 6-stage process timeline strictly from live order timestamps
function buildOrderTimeline(order) {
  if (!order) {
    return [];
  }

  const currentStep = getOrderStepIndex(order.status);
  const stages = [
    {
      step: 1,
      title: 'Dropped Off',
      timestamp: order.created_at,
    },
    {
      step: 2,
      title: 'In Transit',
      timestamp: order.collected_at,
    },
    {
      step: 3,
      title: 'In Wash',
      timestamp: order.in_wash_at,
    },
    {
      step: 4,
      title: 'For Delivery',
      timestamp: order.ready_for_delivery_at,
    },
    {
      step: 5,
      title: 'Ready to Claim',
      timestamp: order.delivered_at,
    },
    {
      step: 6,
      title: 'Completed',
      timestamp: order.completed_at,
    },
  ];

  return stages.map(function (st) {
    let stageState = 'pending';
    let timeText = 'Pending';

    if (st.timestamp) {
      stageState = 'recorded';
      timeText = formatOrderDate(st.timestamp);
    } else if (currentStep > st.step || (currentStep === st.step && st.step !== 1)) {
      stageState = 'legacy';
      timeText = 'Not recorded';
    }

    return {
      step: st.step,
      title: st.title,
      stageState: stageState,
      timeText: timeText,
    };
  });
}

// Maps backend order status to clean presentation label
function formatStatusLabel(status) {
  switch (status) {
    case 'dropped_off':
      return 'Dropped Off';
    case 'in_transit':
      return 'In Transit';
    case 'in_wash':
      return 'In Wash';
    case 'ready_for_delivery':
      return 'For Delivery';
    case 'ready_for_pickup':
      return 'Ready to Claim';
    case 'completed':
      return 'Completed';
    default:
      return status ? status.replace(/_/g, ' ') : '—';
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

  // Active view & collapsible sidebar dropdown states
  const [activeNav, setActiveNav] = useState('dashboard');
  const [isAnalyticsMenuOpen, setIsAnalyticsMenuOpen] = useState(false);
  const [isMerchantMenuOpen, setIsMerchantMenuOpen] = useState(false);

  useEffect(function () {
    if (activeNav === 'analytics' || activeNav === 'locker_analytics') {
      setIsAnalyticsMenuOpen(true);
    }
    if (
      activeNav === 'merchants' ||
      activeNav === 'machine_payments' ||
      activeNav === 'payment_records'
    ) {
      setIsMerchantMenuOpen(true);
    }
  }, [activeNav]);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [tableFilter, setTableFilter] = useState('all'); // 'all' | 'dropped_off' | 'in_transit' | 'in_wash' | 'ready_for_delivery' | 'ready_for_pickup' | 'completed'
  const [selectedOrderId, setSelectedOrderId] = useState(null);

  // Manual Pay & Unlock fallback modal state (used when V5Pay is unavailable)
  const [manualReleaseTarget, setManualReleaseTarget] = useState(null);
  const [manualPaymentMethod, setManualPaymentMethod] = useState('gcash_manual');
  const [manualReferenceNumber, setManualReferenceNumber] = useState('');
  const [manualReleaseReason, setManualReleaseReason] = useState('v5pay_down');
  const [manualReleaseNote, setManualReleaseNote] = useState('');
  const [manualUnlockDoor, setManualUnlockDoor] = useState(true);
  const [isSubmittingManualRelease, setIsSubmittingManualRelease] = useState(false);
  const [manualReleaseError, setManualReleaseError] = useState('');
  const [manualReleaseBanner, setManualReleaseBanner] = useState('');
  // useState tracks async single-order fetch when opening Manual Pay & Unlock for an older
  // order outside the latest-100 list (prevents double-clicks and surfaces clear fetch errors).
  const [isLoadingManualReleaseOrder, setIsLoadingManualReleaseOrder] = useState(false);
  const [manualReleaseLookupError, setManualReleaseLookupError] = useState('');

  // Live state from API (stations resolved dynamically via locker_stations.operator_id)
  const [ordersList, setOrdersList] = useState([]);
  const [smsGatewayEnabled, setSmsGatewayEnabled] = useState(false);
  const [copiedOrderKey, setCopiedOrderKey] = useState('');
  const copyTimerRef = useRef(null);
  const [compartmentsList, setCompartmentsList] = useState([]);
  const [fleetStations, setFleetStations] = useState([]);
  const [activeStationId, setActiveStationId] = useState('ALL');
  const [isStationMenuOpen, setIsStationMenuOpen] = useState(false);
  const stationMenuRef = useRef(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(function () {
    return function () {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function handleCopyText(text, key) {
    if (!text) return;
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(String(text));
        copied = true;
      }
    } catch (clipErr) {
      copied = false;
    }

    if (!copied) {
      try {
        const tempInput = document.createElement('textarea');
        tempInput.value = String(text);
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
        copied = true;
      } catch (fallbackErr) {
        copied = false;
      }
    }

    if (copied) {
      setCopiedOrderKey(key);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(function () {
        setCopiedOrderKey('');
      }, 2000);
    }
  }

  function buildManualPickupMessage(order) {
    if (!order) return '';
    const boxNum = order.pickup_box_number || order.compartment_number || '—';
    const stationLabel = order.station_name || order.station_id || 'Smart Locker';
    const customer = order.customer_name || 'Customer';
    return (
      'Hi ' +
      customer +
      ', your laundry (' +
      order.id +
      ') is ready to claim at ' +
      stationLabel +
      ', Box #' +
      boxNum +
      '. Pickup PIN: ' +
      order.claim_pin
    );
  }

  function openManualReleaseModal(orderObj) {
    if (!orderObj) {
      return;
    }
    setManualReleaseTarget(orderObj);
    setManualPaymentMethod('gcash_manual');
    setManualReferenceNumber('');
    setManualReleaseReason('v5pay_down');
    setManualReleaseNote('');
    setManualUnlockDoor(true);
    setManualReleaseError('');
  }

  // Opens Manual Pay & Unlock for an order clicked from Locker Monitoring.
  // First checks our local 100-order cache (`ordersList`); if the order is older than the
  // latest 100 rows, fetches it directly via authenticated GET /api/orders/:id (like fetch()).
  async function handleOpenManualReleaseByOrderId(orderIdToOpen) {
    if (!orderIdToOpen || isLoadingManualReleaseOrder) {
      return;
    }

    setManualReleaseLookupError('');

    const matched = ordersList.find(function (o) {
      return o.id === orderIdToOpen;
    });
    if (matched) {
      openManualReleaseModal(matched);
      return;
    }

    setIsLoadingManualReleaseOrder(true);
    try {
      // Calling fetchOrderById() without a trackingToken uses apiFetch() with the operator's
      // Bearer JWT and returns the exact order row from GET /api/orders/:id (or null on 404).
      const liveOrder = await fetchOrderById(orderIdToOpen);
      if (!liveOrder) {
        setManualReleaseLookupError(
          'Could not open Manual Pay & Unlock: Order ' + orderIdToOpen + ' was not found on the server.'
        );
        return;
      }
      openManualReleaseModal(liveOrder);
    } catch (err) {
      let errMsg = 'Unable to load order details from the server.';
      if (err && err.message) {
        errMsg = err.message;
      }
      setManualReleaseLookupError(
        'Failed to load Order ' + orderIdToOpen + ' for Manual Pay & Unlock: ' + errMsg
      );
    } finally {
      setIsLoadingManualReleaseOrder(false);
    }
  }

  async function handleSubmitManualRelease(event) {
    if (event && event.preventDefault) {
      event.preventDefault();
    }
    if (!manualReleaseTarget || isSubmittingManualRelease) {
      return;
    }

    const cleanRef = String(manualReferenceNumber || '').trim();
    if (manualPaymentMethod !== 'cash' && cleanRef.length < 3) {
      setManualReleaseError(
        'Please enter the payment Reference / Receipt Number (at least 3 characters) for GCash, Maya, or Bank Transfer.'
      );
      return;
    }

    setIsSubmittingManualRelease(true);
    setManualReleaseError('');

    try {
      const response = await manualReleaseOrder(manualReleaseTarget.id, {
        paymentMethod: manualPaymentMethod,
        referenceNumber: cleanRef,
        reason: manualReleaseReason,
        note: manualReleaseNote,
        unlockDoor: manualUnlockDoor,
      });

      const successText =
        (response && response.message) ||
        ('Order ' + manualReleaseTarget.id + ' settled manually and completed.');
      setManualReleaseBanner(successText);
      setManualReleaseTarget(null);
      await loadDashboardData();
    } catch (err) {
      setManualReleaseError(
        (err && err.message) || 'Failed to settle order manually. Please try again.'
      );
    } finally {
      setIsSubmittingManualRelease(false);
    }
  }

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
        fetchOrdersWithMeta(null, currentOpId),
        fetchLockerStations(currentOpId),
      ]);
      const orderPayload = results[0];
      const stations = results[1];

      if (orderPayload && Array.isArray(orderPayload.orders)) {
        setOrdersList(orderPayload.orders);
        setSmsGatewayEnabled(Boolean(orderPayload.smsGatewayEnabled));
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
  let inTransitCount = 0;
  let inWashCount = 0;
  let completedCount = 0;
  let totalRevenue = 0;
  let pendingBillingCount = 0;

  for (let i = 0; i < scopedOrders.length; i++) {
    const o = scopedOrders[i];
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

  // Orders scoped to selected date filter (used by Orders Table tabs & rows)
  let dateScopedOrders = scopedOrders;
  if (dateFilter !== '') {
    dateScopedOrders = scopedOrders.filter(function (o) {
      return toLocalDateKey(o.created_at) === dateFilter;
    });
  }

  let tabDroppedOffCount = 0;
  let tabInTransitCount = 0;
  let tabInWashCount = 0;
  let tabForDeliveryCount = 0;
  let tabReadyToClaimCount = 0;
  let tabCompletedCount = 0;

  for (let t = 0; t < dateScopedOrders.length; t++) {
    const ord = dateScopedOrders[t];
    if (ord.status === 'dropped_off') tabDroppedOffCount++;
    if (ord.status === 'in_transit') tabInTransitCount++;
    if (ord.status === 'in_wash') tabInWashCount++;
    if (ord.status === 'ready_for_delivery') tabForDeliveryCount++;
    if (ord.status === 'ready_for_pickup') tabReadyToClaimCount++;
    if (ord.status === 'completed') tabCompletedCount++;
  }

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
      return 'order-status-badge badge-teal';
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
    setActiveNav('lockers');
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

  // Filter recent orders based on selected station, date, search & tab
  const filteredOrders = dateScopedOrders.filter(function (order) {
    if (searchQuery && searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const matchId = order.id ? order.id.toLowerCase().indexOf(q) !== -1 : false;
      const matchCust = order.customer_name ? order.customer_name.toLowerCase().indexOf(q) !== -1 : false;
      const matchStationName = order.station_name ? order.station_name.toLowerCase().indexOf(q) !== -1 : false;
      const matchStationId = order.station_id ? order.station_id.toLowerCase().indexOf(q) !== -1 : false;
      const boxStr = String(order.pickup_box_number || order.dropoff_box_number || order.compartment_number || '');
      const matchBox = boxStr.indexOf(q) !== -1;
      if (!matchId && !matchCust && !matchStationName && !matchStationId && !matchBox) {
        return false;
      }
    }

    if (tableFilter === 'dropped_off') {
      return order.status === 'dropped_off';
    }

    if (tableFilter === 'in_transit') {
      return order.status === 'in_transit';
    }

    if (tableFilter === 'in_wash') {
      return order.status === 'in_wash';
    }

    if (tableFilter === 'ready_for_delivery') {
      return order.status === 'ready_for_delivery';
    }

    if (tableFilter === 'ready_for_pickup') {
      return order.status === 'ready_for_pickup';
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

          {/* Collapsible Analytics Dropdown Group */}
          <div className="sidebar-nav-group">
            {(function () {
              const isAnalyticsGroupActive =
                activeNav === 'analytics' || activeNav === 'locker_analytics';
              let analyticsBtnClass = 'sidebar-nav-item';
              if (isAnalyticsGroupActive) {
                analyticsBtnClass = 'sidebar-nav-item is-group-active';
              }
              return (
                <button
                  type="button"
                  aria-expanded={isAnalyticsMenuOpen}
                  onClick={function () { setIsAnalyticsMenuOpen(!isAnalyticsMenuOpen); }}
                  className={analyticsBtnClass}
                >
                  <BarChart3 size={16} />
                  <span>Analytics</span>
                  <span
                    className={
                      isAnalyticsMenuOpen
                        ? 'sidebar-nav-chevron is-open'
                        : 'sidebar-nav-chevron'
                    }
                  >
                    <ChevronDown size={14} />
                  </span>
                </button>
              );
            })()}

            {isAnalyticsMenuOpen && (
              <div className="sidebar-nav-sublist">
                <button
                  type="button"
                  onClick={function () { setActiveNav('analytics'); }}
                  className={
                    activeNav === 'analytics'
                      ? 'sidebar-subnav-item active'
                      : 'sidebar-subnav-item'
                  }
                >
                  <span>Sales Analytics</span>
                </button>
                <button
                  type="button"
                  onClick={function () { setActiveNav('locker_analytics'); }}
                  className={
                    activeNav === 'locker_analytics'
                      ? 'sidebar-subnav-item active'
                      : 'sidebar-subnav-item'
                  }
                >
                  <span>Locker Analytics</span>
                </button>
              </div>
            )}
          </div>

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

          {/* Collapsible Merchant Management Dropdown Group */}
          <div className="sidebar-nav-group">
            {(function () {
              const isGroupActive =
                activeNav === 'merchants' ||
                activeNav === 'machine_payments' ||
                activeNav === 'payment_records';
              let groupBtnClass = 'sidebar-nav-item';
              if (isGroupActive) {
                groupBtnClass = 'sidebar-nav-item is-group-active';
              }
              return (
                <button
                  type="button"
                  aria-expanded={isMerchantMenuOpen}
                  onClick={function () { setIsMerchantMenuOpen(!isMerchantMenuOpen); }}
                  className={groupBtnClass}
                >
                  <CreditCard size={16} />
                  <span>Merchant Management</span>
                  <span
                    className={
                      isMerchantMenuOpen
                        ? 'sidebar-nav-chevron is-open'
                        : 'sidebar-nav-chevron'
                    }
                  >
                    <ChevronDown size={14} />
                  </span>
                </button>
              );
            })()}

            {isMerchantMenuOpen && (
              <div className="sidebar-nav-sublist">
                <button
                  type="button"
                  onClick={function () { setActiveNav('merchants'); }}
                  className={
                    activeNav === 'merchants'
                      ? 'sidebar-subnav-item active'
                      : 'sidebar-subnav-item'
                  }
                >
                  <span>Payment Configuration</span>
                </button>
                <button
                  type="button"
                  onClick={function () { setActiveNav('machine_payments'); }}
                  className={
                    activeNav === 'machine_payments'
                      ? 'sidebar-subnav-item active'
                      : 'sidebar-subnav-item'
                  }
                >
                  <span>Locker ePayment</span>
                </button>
                <button
                  type="button"
                  onClick={function () { setActiveNav('payment_records'); }}
                  className={
                    activeNav === 'payment_records'
                      ? 'sidebar-subnav-item active'
                      : 'sidebar-subnav-item'
                  }
                >
                  <span>Payment Record</span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={function () { setActiveNav('media'); }}
            className={activeNav === 'media' ? 'sidebar-nav-item active' : 'sidebar-nav-item'}
          >
            <Film size={16} />
            <span>Media &amp; Ads</span>
          </button>

          <button
            type="button"
            onClick={function () { setActiveNav('operator_settings'); }}
            className={activeNav === 'operator_settings' ? 'sidebar-nav-item active' : 'sidebar-nav-item'}
          >
            <Settings size={16} />
            <span>Operator Settings</span>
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
            onClick={function () { logout(); }}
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
        
        {/* Top Header Row with Station Identity & Quick Actions (hidden on Riders, Media & Merchant Management tabs) */}
        {activeNav !== 'riders' &&
          activeNav !== 'media' &&
          activeNav !== 'merchants' &&
          activeNav !== 'machine_payments' &&
          activeNav !== 'payment_records' &&
          activeNav !== 'locker_analytics' &&
          activeNav !== 'operator_settings' && (
          <header className="canvas-header-row">
            <div className="canvas-header-left">
              {activeNav !== 'pricing' && (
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
                  <div className="canvas-unbound-station-btn">
                    <span>No Locker Assigned</span>
                  </div>
                )}
              </div>
            )}
          </div>
          </header>
        )}

        {isLoadingManualReleaseOrder && (
          <div className="manual-release-loading-banner" role="status">
            <Loader2 size={15} className="manual-release-spinner" />
            <span>Loading live order details for Manual Pay &amp; Unlock...</span>
          </div>
        )}

        {Boolean(manualReleaseLookupError) && (
          <div className="manual-release-error-banner" role="alert">
            <span>{manualReleaseLookupError}</span>
            <button
              type="button"
              className="manual-release-error-close"
              onClick={function () { setManualReleaseLookupError(''); }}
            >
              Dismiss
            </button>
          </div>
        )}

        {Boolean(manualReleaseBanner) && !selectedOrderId && (
          <div className="manual-release-success-banner" role="status">
            <span>{manualReleaseBanner}</span>
            <button
              type="button"
              className="manual-release-banner-close"
              onClick={function () { setManualReleaseBanner(''); }}
            >
              Dismiss
            </button>
          </div>
        )}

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
                <div className="metric-unbound-btn">
                  No Locker Assigned
                </div>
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
                  <div className="triad-unbound-number">No Locker Assigned</div>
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
                    <span>All Orders ({dateScopedOrders.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('dropped_off'); }}
                    className={getTableFilterClass('dropped_off')}
                  >
                    <span>Dropped Off ({tabDroppedOffCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('in_transit'); }}
                    className={getTableFilterClass('in_transit')}
                  >
                    <span>In Transit ({tabInTransitCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('in_wash'); }}
                    className={getTableFilterClass('in_wash')}
                  >
                    <span>In Wash ({tabInWashCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('ready_for_delivery'); }}
                    className={getTableFilterClass('ready_for_delivery')}
                  >
                    <span>For Delivery ({tabForDeliveryCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('ready_for_pickup'); }}
                    className={getTableFilterClass('ready_for_pickup')}
                  >
                    <span>Ready to Claim ({tabReadyToClaimCount})</span>
                  </button>
                  <button
                    type="button"
                    onClick={function () { setTableFilter('completed'); }}
                    className={getTableFilterClass('completed')}
                  >
                    <span>Completed ({tabCompletedCount})</span>
                  </button>
                </div>
                <div className="table-controls-right">
                  <div className="table-date-filter">
                    <input
                      type="date"
                      value={dateFilter}
                      onChange={function (e) { setDateFilter(e.target.value); }}
                      className="table-date-input"
                      aria-label="Filter orders by date"
                    />
                    {dateFilter !== '' && (
                      <button
                        type="button"
                        onClick={function () { setDateFilter(''); }}
                        className="table-date-clear"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={function (e) { setSearchQuery(e.target.value); }}
                    placeholder="Search Order #, Customer, or Box..."
                    className="table-inline-search"
                  />
                </div>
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
                        <th>Locker Station</th>
                        <th>Service Package</th>
                        <th>Date / Time</th>
                        <th>Weight</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map(function (order) {
                        const boxNum = order.pickup_box_number || order.dropoff_box_number || order.compartment_number || '—';
                        let lockerName = order.station_name || '';
                        if (!lockerName && order.station_id && Array.isArray(fleetStations)) {
                          const matchedStation = fleetStations.find(function (st) {
                            return st && String(st.id || '').toUpperCase() === String(order.station_id || '').toUpperCase();
                          });
                          if (matchedStation && matchedStation.name) {
                            lockerName = matchedStation.name;
                          }
                        }
                        if (!lockerName) {
                          lockerName = order.station_id || '—';
                        }
                        const lockerStationText = lockerName + ' (Box #' + boxNum + ')';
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
                            <td className="cell-customer-name">{order.customer_name || '—'}</td>
                            <td className="cell-station">{lockerStationText}</td>
                            <td className="cell-service">{order.service_tier || '—'}</td>
                            <td className="cell-date">{formatOrderDate(order.created_at)}</td>
                            <td className="cell-weight">{weightDisplay}</td>
                            <td className="cell-amount">{amountDisplay}</td>
                            <td>
                              <span className={getStatusBadgeClass(order.status)}>
                                <span className="badge-dot"></span>
                                <span>{formatStatusLabel(order.status)}</span>
                              </span>
                            </td>
                            <td>
                              <div className="table-actions-group">
                                {!smsGatewayEnabled &&
                                  order.status === 'ready_for_pickup' &&
                                  order.claim_pin && (
                                    <button
                                      type="button"
                                      onClick={function () {
                                        handleCopyText(order.claim_pin, order.id + ':pin');
                                      }}
                                      className={
                                        copiedOrderKey === order.id + ':pin'
                                          ? 'table-action-btn is-copy-pin is-copied'
                                          : 'table-action-btn is-copy-pin'
                                      }
                                    >
                                      {copiedOrderKey === order.id + ':pin' ? (
                                        <Check size={13} />
                                      ) : (
                                        <Copy size={13} />
                                      )}
                                      <span>
                                        {copiedOrderKey === order.id + ':pin'
                                          ? 'Copied!'
                                          : 'Copy PIN'}
                                      </span>
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={function () { setSelectedOrderId(order.id); }}
                                  className="table-action-btn"
                                >
                                  <Eye size={13} />
                                  <span>View Details</span>
                                </button>
                              </div>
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
          if (isAllStationsSelected) {
            monitorStationId = 'ALL';
          } else if (currentStation) {
            monitorStationId = currentStation.id;
            if (currentStation.total_compartments) {
              monitorDoors = Number(currentStation.total_compartments);
            }
          }
          return (
            <LockerMonitoringTab
              stationId={monitorStationId}
              stations={fleetStations}
              isAllStations={isAllStationsSelected}
              totalDoors={monitorDoors}
              hasBoundStation={hasBoundStation}
              onRefreshStations={loadDashboardData}
              onNavigateToMerchants={function () { setActiveNav('merchants'); }}
              onOpenManualReleaseOrder={handleOpenManualReleaseByOrderId}
            />
          );
        })()}

        {/* VIEW 5: SERVICE & PRICING SETTINGS */}
        {activeNav === 'pricing' && (
          <ServicePricingTab />
        )}

        {/* VIEW 6: RIDERS MANAGEMENT */}
        {activeNav === 'riders' && (
          <RidersTab />
        )}

        {/* VIEW 7: MERCHANT MANAGEMENT (LEVEL 1 V5PAY) */}
        {activeNav === 'merchants' && (
          <MerchantManagementTab onMerchantsChanged={loadDashboardData} />
        )}

        {/* VIEW 8: MACHINE PAYMENT CONFIGURATION (LEVEL 2) */}
        {activeNav === 'machine_payments' && (
          <MachinePaymentsTab
            stations={fleetStations}
            onRefreshStations={loadDashboardData}
            onNavigateToMerchants={function () {
              setIsMerchantMenuOpen(true);
              setActiveNav('merchants');
            }}
          />
        )}

        {/* VIEW 9: PAYMENT RECORD LEDGER & V5PAY ATTEMPTS */}
        {activeNav === 'payment_records' && (
          <PaymentRecordTab stations={fleetStations} />
        )}

        {/* VIEW 10: IDLE MEDIA & ADVERTISEMENTS */}
        {activeNav === 'media' && (
          <MediaAdsTab stations={fleetStations} />
        )}

        {/* VIEW 11: SALES ANALYTICS (EXISTING 3-TIER OVERVIEW, SYNCED WITH HEADER STATION SELECTOR) */}
        {activeNav === 'analytics' && (
          <OperatorAnalyticsTab
            stationId={activeStationId || 'ALL'}
            stations={fleetStations}
          />
        )}

        {/* VIEW 12: LOCKER ANALYTICS (TOP SALES & REVENUE PER LOCKER MACHINE) */}
        {activeNav === 'locker_analytics' && (
          <LockerAnalyticsTab />
        )}

        {/* VIEW 13: OPERATOR SETTINGS (INFO, KIOSK HOTLINES, EMAIL NOTIFICATIONS PREVIEW) */}
        {activeNav === 'operator_settings' && (
          <OperatorSettingsTab
            stations={fleetStations}
            smsGatewayEnabled={smsGatewayEnabled}
          />
        )}

      </main>

      {/* --------------------------------------------------------------- */}
      {/* ORDER DETAILS & PROCESS TIMELINE MODAL                          */}
      {/* --------------------------------------------------------------- */}
      {selectedOrderId && (function () {
        const detailOrder = ordersList.find(function (o) {
          return o.id === selectedOrderId;
        });
        if (!detailOrder) {
          return null;
        }

        const timelineItems = buildOrderTimeline(detailOrder);
        let detailWeight = 'Pending';
        if (detailOrder.weight_kg) {
          detailWeight = detailOrder.weight_kg + ' kg';
        }
        let detailAmount = 'Pending';
        if (detailOrder.amount) {
          detailAmount = '₱' + parseFloat(detailOrder.amount).toFixed(2);
        }
        let paymentText = 'Unpaid';
        if (detailOrder.is_paid) {
          paymentText = 'Paid';
          if (detailOrder.payment_reference) {
            paymentText = 'Paid (' + detailOrder.payment_reference + ')';
          }
        }

        let addonsList = [];
        if (Array.isArray(detailOrder.selected_addons)) {
          addonsList = detailOrder.selected_addons;
        }

        return (
          <div
            className="order-modal-backdrop"
            onClick={function () { setSelectedOrderId(null); }}
          >
            <div
              className="order-modal-sheet"
              onClick={function (e) { e.stopPropagation(); }}
            >
              {/* Crisp White Header with Top Orange Accent */}
              <div className="order-sheet-header">
                <div>
                  <div className="order-sheet-id-row">
                    <h3 className="order-sheet-id">{detailOrder.id}</h3>
                    <span className={getStatusBadgeClass(detailOrder.status)}>
                      <span className="badge-dot"></span>
                      <span>{formatStatusLabel(detailOrder.status)}</span>
                    </span>
                  </div>
                  <p className="order-sheet-customer">
                    {detailOrder.customer_name || '—'}
                    {detailOrder.customer_phone ? ' • ' + detailOrder.customer_phone : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={function () { setSelectedOrderId(null); }}
                  className="order-sheet-x"
                  aria-label="Close order details"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="order-sheet-body">
                {/* 4 Clean Mini-Stats */}
                <div className="order-sheet-stats">
                  <div className="order-sheet-stat">
                    <span className="order-sheet-stat-lbl">STATION</span>
                    <span className="order-sheet-stat-val">{detailOrder.station_name || detailOrder.station_id || '—'}</span>
                  </div>
                  <div className="order-sheet-stat">
                    <span className="order-sheet-stat-lbl">LOCKER BOXES</span>
                    <span className="order-sheet-stat-sub">
                      Drop-off: {detailOrder.dropoff_box_number ? 'Box #' + detailOrder.dropoff_box_number : '—'}
                    </span>
                    <span className="order-sheet-stat-sub">
                      Claim: {detailOrder.pickup_box_number ? 'Box #' + detailOrder.pickup_box_number : 'Pending'}
                    </span>
                  </div>
                  <div className="order-sheet-stat">
                    <span className="order-sheet-stat-lbl">WEIGHT</span>
                    <span className="order-sheet-stat-val">{detailWeight}</span>
                  </div>
                  <div className="order-sheet-stat">
                    <span className="order-sheet-stat-lbl">TOTAL</span>
                    <span className="order-sheet-stat-val">{detailAmount}</span>
                  </div>
                </div>

                {/* Compact Service & Payment Line */}
                <div className="order-sheet-meta-bar">
                  <span>
                    {detailOrder.service_tier || '—'} • {detailOrder.service_size || '—'} • {detailOrder.temperature || '—'}
                  </span>
                  <span className="order-sheet-pay">{paymentText}</span>
                </div>

                {Boolean(manualReleaseBanner) && (
                  <div className="manual-release-success-banner">
                    <span>{manualReleaseBanner}</span>
                    <button
                      type="button"
                      className="manual-release-banner-close"
                      onClick={function () { setManualReleaseBanner(''); }}
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {detailOrder.status === 'ready_for_pickup' &&
                  !detailOrder.is_paid &&
                  Number(detailOrder.amount || 0) > 0 && (
                    <div className="order-manual-release-card">
                      <div className="order-manual-release-info">
                        <span className="order-manual-release-lbl">GATEWAY FALLBACK • MANUAL SETTLEMENT</span>
                        <span className="order-manual-release-desc">
                          If online QR payment is down and the customer paid {detailAmount} directly via GCash, Maya, Bank Transfer, or Cash, record the reference number here to settle the order, free Box #{detailOrder.pickup_box_number || detailOrder.compartment_number || '—'}, and remotely unlock the door.
                        </span>
                      </div>
                      <button
                        type="button"
                        className="order-manual-release-btn"
                        onClick={function () { openManualReleaseModal(detailOrder); }}
                      >
                        Manual Pay &amp; Unlock
                      </button>
                    </div>
                  )}

                {(addonsList.length > 0 || detailOrder.special_instructions) && (
                  <div className="order-sheet-notes">
                    {addonsList.length > 0 && (
                      <span>
                        <strong>Add-ons:</strong>{' '}
                        {addonsList.map(function (a) {
                          return (a.quantity || 1) + 'x ' + (a.addon_name || a.label || 'Add-on');
                        }).join(', ')}
                      </span>
                    )}
                    {detailOrder.special_instructions && (
                      <span>
                        <strong>Notes:</strong> {detailOrder.special_instructions}
                      </span>
                    )}
                  </div>
                )}

                {!smsGatewayEnabled &&
                  detailOrder.status === 'ready_for_pickup' &&
                  detailOrder.claim_pin && (
                    <div className="order-manual-pin-card">
                      <div className="order-manual-pin-info">
                        <span className="order-manual-pin-lbl">MANUAL PICKUP PIN (SMS OFF)</span>
                        <span className="order-manual-pin-val">{detailOrder.claim_pin}</span>
                        <span className="order-manual-pin-sub">
                          SMS Gateway is disabled — copy and send this claim PIN manually to the customer.
                        </span>
                      </div>
                      <div className="order-manual-pin-actions">
                        <button
                          type="button"
                          onClick={function () {
                            handleCopyText(detailOrder.claim_pin, detailOrder.id + ':modal-pin');
                          }}
                          className={
                            copiedOrderKey === detailOrder.id + ':modal-pin'
                              ? 'table-action-btn is-copy-pin is-copied'
                              : 'table-action-btn is-copy-pin'
                          }
                        >
                          {copiedOrderKey === detailOrder.id + ':modal-pin' ? (
                            <Check size={13} />
                          ) : (
                            <Copy size={13} />
                          )}
                          <span>
                            {copiedOrderKey === detailOrder.id + ':modal-pin'
                              ? 'PIN Copied!'
                              : 'Copy PIN'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={function () {
                            handleCopyText(
                              buildManualPickupMessage(detailOrder),
                              detailOrder.id + ':modal-msg'
                            );
                          }}
                          className={
                            copiedOrderKey === detailOrder.id + ':modal-msg'
                              ? 'table-action-btn is-copied'
                              : 'table-action-btn'
                          }
                        >
                          {copiedOrderKey === detailOrder.id + ':modal-msg' ? (
                            <Check size={13} />
                          ) : (
                            <Copy size={13} />
                          )}
                          <span>
                            {copiedOrderKey === detailOrder.id + ':modal-msg'
                              ? 'Message Copied!'
                              : 'Copy Message'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                {/* 2x3 Process Timestamps Grid */}
                <div className="order-stage-section">
                  <span className="order-stage-heading">PROCESS TIMESTAMPS</span>
                  <div className="order-stage-grid">
                    {timelineItems.map(function (item) {
                      let tileClass = 'order-stage-tile is-pending';
                      if (item.stageState === 'recorded') {
                        tileClass = 'order-stage-tile is-recorded';
                      } else if (item.stageState === 'legacy') {
                        tileClass = 'order-stage-tile is-legacy';
                      }

                      return (
                        <div key={item.step} className={tileClass}>
                          <div className="order-stage-tile-top">
                            <span className="order-stage-num">0{item.step}</span>
                            <span className="order-stage-name">{item.title}</span>
                            <span className="order-stage-indicator" />
                          </div>
                          <span className="order-stage-time">{item.timeText}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="order-sheet-footer">
                <span className="order-sheet-updated">
                  Updated {formatOrderDate(detailOrder.updated_at)}
                </span>
                <button
                  type="button"
                  onClick={function () {
                    setSelectedOrderId(null);
                    setManualReleaseBanner('');
                  }}
                  className="order-sheet-close-btn"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* --------------------------------------------------------------- */}
      {/* MANUAL PAY & UNLOCK MODAL (OPERATOR FALLBACK FOR V5PAY OUTAGES) */}
      {/* --------------------------------------------------------------- */}
      {manualReleaseTarget && (function () {
        const targetBox =
          manualReleaseTarget.pickup_box_number ||
          manualReleaseTarget.compartment_number ||
          '—';
        const targetAmountStr =
          '₱' + Number(manualReleaseTarget.amount || 0).toFixed(2);
        const refRequired = manualPaymentMethod !== 'cash';

        let submitButtonLabel = 'Confirm Paid & Close Order';
        if (isSubmittingManualRelease) {
          submitButtonLabel = 'Settling Order...';
        } else if (manualUnlockDoor) {
          submitButtonLabel = 'Confirm Paid & Unlock Box #' + targetBox;
        }

        return (
          <div
            className="order-modal-backdrop manual-release-backdrop"
            onClick={function () {
              if (!isSubmittingManualRelease) {
                setManualReleaseTarget(null);
              }
            }}
          >
            <div
              className="order-modal-sheet manual-release-sheet"
              onClick={function (e) { e.stopPropagation(); }}
            >
              <div className="order-sheet-header">
                <div>
                  <div className="order-sheet-id-row">
                    <h3 className="order-sheet-id">Manual Pay &amp; Unlock</h3>
                    <span className="manual-release-tag">REAL PAID AMOUNT</span>
                  </div>
                  <p className="order-sheet-customer">
                    {manualReleaseTarget.id} • {manualReleaseTarget.customer_name || 'Customer'} • Box #{targetBox}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={function () {
                    if (!isSubmittingManualRelease) {
                      setManualReleaseTarget(null);
                    }
                  }}
                  className="order-sheet-x"
                  aria-label="Close manual payment modal"
                >
                  <X size={16} />
                </button>
              </div>

              <form onSubmit={handleSubmitManualRelease}>
                <div className="order-sheet-body">
                  <div className="manual-release-amount-bar">
                    <div>
                      <span className="manual-release-amount-lbl">EXACT AMOUNT TO RECORD</span>
                      <span className="manual-release-amount-sub">
                        Recorded under Manual Override in Payment Records &amp; Analytics
                      </span>
                    </div>
                    <strong className="manual-release-amount-val">{targetAmountStr}</strong>
                  </div>

                  {Boolean(manualReleaseError) && (
                    <div className="manual-release-error-box">
                      {manualReleaseError}
                    </div>
                  )}

                  <div className="manual-release-field">
                    <label className="manual-release-label" htmlFor="manual-pay-method">
                      Payment Method
                    </label>
                    <select
                      id="manual-pay-method"
                      className="manual-release-input"
                      value={manualPaymentMethod}
                      onChange={function (e) {
                        setManualPaymentMethod(e.target.value);
                        if (manualReleaseError) setManualReleaseError('');
                      }}
                      disabled={isSubmittingManualRelease}
                    >
                      <option value="gcash_manual">Direct GCash</option>
                      <option value="maya_manual">Direct Maya</option>
                      <option value="bank_manual">Bank Transfer</option>
                      <option value="cash">Cash on Site</option>
                    </select>
                  </div>

                  <div className="manual-release-field">
                    <label className="manual-release-label" htmlFor="manual-pay-ref">
                      Reference / Receipt Number {refRequired ? '(Required)' : '(Optional for Cash)'}
                    </label>
                    <input
                      id="manual-pay-ref"
                      type="text"
                      className="manual-release-input"
                      value={manualReferenceNumber}
                      onChange={function (e) {
                        setManualReferenceNumber(e.target.value);
                        if (manualReleaseError) setManualReleaseError('');
                      }}
                      placeholder={
                        refRequired
                          ? 'e.g. GCASH-849201948 or Bank Ref #'
                          : 'Leave blank to auto-generate CASH receipt ID'
                      }
                      maxLength={90}
                      disabled={isSubmittingManualRelease}
                    />
                  </div>

                  <div className="manual-release-field">
                    <label className="manual-release-label" htmlFor="manual-pay-reason">
                      Reason for Manual Release
                    </label>
                    <select
                      id="manual-pay-reason"
                      className="manual-release-input"
                      value={manualReleaseReason}
                      onChange={function (e) { setManualReleaseReason(e.target.value); }}
                      disabled={isSubmittingManualRelease}
                    >
                      <option value="v5pay_down">Payment Gateway Down</option>
                      <option value="v5pay_webhook_delay">Payment Webhook Delay</option>
                      <option value="cash_payment">Cash Payment on Site</option>
                      <option value="support_recovery">Support / Recovery Override</option>
                    </select>
                  </div>

                  <div className="manual-release-field">
                    <label className="manual-release-label" htmlFor="manual-pay-note">
                      Audit Note (Optional)
                    </label>
                    <input
                      id="manual-pay-note"
                      type="text"
                      className="manual-release-input"
                      value={manualReleaseNote}
                      onChange={function (e) { setManualReleaseNote(e.target.value); }}
                      placeholder="e.g. Customer sent GCash screenshot via Viber"
                      maxLength={240}
                      disabled={isSubmittingManualRelease}
                    />
                  </div>

                  <label className="manual-release-checkbox-row">
                    <input
                      type="checkbox"
                      checked={manualUnlockDoor}
                      onChange={function (e) { setManualUnlockDoor(e.target.checked); }}
                      disabled={isSubmittingManualRelease}
                    />
                    <span>
                      <strong>Remotely unlock Box #{targetBox} now</strong> (kiosk pops door open within ~3 seconds). Uncheck if the door was already opened earlier.
                    </span>
                  </label>
                </div>

                <div className="order-sheet-footer">
                  <button
                    type="button"
                    className="order-sheet-close-btn"
                    disabled={isSubmittingManualRelease}
                    onClick={function () { setManualReleaseTarget(null); }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="order-manual-release-btn"
                    disabled={isSubmittingManualRelease}
                  >
                    {submitButtonLabel}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
