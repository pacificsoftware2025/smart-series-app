import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Link2,
  Unlink,
  Radio,
  Cpu,
  Building2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  Search,
  RefreshCw,
  Loader2
} from 'lucide-react';
import {
  sendPairingRequest,
  fetchPairingStatus,
  fetchStationCompartments,
  fetchLockerStations,
  unbindLockerStation
} from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import './LaundryLockerBindingTab.css';

// ==============================================================================
// REACT COMPONENT: LaundryLockerBindingTab
// Enterprise SaaS Kiosk Hardware Provisioning & Station Binding Workbench:
// - Remote pairing request from Central Office to unprovisioned kiosk hardware
// - Live hardware telemetry inspection
// - Branch assignment, PostgreSQL fleet registration, and Station Unbinding
// - Strictly zero emojis across all UI states and feedback messages
// ==============================================================================
export function LaundryLockerBindingTab(props) {
  const onNavigateToMonitoring = props.onNavigateToMonitoring;
  const onFleetChanged = props.onFleetChanged;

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

  let operatorName = 'Operator';
  if (user && user.name) {
    operatorName = user.name;
  }

  // Machine ID input (e.g. SLL-12901 or SLL-61209)
  const [stationIdInput, setStationIdInput] = useState('');
  const [stationName, setStationName] = useState('');
  const [address, setAddress] = useState('');
  const [branchTag, setBranchTag] = useState('Pasay Metro');

  // Telemetry inspection state
  const [inspectedStation, setInspectedStation] = useState(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState(null);

  // Pairing transmission state: 'IDLE' | 'PENDING' | 'SUCCESS' | 'EXPIRED' | 'DECLINED'
  const [pairingState, setPairingState] = useState('IDLE');
  const [pairingCode, setPairingCode] = useState(null);
  const [countdown, setCountdown] = useState(60);
  const [isSendingRequest, setIsSendingRequest] = useState(false);
  const [pairingError, setPairingError] = useState(null);

  // Registered Fleet List & Unbind state
  const [fleetStations, setFleetStations] = useState([]);
  const [fleetSearch, setFleetSearch] = useState('');
  const [isLoadingFleet, setIsLoadingFleet] = useState(true);
  const [confirmUnbindId, setConfirmUnbindId] = useState(null);
  const [isUnbinding, setIsUnbinding] = useState(false);
  const [unbindError, setUnbindError] = useState('');
  const [unbindSuccessMsg, setUnbindSuccessMsg] = useState('');

  const pollIntervalRef = useRef(null);
  const countdownIntervalRef = useRef(null);

  // 1. Load registered fleet stations on mount
  const loadFleet = useCallback(async () => {
    setIsLoadingFleet(true);
    try {
      const stations = await fetchLockerStations(operatorId);
      if (Array.isArray(stations)) {
        setFleetStations(stations);
      }
    } catch (err) {
      console.warn('[Binding] Error loading fleet stations:', err);
    } finally {
      setIsLoadingFleet(false);
    }
  }, [operatorId]);

  useEffect(() => {
    loadFleet();
  }, [loadFleet]);

  // Clean up polling intervals on unmount
  useEffect(() => {
    const normalizedInputId = stationIdInput.trim().toUpperCase();
  const isAlreadyBoundStation = Boolean(
    (inspectedStation &&
      inspectedStation.stationId === normalizedInputId &&
      inspectedStation.bindingStatus === 'BOUND_ACTIVE') ||
      fleetStations.some(
        (s) => s.id && s.id.toUpperCase() === normalizedInputId && s.binding_status === 'BOUND_ACTIVE'
      )
  );

  return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    };
  }, []);

  // Helper: Validates Machine / Hardware Locker ID format
  function validateMachineId(id) {
    if (!id || !id.trim()) {
      return 'Please enter a Machine ID (e.g. SLL-12901 or CMH-01).';
    }
    const clean = id.trim();
    if (clean.includes('@') || clean.includes(' ') || clean.includes('.')) {
      return 'Invalid Machine ID format. Must be an alphanumeric hardware code (e.g. SLL-12901 or CMH-01), not an email address or sentence.';
    }
    const regex = /^[A-Za-z0-9]+(-[A-Za-z0-9]+)*$/;
    if (!regex.test(clean) || clean.length < 3 || clean.length > 25) {
      return 'Invalid Machine ID format. Must contain 3-25 alphanumeric characters and hyphens only (e.g. SLL-12901, CMH-01).';
    }
    return null;
  }

  // 2. Query/Inspect Station Telemetry
  async function handleInspectStation() {
    const cleanId = stationIdInput.trim().toUpperCase();
    const formatError = validateMachineId(cleanId);
    if (formatError) {
      setInspectError(formatError);
      setInspectedStation(null);
      return;
    }

    setIsInspecting(true);
    setInspectError(null);
    setPairingState('IDLE');

    try {
      const [statusRes, comps] = await Promise.all([
        fetchPairingStatus(cleanId),
        fetchStationCompartments(cleanId),
      ]);
      
      // Strict Verification: If terminal does not exist in the database, reject
      if (statusRes.exists === false || statusRes.bindingStatus === 'UNREGISTERED') {
        setInspectedStation(null);
        setInspectError(`Machine ID "${cleanId}" was not found in the fleet. Please ensure the physical kiosk is powered on and configured with this ID.`);
        return;
      }

      // Real physical door count from database compartments table
      const realDoors = (Array.isArray(comps) && comps.length > 0)
        ? comps.length
        : (Number(statusRes.total_compartments) || Number(statusRes.totalDoors) || 16);

      setInspectedStation({
        stationId: cleanId,
        bindingStatus: statusRes.bindingStatus || statusRes.binding_status || 'UNBOUND',
        stationName: statusRes.stationName || statusRes.name || `Station ${cleanId}`,
        address: statusRes.address || 'Pending Provisioning',
        totalDoors: realDoors,
        motherboardPort: '/dev/ttyS3 (9600 Baud)',
        firmware: 'SmartLocker Android Kiosk v1.0',
      });

      if (statusRes.stationName || statusRes.name) {
        setStationName(statusRes.stationName || statusRes.name);
      } else {
        setStationName(`Locker Depot ${cleanId}`);
      }

      if (statusRes.address) {
        setAddress(statusRes.address);
      }
    } catch (err) {
      setInspectedStation(null);
      setInspectError(err.message || `Failed to verify hardware terminal "${cleanId}".`);
    } finally {
      setIsInspecting(false);
    }
  }

  // 3. Initiate Remote Pairing Handshake
  async function handleInitiateBinding() {
    let cleanId = stationIdInput.trim().toUpperCase();
    if (inspectedStation && inspectedStation.stationId) {
      cleanId = inspectedStation.stationId.trim().toUpperCase();
    }
    const formatError = validateMachineId(cleanId);
    if (formatError) {
      setPairingError(formatError);
      return;
    }

    // Prevent sending a pairing request to a station that is already bound and active
    const existingFleetStation = fleetStations.find(
      (s) => s.id && s.id.toUpperCase() === cleanId && s.binding_status === 'BOUND_ACTIVE'
    );
    if (
      (inspectedStation &&
        inspectedStation.stationId === cleanId &&
        inspectedStation.bindingStatus === 'BOUND_ACTIVE') ||
      existingFleetStation
    ) {
      setPairingError(`Station ${cleanId} is already bound and active. Unbind it first before sending a new pairing request.`);
      return;
    }

    let nameToUse = 'Station ' + cleanId;
    if (inspectedStation && inspectedStation.stationName) {
      nameToUse = inspectedStation.stationName;
    } else if (stationName && stationName.trim()) {
      nameToUse = stationName.trim();
    }

    let addressToUse = 'Level 1 Main Entrance';
    if (inspectedStation && inspectedStation.address) {
      addressToUse = inspectedStation.address;
    } else if (address && address.trim()) {
      addressToUse = address.trim();
    }

    setIsSendingRequest(true);
    setPairingError(null);

    try {
      const res = await sendPairingRequest({
        stationId: cleanId,
        stationName: nameToUse,
        address: addressToUse,
        branchTag: branchTag,
        totalDoors: (inspectedStation && inspectedStation.totalDoors) || 4,
        operatorId: operatorId || 1,
        operatorName: operatorName || 'Carlos Test',
      });

      const assignedCode = res.data?.pairing_code || '849201';
      setPairingCode(assignedCode);
      setPairingState('PENDING');
      setCountdown(60);

      // Start 60-second countdown
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(countdownIntervalRef.current);
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
            setPairingState('EXPIRED');
            return 0;
          }
          return prev - 1;
        });
      }, 1000);

      // Start polling pairing status every 2.5 seconds
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = setInterval(async () => {
        try {
          const pollRes = await fetchPairingStatus(cleanId);
          if (pollRes.bindingStatus === 'BOUND_ACTIVE') {
            clearInterval(pollIntervalRef.current);
            clearInterval(countdownIntervalRef.current);
            setPairingState('SUCCESS');
            setUnbindSuccessMsg('');
            loadFleet();
            if (onFleetChanged) {
              onFleetChanged();
            }
          } else if (pollRes.bindingStatus === 'DECLINED') {
            clearInterval(pollIntervalRef.current);
            clearInterval(countdownIntervalRef.current);
            setPairingState('DECLINED');
          }
        } catch (pollErr) {
          console.warn('[Binding] Polling error:', pollErr);
        }
      }, 2500);

    } catch (err) {
      setPairingError(err.message || 'Failed to transmit pairing request.');
      setPairingState('IDLE');
    } finally {
      setIsSendingRequest(false);
    }
  }

  // 4. Unbind a Bound Station & Reset Kiosk to "Generate Locker ID"
  async function handleConfirmUnbind(stationIdToUnbind) {
    if (!stationIdToUnbind || isUnbinding) {
      return;
    }

    setIsUnbinding(true);
    setUnbindError('');
    setUnbindSuccessMsg('');

    try {
      await unbindLockerStation(stationIdToUnbind, operatorId);
      setConfirmUnbindId(null);

      // Clear local preview/pairing banner if it belonged to this unbound station
      if (inspectedStation && inspectedStation.stationId === stationIdToUnbind) {
        setInspectedStation(null);
        setPairingState('IDLE');
        setStationIdInput('');
      }

      setUnbindSuccessMsg(
        'Station ' + stationIdToUnbind + ' has been unbound. The physical kiosk has returned to Generate Locker ID setup.'
      );

      await loadFleet();
      if (onFleetChanged) {
        onFleetChanged();
      }
    } catch (err) {
      if (err && err.message) {
        setUnbindError(err.message);
      } else {
        setUnbindError('Failed to unbind locker station.');
      }
    } finally {
      setIsUnbinding(false);
    }
  }

  function renderStationStatusBadge(statusValue) {
    if (statusValue === 'BOUND_ACTIVE') {
      return (
        <span className="binding-badge binding-badge-emerald">
          <span className="binding-badge-dot binding-badge-dot-emerald" />
          Connected
        </span>
      );
    }
    return (
      <span className="binding-badge binding-badge-amber">
        <span className="binding-badge-dot binding-badge-dot-amber" />
        Unbound
      </span>
    );
  }

  function renderUnbindSubmitLabel() {
    if (isUnbinding) {
      return (
        <>
          <Loader2 size={13} className="animate-spin" />
          <span>Unbinding...</span>
        </>
      );
    }
    return <span>Confirm Unbind</span>;
  }

  // Filtered fleet list
  const filteredFleet = fleetStations.filter((s) => {
    if (!fleetSearch.trim()) return true;
    const q = fleetSearch.toLowerCase();
    return (
      (s.id && s.id.toLowerCase().includes(q)) ||
      (s.name && s.name.toLowerCase().includes(q)) ||
      (s.address && s.address.toLowerCase().includes(q))
    );
  });

  const normalizedInputId = stationIdInput.trim().toUpperCase();
  const isAlreadyBoundStation = Boolean(
    (inspectedStation &&
      inspectedStation.stationId === normalizedInputId &&
      inspectedStation.bindingStatus === 'BOUND_ACTIVE') ||
      fleetStations.some(
        (s) => s.id && s.id.toUpperCase() === normalizedInputId && s.binding_status === 'BOUND_ACTIVE'
      )
  );

  return (
    <div className="binding-container">

      {/* HEADER */}
      <div className="binding-header">
        <div className="binding-header-left">
          <h2 className="binding-header-title">Locker Binding</h2>
          <p className="binding-header-sub">
            Connect new lockers and manage your active locations.
          </p>
        </div>

        <button
          type="button"
          onClick={loadFleet}
          className="binding-btn-refresh"
          disabled={isLoadingFleet}
        >
          {isLoadingFleet && <Loader2 size={13} className="animate-spin" />}
          <span>{isLoadingFleet ? 'Refreshing...' : 'Refresh'}</span>
        </button>
      </div>

      {/* SECTION 1: HORIZONTAL PAIR A NEW LOCKER BAR */}
      <div className="binding-card">
        <div className="binding-pair-bar">
          <div className="binding-pair-intro">
            <h3 className="binding-card-title">Pair a New Locker</h3>
            <p className="binding-card-sub">
              Enter the locker code shown on the kiosk screen, check it, then send a pairing request.
            </p>
          </div>

          <div className="binding-pair-controls">
            <input
              id="locker-code-input"
              type="text"
              value={stationIdInput}
              onChange={(e) => {
                setStationIdInput(e.target.value.toUpperCase());
                setPairingError(null);
              }}
              placeholder="Locker code (e.g. SLL-12901)"
              className="binding-input"
            />
            <button
              type="button"
              onClick={handleInspectStation}
              className="binding-btn-secondary"
              disabled={isInspecting || !stationIdInput.trim()}
            >
              {isInspecting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Checking...</span>
                </>
              ) : (
                <span>Check Locker</span>
              )}
            </button>
            {pairingState !== 'PENDING' && pairingState !== 'SUCCESS' && !isAlreadyBoundStation && (
              <button
                type="button"
                onClick={handleInitiateBinding}
                className="binding-btn-primary"
                disabled={isSendingRequest || !stationIdInput.trim()}
              >
                {isSendingRequest ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Sending...</span>
                  </>
                ) : (
                  <span>Send Pairing Request</span>
                )}
              </button>
            )}
          </div>
        </div>

        {inspectError && (
          <p className="binding-inline-error">{inspectError}</p>
        )}

        {pairingError && (
          <p className="binding-inline-error">{pairingError}</p>
        )}

        {/* Compact Horizontal Locker Info Strip */}
        {inspectedStation && (
          <div className="binding-preview-strip">
            <div className="binding-preview-strip-item">
              <span className="binding-telemetry-label">Locker Code</span>
              <span className="binding-telemetry-val binding-mono">{inspectedStation.stationId}</span>
            </div>
            <div className="binding-preview-strip-item">
              <span className="binding-telemetry-label">Name</span>
              <span className="binding-telemetry-val">{inspectedStation.stationName}</span>
            </div>
            <div className="binding-preview-strip-item">
              <span className="binding-telemetry-label">Location</span>
              <span className="binding-telemetry-val">{inspectedStation.address}</span>
            </div>
            <div className="binding-preview-strip-item">
              <span className="binding-telemetry-label">Doors</span>
              <span className="binding-telemetry-val">{inspectedStation.totalDoors} Doors</span>
            </div>
            <div className="binding-preview-strip-status">
              {renderStationStatusBadge(inspectedStation.bindingStatus)}
            </div>
          </div>
        )}

        {/* Pairing State Banners */}
        {pairingState === 'PENDING' && (
          <div className="binding-banner binding-banner-pending">
            <div className="binding-banner-head">
              <Loader2 size={15} className="animate-spin" />
              <span>Waiting for Confirmation</span>
              <span className="binding-code-pill">Code: {pairingCode}</span>
            </div>
            <p className="binding-banner-body">
              Approve the pairing request on the locker screen to finish setup. Expires in <strong>{countdown}s</strong>
            </p>
          </div>
        )}

        {pairingState === 'SUCCESS' && (
          <div className="binding-banner binding-banner-success">
            <div className="binding-banner-row">
              <div>
                <div className="binding-banner-head">
                  <span>Locker Connected</span>
                </div>
                <p className="binding-banner-body">
                  Locker {inspectedStation?.stationId} is now connected and ready to use.
                </p>
              </div>
              {onNavigateToMonitoring && (
                <button
                  type="button"
                  onClick={() => onNavigateToMonitoring(inspectedStation?.stationId)}
                  className="binding-btn-secondary"
                >
                  <span>View Locker Doors</span>
                  <ArrowRight size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        {pairingState === 'EXPIRED' && (
          <div className="binding-banner binding-banner-error">
            <div className="binding-banner-head">
              <span>Pairing Timed Out</span>
            </div>
            <p className="binding-banner-body">
              The locker did not confirm within 60 seconds. Make sure the locker is online and try again.
            </p>
          </div>
        )}

        {pairingState === 'DECLINED' && (
          <div className="binding-banner binding-banner-error">
            <div className="binding-banner-head">
              <span>Locker Binding Declined</span>
            </div>
            <p className="binding-banner-body">
              The pairing request was declined on the locker screen. Verify the Locker Code and try again if needed.
            </p>
          </div>
        )}

        {pairingState !== 'PENDING' && pairingState !== 'SUCCESS' && isAlreadyBoundStation && (
          <div className="binding-banner binding-banner-pending">
            <div className="binding-banner-head">
              <span>Already Connected</span>
            </div>
            <p className="binding-banner-body">
              {normalizedInputId} is already connected and active. Unbind it from Connected Lockers below if you want to pair it again.
            </p>
          </div>
        )}
      </div>

      {/* SECTION 2: CONNECTED LOCKERS TABLE */}
      <div className="binding-card">
        <div className="binding-fleet-toolbar">
          <div className="binding-fleet-title-group">
            <h3 className="binding-card-title">Connected Lockers</h3>
            <span className="binding-count-pill">
              {fleetStations.length} {fleetStations.length === 1 ? 'Locker' : 'Lockers'}
            </span>
          </div>

          <div className="fleet-search-box">
            <Search size={14} className="fleet-search-icon" />
            <input
              type="text"
              value={fleetSearch}
              onChange={(e) => setFleetSearch(e.target.value)}
              placeholder="Search by locker code, name, or branch..."
              className="fleet-search-input"
            />
          </div>
        </div>

        {/* Unbind Feedback Banners */}
        {unbindSuccessMsg !== '' && (
          <div className="binding-banner binding-banner-success">
            <div className="binding-banner-head">
              <span>Locker Unbound</span>
            </div>
            <p className="binding-banner-body">{unbindSuccessMsg}</p>
          </div>
        )}

        {unbindError !== '' && (
          <div className="binding-banner binding-banner-error">
            <div className="binding-banner-head">
              <span>Unbind Failed</span>
            </div>
            <p className="binding-banner-body">{unbindError}</p>
          </div>
        )}

        {/* Table */}
        {isLoadingFleet ? (
          <div className="fleet-empty-state">
            <Loader2 size={15} className="animate-spin" />
            <span>Loading lockers...</span>
          </div>
        ) : filteredFleet.length === 0 ? (
          <div className="fleet-empty-state">
            <span>No lockers found.</span>
          </div>
        ) : (
          <div className="fleet-table-wrap">
            <table className="fleet-table">
              <thead>
                <tr>
                  <th>Locker Code</th>
                  <th>Name</th>
                  <th>Doors</th>
                  <th>Status</th>
                  <th className="fleet-th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredFleet.map(function (st) {
                  const isConfirmingThis = confirmUnbindId === st.id;
                  const stationDisplayName = st.name || 'Unnamed Locker';
                  const compartmentTotal = st.total_compartments || 16;

                  return (
                    <React.Fragment key={st.id}>
                      <tr className="fleet-tr">
                        <td>
                          <span className="fleet-station-code">{st.id}</span>
                        </td>
                        <td>
                          <span className="fleet-station-name">{stationDisplayName}</span>
                        </td>
                        <td>
                          <span className="fleet-station-doors">{compartmentTotal} Doors</span>
                        </td>
                        <td>{renderStationStatusBadge(st.binding_status)}</td>
                        <td className="fleet-td-actions">
                          <div className="fleet-actions-group">
                            {onNavigateToMonitoring && (
                              <button
                                type="button"
                                onClick={function () { onNavigateToMonitoring(st.id); }}
                                className="fleet-link-btn"
                              >
                                <span>View Doors</span>
                                <ArrowRight size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={function () {
                                setUnbindError('');
                                setUnbindSuccessMsg('');
                                setConfirmUnbindId(st.id);
                              }}
                              disabled={isUnbinding}
                              className="fleet-unbind-btn"
                            >
                              <span>Unbind</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isConfirmingThis && (
                        <tr className="fleet-confirm-tr">
                          <td colSpan={5}>
                            <div className="fleet-unbind-confirm-box">
                              <div>
                                <p className="fleet-unbind-confirm-title">
                                  Unbind {st.id}?
                                </p>
                                <p className="fleet-unbind-confirm-desc">
                                  This will disconnect the locker from your account and return its screen to setup mode.
                                </p>
                              </div>
                              <div className="fleet-unbind-confirm-actions">
                                <button
                                  type="button"
                                  onClick={function () { setConfirmUnbindId(null); }}
                                  disabled={isUnbinding}
                                  className="fleet-unbind-cancel-btn"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={function () { handleConfirmUnbind(st.id); }}
                                  disabled={isUnbinding}
                                  className="fleet-unbind-danger-btn"
                                >
                                  {renderUnbindSubmitLabel()}
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

    </div>
  );
}
