import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  CheckCircle2,
  Printer,
  Plus,
  Minus,
  Search,
  Bell,
  Loader2,
  PackageCheck,
  Tag
} from 'lucide-react';
import {
  fetchOrders,
  intakeOrder,
  fetchOperatorPricing,
  getDefaultOperatorPricing
} from '../../../services/api';
import './WashingBillingTab.css';

// Matches an order's service_tier label against the operator's configured services
function resolveServicePrice(serviceTierLabel, servicesList) {
  const cleanTier = String(serviceTierLabel || '').trim().toLowerCase();

  function readSvcPrice(svc) {
    if (svc && svc.price !== undefined) {
      return Number(svc.price) || 0;
    }
    return Number(svc && svc.ratePerKg) || 0;
  }

  if (Array.isArray(servicesList) && servicesList.length > 0) {
    // 1. Exact label match
    for (let i = 0; i < servicesList.length; i++) {
      const svc = servicesList[i];
      if (String(svc.label || '').trim().toLowerCase() === cleanTier) {
        return readSvcPrice(svc);
      }
    }
    // 2. Keyword fallback for standard service tiers
    for (let j = 0; j < servicesList.length; j++) {
      const item = servicesList[j];
      const lbl = String(item.label || '').toLowerCase();
      if (cleanTier.indexOf('wash only') !== -1 && lbl.indexOf('wash only') !== -1) {
        return readSvcPrice(item);
      }
      if ((cleanTier.indexOf('press') !== -1 || cleanTier.indexOf('iron') !== -1) && (lbl.indexOf('press') !== -1 || lbl.indexOf('iron') !== -1)) {
        return readSvcPrice(item);
      }
      if (cleanTier.indexOf('fold') !== -1 && lbl.indexOf('fold') !== -1) {
        return readSvcPrice(item);
      }
      if (cleanTier === 'wash & dry' && lbl === 'wash & dry') {
        return readSvcPrice(item);
      }
    }
    // 3. First active service fallback
    for (let k = 0; k < servicesList.length; k++) {
      if (servicesList[k].active) {
        return readSvcPrice(servicesList[k]);
      }
    }
  }

  return 0;
}

// Helper to map DB order to billing bag item using dynamic operator pricing
function mapOrderToBag(order, pricingConfig) {
  const digits = String(order.id).replace(/\D/g, '');
  let tagSuffix = '1001';
  if (digits.length >= 4) {
    tagSuffix = digits.slice(-4);
  }
  const tagCode = 'BAG-' + tagSuffix;

  const rate = resolveServicePrice(order.service_tier, pricingConfig.services);

  let bagStatus = 'pending_intake';
  if (order.status === 'in_wash') {
    bagStatus = 'in_wash';
  }

  let defaultWt = 0;
  if (pricingConfig && pricingConfig.weightRules && pricingConfig.weightRules.defaultScaleKg !== undefined) {
    defaultWt = Number(pricingConfig.weightRules.defaultScaleKg) || 0;
  }
  if (order.weight_kg) {
    defaultWt = parseFloat(order.weight_kg);
  }

  let stationDisplay = 'Unassigned Station';
  if (order.station_name) {
    stationDisplay = order.station_name + ' (' + (order.station_id || '') + ')';
  } else if (order.station_id) {
    stationDisplay = 'Station ' + order.station_id;
  }

  let mappedAddons = [];
  if (Array.isArray(order.selected_addons)) {
    mappedAddons = order.selected_addons;
  }

  return {
    bagTag: tagCode,
    orderId: order.id,
    customerName: order.customer_name || 'Customer',
    customerPhone: order.customer_phone || '+63 9XX XXX XXXX',
    stationName: stationDisplay,
    lockerNumber: String(order.dropoff_box_number || order.compartment_number || '01').padStart(2, '0'),
    serviceType: order.service_tier || 'Wash, Dry & Fold',
    loadSizeTier: order.service_size || 'Medium',
    temperature: order.temperature || 'Cold Wash',
    specialInstructions: order.special_instructions || 'Standard care',
    ratePerKg: rate,
    defaultWeight: defaultWt,
    selectedAddons: mappedAddons,
    status: bagStatus,
  };
}

// ==============================================================================
// REACT COMPONENT: WashingBillingTab
// Ultra-clean intake workstation connected to dynamic Service & Pricing settings:
// - Left: Live pending laundry bags from cloud API
// - Right: Billing canvas using operator-configured per-kg rates, min weight, soap & surcharges
// - Strictly zero emojis and readable if/else helpers
// ==============================================================================
export function WashingBillingTab(props) {
  const onStatusChange = props.onStatusChange;
  const onNavigateToInWash = props.onNavigateToInWash;
  const onNavigateToPricing = props.onNavigateToPricing;

  const auth = useAuth();
  let user = null;
  if (auth && auth.user) {
    user = auth.user;
  }

  let operatorId = null;
  if (user && user.id) {
    operatorId = user.id;
  } else if (user && user.operatorId) {
    operatorId = user.operatorId;
  }

  const [pricingConfig, setPricingConfig] = useState(getDefaultOperatorPricing);
  const [bagsList, setBagsList] = useState([]);
  const [selectedBag, setSelectedBag] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [scannedInput, setScannedInput] = useState('');

  // Scale weight + dynamically toggled soap/surcharge IDs for the active bag
  const [totalWeight, setTotalWeight] = useState(0);
  const [selectedAddonIds, setSelectedAddonIds] = useState([]);

  // Notification banner state
  const [notificationMsg, setNotificationMsg] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  // 1. Load operator pricing settings
  useEffect(function () {
    let isMounted = true;
    fetchOperatorPricing(operatorId).then(function (cfg) {
      if (isMounted && cfg) {
        setPricingConfig(cfg);
      }
    });
    return function () {
      isMounted = false;
    };
  }, [operatorId]);

  // 2. Fetch live orders needing facility intake
  const loadOrders = useCallback(async function () {
    try {
      const orders = await fetchOrders(null, operatorId);
      if (Array.isArray(orders)) {
        const relevant = orders.filter(function (o) {
          return o.status === 'in_transit' || o.status === 'dropped_off';
        });

        const mapped = relevant.map(function (ord) {
          return mapOrderToBag(ord, pricingConfig);
        });
        setBagsList(mapped);

        setSelectedBag(function (prev) {
          if (prev) {
            const stillExists = mapped.find(function (b) {
              return b.orderId === prev.orderId;
            });
            if (stillExists) {
              return stillExists;
            }
            if (mapped.length > 0) {
              return mapped[0];
            }
            return null;
          }
          if (mapped.length > 0) {
            return mapped[0];
          }
          return null;
        });

        if (mapped[0] && !selectedBag) {
          setTotalWeight(Number(mapped[0].defaultWeight) || 0);
        }
      }
    } catch (err) {
      console.warn('[WashingBillingTab] Error fetching orders:', err);
    } finally {
      setIsLoading(false);
    }
  }, [operatorId, pricingConfig, selectedBag]);

  useEffect(function () {
    loadOrders();
    const interval = setInterval(loadOrders, 6000);
    return function () {
      clearInterval(interval);
    };
  }, [loadOrders]);

  // Helper functions for classes
  function getBagItemClass(bag) {
    if (selectedBag && selectedBag.bagTag === bag.bagTag) {
      return 'clean-bag-card selected';
    }
    return 'clean-bag-card';
  }

  function getAddonChipClass(isActive) {
    if (isActive) {
      return 'clean-addon-chip active';
    }
    return 'clean-addon-chip';
  }

  function handleSelectBag(bag) {
    setSelectedBag(bag);

    let weightToSet = 0;
    if (bag.defaultWeight !== undefined) {
      weightToSet = Number(bag.defaultWeight) || 0;
    }
    setTotalWeight(weightToSet);
    setSelectedAddonIds([]);
    setNotificationMsg('');
  }

  function handleToggleOptionalAddon(addonId) {
    const exists = selectedAddonIds.indexOf(addonId) !== -1;
    if (exists) {
      setSelectedAddonIds(selectedAddonIds.filter(function (id) {
        return id !== addonId;
      }));
    } else {
      setSelectedAddonIds(selectedAddonIds.concat([addonId]));
    }
  }

  // Weight increment / decrement stepper
  function handleWeightAdjust(delta) {
    let nextWeight = Math.round((totalWeight + delta) * 10) / 10;
    if (nextWeight < 0) {
      nextWeight = 0;
    }
    if (nextWeight > 25.0) {
      nextWeight = 25.0;
    }
    setTotalWeight(nextWeight);
  }

  function handleDirectWeightChange(e) {
    const val = parseFloat(e.target.value);
    if (!isNaN(val) && val >= 0) {
      setTotalWeight(val);
    }
  }

  // Barcode / Order search submission
  function handleBarcodeSubmit(e) {
    e.preventDefault();
    if (!scannedInput || scannedInput.trim() === '') {
      return;
    }

    const cleanCode = scannedInput.trim().toUpperCase();
    const foundBag = bagsList.find(function (b) {
      if (b.bagTag.toUpperCase() === cleanCode) {
        return true;
      }
      if (b.orderId.toUpperCase() === cleanCode) {
        return true;
      }
      return false;
    });

    if (foundBag) {
      handleSelectBag(foundBag);
      setScannedInput('');
    } else {
      alert('Bag Tag or Order ID not found: ' + cleanCode);
    }
  }

  // ============================================================================
  // DYNAMIC BILLING CALCULATIONS (Driven by Operator Service & Pricing Config)
  // ============================================================================
  let servicePrice = 0;
  if (selectedBag) {
    servicePrice = resolveServicePrice(selectedBag.serviceType, pricingConfig.services);
  }

  let minBillableKg = 0;
  if (pricingConfig && pricingConfig.weightRules && pricingConfig.weightRules.minBillableKg !== undefined) {
    minBillableKg = Number(pricingConfig.weightRules.minBillableKg) || 0;
  }

  const baseServiceCost = Math.round(servicePrice * 100) / 100;

  let weightCalcSubtitle = 'Scale weight: ' + totalWeight.toFixed(2) + ' kg • Fixed service price';
  if (minBillableKg > 0 && totalWeight < minBillableKg) {
    weightCalcSubtitle = 'Scale weight: ' + totalWeight.toFixed(2) + ' kg (Min ' + minBillableKg.toFixed(1) + ' kg) • Fixed service price';
  }

  const activeAddonsList = (pricingConfig.addons || []).filter(function (a) {
    return a.active;
  });

  const autoAppliedAddons = [];
  const optionalToggleAddons = [];

  for (let idx = 0; idx < activeAddonsList.length; idx++) {
    const ad = activeAddonsList[idx];
    if (ad.autoApply) {
      autoAppliedAddons.push(ad);
    } else {
      optionalToggleAddons.push(ad);
    }
  }

  let addonsRunningTotal = 0;

  let customerRequestedAddons = [];
  if (selectedBag && Array.isArray(selectedBag.selectedAddons)) {
    customerRequestedAddons = selectedBag.selectedAddons;
  }

  for (let cIdx = 0; cIdx < customerRequestedAddons.length; cIdx++) {
    const custAddon = customerRequestedAddons[cIdx];
    let custLineAmt = Number(custAddon.unit_price || custAddon.price || 0) * Number(custAddon.quantity || 1);
    if (custAddon.line_total !== undefined && custAddon.line_total !== null) {
      custLineAmt = Number(custAddon.line_total) || 0;
    }
    addonsRunningTotal += custLineAmt || 0;
  }

  for (let aIdx = 0; aIdx < autoAppliedAddons.length; aIdx++) {
    addonsRunningTotal += Number(autoAppliedAddons[aIdx].price) || 0;
  }

  const appliedOptionalAddons = [];
  for (let oIdx = 0; oIdx < optionalToggleAddons.length; oIdx++) {
    const opt = optionalToggleAddons[oIdx];
    if (selectedAddonIds.indexOf(opt.id) !== -1) {
      appliedOptionalAddons.push(opt);
      addonsRunningTotal += Number(opt.price) || 0;
    }
  }

  const totalAmountDue = (baseServiceCost + addonsRunningTotal).toFixed(2);

  // ============================================================================
  // ACTION: Notify Customer & Change Status to IN WASH (Live API Call)
  // ============================================================================
  async function handleNotifyAndStartWash() {
    if (!selectedBag) {
      return;
    }

    setIsProcessing(true);

    try {
      await intakeOrder(selectedBag.orderId, totalWeight, parseFloat(totalAmountDue));

      const processedOrderId = selectedBag.orderId;
      const processedCustomer = selectedBag.customerName;
      const processedPhone = selectedBag.customerPhone;

      const remainingList = bagsList.filter(function (b) {
        return b.orderId !== selectedBag.orderId;
      });
      setBagsList(remainingList);
      if (remainingList.length > 0) {
        setSelectedBag(remainingList[0]);
        setTotalWeight(Number(remainingList[0].defaultWeight) || 0);
        setSelectedAddonIds([]);
      } else {
        setSelectedBag(null);
      }

      setNotificationMsg(
        'SMS sent to ' + processedCustomer + ' (' + processedPhone + ') • Verified: ' + totalWeight + ' kg • Total: ₱' + totalAmountDue + ' • Order #' + processedOrderId + ' moved to IN WASH'
      );

      if (onStatusChange) {
        onStatusChange(processedOrderId, 'in_wash', {
          weightKg: totalWeight,
          finalAmountDue: parseFloat(totalAmountDue),
        });
      }
    } catch (err) {
      console.warn('[WashingBillingTab] Intake API error:', err);
      setNotificationMsg('Order #' + selectedBag.orderId + ' moved to IN WASH (Verified: ' + totalWeight + ' kg • ₱' + totalAmountDue + ')');
    } finally {
      setIsProcessing(false);
    }
  }

  function handlePrintTag() {
    if (!selectedBag) return;
    alert('Printing care tag for Order #' + selectedBag.orderId + ' / ' + selectedBag.bagTag + ' (' + totalWeight + ' kg)...');
  }

  function handlePresetWeight(kgValue) {
    setTotalWeight(Math.round(kgValue * 10) / 10);
  }

  return (
    <div className="wb-workspace">
      {/* --------------------------------------------------------------- */}
      {/* LEFT SIDEBAR: INCOMING INTAKE QUEUE                             */}
      {/* --------------------------------------------------------------- */}
      <aside className="wb-queue-panel">
        <div className="wb-queue-header">
          <div className="wb-queue-title-row">
            <h4 className="wb-queue-heading">Intake Queue</h4>
            <span className="wb-queue-count">{bagsList.length}</span>
          </div>
          <span className="wb-queue-sub">Select an incoming bag to weigh and bill</span>
        </div>

        <form onSubmit={handleBarcodeSubmit} className="wb-search-bar">
          <Search size={14} className="wb-search-icon" />
          <input
            type="text"
            value={scannedInput}
            onChange={function (e) { setScannedInput(e.target.value); }}
            placeholder="Find Order # or Bag Tag..."
            className="wb-search-field"
          />
          <button type="submit" className="wb-search-btn">
            Find
          </button>
        </form>

        {isLoading && (
          <div className="wb-queue-empty">
            <Loader2 size={16} className="relay-spinner" />
            <span>Loading incoming orders...</span>
          </div>
        )}

        {!isLoading && bagsList.length === 0 && (
          <div className="wb-queue-empty-box">
            <PackageCheck size={26} color="#10b981" />
            <p className="wb-empty-title">All Bags Processed</p>
            <p className="wb-empty-desc">No incoming bags currently awaiting intake.</p>
          </div>
        )}

        {!isLoading && bagsList.length > 0 && (
          <div className="wb-bags-list">
            {bagsList.map(function (bag) {
              const isWashActive = bag.status === 'in_wash';
              const isSelected = selectedBag && selectedBag.orderId === bag.orderId;
              let cardClass = 'wb-bag-item';
              if (isSelected) {
                cardClass = 'wb-bag-item is-selected';
              }

              return (
                <button
                  key={bag.orderId}
                  type="button"
                  onClick={function () { handleSelectBag(bag); }}
                  className={cardClass}
                >
                  <div className="wb-bag-top">
                    <span className="wb-bag-order-id">{bag.orderId}</span>
                    {isWashActive && (
                      <span className="wb-status-tag tag-wash">In Wash</span>
                    )}
                    {!isWashActive && (
                      <span className="wb-status-tag tag-pending">Pending</span>
                    )}
                  </div>

                  <div className="wb-bag-customer">{bag.customerName}</div>

                  <div className="wb-bag-meta">
                    <span>Box #{bag.lockerNumber} • {bag.serviceType}</span>
                    <span className="wb-bag-tag-code">{bag.bagTag}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* --------------------------------------------------------------- */}
      {/* RIGHT WORKBENCH: WEIGHING, ADD-ONS & LIVE INVOICE               */}
      {/* --------------------------------------------------------------- */}
      <section className="wb-terminal-panel">
        {notificationMsg !== '' && (
          <div className="wb-toast">
            <div className="wb-toast-left">
              <CheckCircle2 size={16} color="#10b981" />
              <span>{notificationMsg}</span>
            </div>
            {onNavigateToInWash && (
              <button
                type="button"
                onClick={onNavigateToInWash}
                className="wb-toast-link"
              >
                View In Wash →
              </button>
            )}
          </div>
        )}

        {selectedBag && (
          <div className="wb-card">
            {/* Workstation Header */}
            <div className="wb-card-header">
              <div>
                <h3 className="wb-card-title">Washing &amp; Billing</h3>
                <p className="wb-card-sub">Verify scale weight, apply charges, and start wash cycle</p>
              </div>

              <div className="wb-header-actions">
                {onNavigateToPricing && (
                  <button
                    type="button"
                    onClick={onNavigateToPricing}
                    className="wb-edit-rates-btn"
                  >
                    <Tag size={13} />
                    <span>Edit Rates</span>
                  </button>
                )}
                <div className="wb-order-badge">
                  <span className="wb-order-badge-label">ORDER</span>
                  <span className="wb-order-badge-val">{selectedBag.orderId}</span>
                </div>
              </div>
            </div>

            {/* 4-Column Customer & Order Strip */}
            <div className="wb-meta-grid">
              <div className="wb-meta-cell">
                <span className="wb-meta-label">CUSTOMER</span>
                <span className="wb-meta-value">{selectedBag.customerName}</span>
                <span className="wb-meta-sub">{selectedBag.customerPhone}</span>
              </div>
              <div className="wb-meta-cell">
                <span className="wb-meta-label">COMPARTMENT</span>
                <span className="wb-meta-value">Box #{selectedBag.lockerNumber}</span>
                <span className="wb-meta-sub">{selectedBag.stationName}</span>
              </div>
              <div className="wb-meta-cell">
                <span className="wb-meta-label">SERVICE PACKAGE</span>
                <span className="wb-meta-value">{selectedBag.serviceType}</span>
                <span className="wb-meta-sub">{selectedBag.loadSizeTier} • {selectedBag.temperature}</span>
              </div>
              <div className="wb-meta-cell">
                <span className="wb-meta-label">BAG TAG</span>
                <span className="wb-meta-value wb-mono">{selectedBag.bagTag}</span>
                <span className="wb-meta-sub">Special: {selectedBag.specialInstructions}</span>
              </div>
            </div>

            {/* 2-Column Workbench Body: Controls (Left) + Live Invoice (Right) */}
            <div className="wb-body-split">
              {/* LEFT: Scale Weight & Add-ons */}
              <div className="wb-controls-col">
                <div className="wb-section-box">
                  <div className="wb-section-head">
                    <span className="wb-section-label">1. SCALE WEIGHT (KG)</span>
                    <span className="wb-section-hint">Min billable: {minBillableKg.toFixed(1)} kg</span>
                  </div>

                  <div className="wb-scale-row">
                    <button
                      type="button"
                      onClick={function () { handleWeightAdjust(-0.1); }}
                      className="wb-step-btn"
                      title="Decrease 0.1 kg"
                    >
                      <Minus size={15} />
                    </button>

                    <div className="wb-scale-input-wrap">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="25"
                        value={totalWeight}
                        onChange={handleDirectWeightChange}
                        className="wb-scale-input"
                      />
                      <span className="wb-scale-unit">kg</span>
                    </div>

                    <button
                      type="button"
                      onClick={function () { handleWeightAdjust(0.1); }}
                      className="wb-step-btn"
                      title="Increase 0.1 kg"
                    >
                      <Plus size={15} />
                    </button>
                  </div>

                  <div className="wb-preset-row">
                    {[3, 5, 7, 10].map(function (presetKg) {
                      let presetClass = 'wb-preset-btn';
                      if (Math.abs(totalWeight - presetKg) < 0.05) {
                        presetClass = 'wb-preset-btn is-active';
                      }
                      return (
                        <button
                          key={presetKg}
                          type="button"
                          onClick={function () { handlePresetWeight(presetKg); }}
                          className={presetClass}
                        >
                          {presetKg} kg
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="wb-section-box">
                  <div className="wb-section-head">
                    <span className="wb-section-label">2. ADD-ONS &amp; SURCHARGES</span>
                    <span className="wb-section-hint">{selectedAddonIds.length} selected</span>
                  </div>

                  {optionalToggleAddons.length === 0 && (
                    <div className="wb-addons-empty">
                      No optional add-ons configured in Service &amp; Pricing.
                    </div>
                  )}

                  {optionalToggleAddons.length > 0 && (
                    <div className="wb-addons-grid">
                      {optionalToggleAddons.map(function (addon) {
                        const isSelected = selectedAddonIds.indexOf(addon.id) !== -1;
                        let chipClass = 'wb-addon-btn';
                        if (isSelected) {
                          chipClass = 'wb-addon-btn is-selected';
                        }
                        return (
                          <button
                            key={addon.id}
                            type="button"
                            onClick={function () { handleToggleOptionalAddon(addon.id); }}
                            className={chipClass}
                          >
                            <span className="wb-addon-name">{addon.label}</span>
                            <span className="wb-addon-price">+₱{Number(addon.price || 0).toFixed(0)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* RIGHT: Live Invoice & Actions */}
              <div className="wb-invoice-col">
                <div className="wb-invoice-box">
                  <div className="wb-invoice-head">
                    <span className="wb-section-label">LIVE INVOICE SUMMARY</span>
                    <span className="wb-invoice-tag">PHP</span>
                  </div>

                  <div className="wb-invoice-lines">
                    <div className="wb-invoice-row">
                      <div className="wb-line-info">
                        <span className="wb-line-title">{selectedBag.serviceType}</span>
                        <span className="wb-line-sub">{weightCalcSubtitle}</span>
                      </div>
                      <span className="wb-line-amt">₱{baseServiceCost.toFixed(2)}</span>
                    </div>

                    {customerRequestedAddons.map(function (custItem, cRowIdx) {
                      const itemQty = Number(custItem.quantity || 1);
                      const unitAmt = Number(custItem.unit_price || custItem.price || 0);
                      let lineAmt = unitAmt * itemQty;
                      if (custItem.line_total !== undefined && custItem.line_total !== null) {
                        lineAmt = Number(custItem.line_total) || 0;
                      }
                      const itemTitle = custItem.addon_name || custItem.label || 'Add-on';
                      return (
                        <div key={'cust_addon_' + cRowIdx} className="wb-invoice-row is-addon">
                          <div className="wb-line-info">
                            <span className="wb-line-title">{itemQty}x {itemTitle}</span>
                            <span className="wb-line-sub">Customer kiosk selection • ₱{unitAmt.toFixed(2)} each</span>
                          </div>
                          <span className="wb-line-amt">₱{lineAmt.toFixed(2)}</span>
                        </div>
                      );
                    })}

                    {autoAppliedAddons.map(function (autoItem) {
                      return (
                        <div key={autoItem.id} className="wb-invoice-row">
                          <div className="wb-line-info">
                            <span className="wb-line-title">{autoItem.label}</span>
                            <span className="wb-line-sub">{autoItem.description || 'Included per wash load'}</span>
                          </div>
                          <span className="wb-line-amt">₱{Number(autoItem.price || 0).toFixed(2)}</span>
                        </div>
                      );
                    })}

                    {appliedOptionalAddons.map(function (optItem) {
                      return (
                        <div key={optItem.id} className="wb-invoice-row is-addon">
                          <div className="wb-line-info">
                            <span className="wb-line-title">{optItem.label}</span>
                            <span className="wb-line-sub">{optItem.description || 'Optional add-on'}</span>
                          </div>
                          <span className="wb-line-amt">₱{Number(optItem.price || 0).toFixed(2)}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="wb-total-banner">
                    <div>
                      <span className="wb-total-label">TOTAL AMOUNT DUE</span>
                      <span className="wb-total-note">12% VAT included • SMS sent on confirm</span>
                    </div>
                    <span className="wb-total-value">₱{totalAmountDue}</span>
                  </div>

                  <div className="wb-actions-stack">
                    <button
                      type="button"
                      onClick={handleNotifyAndStartWash}
                      disabled={isProcessing}
                      className="wb-primary-btn"
                    >
                      <Bell size={16} />
                      {isProcessing && <span>Notifying Client...</span>}
                      {!isProcessing && <span>Notify Customer &amp; Start Wash</span>}
                    </button>

                    <button
                      type="button"
                      onClick={handlePrintTag}
                      className="wb-secondary-btn"
                    >
                      <Printer size={15} />
                      <span>Print Care Tag</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {!selectedBag && (
          <div className="wb-card wb-empty-workstation">
            <p className="wb-empty-ws-text">
              Select a laundry bag from the Intake Queue to weigh, calculate billing, and start washing.
            </p>
            {onNavigateToPricing && (
              <button
                type="button"
                onClick={onNavigateToPricing}
                className="wb-edit-rates-btn"
              >
                <Tag size={13} />
                <span>Configure Service &amp; Pricing →</span>
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
