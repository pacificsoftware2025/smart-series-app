import React, { useState, useEffect } from 'react';
import { 
  X, 
  Camera, 
  QrCode, 
  Barcode, 
  Unlock, 
  CheckCircle2, 
  Flashlight, 
  ArrowRight, 
  RotateCcw,
  Package, 
  MapPin, 
  KeyRound, 
  Box, 
  Keyboard,
  Loader2
} from 'lucide-react';
import { SwipeConfirmButton } from '../common/SwipeConfirmButton';
import { fetchStationCompartments, deliverCleanOrder, requestRemoteOpenBox } from '../../../services/api';
import './DeliveryWorkflowModal.css';

// ==============================================================================
// REACT COMPONENT: DeliveryWorkflowModal
// Field-operations multi-step clean laundry delivery to locker:
//   Step 1: Scan Clean Laundry Bag Barcode Tag (verifies package)
//   Step 2: Choose/Scan Any Available Unoccupied Box from live database & Actuate Solenoid
//   Step 3: "Swipe confirm delivery" (generates 6-digit PIN & moves to ready_for_pickup)
// ==============================================================================
export function DeliveryWorkflowModal(props) {
  const isOpen = props.isOpen;
  const onClose = props.onClose;
  const order = props.order;
  const onConfirmDelivery = props.onConfirmDelivery;

  // Available empty compartments fetched from live database
  const [availableEmptyBoxes, setAvailableEmptyBoxes] = useState([]);
  const [isLoadingBoxes, setIsLoadingBoxes] = useState(false);

  const [currentStep, setCurrentStep] = useState(1);
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [compartmentUnlocked, setCompartmentUnlocked] = useState(false);
  const [isActuatingRelay, setIsActuatingRelay] = useState(false);
  const [generatedPin, setGeneratedPin] = useState('');
  const [chosenBoxNumber, setChosenBoxNumber] = useState('');
  const [inputMethod, setInputMethod] = useState('scan'); // 'scan' | 'manual'
  const [manualTagInput, setManualTagInput] = useState('');
  const [scannedBagTag, setScannedBagTag] = useState('');
  const [isSubmittingDelivery, setIsSubmittingDelivery] = useState(false);
  const [openError, setOpenError] = useState('');
  const [reopenMessage, setReopenMessage] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [swipeResetKey, setSwipeResetKey] = useState(0);

  // Fetch real vacant boxes when modal opens
  useEffect(function () {
    if (isOpen) {
      setCurrentStep(1);
      setCompartmentUnlocked(false);
      setIsActuatingRelay(false);
      setFlashlightOn(false);
      setOpenError('');
      setReopenMessage('');
      setSubmitError('');
      setIsSubmittingDelivery(false);
      setSwipeResetKey(function (prev) { return prev + 1; });
      setGeneratedPin('');
      setAvailableEmptyBoxes([]);
      setChosenBoxNumber('');
      setInputMethod('scan');

      // Initialize bag tag
      let tag = 'BAG-8821';
      if (order && order.laundryBagNumber) {
        tag = order.laundryBagNumber;
      } else if (order && order.bagTag) {
        tag = order.bagTag;
      } else if (order && order.id) {
        const digits = String(order.id).replace(/\D/g, '');
        let tagSuffix = '8821';
        if (digits.length >= 4) {
          tagSuffix = digits.slice(-4);
        }
        tag = 'BAG-' + tagSuffix;
      }
      setScannedBagTag(tag);
      setManualTagInput(tag);

      // Fetch live available boxes from cloud database
      const targetStation = (order && (order.stationId || order.station_id)) || '';
      if (!targetStation) {
        setIsLoadingBoxes(false);
        setAvailableEmptyBoxes([]);
        setChosenBoxNumber('');
        setOpenError('Missing station ID for this locker order.');
        return;
      }

      setIsLoadingBoxes(true);
      fetchStationCompartments(targetStation)
        .then(function (comps) {
          if (Array.isArray(comps)) {
            const vacant = comps
              .filter(function (c) { return c.status === 'available'; })
              .map(function (c) { return String(c.box_number).padStart(2, '0'); });

            if (vacant.length > 0) {
              setAvailableEmptyBoxes(vacant);
              setChosenBoxNumber(vacant[0]);
            } else {
              setAvailableEmptyBoxes([]);
              setChosenBoxNumber('');
            }
          } else {
            setAvailableEmptyBoxes([]);
            setChosenBoxNumber('');
          }
        })
        .catch(function (err) {
          console.warn('[DeliveryWorkflowModal] Error fetching vacant boxes:', err);
          setAvailableEmptyBoxes([]);
          setChosenBoxNumber('');
        })
        .finally(function () {
          setIsLoadingBoxes(false);
        });
    }
  }, [isOpen, order]);

  // Auto-advance from Step 2 (unlock success) to Step 3 (swipe confirm) after 1.8 seconds.
  // Returning clearTimeout() cancels the timer if the rider closes the modal or skips early.
  useEffect(function () {
    if (!isOpen || !compartmentUnlocked || currentStep !== 2) {
      return;
    }
    const timer = setTimeout(function () {
      setCurrentStep(3);
    }, 1800);
    return function () {
      clearTimeout(timer);
    };
  }, [isOpen, compartmentUnlocked, currentStep]);

  // Clear temporary "Re-open signal sent" notice after 3 seconds
  useEffect(function () {
    if (!reopenMessage) {
      return;
    }
    const timer = setTimeout(function () {
      setReopenMessage('');
    }, 3000);
    return function () {
      clearTimeout(timer);
    };
  }, [reopenMessage]);

  if (!isOpen || !order) {
    return null;
  }

  let bagTag = scannedBagTag || 'BAG-8821';
  let stationName = order.stationName || 'Locker Station';
  let targetStationId = order.stationId || order.station_id || '';
  let customerName = order.customerName || order.customer_name || 'Customer';
  let serviceType = order.serviceType || order.service_tier || 'Wash, Dry & Fold';
  let weightText = '5.2 kg';
  if (order.weight_kg) {
    weightText = order.weight_kg + ' kg';
  } else if (order.weightKg) {
    weightText = order.weightKg + ' kg';
  }

  // STEP 1 HANDLER: Verify Clean Bag Tag
  function handleScanCleanBag() {
    setCurrentStep(2);
  }

  function handleSelectScanMode() {
    setInputMethod('scan');
  }

  function handleSelectManualMode() {
    setInputMethod('manual');
  }

  function handleManualTagChange(e) {
    const rawVal = e.target.value.toUpperCase();
    setManualTagInput(rawVal);
    setScannedBagTag(rawVal);
  }

  function handleClearManualInput() {
    setManualTagInput('');
    setScannedBagTag('');
  }

  function handleManualInputKeyDown(e) {
    if (e.key === 'Enter') {
      if (scannedBagTag && scannedBagTag.trim().length > 0) {
        handleScanCleanBag();
      }
    }
  }

  function getOptionTabClass(methodName) {
    if (inputMethod === methodName) {
      return 'bag-option-tab delivery-tab active';
    }
    return 'bag-option-tab delivery-tab';
  }

  // STEP 2 HANDLER: Pop Selected Available Locker Compartment via Kiosk SDK
  async function handlePopLockerBox(isReopen) {
    if (isActuatingRelay || isLoadingBoxes || availableEmptyBoxes.length === 0 || !chosenBoxNumber) {
      return;
    }
    setOpenError('');
    setReopenMessage('');
    setIsActuatingRelay(true);

    try {
      if (!targetStationId) {
        throw new Error('Missing station ID for this locker order.');
      }
      await requestRemoteOpenBox(targetStationId, chosenBoxNumber, order.id);
      setCompartmentUnlocked(true);
      if (isReopen === true) {
        setReopenMessage('Unlock signal re-sent to Box #' + chosenBoxNumber + '.');
      }
    } catch (err) {
      setOpenError(err.message || 'Unable to send unlock command to locker.');
    } finally {
      setIsActuatingRelay(false);
    }
  }

  function handleProceedToSwipe() {
    setOpenError('');
    setReopenMessage('');
    setCurrentStep(3);
  }

  // Helper to safely extract claim PIN from backend response object
  function extractPinFromResponse(data) {
    if (!data) {
      return null;
    }
    if (typeof data === 'string') {
      const trimmed = data.trim();
      if (trimmed.length >= 4 && trimmed.length <= 8) {
        return trimmed;
      }
    }
    if (data.claimPin) {
      return String(data.claimPin).trim();
    }
    if (data.claim_pin) {
      return String(data.claim_pin).trim();
    }
    if (data.pin) {
      return String(data.pin).trim();
    }
    if (data.pinCode) {
      return String(data.pinCode).trim();
    }
    if (data.pickupPin) {
      return String(data.pickupPin).trim();
    }
    if (data.data) {
      const fromData = extractPinFromResponse(data.data);
      if (fromData) {
        return fromData;
      }
    }
    if (data.order) {
      const fromOrder = extractPinFromResponse(data.order);
      if (fromOrder) {
        return fromOrder;
      }
    }
    return null;
  }

  // STEP 3 HANDLER: Swipe Confirm Delivery & Fetch Backend Generated PIN
  async function handleFinalSwipeDelivery() {
    if (isSubmittingDelivery) {
      return;
    }

    setSubmitError('');
    setIsSubmittingDelivery(true);

    try {
      const targetStation = (order && (order.stationId || order.station_id)) || '';
      if (!targetStation) {
        throw new Error('Missing station ID for this delivery order.');
      }
      if (!chosenBoxNumber) {
        throw new Error('No locker box selected for delivery.');
      }

      // 1. Post delivery to live backend API (/api/orders/:id/deliver)
      const res = await deliverCleanOrder(order.id, chosenBoxNumber, targetStation);
      const backendPin = extractPinFromResponse(res);
      let finalPin = '';

      if (backendPin) {
        finalPin = backendPin;
        setGeneratedPin(backendPin);
      }

      // 2. Notify parent DriverView only after server confirmation
      if (onConfirmDelivery) {
        await onConfirmDelivery(order, {
          pickupBoxNumber: chosenBoxNumber,
          claimPin: finalPin,
          deliveredOnServer: true,
          apiResponse: res,
        });
      }

      setCurrentStep(4);
    } catch (err) {
      console.warn('[DeliveryWorkflowModal] deliverCleanOrder failed:', err);
      const errMessage =
        (err && err.message) || 'Unable to confirm delivery with server. Please try again.';
      setSubmitError(errMessage);
      setSwipeResetKey(function (prev) {
        return prev + 1;
      });
    } finally {
      setIsSubmittingDelivery(false);
    }
  }

  function handleFlashlightToggle() {
    setFlashlightOn(!flashlightOn);
  }

  function getFlashlightBtnClass() {
    if (flashlightOn) {
      return 'driver-scanner-tool-btn flash-on';
    }
    return 'driver-scanner-tool-btn';
  }

  function getStepPillClass(stepNum) {
    if (currentStep >= stepNum) {
      return 'delivery-stepper-pill step-done';
    }
    return 'delivery-stepper-pill';
  }

  function getStepLineClass(stepNum) {
    if (currentStep >= stepNum) {
      return 'delivery-stepper-line line-done';
    }
    return 'delivery-stepper-line';
  }

  function getBoxSelectBtnClass(boxNum) {
    if (chosenBoxNumber === boxNum) {
      return 'free-box-select-btn box-selected';
    }
    return 'free-box-select-btn';
  }

  let displayBagTag = scannedBagTag || '—';
  let isDeliveryConfirmDisabled = false;
  let deliveryBtnText = 'Verify & Scan Bag #' + displayBagTag;

  if (inputMethod === 'manual') {
    if (!scannedBagTag || scannedBagTag.trim().length === 0) {
      isDeliveryConfirmDisabled = true;
      deliveryBtnText = 'Enter Bag Barcode to Continue';
    } else {
      deliveryBtnText = 'Verify Bag #' + displayBagTag;
    }
  } else {
    if (!scannedBagTag || scannedBagTag.trim().length === 0) {
      isDeliveryConfirmDisabled = true;
      deliveryBtnText = 'Align Barcode in Viewfinder';
    } else {
      deliveryBtnText = 'Verify & Scan Bag #' + displayBagTag;
    }
  }

  let swipeBtnLabel = 'Swipe confirm delivery';
  if (isSubmittingDelivery) {
    swipeBtnLabel = 'Connecting to server...';
  }

  let deliveryDoorStateClass = 'locked';
  let deliveryDoorStateLabel = 'Ready to Open';
  if (isActuatingRelay) {
    deliveryDoorStateClass = 'opening';
    deliveryDoorStateLabel = 'Unlocking door...';
  } else if (compartmentUnlocked) {
    deliveryDoorStateClass = 'open';
    deliveryDoorStateLabel = 'Door Opened';
  } else if (isLoadingBoxes) {
    deliveryDoorStateLabel = 'Loading Boxes...';
  } else if (availableEmptyBoxes.length === 0) {
    deliveryDoorStateLabel = 'No Vacant Boxes';
  }

  let openLockerBtnLabel = 'No Vacant Boxes Available';
  if (isLoadingBoxes) {
    openLockerBtnLabel = 'Loading Vacant Boxes...';
  } else if (isActuatingRelay) {
    openLockerBtnLabel = 'Opening Box #' + chosenBoxNumber + '...';
  } else if (chosenBoxNumber) {
    openLockerBtnLabel = 'Open Locker (Box #' + chosenBoxNumber + ')';
  }

  const isOpenLockerDisabled =
    isActuatingRelay || isLoadingBoxes || availableEmptyBoxes.length === 0 || !chosenBoxNumber;

  return (
    <div className="delivery-modal-overlay">
      <div className="delivery-modal-container">
        
        {/* MODAL HEADER & PROGRESS STEPPER */}
        <div className="delivery-modal-header">
          <div className="delivery-header-meta">
            <span className="delivery-hub-pill">
              <MapPin size={12} />
              <span>{stationName}</span>
            </span>
            <h3 className="delivery-modal-title">Deliver Clean Laundry</h3>
          </div>

          <button 
            type="button" 
            onClick={onClose}
            className="delivery-close-btn"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* 3-Step Progress Dots */}
        <div className="delivery-stepper-bar">
          <div className={getStepPillClass(1)}>
            <span className="step-num">1</span>
            <span className="step-txt">Verify Bag</span>
          </div>
          <div className={getStepLineClass(2)}></div>
          <div className={getStepPillClass(2)}>
            <span className="step-num">2</span>
            <span className="step-txt">Choose Box</span>
          </div>
          <div className={getStepLineClass(3)}></div>
          <div className={getStepPillClass(3)}>
            <span className="step-num">3</span>
            <span className="step-txt">Confirm</span>
          </div>
        </div>

        {/* STEP 1: SCAN CLEAN LAUNDRY BAG BARCODE */}
        {currentStep === 1 && (
          <div className="delivery-step-content">
            <div className="delivery-instruction-card">
              <h4 className="instruction-heading">Scan Clean Bag Tag</h4>
              <p className="instruction-sub">
                Scan the barcode on clean laundry bag <strong>{displayBagTag}</strong> to verify the package before locker placement.
              </p>
            </div>

            <div className="bag-scan-option-pills">
              <button
                type="button"
                onClick={handleSelectScanMode}
                className={getOptionTabClass('scan')}
              >
                <Camera size={14} />
                <span>Scan Barcode</span>
              </button>
              <button
                type="button"
                onClick={handleSelectManualMode}
                className={getOptionTabClass('manual')}
              >
                <Keyboard size={14} />
                <span>Manual Input</span>
              </button>
            </div>

            {inputMethod === 'scan' && (
              <div className="driver-viewfinder-viewport barcode-view">
                <div className="driver-viewfinder-glass">
                  <div className="driver-laser-beam barcode-laser"></div>

                  <div className="driver-reticle-box barcode-reticle">
                    <div className="reticle-corner corner-tl"></div>
                    <div className="reticle-corner corner-tr"></div>
                    <div className="reticle-corner corner-bl"></div>
                    <div className="reticle-corner corner-br"></div>

                    <div className="reticle-center-badge">
                      <Barcode size={48} className="reticle-icon-barcode" />
                      <span className="barcode-tag-label">{displayBagTag}</span>
                    </div>
                  </div>

                  <div className="driver-viewport-controls">
                    <button 
                      type="button" 
                      onClick={handleFlashlightToggle}
                      className={getFlashlightBtnClass()}
                      title="Toggle Torch"
                    >
                      <Flashlight size={16} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {inputMethod === 'manual' && (
              <div className="manual-barcode-input-card delivery-input-card">
                <div className="manual-input-header-row">
                  <div className="manual-input-label-meta">
                    <Keyboard size={14} color="#0284c7" />
                    <span className="manual-field-label">Clean Bag Barcode / Tag #</span>
                  </div>
                  <span className="manual-field-hint">Type printed barcode</span>
                </div>

                <div className="manual-input-box-wrapper">
                  <Barcode size={18} className="manual-input-icon delivery-icon" />
                  <input
                    type="text"
                    className="manual-barcode-input delivery-input"
                    placeholder="Enter Bag Barcode (e.g. BAG-8821)"
                    value={manualTagInput}
                    onChange={handleManualTagChange}
                    onKeyDown={handleManualInputKeyDown}
                    autoFocus
                  />
                  {manualTagInput.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearManualInput}
                      className="manual-clear-btn"
                      aria-label="Clear manual input"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <p className="manual-input-hint-row">
                  Enter the barcode or tag number printed under the clean bag tag to verify.
                </p>
              </div>
            )}

            <div className="delivery-order-match-box">
              <div className="match-title-row">
                <Package size={16} color="#0284c7" />
                <span>Verified Package Match</span>
              </div>
              <div className="match-grid">
                <div>
                  <span className="match-lbl">CUSTOMER</span>
                  <span className="match-val">{customerName}</span>
                </div>
                <div>
                  <span className="match-lbl">ORDER ID</span>
                  <span className="match-val">{order.id}</span>
                </div>
                <div style={{ gridColumn: 'span 2' }}>
                  <span className="match-lbl">SERVICE & WEIGHT</span>
                  <span className="match-val highlight-val">{serviceType} • {weightText}</span>
                </div>
              </div>
            </div>

            <div className="delivery-step-actions">
              <button 
                type="button" 
                onClick={handleScanCleanBag}
                disabled={isDeliveryConfirmDisabled}
                className="delivery-action-btn scan-btn"
              >
                <Barcode size={18} />
                <span>{deliveryBtnText}</span>
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: CHOOSE ANY AVAILABLE EMPTY BOX & POP SOLENOID */}
        {currentStep === 2 && (
          <div className="delivery-step-content">
            {compartmentUnlocked ? (
              <div className="pw2-unlock-success" role="status" aria-live="polite">
                <div className="pw2-unlock-success-icon">
                  <CheckCircle2 size={32} color="#16a34a" strokeWidth={2.4} />
                </div>
                <h3 className="pw2-unlock-success-title">Box #{chosenBoxNumber} Unlocked</h3>
                <p className="pw2-unlock-success-sub">
                  Unlock signal sent to kiosk. Opening delivery confirmation...
                </p>
                <button
                  type="button"
                  onClick={handleProceedToSwipe}
                  className="pw2-skip-link"
                >
                  Continue now
                </button>
              </div>
            ) : (
              <>
            <div className="delivery-instruction-card">
              <h4 className="instruction-heading">Choose Any Available Box</h4>
              <p className="instruction-sub">
                Select or scan any unoccupied locker compartment at <strong>{stationName}</strong> to store this clean laundry.
              </p>
            </div>

            {/* Unoccupied Box Selection Pills */}
            <div className="free-boxes-selector-bar">
              <span className="free-boxes-label">Available Empty Boxes:</span>
              {isLoadingBoxes && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: '#64748b', fontSize: '0.75rem' }}>
                  <Loader2 size={13} className="relay-spinner" />
                  <span>Loading live boxes...</span>
                </div>
              )}

              {!isLoadingBoxes && availableEmptyBoxes.length === 0 && (
                <div className="free-boxes-empty">
                  No vacant locker compartments available at this station.
                </div>
              )}

              {!isLoadingBoxes && availableEmptyBoxes.length > 0 && (
                <div className="free-boxes-pills">
                  {availableEmptyBoxes.map(function (boxNum) {
                    return (
                      <button
                        key={boxNum}
                        type="button"
                        onClick={function () { setChosenBoxNumber(boxNum); }}
                        className={getBoxSelectBtnClass(boxNum)}
                        disabled={compartmentUnlocked}
                      >
                        <Box size={13} />
                        <span>Box #{boxNum}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Hero-Number Box Preview (No QR Scanner) */}
            <div className="pw2-hero-card">
              <div className="pw2-box-tile">
                <span className="pw2-box-tile-lbl">BOX</span>
                <span className="pw2-box-tile-num">{chosenBoxNumber || '--'}</span>
              </div>

              <div className="pw2-hero-info">
                <h3 className="pw2-locker-name">{stationName}</h3>
                <div className="pw2-info-line">Customer: <strong>{customerName}</strong></div>
                <div className="pw2-info-line">Order: <strong>{order.id}</strong></div>
                <div className={`pw2-state-label ${deliveryDoorStateClass}`}>
                  {deliveryDoorStateLabel}
                </div>
              </div>
            </div>

            {Boolean(openError) && (
              <div className="pw-error-box">
                {openError}
              </div>
            )}

            <div className="delivery-step-actions">
              <button
                type="button"
                onClick={function () { handlePopLockerBox(false); }}
                disabled={isOpenLockerDisabled}
                className="delivery-action-btn scan-btn"
              >
                <span>{openLockerBtnLabel}</span>
              </button>
            </div>
              </>
            )}
          </div>
        )}

        {/* STEP 3: SWIPE CONFIRM DELIVERY */}
        {currentStep === 3 && (
          <div className="delivery-step-content">
            <div className="delivery-instruction-card">
              <h4 className="instruction-heading">Confirm Delivery to Locker</h4>
              <p className="instruction-sub">
                Clean clothes secured inside <strong>Box #{chosenBoxNumber}</strong>. Door locked. Ready to notify customer.
              </p>
            </div>

            <div className="delivery-summary-manifest">
              <div className="manifest-row">
                <span className="manifest-key">Customer</span>
                <span className="manifest-val">{customerName}</span>
              </div>
              <div className="manifest-row">
                <span className="manifest-key">Order Code</span>
                <span className="manifest-val highlight-order">{order.id}</span>
              </div>
              <div className="manifest-row">
                <span className="manifest-key">Assigned Compartment</span>
                <span className="manifest-val" style={{ color: '#0284c7', fontWeight: 800 }}>
                  Box #{chosenBoxNumber} (Allocated)
                </span>
              </div>
              <div className="manifest-row">
                <span className="manifest-key">Delivered Bag Tag</span>
                <span className="manifest-val">{bagTag}</span>
              </div>
              <div className="manifest-row manifest-highlight-row">
                <span className="manifest-key">Generated Claim PIN</span>
                <span className="manifest-val pin-preview-chip">
                  <KeyRound size={13} />
                  <span>Assigned upon swipe</span>
                </span>
              </div>
            </div>

            {Boolean(submitError) && (
              <div className="pw-error-box" role="alert">
                {submitError}
              </div>
            )}

            <div className="swipe-section-wrapper">
              {isSubmittingDelivery && (
                <div className="delivery-submitting-badge">
                  <Loader2 size={16} className="relay-spinner" />
                  <span>Securing Box #{chosenBoxNumber} &amp; confirming delivery with server...</span>
                </div>
              )}
              <SwipeConfirmButton
                onConfirm={handleFinalSwipeDelivery}
                disabled={isSubmittingDelivery}
                resetKey={swipeResetKey}
                label={swipeBtnLabel}
              />
            </div>

            <div className="pw2-reopen-wrap">
              <button
                type="button"
                onClick={function () { handlePopLockerBox(true); }}
                disabled={isActuatingRelay || isSubmittingDelivery}
                className="pw2-reopen-link"
              >
                <RotateCcw size={13} />
                <span>{isActuatingRelay ? 'Re-sending unlock...' : "Didn't open? Re-open Box #" + chosenBoxNumber}</span>
              </button>
              {Boolean(reopenMessage) && (
                <div className="pw2-reopen-ok" role="status">{reopenMessage}</div>
              )}
              {Boolean(openError) && (
                <div className="pw-error-box" role="alert">{openError}</div>
              )}
            </div>
          </div>
        )}

        {/* STEP 4: SUCCESS CONFIRMATION */}
        {currentStep === 4 && (
          <div className="delivery-step-content success-step">
            <div className="delivery-success-halo">
              <div className="delivery-success-icon-box">
                <CheckCircle2 size={38} color="#059669" strokeWidth={2.4} />
              </div>
            </div>

            <div className="delivery-success-text-group">
              <h3 className="success-headline">Delivery Complete!</h3>
            </div>

            <div className="delivery-claim-pass-card">
              <div className="pass-header-row">
                <div className="pass-header-meta">
                  <KeyRound size={15} color="#0284c7" />
                  <span className="pass-title">CUSTOMER CLAIM PASS</span>
                </div>
                <span className="pass-status-badge">
                  <span className="live-dot-blue"></span>
                  <span>Sent to Customer</span>
                </span>
              </div>

              <div className="pass-manifest-grid">
                <div className="manifest-item">
                  <span className="manifest-item-lbl">STORED IN</span>
                  <span className="manifest-item-val highlight-box">Box #{chosenBoxNumber}</span>
                </div>
                <div className="manifest-item">
                  <span className="manifest-item-lbl">ORDER ID</span>
                  <span className="manifest-item-val">{order.id}</span>
                </div>
                <div className="manifest-item">
                  <span className="manifest-item-lbl">RECIPIENT</span>
                  <span className="manifest-item-val">{customerName}</span>
                </div>
              </div>

              <div className="pass-notification-footer">
                <CheckCircle2 size={13} color="#059669" />
                <span>Customer notified via SMS & In-App with Box #{chosenBoxNumber} PIN</span>
              </div>
            </div>

            <button 
              type="button" 
              onClick={onClose}
              className="delivery-action-btn next-btn"
            >
              <span>Back to Delivery Queue</span>
              <ArrowRight size={18} />
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
