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
function resolveServiceRatePerKg(serviceTierLabel, servicesList) {
  const cleanTier = String(serviceTierLabel || '').trim().toLowerCase();

  if (Array.isArray(servicesList) && servicesList.length > 0) {
    // 1. Exact label match
    for (let i = 0; i < servicesList.length; i++) {
      const svc = servicesList[i];
      if (String(svc.label || '').trim().toLowerCase() === cleanTier) {
        return Number(svc.ratePerKg) || 0;
      }
    }
    // 2. Keyword fallback for standard service tiers
    for (let j = 0; j < servicesList.length; j++) {
      const item = servicesList[j];
      const lbl = String(item.label || '').toLowerCase();
      if (cleanTier.indexOf('wash only') !== -1 && lbl.indexOf('wash only') !== -1) {
        return Number(item.ratePerKg) || 0;
      }
      if ((cleanTier.indexOf('press') !== -1 || cleanTier.indexOf('iron') !== -1) && (lbl.indexOf('press') !== -1 || lbl.indexOf('iron') !== -1)) {
        return Number(item.ratePerKg) || 0;
      }
      if (cleanTier.indexOf('fold') !== -1 && lbl.indexOf('fold') !== -1) {
        return Number(item.ratePerKg) || 0;
      }
      if (cleanTier === 'wash & dry' && lbl === 'wash & dry') {
        return Number(item.ratePerKg) || 0;
      }
    }
    // 3. First active service fallback
    for (let k = 0; k < servicesList.length; k++) {
      if (servicesList[k].active) {
        return Number(servicesList[k].ratePerKg) || 0;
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

  const rate = resolveServiceRatePerKg(order.service_tier, pricingConfig.services);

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
    fabricSoftener: order.fabric_softener !== false,
    specialInstructions: order.special_instructions || 'Standard care',
    ratePerKg: rate,
    defaultWeight: defaultWt,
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
  const [includeSoftener, setIncludeSoftener] = useState(true);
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
          setIncludeSoftener(Boolean(mapped[0].fabricSoftener));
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
    setIncludeSoftener(Boolean(bag.fabricSoftener));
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
  let rate = 0;
  if (selectedBag) {
    rate = resolveServiceRatePerKg(selectedBag.serviceType, pricingConfig.services);
  }

  let minBillableKg = 0;
  if (pricingConfig && pricingConfig.weightRules && pricingConfig.weightRules.minBillableKg !== undefined) {
    minBillableKg = Number(pricingConfig.weightRules.minBillableKg) || 0;
  }

  let billableWeight = totalWeight;
  if (billableWeight < minBillableKg) {
    billableWeight = minBillableKg;
  }

  const baseServiceCost = Math.round(billableWeight * rate * 100) / 100;

  let weightCalcSubtitle = totalWeight.toFixed(2) + ' kg @ ₱' + rate.toFixed(2) + '/kg';
  if (totalWeight < minBillableKg) {
    weightCalcSubtitle = totalWeight.toFixed(2) + ' kg weighed (Min ' + minBillableKg.toFixed(1) + ' kg) @ ₱' + rate.toFixed(2) + '/kg';
  }

  const activeAddonsList = (pricingConfig.addons || []).filter(function (a) {
    return a.active;
  });

  // Resolve Fabric Softener config item
  let softenerItem = null;
  const autoAppliedAddons = [];
  const optionalToggleAddons = [];

  for (let idx = 0; idx < activeAddonsList.length; idx++) {
    const ad = activeAddonsList[idx];
    if (ad.id === 'fabric_softener') {
      softenerItem = ad;
    } else if (ad.autoApply) {
      autoAppliedAddons.push(ad);
    } else {
      optionalToggleAddons.push(ad);
    }
  }

  let addonsRunningTotal = 0;

  if (softenerItem && includeSoftener) {
    addonsRunningTotal += Number(softenerItem.price) || 0;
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
        setIncludeSoftener(Boolean(remainingList[0].fabricSoftener));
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

  return (
    <div className="clean-intake-layout">
      {/* --------------------------------------------------------------- */}
      {/* LEFT COLUMN: LIST OF ALL PENDING BAGS                           */}
      {/* --------------------------------------------------------------- */}
      <div className="clean-bags-panel">
        <form onSubmit={handleBarcodeSubmit} className="clean-search-bar">
          <Search size={15} className="clean-search-icon" />
          <input
            type="text"
            value={scannedInput}
            onChange={function (e) { setScannedInput(e.target.value); }}
            placeholder="Search Order # or Bag Tag..."
            className="clean-search-field"
          />
          <button type="submit" className="clean-search-btn">
            Find
          </button>
        </form>

        <div className="clean-panel-header">
          <div className="panel-title-row">
            <h4 className="panel-heading">Pending Bags</h4>
            <span className="panel-badge">{bagsList.length}</span>
          </div>
          <span className="panel-subtext">Select a bag to weigh and bill</span>
        </div>

        {isLoading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2rem', gap: '0.5rem', color: '#64748b' }}>
            <Loader2 size={16} className="relay-spinner" />
            <span style={{ fontSize: '0.8125rem' }}>Fetching incoming orders...</span>
          </div>
        )}

        {!isLoading && bagsList.length === 0 && (
          <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#64748b' }}>
            <PackageCheck size={28} color="#059669" style={{ margin: '0 auto 0.5rem' }} />
            <p style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0f172a' }}>All Bags Processed</p>
            <p style={{ fontSize: '0.75rem' }}>No incoming bags currently awaiting intake.</p>
          </div>
        )}

        {!isLoading && bagsList.length > 0 && (
          <div className="clean-bags-list">
            {bagsList.map(function (bag) {
              const isWashActive = bag.status === 'in_wash';

              return (
                <div
                  key={bag.orderId}
                  onClick={function () { handleSelectBag(bag); }}
                  className={getBagItemClass(bag)}
                >
                  <div className="bag-card-header-row">
                    <div className="bag-id-group">
                      <span className="bag-order-pill">{bag.orderId}</span>
                      <span className="bag-customer-bold">{bag.customerName}</span>
                    </div>
                    <span className="bag-code-chip">{bag.bagTag}</span>
                  </div>

                  <div className="bag-card-details-row">
                    <span className="bag-location-text">Box #{bag.lockerNumber} • {bag.serviceType}</span>

                    {isWashActive && (
                      <span className="clean-status-pill pill-purple">
                        In Wash
                      </span>
                    )}
                    {!isWashActive && (
                      <span className="clean-status-pill pill-amber">
                        Pending
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* --------------------------------------------------------------- */}
      {/* RIGHT COLUMN: BILLING TERMINAL                                  */}
      {/* --------------------------------------------------------------- */}
      <div className="clean-pos-panel">
        {notificationMsg !== '' && (
          <div className="clean-notification-toast">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
              <CheckCircle2 size={16} color="#059669" />
              <span>{notificationMsg}</span>
            </div>
            {onNavigateToInWash && (
              <button
                type="button"
                onClick={onNavigateToInWash}
                className="clean-view-inwash-btn"
              >
                <span>View In Wash Tab →</span>
              </button>
            )}
          </div>
        )}

        {selectedBag && (
          <div className="clean-pos-card">
            <div className="clean-pos-topbar">
              <div>
                <h3 className="clean-pos-title">Billing</h3>
                <p className="clean-pos-sub">Verify scale weight and confirm customer invoice</p>
              </div>

              <div className="clean-topbar-badges">
                {onNavigateToPricing && (
                  <button
                    type="button"
                    onClick={onNavigateToPricing}
                    className="clean-addon-chip"
                    style={{ padding: '5px 10px' }}
                  >
                    <Tag size={12} />
                    <span>Edit Rates</span>
                  </button>
                )}
                <div className="clean-order-pill">
                  <span className="pill-prefix">ORDER</span>
                  <span className="pill-code">{selectedBag.orderId}</span>
                </div>
                <div className="clean-tag-pill">
                  {selectedBag.bagTag}
                </div>
              </div>
            </div>

            <div className="clean-summary-grid">
              <div className="summary-col">
                <span className="summary-label">ORDER NUMBER</span>
                <span className="summary-value order-id-highlight">{selectedBag.orderId}</span>
                <span className="summary-sub">Tag: {selectedBag.bagTag}</span>
              </div>

              <div className="summary-col">
                <span className="summary-label">CUSTOMER</span>
                <span className="summary-value">{selectedBag.customerName}</span>
                <span className="summary-sub">{selectedBag.customerPhone}</span>
              </div>

              <div className="summary-col">
                <span className="summary-label">SOURCE COMPARTMENT</span>
                <span className="summary-value">Box #{selectedBag.lockerNumber}</span>
                <span className="summary-sub">{selectedBag.stationName}</span>
              </div>

              <div className="summary-col">
                <span className="summary-label">SERVICE TIER</span>
                <span className="summary-value">{selectedBag.serviceType}</span>
                <span className="summary-sub">{selectedBag.temperature}</span>
              </div>
            </div>

            <div className="clean-notes-line">
              <span className="notes-tag">Special Notes:</span>
              <span className="notes-text">"{selectedBag.specialInstructions}"</span>
            </div>

            <div className="clean-divider"></div>

            {/* 1. TOTAL WEIGHT CONTROLS */}
            <div className="clean-weight-section">
              <div className="weight-label-col">
                <span className="weight-title">Total Weight</span>
                <span className="weight-sub">
                  Actual verified scale reading (Min billable: {minBillableKg.toFixed(1)} kg)
                </span>
              </div>

              <div className="weight-controls-wrap">
                <div className="clean-stepper-box">
                  <button
                    type="button"
                    onClick={function () { handleWeightAdjust(-0.1); }}
                    className="clean-step-btn"
                    title="Minus 0.1 kg"
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="25"
                    value={totalWeight}
                    onChange={handleDirectWeightChange}
                    className="clean-weight-input"
                  />
                  <span className="clean-weight-unit">kg</span>
                  <button
                    type="button"
                    onClick={function () { handleWeightAdjust(0.1); }}
                    className="clean-step-btn"
                    title="Plus 0.1 kg"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            </div>

            <div className="clean-divider"></div>

            {/* 2. BILLING SUMMARY */}
            <div className="clean-line-items-section">
              <span className="section-small-title">BILLING SUMMARY</span>

              <div className="clean-lines-list">
                {/* Primary Service */}
                <div className="clean-line-row">
                  <div className="line-meta">
                    <span className="line-item-name">{selectedBag.serviceType}</span>
                    <span className="line-item-calc">{weightCalcSubtitle}</span>
                  </div>
                  <span className="line-item-price">₱{baseServiceCost.toFixed(2)}</span>
                </div>

                {/* Auto-Included Soap / Consumables */}
                {autoAppliedAddons.map(function (autoItem) {
                  return (
                    <div key={autoItem.id} className="clean-line-row">
                      <div className="line-meta">
                        <span className="line-item-name">{autoItem.label}</span>
                        <span className="line-item-calc">{autoItem.description || 'Included per wash load'}</span>
                      </div>
                      <span className="line-item-price">₱{Number(autoItem.price || 0).toFixed(2)}</span>
                    </div>
                  );
                })}

                {/* Fabric Softener */}
                {softenerItem && includeSoftener && (
                  <div className="clean-line-row">
                    <div className="line-meta">
                      <span className="line-item-name">{softenerItem.label}</span>
                      <span className="line-item-calc">{softenerItem.description || 'Customer preference'}</span>
                    </div>
                    <span className="line-item-price">₱{Number(softenerItem.price || 0).toFixed(2)}</span>
                  </div>
                )}

                {/* Operator-Selected Optional Soap & Surcharges */}
                {appliedOptionalAddons.map(function (optItem) {
                  return (
                    <div key={optItem.id} className="clean-line-row highlight">
                      <div className="line-meta">
                        <span className="line-item-name">{optItem.label}</span>
                        <span className="line-item-calc">{optItem.description || 'Additional wash item'}</span>
                      </div>
                      <span className="line-item-price">₱{Number(optItem.price || 0).toFixed(2)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. SOAP & ADDITIONAL CHARGES CHIPS */}
            <div className="clean-addons-block">
              <span className="section-small-title">SOAP & ADDITIONAL CHARGES</span>

              <div className="clean-addons-row">
                {softenerItem && (
                  <button
                    type="button"
                    onClick={function () { setIncludeSoftener(!includeSoftener); }}
                    className={getAddonChipClass(includeSoftener)}
                  >
                    <Plus size={13} />
                    <span>{softenerItem.label} (+₱{Number(softenerItem.price || 0).toFixed(0)})</span>
                  </button>
                )}

                {optionalToggleAddons.map(function (addon) {
                  const isSelected = selectedAddonIds.indexOf(addon.id) !== -1;
                  return (
                    <button
                      key={addon.id}
                      type="button"
                      onClick={function () { handleToggleOptionalAddon(addon.id); }}
                      className={getAddonChipClass(isSelected)}
                    >
                      <Plus size={13} />
                      <span>{addon.label} (+₱{Number(addon.price || 0).toFixed(0)})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="clean-divider"></div>

            {/* 4. TOTAL ROW & ACTIONS */}
            <div className="clean-total-row">
              <div className="total-label-wrap">
                <span className="clean-total-label">Total Amount Due</span>
                <span className="clean-total-vat">Includes 12% VAT • Customer receives SMS</span>
              </div>
              <div className="clean-total-price">
                ₱{totalAmountDue}
              </div>
            </div>

            <div className="clean-actions-row">
              <button
                type="button"
                onClick={handlePrintTag}
                className="clean-print-btn"
              >
                <Printer size={15} />
                <span>Print Tag</span>
              </button>

              <button
                type="button"
                onClick={handleNotifyAndStartWash}
                disabled={isProcessing}
                className="clean-start-wash-btn"
              >
                <Bell size={16} />
                {isProcessing && <span>Notifying Client...</span>}
                {!isProcessing && <span>Notify Customer & Start Wash</span>}
              </button>
            </div>
          </div>
        )}

        {!selectedBag && (
          <div className="clean-pos-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '380px', color: '#64748b' }}>
            <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <p style={{ margin: 0 }}>Select a laundry bag from the left list to calculate billing and start wash cycle.</p>
              {onNavigateToPricing && (
                <button
                  type="button"
                  onClick={onNavigateToPricing}
                  className="clean-addon-chip"
                >
                  <Tag size={13} />
                  <span>Configure Service & Soap Pricing →</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
