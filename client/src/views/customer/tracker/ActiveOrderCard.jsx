import React, { useState, useEffect } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { fetchOrderById } from '../../../services/api';
import { Clock, CheckCircle2, ShieldCheck, Truck, Lock, CreditCard, Key, PackageCheck, AlertCircle, User, MapPin } from 'lucide-react';
import inwashMachineIcon from '../../../assets/icons/inwash-machine.png';
import './ActiveOrderCard.css';

// ==============================================================================
// HELPER FUNCTIONS (Vanilla JavaScript Logic)
// In Vanilla JS, you use standard if/else statements instead of nested ternaries.
// This directly adheres to Rule 1: "A 5-line readable solution is infinitely better
// than a clever 1-line expression."
// ==============================================================================

// Determines the CSS class for each circle in the 5-step progress stepper.
function getStepCircleClass(stepNumber, activeStep, isPaid) {
  if (stepNumber === 5 && isPaid) {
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
  if (stepNumber === 5 && isPaid) {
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
function getOrderHeadline(activeStep, isPaid) {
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
function getStatusBadgeText(activeStep, isPaid) {
  if (activeStep === 5) {
    if (isPaid) {
      return 'Ready';
    }
    return 'Payment Due';
  }
  return 'In Progress';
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
  if (hasPricing) {
    baseServiceCost = Math.max(0, total - addonsTotal);
  }

  return {
    hasPricing: hasPricing,
    serviceName: serviceName,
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
    isPaid: Boolean(row.is_paid),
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
  //   let selectedPayment = 'GCash';
  //   let isPaid = false;
  // In React:
  //   Calling setCurrentStep(newStep) updates the variable AND instructs React
  //   to re-render this component automatically.
  // ============================================================================
  const [liveOrder, setLiveOrder] = useState(null);
  const [isLoadingOrder, setIsLoadingOrder] = useState(Boolean(trackedOrderId));
  const [orderFetchError, setOrderFetchError] = useState('');
  const [currentStep, setCurrentStep] = useState(1); // 1 = Dropped, 2 = Transit, 3 = Wash, 4 = Ready/Pay
  const [selectedPayment, setSelectedPayment] = useState('GCash'); // Currently selected payment method
  const [isPaid, setIsPaid] = useState(false); // Tracks if Step 4 invoice has been paid

  // Fetch live order data from backend API when tracking an order ID and poll every 10s
  useEffect(function () {
    if (!targetOrderId) {
      setLiveOrder(null);
      setIsLoadingOrder(false);
      return undefined;
    }

    let isCancelled = false;

    async function loadLiveOrder(showLoader) {
      if (showLoader) {
        setIsLoadingOrder(true);
      }
      try {
        const row = await fetchOrderById(targetOrderId);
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
  }, [targetOrderId]);

  const activeOrder = liveOrder || contextOrder;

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

  // Event handler for paying the invoice at Step 4.
  function handlePayAndUnlockClick() {
    setIsPaid(true); // Switches isPaid to true, triggering React to show the PIN claim pass.
  }

  // Event handler for simulating manual locker door opening after payment.
  function handleOpenLockerDoorClick() {
    alert("Solenoid Relay Actuated: Locker Box #{activeOrder.lockerNumber || '01'} is now UNLOCKED. Please retrieve your clean laundry.");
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

  // Calculate itemized bill breakdown for Step 4 invoice
  const bill = getBillBreakdown(activeOrder);

  // Check if special instructions exist
  const showSpecialNotes = hasValidInstructions(activeOrder.specialInstructions);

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
                {getOrderHeadline(currentStep, isPaid)}
              </h2>
            </div>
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
                {isPaid && <CheckCircle2 size={13} />}
                {!isPaid && <Key size={12} />}
              </div>
              <span className={getStepLabelClass(5, currentStep, isPaid)}>Ready</span>
            </div>
          </div>

          <p className="htimeline-active-note">
            {currentStep === 1 && 'Secured in Box #' + (activeOrder.lockerNumber || '01') + '. Waiting for rider pickup.'}
            {currentStep === 2 && 'Collected from locker and on the way to the washing facility.'}
            {currentStep === 3 && 'Your laundry is being washed, dried, and folded.'}
            {currentStep === 4 && 'Wash complete. Rider is delivering your clean laundry back to the locker.'}
            {currentStep === 5 && !isPaid && 'Delivered to Box #' + (activeOrder.lockerNumber || '01') + ' for pickup.'}
            {currentStep === 5 && isPaid && 'Payment confirmed. Ready to collect from Box #' + (activeOrder.lockerNumber || '01') + '.'}
          </p>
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
                <span className="spec-label">Load Size</span>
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
        {/* STAGE 5: READY FOR PICKUP AT LOCKER (Read-Only Summary)       */}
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
                2. Tap <strong>Pick Up Laundry</strong> and enter your 6-digit Pickup PIN.
              </span>
              <span className="notes-content">
                3. Complete payment on the locker screen to unlock your compartment.
              </span>
            </div>

            {!bill.hasPricing ? (
              <div className="specs-note-callout">
                <span className="notes-content">
                  Billing details are not yet available. Please check the locker screen to view your total.
                </span>
              </div>
            ) : (
              <div className="invoice-breakdown-box">
                <div className="breakdown-header">
                  <span className="breakdown-header-title">Amount Summary (Pay at the Locker)</span>
                </div>

                <div className="breakdown-rows-list">
                  <div className="breakdown-row">
                    <div className="breakdown-item-info">
                      <span className="breakdown-item-name">{bill.serviceName}</span>
                      <span className="breakdown-item-sub">
                        {bill.weight !== null ? bill.weight + ' kg verified' : 'Standard load'}
                      </span>
                    </div>
                    <span className="breakdown-item-amount">₱{bill.baseServiceCost}</span>
                  </div>

                  {bill.addons.map(function (addon, idx) {
                    const qty = Number(addon.quantity || 1);
                    const addonName = addon.addon_name || addon.label || 'Add-on';
                    const lineVal = parseFloat(addon.line_total || (Number(addon.unit_price || 0) * qty));
                    return (
                      <div key={addon.id || idx} className="breakdown-row">
                        <div className="breakdown-item-info">
                          <span className="breakdown-item-name">{qty}x {addonName}</span>
                          <span className="breakdown-item-sub">Selected add-on</span>
                        </div>
                        <span className="breakdown-item-amount">
                          ₱{!isNaN(lineVal) ? lineVal.toFixed(2) : '0.00'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="invoice-total-row">
                  <div className="invoice-total-meta">
                    <span className="invoice-total-label">Total Due at the Locker</span>
                  </div>
                  <span className="invoice-total-amount">₱{bill.totalAmount}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STAGE 5: POST-PAYMENT CLAIM PASS                              */}
        {/* ------------------------------------------------------------- */}
        {currentStep === 5 && isPaid && (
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
              </div>
            )}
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
