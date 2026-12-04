import React, { useState, useEffect, useCallback } from 'react';
import { fetchOrders, markOrderReadyForDelivery } from '../../../services/api';
import './InWashTab.css';

// ==============================================================================
// REACT COMPONENT: InWashTab
// Clean, symbol-free In-Wash cycle monitoring & garment care operations.
// - Sharp 0px corners matching the Operator Dashboard
// - Zero decorative icons/symbols, zero emojis, zero ternary operators
// ==============================================================================
export function InWashTab(props) {
  const onNavigateToBilling = props.onNavigateToBilling;
  const onStatusChange = props.onStatusChange;

  const [inWashOrders, setInWashOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all'); // 'all' | 'cold' | 'rush'
  const [updatingOrderId, setUpdatingOrderId] = useState('');
  const [statusNotice, setStatusNotice] = useState('');

  // Load live orders with status === 'in_wash'
  const loadInWashData = useCallback(async function () {
    try {
      const orders = await fetchOrders('in_wash');
      if (Array.isArray(orders)) {
        const filtered = orders.filter(function (o) {
          return o.status === 'in_wash';
        });
        setInWashOrders(filtered);
      }
    } catch (err) {
      console.warn('[InWashTab] Error loading in-wash orders:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(function () {
    loadInWashData();
    const interval = setInterval(loadInWashData, 5000);
    return function () {
      clearInterval(interval);
    };
  }, [loadInWashData]);

  // Derived KPI Metrics
  let totalBilledRevenue = 0;
  let totalWeightKg = 0;
  for (let i = 0; i < inWashOrders.length; i++) {
    const order = inWashOrders[i];
    if (order.amount) {
      totalBilledRevenue += parseFloat(order.amount) || 0;
    }
    if (order.weight_kg) {
      totalWeightKg += parseFloat(order.weight_kg) || 0;
    }
  }

  // Filter matching
  const displayOrders = inWashOrders.filter(function (order) {
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase();
      const customerMatch = order.customer_name && order.customer_name.toLowerCase().includes(q);
      const idMatch = String(order.id).toLowerCase().includes(q);
      const serviceMatch = order.service_tier && order.service_tier.toLowerCase().includes(q);
      if (!customerMatch && !idMatch && !serviceMatch) {
        return false;
      }
    }

    if (activeFilter === 'cold') {
      const temp = (order.temperature || '').toLowerCase();
      return temp.includes('cold');
    }
    if (activeFilter === 'rush') {
      const notes = (order.special_instructions || '').toLowerCase();
      return notes.includes('express') || notes.includes('rush');
    }

    return true;
  });

  // Action: Print Garment Care Tag
  function handlePrintTag(order) {
    const boxNum = order.dropoff_box_number || order.compartment_number || '01';
    let weightStr = 'Pending';
    if (order.weight_kg) {
      weightStr = order.weight_kg + ' kg';
    }
    alert(
      'Care Ticket Printed:\n' +
      'Order: #' + order.id + '\n' +
      'Customer: ' + (order.customer_name || 'Customer') + '\n' +
      'Locker Box: #' + boxNum + '\n' +
      'Verified Weight: ' + weightStr + '\n' +
      'Service: ' + (order.service_tier || 'Laundry Service') + '\n' +
      'Care: ' + (order.temperature || 'Cold')
    );
  }

  function getFilterBtnClass(filterName) {
    if (activeFilter === filterName) {
      return 'iw-filter-btn is-active';
    }
    return 'iw-filter-btn';
  }

  // Action: Mark order as ready_for_delivery so it moves to the Rider For Delivery queue
  async function handleReadyForDelivery(order) {
    if (!order || !order.id || updatingOrderId) {
      return;
    }
    setUpdatingOrderId(order.id);
    setStatusNotice('');
    try {
      await markOrderReadyForDelivery(order.id);
      setInWashOrders(function (prev) {
        return prev.filter(function (item) {
          return item.id !== order.id;
        });
      });
      setStatusNotice('Order #' + order.id + ' is now Ready for Delivery in the Rider dashboard.');
      if (onStatusChange) {
        onStatusChange(order.id, 'ready_for_delivery');
      }
    } catch (err) {
      setStatusNotice('Failed to update Order #' + order.id + ': ' + (err.message || 'Please try again.'));
    } finally {
      setUpdatingOrderId('');
    }
  }

  return (
    <div className="iw-page">
      {/* 1. HEADER */}
      <div className="iw-header">
        <div>
          <div className="iw-title-row">
            <h2 className="iw-title">In Wash</h2>
            <span className="iw-count-tag">{inWashOrders.length} Active</span>
          </div>
          <p className="iw-subtitle">
            Active wash cycles, verified bag weights, and garment care tracking
          </p>
        </div>

        <div className="iw-header-actions">
          <button
            type="button"
            onClick={loadInWashData}
            className="iw-btn-secondary"
            disabled={isLoading}
          >
            {isLoading && <span>Refreshing...</span>}
            {!isLoading && <span>Refresh</span>}
          </button>

          {onNavigateToBilling && (
            <button
              type="button"
              onClick={onNavigateToBilling}
              className="iw-btn-primary"
            >
              Intake &amp; Bill Next Bag
            </button>
          )}
        </div>
      </div>

      {/* 2. BORDERED 4-CELL KPI STRIP (NO SYMBOLS) */}
      <div className="iw-kpi-strip">
        <div className="iw-kpi-cell">
          <span className="iw-kpi-label">BATCHES IN WASH</span>
          <span className="iw-kpi-value">{inWashOrders.length}</span>
          <span className="iw-kpi-sub">Active loads</span>
        </div>

        <div className="iw-kpi-cell">
          <span className="iw-kpi-label">TOTAL WEIGHT</span>
          <span className="iw-kpi-value">{totalWeightKg.toFixed(1)} kg</span>
          <span className="iw-kpi-sub">Scale-verified laundry</span>
        </div>

        <div className="iw-kpi-cell">
          <span className="iw-kpi-label">BILLED CYCLE VALUE</span>
          <span className="iw-kpi-value">₱{totalBilledRevenue.toFixed(2)}</span>
          <span className="iw-kpi-sub">Ready for pickup billing</span>
        </div>

        <div className="iw-kpi-cell">
          <span className="iw-kpi-label">CYCLE STATUS</span>
          <span className="iw-kpi-value">Washing &amp; Rinse</span>
          <span className="iw-kpi-sub">Standard facility cycle</span>
        </div>
      </div>

      {/* 3. SEARCH & FILTER TOOLBAR */}
      {statusNotice !== '' && (
        <div className="iw-notice-banner">
          <span>{statusNotice}</span>
        </div>
      )}

      <div className="iw-toolbar">
        <input
          type="text"
          value={searchQuery}
          onChange={function (e) { setSearchQuery(e.target.value); }}
          placeholder="Search customer name, order ID, or service..."
          className="iw-search-input"
        />

        <div className="iw-filter-group">
          <button
            type="button"
            onClick={function () { setActiveFilter('all'); }}
            className={getFilterBtnClass('all')}
          >
            All ({inWashOrders.length})
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('cold'); }}
            className={getFilterBtnClass('cold')}
          >
            Cold Wash
          </button>
          <button
            type="button"
            onClick={function () { setActiveFilter('rush'); }}
            className={getFilterBtnClass('rush')}
          >
            Express / Rush
          </button>
        </div>
      </div>

      {/* 4. LOADING / EMPTY / BATCH CARDS */}
      {isLoading && (
        <div className="iw-state-box">
          <p className="iw-state-title">Loading active wash loads...</p>
          <p className="iw-state-sub">Fetching live order data from the server.</p>
        </div>
      )}

      {!isLoading && displayOrders.length === 0 && (
        <div className="iw-state-box">
          <p className="iw-state-title">No Orders Currently In Wash</p>
          <p className="iw-state-sub">
            Orders billed in the Washing &amp; Billing workstation appear here automatically.
          </p>
          {onNavigateToBilling && (
            <button
              type="button"
              onClick={onNavigateToBilling}
              className="iw-btn-primary"
            >
              Go to Washing &amp; Billing
            </button>
          )}
        </div>
      )}

      {!isLoading && displayOrders.length > 0 && (
        <div className="iw-grid">
          {displayOrders.map(function (order) {
            const digits = String(order.id).replace(/\D/g, '');
            let tagSuffix = '1001';
            if (digits.length >= 4) {
              tagSuffix = digits.slice(-4);
            }
            const bagTag = 'BAG-' + tagSuffix;
            const boxNum = String(order.dropoff_box_number || order.compartment_number || '01').padStart(2, '0');

            let weightVal = 'Pending';
            if (order.weight_kg) {
              weightVal = parseFloat(order.weight_kg).toFixed(1) + ' kg';
            }

            let amountVal = '0.00';
            if (order.amount) {
              amountVal = parseFloat(order.amount).toFixed(2);
            }

            const customerName = order.customer_name || 'Customer';
            const customerPhone = order.customer_phone || '—';
            const serviceTier = order.service_tier || 'Laundry Service';
            const temperature = order.temperature || 'Cold';
            const stationCode = order.station_id || '—';

            let addonsSummary = '';
            if (Array.isArray(order.selected_addons) && order.selected_addons.length > 0) {
              addonsSummary = order.selected_addons.map(function (a) {
                const qty = Number(a.quantity || 1);
                const lbl = a.addon_name || a.label || 'Add-on';
                return qty + 'x ' + lbl;
              }).join(', ');
            }

            return (
              <div key={order.id} className="iw-card">
                {/* Header */}
                <div className="iw-card-head">
                  <div className="iw-card-ids">
                    <span className="iw-bag-code">{bagTag}</span>
                    <span className="iw-order-code">#{order.id}</span>
                  </div>
                  <span className="iw-status-badge">IN WASH</span>
                </div>

                {/* Customer Info */}
                <div className="iw-customer-block">
                  <span className="iw-customer-name">{customerName}</span>
                  <span className="iw-customer-phone">{customerPhone}</span>
                </div>

                {/* Spec Table */}
                <div className="iw-specs-table">
                  <div className="iw-spec-row">
                    <span className="iw-spec-key">Origin Locker</span>
                    <span className="iw-spec-val">Box #{boxNum} ({stationCode})</span>
                  </div>
                  <div className="iw-spec-row">
                    <span className="iw-spec-key">Service</span>
                    <span className="iw-spec-val">{serviceTier}</span>
                  </div>
                  <div className="iw-spec-row">
                    <span className="iw-spec-key">Water Temp</span>
                    <span className="iw-spec-val">{temperature}</span>
                  </div>
                  <div className="iw-spec-row">
                    <span className="iw-spec-key">Verified Weight</span>
                    <span className="iw-spec-val">{weightVal}</span>
                  </div>
                  {addonsSummary !== '' && (
                    <div className="iw-spec-row">
                      <span className="iw-spec-key">Add-ons</span>
                      <span className="iw-spec-val">{addonsSummary}</span>
                    </div>
                  )}
                </div>

                {/* Cycle Bar */}
                <div className="iw-progress-block">
                  <div className="iw-progress-meta">
                    <span>CYCLE PROGRESS</span>
                    <span>WASH &amp; RINSE</span>
                  </div>
                  <div className="iw-progress-track">
                    <div className="iw-progress-fill" style={{ width: '65%' }}></div>
                  </div>
                </div>

                {/* Footer */}
                <div className="iw-card-footer">
                  <div className="iw-total-block">
                    <span className="iw-total-label">BILLED TOTAL</span>
                    <span className="iw-total-amount">₱{amountVal}</span>
                  </div>

                  <div className="iw-footer-actions">
                    <button
                      type="button"
                      onClick={function () { handlePrintTag(order); }}
                      className="iw-tag-btn"
                    >
                      Print Care Tag
                    </button>

                    <button
                      type="button"
                      onClick={function () { handleReadyForDelivery(order); }}
                      disabled={updatingOrderId === order.id}
                      className="iw-ready-btn"
                    >
                      {updatingOrderId === order.id && <span>Updating...</span>}
                      {updatingOrderId !== order.id && <span>Ready for Delivery</span>}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default InWashTab;
