import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { useAuth } from '../../../context/AuthContext';
import {
  fetchOrderById,
  initPublicOrderPayment,
  pollPublicOrderPaymentStatus,
} from '../../../services/api';
import {
  Clock,
  CheckCircle2,
  Truck,
  Lock,
  CreditCard,
  Key,
  PackageCheck,
  AlertCircle,
  User,
  MapPin,
  Download,
  ExternalLink,
  RefreshCw,
  X,
  Loader2,
} from 'lucide-react';
import inwashMachineIcon from '../../../assets/icons/inwash-machine.png';
import './ActiveOrderCard.css';

// ==============================================================================
// HELPER FUNCTIONS (Vanilla JavaScript Logic)
// In Vanilla JS, you use standard if/else statements instead of nested ternaries.
// This directly adheres to Rule 1: "A 5-line readable solution is infinitely better
// than a clever 1-line expression."
// ==============================================================================

// Safe URL scheme allowlists preventing javascript:/data:/http: injection from external gateway fields
function isSafeHttpsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeGcashDeepLink(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'gcash:';
  } catch {
    return false;
  }
}

function isSafeQrImageSrc(rawSrc) {
  if (!rawSrc || typeof rawSrc !== 'string') return false;
  const clean = rawSrc.trim();
  if (clean.startsWith('data:image/png;base64,')) {
    return true;
  }
  return isSafeHttpsUrl(clean);
}

// Determines the CSS class for each circle in the 5-step progress stepper.
function getStepCircleClass(stepNumber, activeStep, isPaid) {
  if (stepNumber === 5 && activeStep === 5 && isPaid) {
    return 'stepper-node-circle circle-completed';
  }
  if (stepNumber < activeStep) {
    return 'stepper-node-circle circle-completed';
  }
  if (stepNumber === activeStep) {
    return 'stepper-node-circle circle-active';
  }
  return 'stepper-node-circle circle-pending';
}

// Determines the CSS class for the step label text.
function getStepLabelClass(stepNumber, activeStep, isPaid) {
  if (stepNumber === 5 && activeStep === 5 && isPaid) {
    return 'stepper-node-label label-completed';
  }
  if (stepNumber === activeStep) {
    return 'stepper-node-label label-active';
  }
  if (stepNumber < activeStep) {
    return 'stepper-node-label label-completed';
  }
  return 'stepper-node-label label-pending';
}

// Determines the headline title displayed at the top of the order card.
function getOrderHeadline(activeStep, isPaid, status) {
  if (String(status || '').toLowerCase() === 'completed') {
    return 'Laundry Collected';
  }
  if (activeStep === 1) {
    return 'Dropped Off in Locker';
  }
  if (activeStep === 2) {
    return 'Rider Collected Laundry';
  }
  if (activeStep === 3) {
    return 'Wash & Dry in Progress';
  }
  if (activeStep === 4) {
    return 'Out for Locker Delivery';
  }
  if (activeStep === 5) {
    if (isPaid) {
      return 'Ready for Collection';
    }
    return 'Delivered & Payment Due';
  }
  return 'Order in Progress';
}

// Determines the status badge text at the top right.
function getStatusBadgeText(activeStep, isPaid, status) {
  if (String(status || '').toLowerCase() === 'completed') {
    return 'Collected';
  }
  if (activeStep === 5) {
    if (isPaid) {
      return 'Ready';
    }
    return 'Payment Due';
  }
  return 'In Progress';
}

// Formats remaining seconds into MM:SS for the QRPH countdown badge.
function formatRemainingMMSS(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = String(Math.floor(safe / 60)).padStart(2, '0');
  const secs = String(safe % 60).padStart(2, '0');
  return mins + ':' + secs;
}

// Removes the temporary ?paycheck=1 query parameter while keeping ?track=... and #t=... intact.
function removePaycheckQueryParam() {
  if (typeof window === 'undefined' || !window.history || !window.history.replaceState) {
    return;
  }
  const params = new URLSearchParams(window.location.search);
  if (!params.has('paycheck')) {
    return;
  }
  params.delete('paycheck');
  const remainingQuery = params.toString();
  const preservedHash = window.location.hash || '';
  let nextUrl = window.location.pathname + preservedHash;
  if (remainingQuery) {
    nextUrl = window.location.pathname + '?' + remainingQuery + preservedHash;
  }
  window.history.replaceState({}, '', nextUrl);
}

// Checks whether the customer returned from GCash redirect (?paycheck=1) into a different
// browser context (e.g. iOS Code Scanner -> GCash -> full Safari where storage is isolated).
function hasPaycheckReturnQueryParam() {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('paycheck') === '1';
  } catch (err) {
    return false;
  }
}

// Returns a clean badge label for the selected online checkout method.
function getCheckoutBadgeText(method) {
  if (method === 'GCASH_ONLINE') {
    return 'GCash App';
  }
  return 'QRPH / GCash';
}

// Determines the CSS class for the status badge chip.
function getStatusBadgeClass(activeStep, isPaid) {
  if (activeStep === 5) {
    if (isPaid) {
      return 'live-status-badge badge-ready';
    }
    return 'live-status-badge badge-payment';
  }
  return 'live-status-badge badge-progress';
}

// Determines the CSS class for water temperature spec badge.
function getTemperatureBadgeClass(temp) {
  if (temp && temp.indexOf('Warm') !== -1) {
    return 'spec-badge-chip temp-warm-chip';
  }
  return 'spec-badge-chip temp-cold-chip';
}

// Determines the CSS class for fabric softener spec badge.
function getSoftenerBadgeClass(hasSoftener) {
  if (hasSoftener) {
    return 'spec-badge-chip softener-yes-chip';
  }
  return 'spec-badge-chip softener-no-chip';
}

// Determines the readable text for fabric softener.
function getFabricSoftenerText(hasSoftener) {
  if (hasSoftener) {
    return 'Softener Added';
  }
  return 'No Softener';
}

// Determines payment method button CSS class.
function getPayMethodClass(method, selectedMethod) {
  if (method === selectedMethod) {
    return 'pay-method-card selected-pay-method';
  }
  return 'pay-method-card';
}

// Determines developer simulator button CSS class.
function getDevStepBtnClass(stepNumber, activeStep) {
  if (stepNumber === activeStep) {
    return 'dev-sim-btn dev-sim-active';
  }
  return 'dev-sim-btn';
}

// Formats a numeric price into a 2-decimal string, or returns null when unavailable.
function formatPrice(amount) {
  if (typeof amount === 'number' && !isNaN(amount)) {
    return amount.toFixed(2);
  }
  return null;
}

// Checks if special instructions are provided.
function hasValidInstructions(notes) {
  if (!notes) {
    return false;
  }
  if (notes.trim() === '') {
    return false;
  }
  if (notes.trim().toLowerCase() === 'none') {
    return false;
  }
  return true;
}

// Computes itemized billing breakdown from real order & add-on data (no invented defaults)
function getBillBreakdown(order) {
  let hasPricing = false;
  let total = null;
  if (order && typeof order.priceEstimate === 'number' && !isNaN(order.priceEstimate)) {
    total = order.priceEstimate;
    hasPricing = true;
  }

  let weight = null;
  if (order && typeof order.weightKg === 'number' && order.weightKg > 0) {
    weight = order.weightKg;
  }

  let serviceName = 'Laundry Service';
  if (order && order.serviceType) {
    serviceName = order.serviceType;
  }

  const addons = (order && Array.isArray(order.selectedAddons)) ? order.selectedAddons : [];
  let addonsTotal = 0;
  for (let i = 0; i < addons.length; i += 1) {
    const lineTotal = parseFloat(addons[i].line_total);
    if (!isNaN(lineTotal)) {
      addonsTotal += lineTotal;
    } else {
      const unitPrice = parseFloat(addons[i].unit_price || 0);
      const qty = Number(addons[i].quantity || 1);
      addonsTotal += unitPrice * qty;
    }
  }

  let baseServiceCost = null;
  if (
    order &&
    order.serviceCharge !== null &&
    order.serviceCharge !== undefined &&
    !isNaN(order.serviceCharge)
  ) {
    baseServiceCost = Math.max(0, Number(order.serviceCharge));
  } else if (hasPricing) {
    baseServiceCost = Math.max(0, total - addonsTotal);
  }

  let billableLoads = null;
  if (order && order.billableLoads !== null && order.billableLoads !== undefined && !isNaN(order.billableLoads)) {
    const parsedLoads = Number(order.billableLoads);
    if (parsedLoads >= 1) {
      billableLoads = parsedLoads;
    }
  }

  let serviceMaxKg = 0;
  if (order && order.serviceMaxKg !== null && order.serviceMaxKg !== undefined && !isNaN(order.serviceMaxKg)) {
    serviceMaxKg = Math.max(0, Number(order.serviceMaxKg));
  }

  let serviceLineSubtitle = 'Standard load';
  if (billableLoads !== null) {
    const loadWord = billableLoads === 1 ? 'load' : 'loads';
    if (weight !== null && serviceMaxKg > 0) {
      serviceLineSubtitle = billableLoads + ' ' + loadWord + ' (' + weight + ' kg, max ' + serviceMaxKg + ' kg/load)';
    } else if (serviceMaxKg > 0) {
      serviceLineSubtitle = billableLoads + ' ' + loadWord + ' (max ' + serviceMaxKg + ' kg/load)';
    } else if (weight !== null) {
      serviceLineSubtitle = billableLoads + ' ' + loadWord + ' (' + weight + ' kg)';
    } else {
      serviceLineSubtitle = billableLoads + ' ' + loadWord;
    }
  } else if (weight !== null) {
    serviceLineSubtitle = weight + ' kg verified';
  }

  return {
    hasPricing: hasPricing,
    serviceName: serviceName,
    serviceLineSubtitle: serviceLineSubtitle,
    weight: weight,
    baseServiceCost: baseServiceCost !== null ? baseServiceCost.toFixed(2) : null,
    addons: addons,
    addonsTotal: addonsTotal.toFixed(2),
    totalAmount: total !== null ? total.toFixed(2) : null,
  };
}

// Maps backend PostgreSQL order status string to 5-step tracker stage
function mapStatusToStep(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'in_transit' || normalized === 'collected') {
    return 2;
  }
  if (normalized === 'in_wash' || normalized === 'washing' || normalized === 'processing') {
    return 3;
  }
  if (normalized === 'ready_for_delivery') {
    return 4;
  }
  if (normalized === 'ready_for_pickup' || normalized === 'ready' || normalized === 'completed') {
    return 5;
  }
  return 1;
}

// Formats an ISO timestamp into a readable date/time string
function formatOrderTimestamp(isoString) {
  if (!isoString) {
    return 'Just now';
  }
  try {
    const dt = new Date(isoString);
    return dt.toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch (err) {
    return String(isoString);
  }
}

// Converts a backend PostgreSQL order row into the UI ticket shape
function mapBackendOrderToCard(row) {
  if (!row) {
    return null;
  }

  let boxNum = row.pickup_box_number || row.dropoff_box_number || row.compartment_number || '01';
  boxNum = String(boxNum).padStart(2, '0');

  let weightValue = null;
  if (row.weight_kg !== null && row.weight_kg !== undefined) {
    const parsedWeight = parseFloat(row.weight_kg);
    if (!isNaN(parsedWeight) && parsedWeight > 0) {
      weightValue = parsedWeight;
    }
  }

  let amountValue = null;
  if (row.amount !== null && row.amount !== undefined) {
    const parsedAmount = parseFloat(row.amount);
    if (!isNaN(parsedAmount) && parsedAmount >= 0) {
      amountValue = parsedAmount;
    }
  }

  let mappedOrderAddons = [];
  if (Array.isArray(row.selected_addons)) {
    mappedOrderAddons = row.selected_addons;
  }

  let hasSoftenerAddon = false;
  for (let i = 0; i < mappedOrderAddons.length; i += 1) {
    const addon = mappedOrderAddons[i];
    const addonLabel = String(addon.addon_name || addon.label || '').toLowerCase();
    const addonCategory = String(addon.category || '').toLowerCase();
    if (addonLabel.indexOf('softener') !== -1 || addonLabel.indexOf('downy') !== -1 || addonCategory.indexOf('softener') !== -1) {
      hasSoftenerAddon = true;
      break;
    }
  }

  return {
    id: row.id,
    customerName: row.customer_name || 'Customer',
    customerPhone: row.customer_phone || '',
    customerEmail: row.customer_email || '',
    stationId: row.station_id || '',
    stationName: row.station_name || row.station_id || '',
    lockerNumber: boxNum,
    serviceType: row.service_tier || 'Laundry Service',
    loadSize: row.service_size || 'Standard',
    temperature: row.temperature || 'Cold',
    fabricSoftener: hasSoftenerAddon,
    specialInstructions: row.special_instructions || '',
    status: row.status || 'dropped_off',
    stepNumber: mapStatusToStep(row.status),
    weightKg: weightValue,
    priceEstimate: amountValue,
    serviceUnitPrice: row.service_unit_price !== null && row.service_unit_price !== undefined ? parseFloat(row.service_unit_price) : null,
    serviceMaxKg: row.service_max_kg !== null && row.service_max_kg !== undefined ? parseFloat(row.service_max_kg) : null,
    billableLoads: row.billable_loads !== null && row.billable_loads !== undefined ? parseInt(row.billable_loads, 10) : null,
    serviceCharge: row.service_charge !== null && row.service_charge !== undefined ? parseFloat(row.service_charge) : null,
    isPaid: Boolean(row.is_paid),
    epaymentEnabled: Boolean(row.epayment_enabled),
    canPrepay: Boolean(row.can_prepay),
    hasFaceScan: Boolean(row.has_face_scan),
    hasValidToken: Boolean(row.has_valid_token),
    claimPin: row.claim_pin || '',
    selectedAddons: mappedOrderAddons,
    createdAt: formatOrderTimestamp(row.created_at),
  };
}

// Splits a 6-digit claim PIN string into an array of characters, or returns null if unavailable
function getPinDigitsList(claimPin) {
  const clean = String(claimPin || '').replace(/\D/g, '');
  if (clean.length === 6) {
    return clean.split('');
  }
  return null;
}

// ==============================================================================
// REACT COMPONENT: ActiveOrderCard
// In Vanilla JS: A function that takes data and returns an HTML string / DOM tree.
// In React: When state changes via setState(), React calls this function again
// to re-compute and update only the modified DOM elements.
// ==============================================================================
export function ActiveOrderCard(props) {
  // Props are function arguments passed by the parent component (CustomerView).
  const onSwitchToDropoff = props.onSwitchToDropoff;
  const trackedOrderId = props.trackedOrderId || '';
  const trackingToken = props.trackingToken || '';

  // useAuth() connects to our global user and order state in AuthContext.
  const auth = useAuth();
  const contextOrder = auth.activeOrder;

  let targetOrderId = '';
  if (trackedOrderId) {
    targetOrderId = trackedOrderId;
  } else if (contextOrder && contextOrder.id) {
    targetOrderId = contextOrder.id;
  }

  // ============================================================================
  // REACT STATE (useState) explained in Vanilla JS:
  // In Vanilla JS:
  //   let currentStep = 1;
  //   let isPaid = false;
  // In React:
  //   Calling setCurrentStep(newStep) updates the variable AND instructs React
  //   to re-render this component automatically.
  // ============================================================================
  const [liveOrder, setLiveOrder] = useState(null);
  const [isLoadingOrder, setIsLoadingOrder] = useState(Boolean(trackedOrderId));
  const [orderFetchError, setOrderFetchError] = useState('');
  const [currentStep, setCurrentStep] = useState(1); // 1 = Dropped, 2 = Transit, 3 = Wash, 4 = Delivery, 5 = Ready
  const [isPaid, setIsPaid] = useState(false);

  // Online Pre-Pay checkout state (GCASH_ONLINE 1-tap redirect + QRPH_GCASH QR)
  const [checkoutMethod, setCheckoutMethod] = useState('GCASH_ONLINE');
  const [isPrepayOpen, setIsPrepayOpen] = useState(false);
  const [isInitializingQr, setIsInitializingQr] = useState(false);
  const [prepayError, setPrepayError] = useState('');
  const [prepaySession, setPrepaySession] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [countdownText, setCountdownText] = useState('');
  const [isQrExpired, setIsQrExpired] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [isVerifyingPaycheck, setIsVerifyingPaycheck] = useState(false);
  const [paycheckNotice, setPaycheckNotice] = useState('');

  // useRef stores mutable flags across re-renders (like module variables) without causing UI re-renders.
  const statusPollInFlightRef = useRef(false);
  const prepaySettledRef = useRef(false);

  const isCrossBrowserPaycheckReturn =
    Boolean(trackedOrderId) && !trackingToken && hasPaycheckReturnQueryParam();

  // Fetch live order data from backend API when tracking an order ID and poll every 10s
  useEffect(function () {
    if (!targetOrderId) {
      setLiveOrder(null);
      setIsLoadingOrder(false);
      return undefined;
    }

    // If GCash redirected back from iPhone Code Scanner into full Safari without the isolated
    // tracking token, do not call GET /api/orders/:id just to show a false "Order Not Found" error.
    if (isCrossBrowserPaycheckReturn) {
      setLiveOrder(null);
      setIsLoadingOrder(false);
      setOrderFetchError('');
      return undefined;
    }

    let isCancelled = false;

    async function loadLiveOrder(showLoader) {
      if (showLoader) {
        setIsLoadingOrder(true);
      }
      try {
        const row = await fetchOrderById(targetOrderId, trackingToken);
        if (isCancelled) return;
        if (row) {
          const mapped = mapBackendOrderToCard(row);
          setLiveOrder(mapped);
          setCurrentStep(mapped.stepNumber);
          setIsPaid(mapped.isPaid);
          setOrderFetchError('');
        } else if (trackedOrderId) {
          setLiveOrder(null);
          setOrderFetchError('Order #' + trackedOrderId + ' was not found.');
        }
      } catch (err) {
        if (isCancelled) return;
        if (trackedOrderId && !liveOrder) {
          setOrderFetchError(err.message || 'Unable to load order details.');
        }
      } finally {
        if (!isCancelled && showLoader) {
          setIsLoadingOrder(false);
        }
      }
    }

    loadLiveOrder(true);
    const pollId = setInterval(function () {
      loadLiveOrder(false);
    }, 10000);

    return function () {
      isCancelled = true;
      clearInterval(pollId);
    };
  }, [targetOrderId, trackingToken, isCrossBrowserPaycheckReturn]);

  const activeOrder = liveOrder || contextOrder;

  // Purge persisted tracking token from sessionStorage, localStorage, and #t= URL hash
  // once the order reaches completed.
  useEffect(function () {
    if (!activeOrder || !activeOrder.id) {
      return;
    }
    const statusText = String(activeOrder.status || '').trim().toLowerCase();
    if (statusText === 'completed') {
      const storageKey = 'sll_track_token_' + String(activeOrder.id).trim().toUpperCase();
      try {
        window.sessionStorage.removeItem(storageKey);
      } catch (err) {
        // Ignore sessionStorage error
      }
      try {
        window.localStorage.removeItem(storageKey);
      } catch (err) {
        // Ignore localStorage error
      }
      try {
        if (window.location.hash && window.location.hash.indexOf('t=') !== -1) {
          const cleanUrl = window.location.pathname + (window.location.search || '');
          window.history.replaceState({}, document.title, cleanUrl);
        }
      } catch (err) {
        // Ignore history error
      }
    }
  }, [activeOrder && activeOrder.id, activeOrder && activeOrder.status]);

  // Render QRPH string locally to a crisp PNG data URL whenever prepaySession changes.
  useEffect(function () {
    let cancelled = false;
    if (!prepaySession) {
      setQrDataUrl('');
      return undefined;
    }

    if (prepaySession.qrCode) {
      QRCode.toDataURL(prepaySession.qrCode, { width: 260, margin: 2 })
        .then(function (dataUrl) {
          if (!cancelled) {
            setQrDataUrl(dataUrl);
          }
        })
        .catch(function () {
          if (!cancelled) {
            setQrDataUrl(prepaySession.qrCodeUrl || '');
          }
        });
    } else {
      setQrDataUrl(prepaySession.qrCodeUrl || '');
    }

    return function () {
      cancelled = true;
    };
  }, [prepaySession]);

  // Run live 1-second MM:SS expiration countdown whenever QR checkout modal is open.
  useEffect(function () {
    if (!isPrepayOpen || !prepaySession || !prepaySession.expiresAt) {
      setCountdownText('');
      return undefined;
    }

    function updateCountdown() {
      const expiryMs = new Date(prepaySession.expiresAt).getTime();
      if (isNaN(expiryMs)) {
        setCountdownText('');
        return;
      }
      const remainingSec = Math.floor((expiryMs - Date.now()) / 1000);
      if (remainingSec <= 0) {
        setCountdownText('00:00');
        setIsQrExpired(true);
      } else {
        setCountdownText(formatRemainingMMSS(remainingSec));
      }
    }

    updateCountdown();
    const timerId = setInterval(updateCountdown, 1000);

    return function () {
      clearInterval(timerId);
    };
  }, [isPrepayOpen, prepaySession]);

  // Poll V5Pay online payment status every 3s + immediately check when app/tab regains focus.
  useEffect(function () {
    const orderIdForPoll = activeOrder ? activeOrder.id : '';
    if (
      !isPrepayOpen ||
      isPaid ||
      isQrExpired ||
      !prepaySession ||
      !orderIdForPoll ||
      !trackingToken
    ) {
      return undefined;
    }

    let stopped = false;

    async function runStatusCheck() {
      if (stopped || statusPollInFlightRef.current || prepaySettledRef.current) {
        return;
      }
      statusPollInFlightRef.current = true;
      try {
        const statusData = await pollPublicOrderPaymentStatus(orderIdForPoll, trackingToken);
        if (stopped) return;

        if (statusData && statusData.isPaid) {
          prepaySettledRef.current = true;
          setIsPaid(true);
          setIsPrepayOpen(false);
          setPrepayError('');

          const refreshed = await fetchOrderById(orderIdForPoll, trackingToken);
          if (!stopped && refreshed) {
            const mapped = mapBackendOrderToCard(refreshed);
            if (statusData.claimPin && !mapped.claimPin) {
              mapped.claimPin = statusData.claimPin;
            }
            setLiveOrder(mapped);
            setCurrentStep(mapped.stepNumber);
            setIsPaid(mapped.isPaid);
          }
          return;
        }

        // Backend GET /api/orders/:id/public-payment/status returns `status`
        // ('paid', 'waiting', 'processing', 'failed', 'expired', or 'uninitialized').
        if (statusData && statusData.status === 'expired') {
          setIsQrExpired(true);
        } else if (statusData && statusData.status === 'failed') {
          // Clear stale checkout session so background polling stops and the Retry UI renders cleanly.
          setPrepaySession(null);
          setPrepayError('Payment was declined or failed. Please generate a new QR code and try again.');
        }
      } catch (err) {
        // Ignore transient network errors during background polling
      } finally {
        statusPollInFlightRef.current = false;
      }
    }

    const pollIntervalId = setInterval(runStatusCheck, 3000);

    function handleWindowFocus() {
      runStatusCheck();
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        runStatusCheck();
      }
    }

    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return function () {
      stopped = true;
      clearInterval(pollIntervalId);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isPrepayOpen, isPaid, isQrExpired, prepaySession, activeOrder ? activeOrder.id : '', trackingToken]);

  // Automatically verify GCash payment after redirect back to tracker with ?paycheck=1.
  useEffect(function () {
    const orderIdForPaycheck = activeOrder ? activeOrder.id : '';
    const hasPaycheckParam =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('paycheck') === '1';

    if (!hasPaycheckParam) {
      return undefined;
    }

    if (isPaid) {
      setIsVerifyingPaycheck(false);
      setPaycheckNotice('');
      removePaycheckQueryParam();
      return undefined;
    }

    if (!orderIdForPaycheck || !trackingToken) {
      return undefined;
    }

    let isEffectCleanedUp = false;
    let isPollingDone = false;
    let attemptCount = 0;
    let intervalId = null;
    const maxAttempts = 10;

    // Stops the 3-second polling timer immediately once payment succeeds, fails, expires, or times out.
    function stopPaycheckPolling() {
      isPollingDone = true;
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
    }

    setIsVerifyingPaycheck(true);
    setPaycheckNotice('Verifying your GCash payment...');

    async function runPaycheckVerification() {
      if (isEffectCleanedUp || isPollingDone) {
        return;
      }

      attemptCount += 1;
      try {
        const statusData = await pollPublicOrderPaymentStatus(orderIdForPaycheck, trackingToken);
        if (isEffectCleanedUp || isPollingDone) {
          return;
        }

        if (statusData && statusData.isPaid) {
          stopPaycheckPolling();
          prepaySettledRef.current = true;
          setIsPaid(true);
          setIsVerifyingPaycheck(false);
          setPaycheckNotice('');
          removePaycheckQueryParam();

          const refreshed = await fetchOrderById(orderIdForPaycheck, trackingToken);
          if (!isEffectCleanedUp && refreshed) {
            const mapped = mapBackendOrderToCard(refreshed);
            if (statusData.claimPin && !mapped.claimPin) {
              mapped.claimPin = statusData.claimPin;
            }
            setLiveOrder(mapped);
            setCurrentStep(mapped.stepNumber);
            setIsPaid(mapped.isPaid);
          }
          return;
        }

        // Backend GET /api/orders/:id/public-payment/status returns `status` (not `paymentStatus`).
        if (statusData && (statusData.status === 'failed' || statusData.status === 'expired')) {
          stopPaycheckPolling();
          setIsVerifyingPaycheck(false);
          setPaycheckNotice('GCash payment was not completed. Please try paying again.');
          removePaycheckQueryParam();
          return;
        }
      } catch (err) {
        // Continue checking within the 30-second verification window
      }

      if (!isEffectCleanedUp && !isPollingDone && attemptCount >= maxAttempts) {
        stopPaycheckPolling();
        setIsVerifyingPaycheck(false);
        setPaycheckNotice('Still awaiting GCash confirmation. Please tap Pay Now Online or refresh shortly.');
        removePaycheckQueryParam();
      }
    }

    runPaycheckVerification();
    if (!isEffectCleanedUp && !isPollingDone) {
      intervalId = setInterval(runPaycheckVerification, 3000);
    }

    return function () {
      isEffectCleanedUp = true;
      stopPaycheckPolling();
    };
  }, [activeOrder ? activeOrder.id : '', isPaid, trackingToken]);

  if (isLoadingOrder && !activeOrder) {
    return (
      <div className="empty-tracker-card">
        <div className="empty-tracker-icon">
          <Clock size={32} />
        </div>
        <div className="empty-tracker-content">
          <h3 className="empty-tracker-title">Loading Order #{targetOrderId}...</h3>
          <p className="empty-tracker-desc">
            Fetching live laundry status and customer details from the server.
          </p>
        </div>
      </div>
    );
  }

  if (isCrossBrowserPaycheckReturn && !activeOrder) {
    return (
      <div className="empty-tracker-card">
        <div className="empty-tracker-icon empty-tracker-icon-success">
          <CheckCircle2 size={32} />
        </div>
        <div className="empty-tracker-content">
          <h3 className="empty-tracker-title">Returned From GCash</h3>
          <p className="empty-tracker-desc">
            Your payment for <strong>Order #{trackedOrderId}</strong> was opened from your phone&apos;s built-in QR scanner, which uses a separate session from Safari.
          </p>
          <p className="empty-tracker-desc">
            Switch back to <strong>Code Scanner</strong> (tap top-left) to view your live paid status and Pickup PIN, or re-scan your locker receipt QR using your regular Camera app.
          </p>
        </div>
        {onSwitchToDropoff && (
          <button onClick={onSwitchToDropoff} className="empty-tracker-btn">
            Go to Nearby Locker
          </button>
        )}
      </div>
    );
  }

  if (orderFetchError && !activeOrder) {
    return (
      <div className="empty-tracker-card">
        <div className="empty-tracker-icon">
          <AlertCircle size={32} />
        </div>
        <div className="empty-tracker-content">
          <h3 className="empty-tracker-title">Order Not Found</h3>
          <p className="empty-tracker-desc">{orderFetchError}</p>
        </div>
        {onSwitchToDropoff && (
          <button onClick={onSwitchToDropoff} className="empty-tracker-btn">
            Go to Nearby Locker
          </button>
        )}
      </div>
    );
  }

  // In Vanilla JS: if (!activeOrder) { container.innerHTML = '...'; return; }
  // In React: if no active order exists, we return the Empty State view early.
  if (!activeOrder) {
    return (
      <div className="empty-tracker-card">
        <div className="empty-tracker-icon">
          <Clock size={32} />
        </div>
        <div className="empty-tracker-content">
          <h3 className="empty-tracker-title">No Active Laundry Order</h3>
          <p className="empty-tracker-desc">
            You don't have any clothes in wash right now. Head over to the Nearby Locker tab to drop off your laundry bag.
          </p>
        </div>
        <button onClick={onSwitchToDropoff} className="empty-tracker-btn">
          Go to Nearby Locker
        </button>
      </div>
    );
  }

  // Initiates or switches live V5Pay checkout (GCASH_ONLINE or QRPH_GCASH) for online pre-payment.
  async function handleInitCheckoutForMethod(method, forceRefresh) {
    if (isInitializingQr || !activeOrder || !activeOrder.id) {
      return;
    }

    let selectedMethod = 'GCASH_ONLINE';
    if (method === 'QRPH_GCASH') {
      selectedMethod = 'QRPH_GCASH';
    }

    setCheckoutMethod(selectedMethod);
    setIsPrepayOpen(true);
    setIsInitializingQr(true);
    setPrepayError('');
    setIsQrExpired(false);
    setPrepaySession(null);
    prepaySettledRef.current = false;

    let redirectUrl = '';
    if (selectedMethod === 'GCASH_ONLINE' && typeof window !== 'undefined') {
      // Do NOT include tracking token (?t=) in V5Pay redirectUrl; tracker keeps token in sessionStorage
      redirectUrl =
        window.location.origin +
        window.location.pathname +
        '?track=' +
        encodeURIComponent(activeOrder.id) +
        '&paycheck=1';
    }

    try {
      const data = await initPublicOrderPayment(activeOrder.id, trackingToken, {
        forceRefresh: Boolean(forceRefresh),
        productType: selectedMethod,
        redirectUrl,
      });

      if (data && (data.alreadyPaid || data.isPaid)) {
        prepaySettledRef.current = true;
        setIsPaid(true);
        setIsPrepayOpen(false);
        const refreshed = await fetchOrderById(activeOrder.id, trackingToken);
        if (refreshed) {
          const mapped = mapBackendOrderToCard(refreshed);
          setLiveOrder(mapped);
          setCurrentStep(mapped.stepNumber);
          setIsPaid(mapped.isPaid);
        }
        return;
      }

      if (data && data.error) {
        setPrepaySession(null);
        setPrepayError(data.error);
        return;
      }

      if (selectedMethod === 'GCASH_ONLINE') {
        if (!data || !data.paymentLink) {
          setPrepaySession(null);
          setPrepayError('GCash checkout link could not be generated. Try QRPH instead.');
          return;
        }
      } else {
        if (!data || (!data.qrCode && !data.qrCodeUrl)) {
          setPrepaySession(null);
          setPrepayError('Payment QR could not be generated. Please try again.');
          return;
        }
      }

      setPrepaySession(data);
    } catch (err) {
      setPrepaySession(null);
      setPrepayError(err.message || 'Unable to initialize online payment. Please try again.');
    } finally {
      setIsInitializingQr(false);
    }
  }

  // Switches between GCash App and QRPH inside the checkout modal.
  function handleSelectCheckoutMethodClick(nextMethod) {
    if (isInitializingQr || nextMethod === checkoutMethod) {
      return;
    }
    handleInitCheckoutForMethod(nextMethod, false);
  }

  // Manual status check button handler while customer is viewing the QRPH modal.
  async function handleManualStatusCheckClick() {
    if (isCheckingStatus || statusPollInFlightRef.current || !activeOrder || !activeOrder.id) {
      return;
    }
    setIsCheckingStatus(true);
    setPrepayError('');
    statusPollInFlightRef.current = true;

    try {
      const statusData = await pollPublicOrderPaymentStatus(activeOrder.id, trackingToken);
      if (statusData && statusData.isPaid) {
        prepaySettledRef.current = true;
        setIsPaid(true);
        setIsPrepayOpen(false);
        const refreshed = await fetchOrderById(activeOrder.id, trackingToken);
        if (refreshed) {
          const mapped = mapBackendOrderToCard(refreshed);
          if (statusData.claimPin && !mapped.claimPin) {
            mapped.claimPin = statusData.claimPin;
          }
          setLiveOrder(mapped);
          setCurrentStep(mapped.stepNumber);
          setIsPaid(mapped.isPaid);
        }
        return;
      }

      // Backend GET /api/orders/:id/public-payment/status returns `status` (not `paymentStatus`).
      if (statusData && statusData.status === 'expired') {
        setIsQrExpired(true);
      } else if (statusData && statusData.status === 'failed') {
        setPrepaySession(null);
        setPrepayError('Payment was declined or failed. Please generate a new QR code.');
      } else {
        setPrepayError('Payment not received yet. Please complete payment in GCash or Maya first.');
      }
    } catch (err) {
      setPrepayError(err.message || 'Unable to verify payment status right now.');
    } finally {
      statusPollInFlightRef.current = false;
      setIsCheckingStatus(false);
    }
  }

  function handleClosePrepayModalClick() {
    if (isInitializingQr) {
      return;
    }
    setIsPrepayOpen(false);
    setPrepayError('');
  }

  // Determine price and weight values from verified order data
  let displayPrice = 'Pending';
  if (activeOrder.priceEstimate !== null && activeOrder.priceEstimate !== undefined) {
    displayPrice = formatPrice(activeOrder.priceEstimate);
  }

  let displayWeight = '';
  if (activeOrder.weightKg) {
    displayWeight = activeOrder.weightKg + ' kg';
  } else {
    displayWeight = 'Pending Weigh-In';
  }

  // Calculate itemized bill breakdown
  const bill = getBillBreakdown(activeOrder);

  // Check if special instructions exist
  const showSpecialNotes = hasValidInstructions(activeOrder.specialInstructions);
  const isOrderCompleted = String(activeOrder.status || '').toLowerCase() === 'completed';
  const showEarlyPrepayCard = Boolean(currentStep < 5 && !isPaid && activeOrder.canPrepay && bill.hasPricing);
  const showEarlyPaidCard = Boolean(currentStep < 5 && isPaid);
  const statusBadgeText = getStatusBadgeText(currentStep, isPaid, activeOrder.status);
  const statusBadgeClass = getStatusBadgeClass(currentStep, isPaid);
  const prepayAmountDisplay =
    prepaySession && prepaySession.amount !== undefined && prepaySession.amount !== null
      ? Number(prepaySession.amount).toFixed(2)
      : bill.totalAmount || displayPrice;

  return (
    <div className="active-tracker-container">
      
      {/* ------------------------------------------------------------- */}
      {/* DEV STAGE SIMULATOR (Hidden for real QR-tracked customers)    */}
      {/* ------------------------------------------------------------- */}
      {!trackedOrderId && (
      <div className="dev-simulator-bar">
        <div className="dev-simulator-label">
          <span>Simulation Preview:</span>
        </div>
        <div className="dev-simulator-buttons">
          <button
            type="button"
            onClick={function () { setCurrentStep(1); setIsPaid(false); }}
            className={getDevStepBtnClass(1, currentStep)}
          >
            1. Dropped
          </button>
          <button
            type="button"
            onClick={function () { setCurrentStep(2); setIsPaid(false); }}
            className={getDevStepBtnClass(2, currentStep)}
          >
            2. Transit
          </button>
          <button
            type="button"
            onClick={function () { setCurrentStep(3); setIsPaid(false); }}
            className={getDevStepBtnClass(3, currentStep)}
          >
            3. In Wash
          </button>
          <button
            type="button"
            onClick={function () { setCurrentStep(4); setIsPaid(false); }}
            className={getDevStepBtnClass(4, currentStep)}
          >
            4. Delivery
          </button>
          <button
            type="button"
            onClick={function () { setCurrentStep(5); setIsPaid(false); }}
            className={getDevStepBtnClass(5, currentStep)}
          >
            5. Ready
          </button>
        </div>
      </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* BRIGHT HERO ORDER PASS (White + Safety Orange + Emerald)      */}
      {/* ------------------------------------------------------------- */}
      <div className="order-ticket-card">
        {(isVerifyingPaycheck || paycheckNotice !== '') && (
          <div className="prepay-paycheck-banner" role="status">
            {isVerifyingPaycheck ? (
              <Loader2 size={16} className="prepay-spin" />
            ) : (
              <AlertCircle size={16} />
            )}
            <span>{paycheckNotice}</span>
          </div>
        )}

        <div className="order-hero-banner">
          <div className="order-ticket-header">
            <span className="order-ticket-id">Order #{activeOrder.id}</span>
            <span className="order-ticket-time">{activeOrder.createdAt}</span>
          </div>

          <div className="hero-status-row">
            <div className="hero-box-badge">
              <span className="hero-box-lbl">BOX</span>
              <span className="hero-box-num">{activeOrder.lockerNumber || '01'}</span>
            </div>
            <div className="order-ticket-headline-block">
              <h2 className="order-ticket-title">
                {getOrderHeadline(currentStep, isPaid, activeOrder.status)}
              </h2>
            </div>
            <span className={statusBadgeClass}>{statusBadgeText}</span>
          </div>

          <div className="hero-meta-grid">
            <div className="hero-meta-cell">
              <User size={14} className="hero-meta-icon" />
              <div className="hero-meta-text">
                <span className="hero-meta-label">Customer</span>
                <span className="hero-meta-val">{activeOrder.customerName || 'Customer'}</span>
              </div>
            </div>
            <div className="hero-meta-cell">
              <MapPin size={14} className="hero-meta-icon" />
              <div className="hero-meta-text">
                <span className="hero-meta-label">Locker</span>
                <span className="hero-meta-val">{activeOrder.stationName || 'Locker Station'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* COMPACT 5-STEP HORIZONTAL PROGRESS BAR                        */}
        {/* ------------------------------------------------------------- */}
        <div className="vtimeline-card">
          <div className="vtimeline-header">
            <span className="vtimeline-heading">Order Progress</span>
            <span className="vtimeline-now-pill">Step {currentStep} of 5</span>
          </div>

          <div className="htimeline-row">
            <div className="htimeline-track">
              <div
                className="htimeline-track-fill"
                style={{ width: ((currentStep - 1) * 25) + '%' }}
              />
            </div>

            <div className="htimeline-step">
              <div className={getStepCircleClass(1, currentStep, isPaid)}>
                {currentStep > 1 && <CheckCircle2 size={13} />}
                {currentStep === 1 && <Lock size={12} />}
              </div>
              <span className={getStepLabelClass(1, currentStep, isPaid)}>Drop Off</span>
            </div>

            <div className="htimeline-step">
              <div className={getStepCircleClass(2, currentStep, isPaid)}>
                {currentStep > 2 && <CheckCircle2 size={13} />}
                {currentStep <= 2 && <Truck size={12} />}
              </div>
              <span className={getStepLabelClass(2, currentStep, isPaid)}>Transit</span>
            </div>

            <div className="htimeline-step">
              <div className={getStepCircleClass(3, currentStep, isPaid)}>
                {currentStep > 3 && <CheckCircle2 size={13} />}
                {currentStep <= 3 && (
                  <img
                    src={inwashMachineIcon}
                    alt="In Wash"
                    className="inwash-stepper-icon"
                  />
                )}
              </div>
              <span className={getStepLabelClass(3, currentStep, isPaid)}>In Wash</span>
            </div>

            <div className="htimeline-step">
              <div className={getStepCircleClass(4, currentStep, isPaid)}>
                {currentStep > 4 && <CheckCircle2 size={13} />}
                {currentStep <= 4 && <Truck size={12} />}
              </div>
              <span className={getStepLabelClass(4, currentStep, isPaid)}>Delivery</span>
            </div>

            <div className="htimeline-step">
              <div className={getStepCircleClass(5, currentStep, isPaid)}>
                {currentStep === 5 && isPaid && <CheckCircle2 size={13} />}
                {!(currentStep === 5 && isPaid) && <Key size={12} />}
              </div>
              <span className={getStepLabelClass(5, currentStep, isPaid)}>Ready</span>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* ORDER SPECIFICATIONS & PREFERENCES GRID                       */}
        {/* ------------------------------------------------------------- */}
        {currentStep < 5 && (
          <div className="order-specs-card">
            <div className="specs-card-header">
              <h4 className="specs-card-title">Order Specifications</h4>
            </div>

            <div className="specs-grid-2">
              <div className="spec-item">
                <span className="spec-label">Service</span>
                <span className="spec-value-strong">{activeOrder.serviceType}</span>
              </div>
              <div className="spec-item">
                <span className="spec-label">Locker Size</span>
                <span className="spec-value-strong">{activeOrder.loadSize}</span>
              </div>
              <div className="spec-item">
                <span className="spec-label">Water Temp</span>
                <span className="spec-value-strong">{activeOrder.temperature}</span>
              </div>
              <div className="spec-item">
                <span className="spec-label">Weight</span>
                <span className="spec-value-strong">{displayWeight}</span>
              </div>
            </div>

            {Array.isArray(activeOrder.selectedAddons) && activeOrder.selectedAddons.length > 0 && (
              <div className="specs-note-callout">
                <span className="notes-label">Add-ons:</span>
                <span className="notes-content">
                  {activeOrder.selectedAddons.map(function (a) {
                    const qty = Number(a.quantity || 1);
                    const lbl = a.addon_name || a.label || 'Add-on';
                    return qty + 'x ' + lbl;
                  }).join(', ')}
                </span>
              </div>
            )}

            {showSpecialNotes && (
              <div className="specs-note-callout">
                <span className="notes-label">Special Notes:</span>
                <span className="notes-content">"{activeOrder.specialInstructions}"</span>
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STAGE 3/4: ONLINE PRE-PAYMENT CARD (When Weighed & Billed)    */}
        {/* ------------------------------------------------------------- */}
        {showEarlyPrepayCard && (
          <div className="checkout-invoice-card prepay-early-card">
            <div className="invoice-header">
              <div className="invoice-tag">Bill Ready • Pay Online Early</div>
              <h4 className="invoice-title">Pre-Pay Before Pickup</h4>
              <p className="invoice-subtext">
                {bill.weight !== null
                  ? 'Intake weight verified at ' + bill.weight + ' kg. Pay now so your Pickup PIN unlocks immediately upon locker delivery.'
                  : 'Pay now so your Pickup PIN unlocks immediately upon locker delivery.'}
              </p>
            </div>

            <div className="invoice-breakdown-box">
              <div className="breakdown-header">
                <span className="breakdown-header-title">Amount Summary</span>
              </div>

              <div className="breakdown-rows-list">
                <div className="breakdown-row">
                  <div className="breakdown-item-info">
                    <span className="breakdown-item-name">{bill.serviceName}</span>
                    <span className="breakdown-item-sub">{bill.serviceLineSubtitle}</span>
                  </div>
                  <span className="breakdown-item-amount">₱{bill.baseServiceCost}</span>
                </div>

                {bill.addons.map(function (addon, idx) {
                  const qty = Number(addon.quantity || 1);
                  const addonName = addon.addon_name || addon.label || 'Add-on';
                  const lineVal = parseFloat(addon.line_total || (Number(addon.unit_price || 0) * qty));
                  const lineDisplay = !isNaN(lineVal) ? lineVal.toFixed(2) : '0.00';
                  return (
                    <div key={addon.id || idx} className="breakdown-row">
                      <div className="breakdown-item-info">
                        <span className="breakdown-item-name">{qty}x {addonName}</span>
                        <span className="breakdown-item-sub">Selected add-on</span>
                      </div>
                      <span className="breakdown-item-amount">₱{lineDisplay}</span>
                    </div>
                  );
                })}
              </div>

              <div className="invoice-total-row">
                <div className="invoice-total-meta">
                  <span className="invoice-total-label">Total Amount Due</span>
                </div>
                <span className="invoice-total-amount">₱{bill.totalAmount}</span>
              </div>
            </div>

            <button
              type="button"
              className="prepay-cta-btn"
              disabled={isInitializingQr}
              onClick={function () { handleInitCheckoutForMethod('GCASH_ONLINE', false); }}
            >
              <CreditCard size={16} />
              <span>
                {isInitializingQr
                  ? 'Preparing Online Checkout...'
                  : 'Pay Now Online (₱' + bill.totalAmount + ')'}
              </span>
            </button>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STAGE 3/4: PAID ONLINE CONFIRMATION CARD                      */}
        {/* ------------------------------------------------------------- */}
        {showEarlyPaidCard && (
          <div className="claim-pickup-pass">
            <div className="claim-success-icon">
              <CheckCircle2 size={28} />
            </div>

            <div className="claim-text-center">
              <h3 className="claim-pass-title">Payment Confirmed</h3>
              <p className="claim-pass-subtitle">
                Your bill is paid! Your 6-digit Pickup PIN will appear here once your clean laundry is placed in the locker.
              </p>
              {activeOrder.hasFaceScan && (
                <p className="prepay-face-note">
                  You can also unlock immediately with Face Scan when your laundry is ready.
                </p>
              )}
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STAGE 5: READY FOR PICKUP AT LOCKER (Pre-Pay OR Locker Pay)   */}
        {/* ------------------------------------------------------------- */}
        {currentStep === 5 && !isPaid && (
          <div className="checkout-invoice-card">
            <div className="invoice-header">
              <div className="invoice-tag">Ready for Pickup at Locker</div>
              <h4 className="invoice-title">
                {activeOrder.stationName || 'Locker Station'} • Box #{activeOrder.lockerNumber || '01'}
              </h4>
              <p className="invoice-subtext">
                {bill.weight !== null
                  ? 'Intake weight verified at ' + bill.weight + ' kg'
                  : 'Your clean laundry is ready for collection'}
              </p>
            </div>

            {/* How to Claim Steps */}
            <div className="specs-note-callout" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span className="notes-label">How to Claim at the Locker:</span>
              <span className="notes-content">
                1. Go to <strong>{activeOrder.stationName || 'the locker'}</strong> (Box #{activeOrder.lockerNumber || '01'}).
              </span>
              <span className="notes-content">
                2. Tap <strong>Pick Up Laundry</strong> and enter your 6-digit Pickup PIN (or scan your face).
              </span>
              {activeOrder.canPrepay && (
                <span className="notes-content">
                  3. Pay online below to reveal your Pickup PIN right now, or complete payment on the locker screen.
                </span>
              )}
              {!activeOrder.canPrepay && (
                <span className="notes-content">
                  3. Complete payment on the locker screen to unlock your compartment.
                </span>
              )}
            </div>

            {!bill.hasPricing && (
              <div className="specs-note-callout">
                <span className="notes-content">
                  Billing details are not yet available. Please check the locker screen to view your total.
                </span>
              </div>
            )}

            {bill.hasPricing && (
              <div className="invoice-breakdown-box">
                <div className="breakdown-header">
                  <span className="breakdown-header-title">
                    {activeOrder.canPrepay ? 'Amount Summary' : 'Amount Summary (Pay at the Locker)'}
                  </span>
                </div>

                <div className="breakdown-rows-list">
                  <div className="breakdown-row">
                    <div className="breakdown-item-info">
                      <span className="breakdown-item-name">{bill.serviceName}</span>
                      <span className="breakdown-item-sub">{bill.serviceLineSubtitle}</span>
                    </div>
                    <span className="breakdown-item-amount">₱{bill.baseServiceCost}</span>
                  </div>

                  {bill.addons.map(function (addon, idx) {
                    const qty = Number(addon.quantity || 1);
                    const addonName = addon.addon_name || addon.label || 'Add-on';
                    const lineVal = parseFloat(addon.line_total || (Number(addon.unit_price || 0) * qty));
                    const lineDisplay = !isNaN(lineVal) ? lineVal.toFixed(2) : '0.00';
                    return (
                      <div key={addon.id || idx} className="breakdown-row">
                        <div className="breakdown-item-info">
                          <span className="breakdown-item-name">{qty}x {addonName}</span>
                          <span className="breakdown-item-sub">Selected add-on</span>
                        </div>
                        <span className="breakdown-item-amount">₱{lineDisplay}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="invoice-total-row">
                  <div className="invoice-total-meta">
                    <span className="invoice-total-label">
                      {activeOrder.canPrepay ? 'Total Amount Due' : 'Total Due at the Locker'}
                    </span>
                  </div>
                  <span className="invoice-total-amount">₱{bill.totalAmount}</span>
                </div>
              </div>
            )}

            {bill.hasPricing && activeOrder.canPrepay && (
              <div className="prepay-stage5-actions">
                <button
                  type="button"
                  className="prepay-cta-btn"
                  disabled={isInitializingQr}
                  onClick={function () { handleInitCheckoutForMethod('GCASH_ONLINE', false); }}
                >
                  <CreditCard size={16} />
                  <span>
                    {isInitializingQr
                      ? 'Preparing Online Checkout...'
                      : 'Pay Now Online (₱' + bill.totalAmount + ')'}
                  </span>
                </button>
                <p className="prepay-helper-text">
                  You can pay now on your phone to get your Pickup PIN immediately, or pay later at the locker screen.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STAGE 5: POST-PAYMENT CLAIM PASS OR COMPLETED COLLECTION      */}
        {/* ------------------------------------------------------------- */}
        {currentStep === 5 && isPaid && isOrderCompleted && (
          <div className="claim-pickup-pass">
            <div className="claim-success-icon">
              <CheckCircle2 size={28} />
            </div>

            <div className="claim-text-center">
              <h3 className="claim-pass-title">Laundry Collected</h3>
              <p className="claim-pass-subtitle">
                Your laundry from <strong>Locker Box #{activeOrder.lockerNumber || '01'}</strong> has been collected. Thank you for using Grab &apos;n Go!
              </p>
            </div>
          </div>
        )}

        {currentStep === 5 && isPaid && !isOrderCompleted && (
          <div className="claim-pickup-pass">
            <div className="claim-success-icon">
              <PackageCheck size={28} />
            </div>

            <div className="claim-text-center">
              <h3 className="claim-pass-title">Payment Confirmed</h3>
              <p className="claim-pass-subtitle">
                Your fresh, folded laundry is waiting in <strong>Locker Box #{activeOrder.lockerNumber || '01'}</strong>
              </p>
            </div>

            {getPinDigitsList(activeOrder.claimPin) && (
              <div className="claim-pin-wrapper">
                <span className="claim-pin-label">Locker Touchscreen PIN</span>
                <div className="claim-digits-grid">
                  {getPinDigitsList(activeOrder.claimPin).map(function (digit, idx) {
                    return (
                      <div key={idx} className="digit-card">
                        {digit}
                      </div>
                    );
                  })}
                </div>
                <span className="claim-pin-help">
                  Enter PIN on the locker touchscreen to unlock your compartment
                </span>
                {activeOrder.hasFaceScan && (
                  <span className="prepay-face-note">
                    Or simply scan your face at the locker to unlock immediately — no payment needed.
                  </span>
                )}
              </div>
            )}

            {!getPinDigitsList(activeOrder.claimPin) && activeOrder.hasFaceScan && (
              <p className="prepay-face-note">
                Scan your face at the locker to unlock immediately — no payment needed.
              </p>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* ONLINE QRPH PRE-PAYMENT CHECKOUT MODAL                        */}
        {/* ------------------------------------------------------------- */}
        {isPrepayOpen && (
          <div
            className="prepay-modal-backdrop"
            role="dialog"
            aria-modal="true"
            onClick={handleClosePrepayModalClick}
          >
            <div
              className="prepay-modal-card"
              onClick={function (e) { e.stopPropagation(); }}
            >
              <div className="prepay-modal-head">
                <div>
                  <span className="prepay-modal-eyebrow">ONLINE CHECKOUT</span>
                  <h3 className="prepay-modal-title">Order #{activeOrder.id}</h3>
                </div>
                <button
                  type="button"
                  className="prepay-modal-close"
                  onClick={handleClosePrepayModalClick}
                  disabled={isInitializingQr}
                  aria-label="Close payment window"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="prepay-amount-strip">
                <div>
                  <span className="prepay-amount-lbl">Total Due</span>
                  <div className="prepay-amount-val">₱{prepayAmountDisplay}</div>
                </div>
                <div className="prepay-badges-col">
                  <span className="prepay-qrph-badge">{getCheckoutBadgeText(checkoutMethod)}</span>
                  {countdownText !== '' && !isQrExpired && (
                    <span className="prepay-timer-badge">Expires in {countdownText}</span>
                  )}
                  {isQrExpired && (
                    <span className="prepay-expired-badge">Expired</span>
                  )}
                </div>
              </div>

              <div className="prepay-method-tabs" role="tablist" aria-label="Payment method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={checkoutMethod === 'GCASH_ONLINE'}
                  disabled={isInitializingQr}
                  className={
                    checkoutMethod === 'GCASH_ONLINE'
                      ? 'prepay-method-tab active'
                      : 'prepay-method-tab'
                  }
                  onClick={function () { handleSelectCheckoutMethodClick('GCASH_ONLINE'); }}
                >
                  GCash App
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={checkoutMethod === 'QRPH_GCASH'}
                  disabled={isInitializingQr}
                  className={
                    checkoutMethod === 'QRPH_GCASH'
                      ? 'prepay-method-tab active'
                      : 'prepay-method-tab'
                  }
                  onClick={function () { handleSelectCheckoutMethodClick('QRPH_GCASH'); }}
                >
                  QRPH (Maya / Banks)
                </button>
              </div>

              {prepayError !== '' && (
                <div className="prepay-error-banner" role="alert">
                  <AlertCircle size={15} />
                  <span>{prepayError}</span>
                </div>
              )}

              {isInitializingQr && (
                <div className="prepay-loading-box">
                  <Loader2 size={28} className="prepay-spin" />
                  <p>
                    {checkoutMethod === 'GCASH_ONLINE'
                      ? 'Preparing GCash App payment...'
                      : 'Generating live QRPH payment code...'}
                  </p>
                </div>
              )}

              {!isInitializingQr && prepayError !== '' && !prepaySession && (
                <div className="prepay-action-stack">
                  {checkoutMethod === 'GCASH_ONLINE' && (
                    <button
                      type="button"
                      className="prepay-fallback-btn"
                      onClick={function () { handleInitCheckoutForMethod('QRPH_GCASH', false); }}
                    >
                      <CreditCard size={15} />
                      <span>Pay with QRPH Instead</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="prepay-cta-btn"
                    onClick={function () { handleInitCheckoutForMethod(checkoutMethod, true); }}
                  >
                    <RefreshCw size={15} />
                    <span>Try Again</span>
                  </button>
                  <button
                    type="button"
                    className="prepay-secondary-btn"
                    onClick={handleClosePrepayModalClick}
                  >
                    Close
                  </button>
                </div>
              )}

              {!isInitializingQr && isQrExpired && (
                <div className="prepay-expired-box">
                  <p className="prepay-expired-msg">
                    {checkoutMethod === 'GCASH_ONLINE'
                      ? 'This GCash checkout session has expired. Generate a fresh link to complete payment.'
                      : 'This QRPH code has expired. Generate a fresh code to complete payment.'}
                  </p>
                  <button
                    type="button"
                    className="prepay-cta-btn"
                    onClick={function () { handleInitCheckoutForMethod(checkoutMethod, true); }}
                  >
                    <RefreshCw size={15} />
                    <span>
                      {checkoutMethod === 'GCASH_ONLINE'
                        ? 'Generate New GCash Link'
                        : 'Generate New QR Code'}
                    </span>
                  </button>
                </div>
              )}

              {!isInitializingQr &&
                !isQrExpired &&
                prepaySession &&
                checkoutMethod === 'GCASH_ONLINE' &&
                isSafeHttpsUrl(prepaySession.paymentLink) && (
                  <div className="prepay-qr-body">
                    <a
                      href={prepaySession.paymentLink}
                      rel="noopener noreferrer"
                      className="prepay-deeplink-btn"
                    >
                      <ExternalLink size={16} />
                      <span>Open GCash App to Pay</span>
                    </a>

                    <p className="prepay-gcash-hint">
                      You will be redirected to GCash to authorize payment. If GCash asks for your MPIN and opens to the Home screen, return here and tap <strong>Open GCash App to Pay</strong> once more.
                    </p>

                    <button
                      type="button"
                      className="prepay-refresh-link-btn"
                      onClick={function () { handleInitCheckoutForMethod('GCASH_ONLINE', true); }}
                      disabled={isInitializingQr || isCheckingStatus}
                    >
                      <RefreshCw size={13} />
                      <span>Link not opening? Generate a fresh GCash link</span>
                    </button>

                    <div className="prepay-modal-actions">
                      <button
                        type="button"
                        className="prepay-status-btn"
                        disabled={isCheckingStatus}
                        onClick={handleManualStatusCheckClick}
                      >
                        <RefreshCw size={14} className={isCheckingStatus ? 'prepay-spin' : ''} />
                        <span>{isCheckingStatus ? 'Checking...' : 'Check Payment Status'}</span>
                      </button>
                      <button
                        type="button"
                        className="prepay-secondary-btn"
                        onClick={handleClosePrepayModalClick}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}

              {!isInitializingQr &&
                !isQrExpired &&
                prepaySession &&
                checkoutMethod === 'QRPH_GCASH' && (
                  <div className="prepay-qr-body">
                    {isSafeGcashDeepLink(prepaySession.deepLink) && (
                      <a
                        href={prepaySession.deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="prepay-deeplink-btn"
                      >
                        <ExternalLink size={16} />
                        <span>Open GCash App to Pay</span>
                      </a>
                    )}

                    {isSafeQrImageSrc(qrDataUrl) && (
                      <div className="prepay-qr-frame">
                        <img
                          src={qrDataUrl}
                          alt="QRPH Payment Code"
                          className="prepay-qr-img"
                        />
                        <a
                          href={qrDataUrl}
                          download="smart-locker-qrph.png"
                          rel="noopener noreferrer"
                          className="prepay-save-qr-link"
                        >
                          <Download size={14} />
                          <span>Save QR Image</span>
                        </a>
                      </div>
                    )}

                    <p className="prepay-qr-tip">
                      Open GCash, Maya, or your banking app → Scan QR → Upload QR from Photos.
                    </p>

                    <div className="prepay-modal-actions">
                      <button
                        type="button"
                        className="prepay-status-btn"
                        disabled={isCheckingStatus}
                        onClick={handleManualStatusCheckClick}
                      >
                        <RefreshCw size={14} className={isCheckingStatus ? 'prepay-spin' : ''} />
                        <span>{isCheckingStatus ? 'Checking...' : 'Check Payment Status'}</span>
                      </button>
                      <button
                        type="button"
                        className="prepay-secondary-btn"
                        onClick={handleClosePrepayModalClick}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
            </div>
          </div>
        )}

        <div className="tracker-qr-warning-box" role="note">
          <AlertCircle size={15} className="tracker-qr-warning-icon" />
          <span>
            This QR code may be used to claim your clothes, please do not share with unauthorized persons.
          </span>
        </div>

      </div>

      <div className="tracker-powered-footer">
        <span>Powered by <strong className="tracker-powered-brand">Grab n Go Bar</strong></span>
      </div>

    </div>
  );
}
