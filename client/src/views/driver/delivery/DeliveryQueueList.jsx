import React from 'react';
import { MapPin, Box, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import './DeliveryQueueList.css';

// ==============================================================================
// REACT COMPONENT: DeliveryQueueList
// Displays clean laundry packages loaded in the van waiting for delivery
// back to customer locker compartments.
// ==============================================================================
export function DeliveryQueueList(props) {
  const deliveries = props.deliveries || [];
  const lockerOptions = props.lockerOptions || [];
  const selectedLocker = props.selectedLocker || 'ALL';
  const onSelectLocker = props.onSelectLocker;
  const onStartDelivery = props.onStartDelivery;

  const filteredDeliveries = selectedLocker === 'ALL'
    ? deliveries
    : deliveries.filter((d) => (d.stationName || 'Locker Station') === selectedLocker);

  const sortedDeliveries = filteredDeliveries.slice().sort(function (a, b) {
    const nameA = (a.stationName || '').toLowerCase();
    const nameB = (b.stationName || '').toLowerCase();
    const cmp = nameA.localeCompare(nameB);
    if (cmp !== 0) return cmp;
    return (b.createdAtMs || 0) - (a.createdAtMs || 0);
  });

  return (
    <div className="delivery-queue-container">
      {lockerOptions.length > 0 && (
        <div className="locker-filter-bar">
          <button
            type="button"
            className={`locker-filter-btn ${selectedLocker === 'ALL' ? 'active' : ''}`}
            onClick={() => onSelectLocker && onSelectLocker('ALL')}
          >
            All ({deliveries.length})
          </button>
          {lockerOptions.map((name) => {
            const count = deliveries.filter((d) => d.stationName === name).length;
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

      {sortedDeliveries.length === 0 ? (
        <div className="delivery-empty-state">
          <div className="empty-delivery-icon">
            <CheckCircle2 size={34} color="#10b981" />
          </div>
          <h3 className="empty-delivery-title">No Deliveries in Queue</h3>
          <p className="empty-delivery-desc">
            {selectedLocker === 'ALL'
              ? 'All clean laundry bags for this route have been delivered to their destination lockers.'
              : `No pending deliveries for ${selectedLocker}.`}
          </p>
        </div>
      ) : (
        <>
          <div className="delivery-header-row">
            <span className="delivery-sort-indicator">
              Sorted: Locker Name (A–Z)
            </span>
          </div>

          <div className="delivery-cards-list">
            {sortedDeliveries.map(function (delivery, index) {
              const distanceText = delivery.distanceText || (delivery.distanceKm !== undefined ? delivery.distanceKm + ' km away' : '0.3 km away');
              const stationName = delivery.stationName || 'Locker Station';
              const customerName = delivery.customerName || 'Customer';
              const readyTime = delivery.readyTime || '--:--';
              const weightText = delivery.weightKg !== undefined ? delivery.weightKg + ' kg (Verified)' : '5.2 kg (Verified)';

              return (
                <div key={delivery.id || index} className="delivery-order-card">
                  {/* Card Top: Distance & Compartment Badge */}
                  <div className="delivery-card-top">
                    <div className="delivery-distance-chip">
                      <MapPin size={13} />
                      <span>{distanceText}</span>
                    </div>

                    <div className="delivery-box-badge-pill">
                      <Box size={14} />
                      <span>ANY AVAILABLE BOX</span>
                    </div>
                  </div>

                  {/* Locker Name & Ready Time */}
                  <div className="delivery-station-block">
                    <h4 className="delivery-station-title">{stationName}</h4>
                    <div className="delivery-time-row">
                      <Clock size={12} />
                      <span>{readyTime}</span>
                    </div>
                  </div>

                  {/* Customer & Verified Weight Row */}
                  <div className="delivery-specs-grid">
                    <div className="spec-item">
                      <span className="spec-lbl">CUSTOMER</span>
                      <span className="spec-val">{customerName}</span>
                    </div>
                    <div className="spec-item">
                      <span className="spec-lbl">ORDER ID</span>
                      <span className="spec-val order-id-code">{delivery.id}</span>
                    </div>
                    <div className="spec-item spec-full">
                      <span className="spec-lbl">VERIFIED WEIGHT</span>
                      <span className="spec-val highlight-service">
                        {weightText}
                      </span>
                    </div>
                  </div>

                  {/* Action Button: Deliver to Locker */}
                  <button
                    type="button"
                    onClick={function () { onStartDelivery(delivery); }}
                    className="start-delivery-btn"
                  >
                    <span>Deliver to Locker</span>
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
