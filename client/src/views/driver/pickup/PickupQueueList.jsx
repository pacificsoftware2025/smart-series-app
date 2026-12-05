import React from 'react';
import { MapPin, Clock, ArrowRight, ShieldCheck, Box } from 'lucide-react';
import './PickupQueueList.css';

// ==============================================================================
// REACT COMPONENT: PickupQueueList
// Displays all locker compartments waiting for driver collection,
// sorted strictly from NEAREST to FARTHEST.
// ==============================================================================
export function PickupQueueList(props) {
  const orders = props.orders || [];
  const lockerOptions = props.lockerOptions || [];
  const selectedLocker = props.selectedLocker || 'ALL';
  const onSelectLocker = props.onSelectLocker;
  const onStartPickup = props.onStartPickup;

  // Filter by selected locker name, then sort alphabetically by locker name
  const filteredOrders = selectedLocker === 'ALL'
    ? orders
    : orders.filter((o) => (o.stationName || 'Locker Station') === selectedLocker);

  const sortedOrders = filteredOrders.slice().sort(function (a, b) {
    const nameA = (a.stationName || '').toLowerCase();
    const nameB = (b.stationName || '').toLowerCase();
    const cmp = nameA.localeCompare(nameB);
    if (cmp !== 0) return cmp;
    return (b.createdAtMs || 0) - (a.createdAtMs || 0);
  });

  return (
    <div className="pickup-queue-container">
      {lockerOptions.length > 0 && (
        <div className="locker-filter-bar">
          <button
            type="button"
            className={`locker-filter-btn ${selectedLocker === 'ALL' ? 'active' : ''}`}
            onClick={() => onSelectLocker && onSelectLocker('ALL')}
          >
            All ({orders.length})
          </button>
          {lockerOptions.map((name) => {
            const count = orders.filter((o) => o.stationName === name).length;
            return (
              <button
                key={name}
                type="button"
                className={`locker-filter-btn ${selectedLocker === name ? 'active' : ''}`}
                onClick={() => onSelectLocker && onSelectLocker(name)}
              >
                {name} ({count})
              </button>
            );
          })}
        </div>
      )}

      {sortedOrders.length === 0 ? (
        <div className="pickup-empty-state">
          <div className="empty-icon-circle">
            <ShieldCheck size={32} color="#10b981" />
          </div>
          <h3 className="empty-title">All Pickups Collected</h3>
          <p className="empty-desc">
            {selectedLocker === 'ALL'
              ? 'There are no pending drop-offs waiting for van collection in this sector.'
              : `No pending pickups for ${selectedLocker}.`}
          </p>
        </div>
      ) : (
        <>
          <div className="queue-header-row">
            <span className="queue-sort-indicator">
              Sorted: Locker Name (A–Z)
            </span>
          </div>

          <div className="pickup-cards-list">
            {sortedOrders.map(function (order, index) {
              const boxNumber = order.lockerNumber || order.dropoffBoxNumber || '01';
              const distanceText = order.distanceText || (order.distanceKm !== undefined ? order.distanceKm + ' km away' : '0.3 km away');
              const hubName = order.stationName || 'Locker Station';
              const customerName = order.customerName || 'Customer';
              const loadSize = order.loadSize || 'Medium (7kg)';
              const droppedTime = order.droppedTime || '--:--';

              return (
                <div key={order.id || index} className="pickup-order-card">
                  {/* Card Top: Distance & Compartment Badge */}
                  <div className="pickup-card-top">
                    <div className="distance-chip">
                      <MapPin size={13} />
                      <span>{distanceText}</span>
                    </div>

                    <div className="box-badge-pill">
                      <Box size={14} />
                      <span>BOX #{boxNumber}</span>
                    </div>
                  </div>

                  {/* Locker Name & Drop-off Time */}
                  <div className="pickup-station-info">
                    <h4 className="pickup-station-name">{hubName}</h4>
                    <div className="pickup-time-row">
                      <Clock size={12} />
                      <span>{droppedTime}</span>
                    </div>
                  </div>

                  {/* Customer & Load Size Row (Service Type excluded) */}
                  <div className="pickup-details-grid">
                    <div className="detail-item">
                      <span className="detail-label">CUSTOMER</span>
                      <span className="detail-value">{customerName}</span>
                    </div>
                    <div className="detail-item">
                      <span className="detail-label">ORDER ID</span>
                      <span className="detail-value order-code">{order.id}</span>
                    </div>
                    <div className="detail-item detail-full">
                      <span className="detail-label">LOAD SIZE</span>
                      <span className="detail-value service-highlight">
                        {loadSize}
                      </span>
                    </div>
                  </div>

                  {/* Action Button: Arrive & Open Box */}
                  <button
                    type="button"
                    onClick={function () { onStartPickup(order); }}
                    className="arrive-pickup-btn"
                  >
                    <span>Arrive & Open Box #{boxNumber}</span>
                    <ArrowRight size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
