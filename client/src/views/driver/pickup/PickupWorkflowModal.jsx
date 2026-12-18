import React, { useState, useEffect } from 'react';
import { 
  X, 
  Camera, 
  QrCode, 
  Barcode, 
  Unlock, 
  Lock, 
  CheckCircle2, 
  Flashlight, 
  ArrowRight, 
  RotateCcw,
  Sparkles,
  Package,
  MapPin,
  Clock,
  Keyboard,
  Loader2
} from 'lucide-react';
import { SwipeConfirmButton } from '../common/SwipeConfirmButton';
import { collectOrder, requestRemoteOpenBox } from '../../../services/api';
import './PickupWorkflowModal.css';

// ==============================================================================
// REACT COMPONENT: PickupWorkflowModal
// Field-operations multi-step pickup workflow:
//   Step 1: Scan Locker Compartment QR (actuates solenoid relay to pop open Box)
//   Step 2: Scan Laundry Bag Barcode Tag (attaches tracked tag to dirty clothes)
//   Step 3: "Swipe confirm pickup" (moves order to van transit)
// ==============================================================================
export function PickupWorkflowModal(props) {
  // Vanilla JS Analogy: Props are function arguments (function Modal(props)).
  // We extract them explicitly into local constants rather than dense destructuring.
  const isOpen = props.isOpen;
  const onClose = props.onClose;
  const order = props.order;
  const onConfirmPickup = props.onConfirmPickup;

  // Vanilla JS Analogy: useState is like declaring 'let currentStep = 1'.
  // Calling setCurrentStep(2) updates the value and instructs React to re-render the UI.
  const [currentStep, setCurrentStep] = useState(1);
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [compartmentUnlocked, setCompartmentUnlocked] = useState(false);
  const [scannedBagTag, setScannedBagTag] = useState('');
  const [isActuatingRelay, setIsActuatingRelay] = useState(false);
  const [openError, setOpenError] = useState('');
  const [reopenMessage, setReopenMessage] = useState('');
  const [inputMethod, setInputMethod] = useState('scan'); // 'scan' | 'manual'
  const [manualTagInput, setManualTagInput] = useState('');
  const [isSubmittingPickup, setIsSubmittingPickup] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [swipeResetKey, setSwipeResetKey] = useState(0);

  useEffect(function () {
    if (isOpen) {
      setCurrentStep(1);
      setCompartmentUnlocked(false);
      setIsActuatingRelay(false);
      setFlashlightOn(false);
      setOpenError('');
      setReopenMessage('');
      setSubmitError('');
      setIsSubmittingPickup(false);
      setSwipeResetKey(function (prev) { return prev + 1; });
      setInputMethod('scan');

      let tagNumber = '8821';
      if (order && order.id) {
        const digits = order.id.replace(/\D/g, '');
        if (digits.length >= 4) {
          tagNumber = digits.slice(-4);
        }
      }
      const initialTag = 'BAG-' + tagNumber;
      setScannedBagTag(initialTag);
      setManualTagInput(initialTag);
    }
  }, [isOpen, order]);

  // Auto-advance from Step 1 (unlock success) to Step 2 (tag bag) after 1.8 seconds.
  // Like setTimeout() in Vanilla JS; returning clearTimeout() cancels it if the rider closes or skips early.
  useEffect(function () {
    if (!isOpen || !compartmentUnlocked || currentStep !== 1) {
      return;
    }
    const timer = setTimeout(function () {
      setCurrentStep(2);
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

  // Locker & Order attributes (no guessed box number fallback)
  let targetBox = '';
  if (order.dropoff_box_number) {
    targetBox = String(order.dropoff_box_number).padStart(2, '0');
  } else if (order.compartment_number) {
    targetBox = String(order.compartment_number).padStart(2, '0');
  } else if (order.lockerNumber) {
    targetBox = String(order.lockerNumber).padStart(2, '0');
  }

  let stationName = order.stationName || 'Locker Station';
  let targetStationId = order.stationId || order.station_id || '';
  let customerName = order.customerName || order.customer_name || 'Customer';

  // ============================================================================
  // STEP 1 HANDLER: Send Remote Open Command to Locker SDK
  // ============================================================================
  async function handleOpenLocker(isReopen) {
    if (isActuatingRelay) return;
    setOpenError('');
    setReopenMessage('');
    setIsActuatingRelay(true);

    try {
      if (!targetStationId) {
        throw new Error('Missing station ID for this locker order.');
      }
      if (!targetBox) {
        throw new Error('Missing compartment box number for this locker order.');
      }
      await requestRemoteOpenBox(targetStationId, targetBox, order.id);
      setCompartmentUnlocked(true);
      if (isReopen === true) {
        setReopenMessage('Unlock signal re-sent to Box #' + targetBox + '.');
      }
    } catch (err) {
      setOpenError(err.message || 'Unable to send unlock command to locker.');
    } finally {
      setIsActuatingRelay(false);
    }
  }

  function handleProceedToBagScan() {
    setOpenError('');
    setReopenMessage('');
    setCurrentStep(2);
  }

  // ============================================================================
  // STEP 2 HANDLER: Scan Laundry Bag Tag / Barcode & Manual Entry
  // ============================================================================
  function handleScanBagTag() {
    // Advance to Step 3: Swipe to Confirm
    setCurrentStep(3);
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
        handleScanBagTag();
      }
    }
  }

  function getOptionTabClass(methodName) {
    if (inputMethod === methodName) {
      return 'bag-option-tab active';
    }
    return 'bag-option-tab';
  }

  // ============================================================================
  // STEP 3 HANDLER: Swipe to Confirm Pickup
  // ============================================================================
  async function handleFinalSwipeConfirm() {
    if (isSubmittingPickup) {
      return;
    }

    setSubmitError('');
    setIsSubmittingPickup(true);

    try {
      if (onConfirmPickup) {
        await onConfirmPickup(order, scannedBagTag);
      } else {
        await collectOrder(order.id);
      }
      setCurrentStep(4);
    } catch (err) {
      const errorMessage =
        (err && err.message) || 'Unable to confirm pickup with server. Please try again.';
      setSubmitError(errorMessage);
      setSwipeResetKey(function (prev) {
        return prev + 1;
      });
    } finally {
      setIsSubmittingPickup(false);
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
      return 'stepper-pill step-done';
    }
    return 'stepper-pill';
  }

  function getStepLineClass(stepNum) {
    if (currentStep >= stepNum) {
      return 'stepper-line line-done';
    }
    return 'stepper-line';
  }

  let displayTag = '—';
  if (scannedBagTag && scannedBagTag.trim().length > 0) {
    displayTag = scannedBagTag;
  }

  let isConfirmDisabled = false;
  let confirmBtnText = 'Confirm & Scan Tag #' + displayTag;

  if (inputMethod === 'manual') {
    if (!scannedBagTag || scannedBagTag.trim().length === 0) {
      isConfirmDisabled = true;
      confirmBtnText = 'Enter Bag Barcode to Continue';
    } else {
      confirmBtnText = 'Confirm Tag #' + displayTag;
    }
  } else {
    if (!scannedBagTag || scannedBagTag.trim().length === 0) {
      isConfirmDisabled = true;
      confirmBtnText = 'Align Barcode in Viewfinder';
    } else {
      confirmBtnText = 'Confirm & Scan Tag #' + displayTag;
    }
  }

  let doorStateClass = 'locked';
  let doorStateLabel = 'Locked';
  if (isActuatingRelay) {
    doorStateClass = 'opening';
    doorStateLabel = 'Unlocking door...';
  } else if (compartmentUnlocked) {
    doorStateClass = 'open';
    doorStateLabel = 'Door Opened';
  }

  let swipeConfirmLabel = 'Swipe confirm pickup';
  if (isSubmittingPickup) {
    swipeConfirmLabel = 'Confirming pickup...';
  }

  return (
    <div className="pickup-modal-overlay">
      <div className="pickup-modal-container">
        
        {/* ------------------------------------------------------------- */}
        {/* MODAL HEADER                                                  */}
        {/* ------------------------------------------------------------- */}
        <div className="pw2-topbar">
          <span className="pw2-step-tag">
            {currentStep <= 3 ? `STEP ${currentStep} OF 3` : 'COMPLETED'}
          </span>
          <button type="button" onClick={onClose} className="pw2-close-link">
            Close
          </button>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* STEP 1: OPEN LOCKER COMPARTMENT                               */}
        {/* ------------------------------------------------------------- */}
        {currentStep === 1 && (
          <div className="pw2-content">
            {!compartmentUnlocked ? (
              <>
                <div className="pw2-hero-card">
                  <div className="pw2-box-tile">
                    <span className="pw2-box-tile-lbl">BOX</span>
                    <span className="pw2-box-tile-num">{targetBox || '--'}</span>
                  </div>

                  <div className="pw2-hero-info">
                    <h3 className="pw2-locker-name">{stationName}</h3>
                    <div className="pw2-info-line">Customer: <strong>{customerName}</strong></div>
                    <div className="pw2-info-line">Order: <strong>{order.id}</strong></div>
                    <div className={`pw2-state-label ${doorStateClass}`}>
                      {doorStateLabel}
                    </div>
                  </div>
                </div>

                {Boolean(openError) && (
                  <div className="pw-error-box">
                    {openError}
                  </div>
                )}

                <div className="pw2-footer">
                  <button type="button" onClick={onClose} className="pw2-btn-secondary">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={function () { handleOpenLocker(false); }}
                    disabled={isActuatingRelay}
                    className="pw2-btn-primary"
                  >
                    {isActuatingRelay ? 'Opening...' : 'Open Locker'}
                  </button>
                </div>
              </>
            ) : (
              <div className="pw2-unlock-success" role="status" aria-live="polite">
                <div className="pw2-unlock-success-icon">
                  <CheckCircle2 size={32} color="#16a34a" strokeWidth={2.4} />
                </div>
                <h3 className="pw2-unlock-success-title">Box #{targetBox} Unlocked</h3>
                <p className="pw2-unlock-success-sub">
                  Unlock signal sent to kiosk. Opening bag tagging...
                </p>
                <button
                  type="button"
                  onClick={handleProceedToBagScan}
                  className="pw2-skip-link"
                >
                  Continue now
                </button>
              </div>
            )}
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STEP 2: SCAN LAUNDRY BAG BARCODE / TAG                        */}
        {/* ------------------------------------------------------------- */}
        {currentStep === 2 && (
          <div className="pickup-step-content">
            <div className="step-instruction-card">
              <h4 className="instruction-heading">Scan Laundry Bag Barcode</h4>
              <p className="instruction-sub">
                Take the customer laundry from <strong>Box #{targetBox}</strong>, put it inside a Grab 'n Go van bag, and tag it using camera scan or manual entry.
              </p>
            </div>

            {/* Option Switcher: Choose Scan Barcode OR Manual Input */}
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

            {/* OPTION A: Barcode Camera Viewfinder */}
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
                      <span className="barcode-tag-label">{displayTag}</span>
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

            {/* OPTION B: Manual Barcode Input Card */}
            {inputMethod === 'manual' && (
              <div className="manual-barcode-input-card">
                <div className="manual-input-header-row">
                  <div className="manual-input-label-meta">
                    <Keyboard size={14} color="#ea580c" />
                    <span className="manual-field-label">Bag Barcode / Tag #</span>
                  </div>
                  <span className="manual-field-hint">Type printed barcode</span>
                </div>

                <div className="manual-input-box-wrapper">
                  <Barcode size={18} className="manual-input-icon" />
                  <input
                    type="text"
                    className="manual-barcode-input"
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
                      aria-label="Clear barcode input"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <p className="manual-input-hint-row">
                  Enter the alphanumeric tag code printed beneath the laundry bag barcode.
                </p>
              </div>
            )}

            {/* Scanned Tag Info Box */}
            <div className="bag-association-card">
              <div className="bag-card-header">
                <Package size={16} color="#ea580c" />
                <span>Van Tag Association</span>
              </div>
              <div className="association-pair-row">
                <div className="pair-node">
                  <span className="pair-lbl">SOURCE COMPARTMENT</span>
                  <span className="pair-val">Box #{targetBox}</span>
                </div>
                <div className="pair-arrow">→</div>
                <div className="pair-node">
                  <span className="pair-lbl">ASSIGNED BAG TAG</span>
                  <span className="pair-val highlight-tag">{displayTag}</span>
                </div>
              </div>
            </div>

            {/* Step 2 Action */}
            <div className="pickup-step-actions">
              <button 
                type="button" 
                onClick={handleScanBagTag}
                disabled={isConfirmDisabled}
                className="driver-action-btn scan-btn"
              >
                <Barcode size={18} />
                <span>{confirmBtnText}</span>
              </button>

              <div className="pw2-reopen-wrap">
                <button
                  type="button"
                  onClick={function () { handleOpenLocker(true); }}
                  disabled={isActuatingRelay}
                  className="pw2-reopen-link"
                >
                  <RotateCcw size={13} />
                  <span>{isActuatingRelay ? 'Re-sending unlock...' : "Didn't open? Re-open Box #" + targetBox}</span>
                </button>
                {Boolean(reopenMessage) && (
                  <div className="pw2-reopen-ok" role="status">{reopenMessage}</div>
                )}
                {Boolean(openError) && (
                  <div className="pw-error-box" role="alert">{openError}</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STEP 3: SWIPE CONFIRM PICKUP                                  */}
        {/* ------------------------------------------------------------- */}
        {currentStep === 3 && (
          <div className="pickup-step-content">
            <div className="step-instruction-card">
              <h4 className="instruction-heading">Confirm Van Intake</h4>
              <p className="instruction-sub">
                Locker door closed. Ready to move order into van transit.
              </p>
            </div>

            {/* Order Verification Summary Card */}
            <div className="pickup-summary-manifest">
              <div className="manifest-row">
                <span className="manifest-key">Customer</span>
                <span className="manifest-val">{customerName}</span>
              </div>
              <div className="manifest-row">
                <span className="manifest-key">Order ID</span>
                <span className="manifest-val highlight-order">{order.id}</span>
              </div>
              <div className="manifest-row">
                <span className="manifest-key">Source Locker</span>
                <span className="manifest-val">Box #{targetBox}</span>
              </div>
              <div className="manifest-row manifest-highlight-row">
                <span className="manifest-key">Laundry Bag Tag</span>
                <span className="manifest-val bag-tag-chip">{scannedBagTag}</span>
              </div>
            </div>

            {Boolean(submitError) && (
              <div className="pw-error-box" role="alert">
                {submitError}
              </div>
            )}

            {/* Interactive Swipe Button */}
            <div className="swipe-section-wrapper">
              {isSubmittingPickup && (
                <div className="pw-submitting-badge">
                  <Loader2 size={16} className="relay-spinner" />
                  <span>Confirming pickup with server...</span>
                </div>
              )}
              <SwipeConfirmButton
                onConfirm={handleFinalSwipeConfirm}
                disabled={isSubmittingPickup}
                resetKey={swipeResetKey}
                label={swipeConfirmLabel}
              />
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------- */}
        {/* STEP 4: SUCCESS CONFIRMATION                                  */}
        {/* ------------------------------------------------------------- */}
        {currentStep === 4 && (
          <div className="pickup-step-content success-step">
            <div className="success-badge-circle">
              <CheckCircle2 size={54} color="#10b981" />
            </div>

            <h3 className="success-title">Pickup Confirmed!</h3>
            <p className="success-sub">
              Order <strong>{order.id}</strong> from <strong>Box #{targetBox}</strong> is safely tagged as <strong>{scannedBagTag}</strong> and loaded into Van Transit.
            </p>

            <button 
              type="button" 
              onClick={onClose}
              className="driver-action-btn next-btn"
            >
              <span>Back to Route Queue</span>
              <ArrowRight size={18} />
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
