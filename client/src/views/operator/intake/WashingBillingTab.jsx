import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  CheckCircle2,
  AlertCircle,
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

// Calculates the service charge using per-load rounding UP.
// Example: price = 195, maxKg = 8 -> 1..8 kg = 1 load (₱195), 8.1..16 kg = 2 loads (₱390).
// If maxKg <= 0 (flat per-item service), autoLoads stays 1.
function calculateServiceLoadCharge(weightKg, unitPrice, maxKg, manualLoads) {
  const wt = Number(weightKg) || 0;
  const price = Math.round(Math.max(0, Number(unitPrice) || 0) * 100) / 100;
  const limitKg = Math.round(Math.max(0, Number(maxKg) || 0) * 100) / 100;

  let autoLoads = 1;
  if (limitKg > 0 && wt > 0) {
    const ratio = Math.round((wt / limitKg) * 1e9) / 1e9;
    autoLoads = Math.max(1, Math.ceil(ratio));
  }

  let billableLoads = autoLoads;
  if (manualLoads !== null && manualLoads !== undefined) {
    const parsedManual = Number(manualLoads);
    if (Number.isInteger(parsedManual) && parsedManual >= 1) {
      billableLoads = Math.min(50, parsedManual);
    }
  }

  return {
    unitPrice: price,
    maxKg: limitKg,
    autoLoads: autoLoads,
    billableLoads: billableLoads,
    serviceCharge: Math.round(billableLoads * price * 100) / 100,
  };
}

// Matches an order's service_tier label against the operator's configured services
function resolveServiceConfig(serviceTierLabel, servicesList) {
  const cleanTier = String(serviceTierLabel || '').trim().toLowerCase();

  function readSvc(svc) {
    let price = 0;
    if (svc && svc.price !== undefined) {
      price = Number(svc.price) || 0;
    } else if (svc) {
      price = Number(svc.ratePerKg) || 0;
    }
    let maxKg = 0;
    if (svc && svc.maxKg !== undefined) {
      maxKg = Number(svc.maxKg) || 0;
    } else if (svc) {
      maxKg = Number(svc.max_kg) || 0;
    }
    if (maxKg < 0) {
      maxKg = 0;
    }
    return { price: price, maxKg: maxKg };
  }

  if (Array.isArray(servicesList) && servicesList.length > 0) {
    // 1. Exact label match
    for (let i = 0; i < servicesList.length; i++) {
      const svc = servicesList[i];
      if (String(svc.label || '').trim().toLowerCase() === cleanTier) {
        return readSvc(svc);
      }
    }
    // 2. Keyword fallback for standard service tiers
    for (let j = 0; j < servicesList.length; j++) {
      const item = servicesList[j];
      const lbl = String(item.label || '').toLowerCase();
      if (cleanTier.indexOf('wash only') !== -1 && lbl.indexOf('wash only') !== -1) {
        return readSvc(item);
      }
      if ((cleanTier.indexOf('press') !== -1 || cleanTier.indexOf('iron') !== -1) && (lbl.indexOf('press') !== -1 || lbl.indexOf('iron') !== -1)) {
        return readSvc(item);
      }
      if (cleanTier.indexOf('fold') !== -1 && lbl.indexOf('fold') !== -1) {
        return readSvc(item);
      }
      if (cleanTier === 'wash & dry' && lbl === 'wash & dry') {
        return readSvc(item);
      }
    }
    // 3. First active service fallback
    for (let k = 0; k < servicesList.length; k++) {
      if (servicesList[k].active) {
        return readSvc(servicesList[k]);
      }
    }
  }

  return { price: 0, maxKg: 0 };
}

// Helper to map DB order to billing bag item using dynamic operator pricing
function mapOrderToBag(order, pricingConfig) {
  const digits = String(order.id).replace(/\D/g, '');
  let tagSuffix = '1001';
  if (digits.length >= 4) {
    tagSuffix = digits.slice(-4);
  }
  const tagCode = 'BAG-' + tagSuffix;

  const rate = resolveServiceConfig(order.service_tier, pricingConfig.services).price;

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

  // Scale weight + optional manual load override (null = auto from weight) + add-on counts
  const [weightInput, setWeightInput] = useState('');
  const [manualLoads, setManualLoads] = useState(null);
  const [operatorAddonCounts, setOperatorAddonCounts] = useState({});

  // Notification & Error banner state
  const [notificationMsg, setNotificationMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  // Track the active selected order ID in a ref (like a plain mutable JS variable)
  // so loadOrders does not need selectedBag in its dependency array, preventing infinite polling loops.
  const selectedOrderIdRef = useRef(null);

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
          return o.status === 'in_transit';
        });

        const mapped = relevant.map(function (ord) {
          return mapOrderToBag(ord, pricingConfig);
        });
        setBagsList(mapped);

        const prevSelectedId = selectedOrderIdRef.current;
        let nextSelected = null;
        if (prevSelectedId) {
          nextSelected = mapped.find(function (b) {
            return b.orderId === prevSelectedId;
          }) || null;
        }
        if (!nextSelected && mapped.length > 0) {
          nextSelected = mapped[0];
        }

        selectedOrderIdRef.current = nextSelected ? nextSelected.orderId : null;
        setSelectedBag(nextSelected);

        if (!prevSelectedId && nextSelected) {
          const initialWt = Number(nextSelected.defaultWeight) || 0;
          if (initialWt > 0) {
            setWeightInput(String(initialWt));
          } else {
            setWeightInput('');
          }
        }
      }
    } catch (err) {
      console.warn('[WashingBillingTab] Error fetching orders:', err);
    } finally {
      setIsLoading(false);
    }
  }, [operatorId, pricingConfig]);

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
    selectedOrderIdRef.current = bag ? bag.orderId : null;
    setSelectedBag(bag);

    let weightToSet = 0;
    if (bag.defaultWeight !== undefined) {
      weightToSet = Number(bag.defaultWeight) || 0;
    }
    if (weightToSet > 0) {
      setWeightInput(String(weightToSet));
    } else {
      setWeightInput('');
    }
    setManualLoads(null);
    setOperatorAddonCounts({});
    setNotificationMsg('');
    setErrorMsg('');
  }

  // Matches the backend resolveServerSideAddons maximum quantity cap (50 per add-on line).
  const MAX_ADDON_QTY = 50;

  function handleAdjustOperatorAddon(addonId, delta) {
    setOperatorAddonCounts(function (prev) {
      const current = Number(prev[addonId] || 0);
      let nextQty = current + delta;
      if (nextQty < 0) {
        nextQty = 0;
      }
      if (nextQty > MAX_ADDON_QTY) {
        nextQty = MAX_ADDON_QTY;
      }
      const updated = Object.assign({}, prev);
      if (nextQty === 0) {
        delete updated[addonId];
      } else {
        updated[addonId] = nextQty;
      }
      return updated;
    });
  }

  function handleChipClickAddon(addonId) {
    const current = Number(operatorAddonCounts[addonId] || 0);
    if (current === 0) {
      handleAdjustOperatorAddon(addonId, 1);
    } else {
      handleAdjustOperatorAddon(addonId, 1);
    }
  }

  // Weight increment / decrement stepper
  function handleWeightAdjust(delta) {
    let currentWeight = parseFloat(weightInput);
    if (isNaN(currentWeight) || currentWeight < 0) {
      currentWeight = 0;
    }
    let nextWeight = Math.round((currentWeight + delta) * 10) / 10;
    if (nextWeight < 0) {
      nextWeight = 0;
    }
    if (nextWeight > 25.0) {
      nextWeight = 25.0;
    }
    if (nextWeight === 0) {
      setWeightInput('');
    } else {
      setWeightInput(nextWeight.toFixed(1));
    }
    setManualLoads(null);
  }

  function handleDirectWeightChange(e) {
    const rawVal = e.target.value;
    if (rawVal === '') {
      setWeightInput('');
      setManualLoads(null);
      return;
    }
    const val = parseFloat(rawVal);
    if (!isNaN(val) && val >= 0) {
      if (val > 25.0) {
        setWeightInput('25');
      } else {
        setWeightInput(rawVal);
      }
      setManualLoads(null);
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
  let parsedWeight = parseFloat(weightInput);
  if (isNaN(parsedWeight) || parsedWeight < 0) {
    parsedWeight = 0;
  }
  const verifiedWeight = Math.round(parsedWeight * 10) / 10;

  let serviceConfig = { price: 0, maxKg: 0 };
  if (selectedBag) {
    serviceConfig = resolveServiceConfig(selectedBag.serviceType, pricingConfig.services);
  }

  const loadCalc = calculateServiceLoadCharge(verifiedWeight, serviceConfig.price, serviceConfig.maxKg, manualLoads);
  const baseServiceCost = loadCalc.serviceCharge;
  const hasMaxKgRule = loadCalc.maxKg > 0;
  const loadWord = loadCalc.billableLoads === 1 ? 'load' : 'loads';

  let pkgPriceDisplay = '₱' + loadCalc.unitPrice.toFixed(2);
  let weightRuleHint = 'Flat rate (no max kg limit)';
  let pkgLimitLabel = 'Flat rate';
  if (hasMaxKgRule) {
    pkgPriceDisplay = '₱' + loadCalc.unitPrice.toFixed(2) + ' / load';
    weightRuleHint = 'Max ' + loadCalc.maxKg + ' kg per load (rounded up)';
    pkgLimitLabel = 'Max ' + loadCalc.maxKg + ' kg/load';
  }

  let serviceLineSubtitle = 'Enter weight at shop scale';
  if (verifiedWeight > 0 && hasMaxKgRule) {
    serviceLineSubtitle =
      loadCalc.billableLoads + ' ' + loadWord + ' (' + verifiedWeight.toFixed(1) + ' kg, max ' + loadCalc.maxKg + ' kg/load)';
  } else if (verifiedWeight > 0) {
    serviceLineSubtitle =
      loadCalc.billableLoads + ' ' + loadWord + ' (' + verifiedWeight.toFixed(1) + ' kg, flat rate)';
  } else if (hasMaxKgRule) {
    serviceLineSubtitle = 'Enter weight at shop scale (max ' + loadCalc.maxKg + ' kg/load)';
  } else {
    serviceLineSubtitle = 'Flat rate • ₱' + loadCalc.unitPrice.toFixed(2);
  }
  if (manualLoads !== null) {
    serviceLineSubtitle = serviceLineSubtitle + ' • adjusted';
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

  let customerRequestedAddons = [];
  if (selectedBag && Array.isArray(selectedBag.selectedAddons)) {
    customerRequestedAddons = selectedBag.selectedAddons;
  }

  // Merge customer add-ons + auto-applied + operator extra quantities into unified invoice rows
  const invoiceAddonRows = [];

  function findMatchingAddonRowIndex(addonId, label) {
    const normLabel = String(label || '').trim().toLowerCase();
    for (let idx = 0; idx < invoiceAddonRows.length; idx++) {
      const row = invoiceAddonRows[idx];
      if (addonId && row.id && String(row.id) === String(addonId)) {
        return idx;
      }
      if (normLabel && String(row.title || '').trim().toLowerCase() === normLabel) {
        return idx;
      }
    }
    return -1;
  }

  for (let cIdx = 0; cIdx < customerRequestedAddons.length; cIdx++) {
    const custAddon = customerRequestedAddons[cIdx];
    let baseQty = Number(custAddon.quantity || 1);
    if (baseQty > MAX_ADDON_QTY) {
      baseQty = MAX_ADDON_QTY;
    }
    let unitAmt = Number(custAddon.unit_price || custAddon.price || 0);
    let baseLineAmt = unitAmt * baseQty;
    if (custAddon.line_total !== undefined && custAddon.line_total !== null) {
      baseLineAmt = Number(custAddon.line_total) || 0;
      if (unitAmt === 0 && baseQty > 0) {
        unitAmt = baseLineAmt / baseQty;
      }
      if (Number(custAddon.quantity || 1) > MAX_ADDON_QTY) {
        baseLineAmt = unitAmt * baseQty;
      }
    }
    const itemTitle = custAddon.addon_name || custAddon.label || 'Add-on';

    invoiceAddonRows.push({
      key: 'addon_' + (custAddon.addon_id || cIdx),
      id: custAddon.addon_id || null,
      title: itemTitle,
      category: custAddon.category || '',
      unitPrice: unitAmt,
      customerQty: baseQty,
      operatorQty: 0,
      autoQty: 0,
      totalQty: baseQty,
      lineTotal: baseLineAmt,
    });
  }

  // Loop through add-ons configured with autoApply: true in Service & Pricing.
  // Kiosk drop-off (ServicePreferenceModal) already saves every auto-applied add-on into
  // `order_addons` with quantity: 1, so those rows are usually already loaded above.
  for (let aIdx = 0; aIdx < autoAppliedAddons.length; aIdx++) {
    const autoItem = autoAppliedAddons[aIdx];
    const unitAmt = Number(autoItem.price || 0);
    const matchIdx = findMatchingAddonRowIndex(autoItem.id, autoItem.label);
    if (matchIdx !== -1) {
      // Order already includes this auto-applied add-on from drop-off (customerQty >= 1):
      // mark it as auto-included WITHOUT adding another +1 to totalQty or lineTotal (prevents 2x billing).
      const existingRow = invoiceAddonRows[matchIdx];
      if (!existingRow.id && autoItem.id) {
        existingRow.id = autoItem.id;
      }
      existingRow.autoQty = 1;
      existingRow.description = autoItem.description || 'Included per wash load';
      if (existingRow.totalQty < 1) {
        existingRow.totalQty = 1;
        existingRow.lineTotal = unitAmt;
      }
    } else {
      // Only insert a new quantity: 1 row when the order did not already include this add-on
      // (for example, if the operator enabled an autoApply add-on after the customer dropped off).
      invoiceAddonRows.push({
        key: 'auto_' + autoItem.id,
        id: autoItem.id,
        title: autoItem.label,
        category: autoItem.category || '',
        unitPrice: unitAmt,
        customerQty: 0,
        operatorQty: 0,
        autoQty: 1,
        totalQty: 1,
        lineTotal: unitAmt,
        description: autoItem.description || 'Included per wash load',
      });
    }
  }

  let totalOperatorExtraCount = 0;
  for (let oIdx = 0; oIdx < optionalToggleAddons.length; oIdx++) {
    const opt = optionalToggleAddons[oIdx];
    const extraQty = Number(operatorAddonCounts[opt.id] || 0);
    if (extraQty > 0) {
      const unitAmt = Number(opt.price || 0);
      const matchIdx = findMatchingAddonRowIndex(opt.id, opt.label);
      if (matchIdx !== -1) {
        // Keep combined customer + auto + operator quantity capped cleanly at MAX_ADDON_QTY (50)
        const remainingRoom = Math.max(0, MAX_ADDON_QTY - invoiceAddonRows[matchIdx].totalQty);
        const appliedExtra = Math.min(extraQty, remainingRoom);
        if (appliedExtra > 0) {
          totalOperatorExtraCount += appliedExtra;
          invoiceAddonRows[matchIdx].operatorQty += appliedExtra;
          invoiceAddonRows[matchIdx].totalQty += appliedExtra;
          invoiceAddonRows[matchIdx].lineTotal += unitAmt * appliedExtra;
        }
      } else {
        const cappedExtra = Math.min(extraQty, MAX_ADDON_QTY);
        totalOperatorExtraCount += cappedExtra;
        invoiceAddonRows.push({
          key: 'op_' + opt.id,
          id: opt.id,
          title: opt.label,
          category: opt.category || '',
          unitPrice: unitAmt,
          customerQty: 0,
          operatorQty: cappedExtra,
          autoQty: 0,
          totalQty: cappedExtra,
          lineTotal: unitAmt * cappedExtra,
          description: opt.description || 'Operator add-on',
        });
      }
    }
  }

  let addonsRunningTotal = 0;
  for (let rIdx = 0; rIdx < invoiceAddonRows.length; rIdx++) {
    addonsRunningTotal += Number(invoiceAddonRows[rIdx].lineTotal || 0);
  }

  const totalAmountDueNum = Math.round((baseServiceCost + addonsRunningTotal) * 100) / 100;
  const totalAmountDue = totalAmountDueNum.toFixed(2);

  function handleLoadsAdjust(delta) {
    let nextLoads = loadCalc.billableLoads + delta;
    if (nextLoads < 1) {
      nextLoads = 1;
    }
    if (nextLoads > 50) {
      nextLoads = 50;
    }
    if (nextLoads === loadCalc.autoLoads) {
      setManualLoads(null);
    } else {
      setManualLoads(nextLoads);
    }
  }

  // ============================================================================
  // ACTION: Notify Customer & Change Status to IN WASH (Live API Call)
  // ============================================================================
  async function handleNotifyAndStartWash() {
    if (!selectedBag || verifiedWeight <= 0 || totalAmountDueNum <= 0) {
      return;
    }

    setErrorMsg('');
    setNotificationMsg('');
    setIsProcessing(true);

    try {
      const persistedAddons = invoiceAddonRows.map(function (row) {
        return {
          id: row.id,
          label: row.title,
          category: row.category,
          unitPrice: row.unitPrice,
          quantity: row.totalQty,
          lineTotal: Math.round(row.lineTotal * 100) / 100,
        };
      });

      await intakeOrder(selectedBag.orderId, verifiedWeight, totalAmountDueNum, persistedAddons, loadCalc.billableLoads);

      const processedOrderId = selectedBag.orderId;
      const processedCustomer = selectedBag.customerName;
      const processedLoadsText = loadCalc.billableLoads + ' ' + loadWord;

      const remainingList = bagsList.filter(function (b) {
        return b.orderId !== selectedBag.orderId;
      });
      setBagsList(remainingList);
      if (remainingList.length > 0) {
        selectedOrderIdRef.current = remainingList[0].orderId;
        setSelectedBag(remainingList[0]);
        const nextWt = Number(remainingList[0].defaultWeight) || 0;
        if (nextWt > 0) {
          setWeightInput(String(nextWt));
        } else {
          setWeightInput('');
        }
        setManualLoads(null);
        setOperatorAddonCounts({});
      } else {
        selectedOrderIdRef.current = null;
        setSelectedBag(null);
        setWeightInput('');
        setManualLoads(null);
        setOperatorAddonCounts({});
      }

      setNotificationMsg(
        processedCustomer + ' • ' + verifiedWeight.toFixed(1) + ' kg • ' + processedLoadsText + ' • Total: ₱' + totalAmountDue + ' • Order #' + processedOrderId + ' moved to IN WASH'
      );

      if (onStatusChange) {
        onStatusChange(processedOrderId, 'in_wash', {
          weightKg: verifiedWeight,
          finalAmountDue: totalAmountDueNum,
        });
      }
    } catch (err) {
      console.warn('[WashingBillingTab] Intake API error:', err);
      const realError = (err && err.message) ? err.message : 'Unable to start wash cycle on server.';
      setErrorMsg('Failed to start wash for Order #' + selectedBag.orderId + ': ' + realError);
    } finally {
      setIsProcessing(false);
    }
  }

  function handlePrintTag() {
    if (!selectedBag) return;
    alert('Printing care tag for Order #' + selectedBag.orderId + ' / ' + selectedBag.bagTag + ' (' + verifiedWeight.toFixed(1) + ' kg)...');
  }

  function handlePresetWeight(kgValue) {
    const rounded = Math.round(kgValue * 10) / 10;
    setWeightInput(String(rounded));
    setManualLoads(null);
  }

  const canConfirmWash = !isProcessing && verifiedWeight > 0 && totalAmountDueNum > 0;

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
        {errorMsg !== '' && (
          <div className="wb-error-banner" role="alert">
            <AlertCircle size={16} color="#dc2626" />
            <span>{errorMsg}</span>
          </div>
        )}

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
                <p className="wb-card-sub">Apply charges and start wash cycle</p>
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

            {/* 3-Column Customer & Order Strip */}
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
                <span className="wb-meta-label">BAG TAG</span>
                <span className="wb-meta-value wb-mono">{selectedBag.bagTag}</span>
                <span className="wb-meta-sub">Special: {selectedBag.specialInstructions}</span>
              </div>
            </div>

            {/* 2-Column Workbench Body: Service Package + Add-ons (Left) + Live Invoice (Right) */}
            <div className="wb-body-split">
              {/* LEFT: Service Package (Display Only) & Add-ons */}
              <div className="wb-controls-col">
                <div className="wb-section-box wb-pkg-display-box">
                  <div className="wb-section-head">
                    <span className="wb-section-label">SERVICE PACKAGE</span>
                    <span className="wb-section-hint">Customer Selection</span>
                  </div>
                  <div className="wb-pkg-display-row">
                    <div className="wb-pkg-display-info">
                      <span className="wb-pkg-display-name">{selectedBag.serviceType}</span>
                      <span className="wb-pkg-display-meta">
                        {pkgLimitLabel} • Locker: {selectedBag.loadSizeTier} • {selectedBag.temperature}
                      </span>
                    </div>
                    <span className="wb-pkg-display-price">{pkgPriceDisplay}</span>
                  </div>
                </div>

                <div className="wb-section-box">
                  <div className="wb-section-head">
                    <span className="wb-section-label">WEIGH-IN SCALE</span>
                    <span className="wb-section-hint">{weightRuleHint}</span>
                  </div>

                  <div className="wb-scale-row">
                    <button
                      type="button"
                      onClick={function () { handleWeightAdjust(-0.5); }}
                      className="wb-step-btn"
                      aria-label="Decrease weight by 0.5 kg"
                    >
                      <Minus size={16} />
                    </button>

                    <div className="wb-scale-input-wrap">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="25"
                        value={weightInput}
                        onChange={handleDirectWeightChange}
                        placeholder="0.0"
                        className="wb-scale-input"
                      />
                      <span className="wb-scale-unit">kg</span>
                    </div>

                    <button
                      type="button"
                      onClick={function () { handleWeightAdjust(0.5); }}
                      className="wb-step-btn"
                      aria-label="Increase weight by 0.5 kg"
                    >
                      <Plus size={16} />
                    </button>
                  </div>

                  <div className="wb-preset-row">
                    {[3, 5, 7, 10].map(function (presetKg) {
                      let presetClass = 'wb-preset-btn';
                      if (verifiedWeight === presetKg) {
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

                  <div className="wb-loads-row">
                    <div className="wb-loads-info">
                      <span className="wb-loads-label">Billable Loads</span>
                      {manualLoads === null ? (
                        <span className="wb-loads-sub">Auto-calculated from weight</span>
                      ) : (
                        <span className="wb-loads-sub">
                          Adjusted from {loadCalc.autoLoads}
                          <button
                            type="button"
                            onClick={function () { setManualLoads(null); }}
                            className="wb-loads-reset-btn"
                          >
                            Reset
                          </button>
                        </span>
                      )}
                    </div>
                    <div className="wb-loads-stepper">
                      <button
                        type="button"
                        onClick={function () { handleLoadsAdjust(-1); }}
                        disabled={loadCalc.billableLoads <= 1}
                        className="wb-loads-step-btn"
                        aria-label="Decrease billable loads"
                      >
                        <Minus size={14} />
                      </button>
                      <span className="wb-loads-count">
                        {loadCalc.billableLoads} {loadWord}
                      </span>
                      <button
                        type="button"
                        onClick={function () { handleLoadsAdjust(1); }}
                        disabled={loadCalc.billableLoads >= 50}
                        className="wb-loads-step-btn"
                        aria-label="Increase billable loads"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="wb-section-box">
                  <div className="wb-section-head">
                    <span className="wb-section-label">ADD-ONS &amp; SURCHARGES</span>
                    <span className="wb-section-hint">
                      {totalOperatorExtraCount > 0 ? '+' + totalOperatorExtraCount + ' added' : '0 added'}
                    </span>
                  </div>

                  {optionalToggleAddons.length === 0 && (
                    <div className="wb-addons-empty">
                      No optional add-ons configured in Service &amp; Pricing.
                    </div>
                  )}

                  {optionalToggleAddons.length > 0 && (
                    <div className="wb-addons-grid">
                      {optionalToggleAddons.map(function (addon) {
                        const extraCount = Number(operatorAddonCounts[addon.id] || 0);
                        let chipClass = 'wb-addon-btn';
                        if (extraCount > 0) {
                          chipClass = 'wb-addon-btn is-selected';
                        }
                        return (
                          <div
                            key={addon.id}
                            role="button"
                            tabIndex={0}
                            onClick={function () { handleChipClickAddon(addon.id); }}
                            onKeyDown={function (e) {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleChipClickAddon(addon.id);
                              }
                            }}
                            className={chipClass}
                          >
                            <div className="wb-addon-label-group">
                              <span className="wb-addon-name">{addon.label}</span>
                              <span className="wb-addon-price">+₱{Number(addon.price || 0).toFixed(0)}</span>
                            </div>

                            {extraCount > 0 && (
                              <div className="wb-addon-stepper" onClick={function (e) { e.stopPropagation(); }}>
                                <button
                                  type="button"
                                  className="wb-addon-step-btn"
                                  onClick={function () { handleAdjustOperatorAddon(addon.id, -1); }}
                                  aria-label={'Remove one ' + addon.label}
                                >
                                  <Minus size={12} />
                                </button>
                                <span className="wb-addon-qty-badge">+{extraCount}</span>
                                <button
                                  type="button"
                                  className="wb-addon-step-btn"
                                  onClick={function () { handleAdjustOperatorAddon(addon.id, 1); }}
                                  disabled={extraCount >= MAX_ADDON_QTY}
                                  aria-label={'Add one more ' + addon.label}
                                >
                                  <Plus size={12} />
                                </button>
                              </div>
                            )}
                          </div>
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
                        <span className="wb-line-sub">{serviceLineSubtitle}</span>
                      </div>
                      <span className="wb-line-amt">₱{baseServiceCost.toFixed(2)}</span>
                    </div>

                    {invoiceAddonRows.map(function (row) {
                      let subText = '₱' + row.unitPrice.toFixed(2) + ' each';
                      if (row.customerQty > 0 && row.operatorQty > 0) {
                        subText = 'Customer (' + row.customerQty + 'x) + Added (' + row.operatorQty + 'x) • ₱' + row.unitPrice.toFixed(2) + ' each';
                      } else if (row.autoQty > 0 && row.operatorQty === 0) {
                        const includedLabel = row.description || 'Included per wash load';
                        subText = 'Auto-included (' + includedLabel + ') • ₱' + row.unitPrice.toFixed(2) + ' each';
                      } else if (row.customerQty > 0) {
                        subText = 'Customer Add-on • ₱' + row.unitPrice.toFixed(2) + ' each';
                      } else {
                        subText = 'Operator Add-on • ₱' + row.unitPrice.toFixed(2) + ' each';
                      }

                      return (
                        <div key={row.key} className="wb-invoice-row is-addon">
                          <div className="wb-line-info">
                            <span className="wb-line-title">{row.totalQty}x {row.title}</span>
                            <span className="wb-line-sub">{subText}</span>
                          </div>
                          <span className="wb-line-amt">₱{row.lineTotal.toFixed(2)}</span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="wb-total-banner">
                    <div>
                      <span className="wb-total-label">TOTAL AMOUNT DUE</span>
                    </div>
                    <span className="wb-total-value">₱{totalAmountDue}</span>
                  </div>

                  <div className="wb-actions-stack">
                    <button
                      type="button"
                      onClick={handleNotifyAndStartWash}
                      disabled={!canConfirmWash}
                      className="wb-primary-btn"
                    >
                      <Bell size={16} />
                      {isProcessing && <span>Starting Wash...</span>}
                      {!isProcessing && verifiedWeight <= 0 && <span>Enter Weight (kg) to Start Wash</span>}
                      {!isProcessing && verifiedWeight > 0 && totalAmountDueNum <= 0 && <span>Configure Service Rate (&gt; ₱0.00)</span>}
                      {!isProcessing && verifiedWeight > 0 && totalAmountDueNum > 0 && <span>Confirm &amp; Start Wash</span>}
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
