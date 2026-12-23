import React, { createContext, useContext, useState, useEffect } from 'react';
import { ROLES } from '../constants/roles';
import { 
  createDropoffOrder, 
  loginOperator, 
  registerOperator, 
  fetchCurrentOperatorProfile,
  loginRider,
  registerRider,
  fetchCurrentRiderProfile,
  getStoredRoleToken,
  getStoredRoleProfile,
  clearAllPortalSessions,
  clearPricingCaches,
  logoutPortalSession,
  registerAuthFailureHandler,
} from '../services/api';

// ==============================================================================
// REACT CONTEXT explained in Vanilla JS:
// In Vanilla JS:
//   window.appState = { user: null, activeOrder: null };
// The problem in Vanilla JS: updating window.appState doesn't automatically
// re-render the DOM unless you manually call render() everywhere.
//
// In React:
//   createContext() creates a shared data store. Any component that calls
//   useAuth() will automatically re-render whenever this data updates!
// ==============================================================================
const AuthContext = createContext();

export function AuthProvider(props) {
  // props.children represents all child components wrapped inside <AuthProvider>
  const children = props.children;

  // Global State for the logged-in user (null = not logged in)
  const [user, setUser] = useState(null);

  // Global State for the active laundry order (null = no order currently)
  const [activeOrder, setActiveOrder] = useState(null);

  // Global State for the active locker station/location
  const [activeLocation, setActiveLocation] = useState('Central Mall Hub');
  const [authNotice, setAuthNotice] = useState('');

  function clearAuthNotice() {
    setAuthNotice('');
  }

  // Resets user state back to null (triggers App.jsx to show LoginView).
  // Strictly validates typeof noticeMessage === 'string' so React onClick={logout}
  // can never accidentally store a click Event object into authNotice and crash LoginView.
  function logout(noticeMessage = '') {
    logoutPortalSession();
    clearAllPortalSessions();
    clearPricingCaches();
    setUser(null);
    setActiveOrder(null);
    if (typeof noticeMessage === 'string' && noticeMessage.trim() !== '') {
      setAuthNotice(noticeMessage.trim());
    } else {
      setAuthNotice('');
    }
  }

  // Helper that maps a verified Operator API record into AuthContext state
  // (Stations belong to operators via locker_stations.operator_id, not on the operator row)
  function applyOperatorSessionState(operator, token) {
    let opName = 'Operator';
    if (operator && operator.name) {
      opName = operator.name;
    }

    let initials = 'OP';
    const parts = opName.trim().split(' ');
    if (parts.length >= 2) {
      initials = (parts[0][0] + parts[1][0]).toUpperCase();
    } else if (opName.length >= 2) {
      initials = opName.substring(0, 2).toUpperCase();
    }

    let usernameToUse = '';
    if (operator && operator.username) {
      usernameToUse = operator.username;
    }

    let emailToUse = '';
    if (operator && operator.email) {
      emailToUse = operator.email;
    }

    let phoneToUse = '';
    if (operator && operator.phone) {
      phoneToUse = operator.phone;
    }

    let operatorId = null;
    if (operator && operator.id) {
      operatorId = operator.id;
    }

    let statusToUse = 'active';
    if (operator && operator.status) {
      statusToUse = operator.status;
    }

    let hotlineToUse = '';
    if (operator && operator.hotlineNumber) {
      hotlineToUse = operator.hotlineNumber;
    }

    let supportHoursToUse = '';
    if (operator && operator.supportHours) {
      supportHoursToUse = operator.supportHours;
    }

    let addressToUse = '';
    if (operator && operator.businessAddress) {
      addressToUse = operator.businessAddress;
    }

    let validUntilToUse = null;
    if (operator && operator.validUntil) {
      validUntilToUse = operator.validUntil;
    }

    setUser({
      id: operatorId,
      operatorId: operatorId,
      name: opName,
      initials: initials,
      username: usernameToUse,
      email: emailToUse,
      phone: phoneToUse,
      hotlineNumber: hotlineToUse,
      supportHours: supportHoursToUse,
      businessAddress: addressToUse,
      validUntil: validUntilToUse,
      role: ROLES.OPERATOR,
      status: statusToUse,
      token: token,
      location: 'Central Laundry Facility',
    });
  }

  function syncOperatorProfile(updatedOperator) {
    if (!updatedOperator) {
      return;
    }
    const activeToken = (user && user.token) || getStoredRoleToken('operator') || '';
    applyOperatorSessionState(updatedOperator, activeToken);
  }

  // Logs in via real Operator API (POST /api/auth/login)
  async function loginOperatorWithApi(username, password, rememberMe = true) {
    setAuthNotice('');
    const data = await loginOperator(username, password, rememberMe);
    applyOperatorSessionState(data.operator, data.token);
    return data;
  }

  // Registers via real Operator API (POST /api/auth/register)
  async function registerOperatorWithApi(params) {
    const data = await registerOperator(params);
    applyOperatorSessionState(data.operator, data.token);
    return data;
  }

  // Helper that maps a verified Rider API record into AuthContext state
  function applyRiderSessionState(rider, token) {
    let riderName = 'Rider';
    if (rider && rider.name) {
      riderName = rider.name;
    }

    let initials = 'RD';
    const parts = riderName.trim().split(' ');
    if (parts.length >= 2) {
      initials = (parts[0][0] + parts[1][0]).toUpperCase();
    } else if (riderName.length >= 2) {
      initials = riderName.substring(0, 2).toUpperCase();
    }

    let vanToUse = 'Assigned Fleet Van';
    if (rider && rider.vehiclePlate) {
      vanToUse = rider.vehiclePlate;
    }

    let routeToUse = 'Metro Central Route';
    if (rider && rider.assignedRoute) {
      routeToUse = rider.assignedRoute;
    }

    let emailToUse = '';
    if (rider && rider.email) {
      emailToUse = rider.email;
    }

    let phoneToUse = '';
    if (rider && rider.phone) {
      phoneToUse = rider.phone;
    }

    let riderId = null;
    if (rider && rider.id) {
      riderId = rider.id;
    }

    let riderOperatorId = null;
    if (rider && rider.operatorId) {
      riderOperatorId = Number(rider.operatorId);
    } else if (rider && rider.operator_id) {
      riderOperatorId = Number(rider.operator_id);
    }

    let statusToUse = 'active';
    if (rider && rider.status) {
      statusToUse = rider.status;
    }

    setUser({
      id: riderId,
      riderId: riderId,
      operatorId: riderOperatorId,
      name: riderName,
      initials: initials,
      email: emailToUse,
      phone: phoneToUse,
      role: ROLES.RIDER,
      van: vanToUse,
      vehiclePlate: vanToUse,
      location: routeToUse,
      status: statusToUse,
      token: token,
    });
  }

  // Authenticates a Rider via Backend API (POST /api/auth/rider/login)
  async function loginRiderWithApi(email, password, rememberMe = true) {
    setAuthNotice('');
    const data = await loginRider(email, password, rememberMe);
    applyRiderSessionState(data.rider, data.token);
    return data;
  }

  // Registers a new Rider via Backend API (POST /api/auth/rider/register)
  async function registerRiderWithApi(params) {
    const data = await registerRider(params);
    applyRiderSessionState(data.rider, data.token);
    return data;
  }

  // Listen globally for 401 or ACCOUNT_DISABLED 403 responses across all portal API calls
  useEffect(function () {
    registerAuthFailureHandler(function (reason) {
      setUser(null);
      setActiveOrder(null);
      setAuthNotice(reason || 'Your session expired or your account was disabled. Please sign in again.');
    });
    return function () {
      registerAuthFailureHandler(null);
    };
  }, []);

  // useEffect with `[]` runs once when the app loads (like `DOMContentLoaded` in Vanilla JS)
  // to restore either an active Operator or Rider session from sessionStorage/localStorage.
  // Transient 5xx or offline errors preserve saved tokens instead of logging users out.
  useEffect(function () {
    async function restoreSavedSession() {
      const savedOperatorToken = getStoredRoleToken('operator');
      if (savedOperatorToken) {
        try {
          const operator = await fetchCurrentOperatorProfile(savedOperatorToken);
          if (operator && operator.id) {
            applyOperatorSessionState(operator, savedOperatorToken);
            return;
          }
          clearAllPortalSessions();
        } catch (err) {
          if (err && err.isAuthError) {
            clearAllPortalSessions();
            if (err.message) {
              setAuthNotice(err.message);
            }
          } else {
            const cachedOp = getStoredRoleProfile('operator');
            if (cachedOp && cachedOp.id) {
              applyOperatorSessionState(cachedOp, savedOperatorToken);
            }
            console.warn('[AuthContext] Transient error verifying operator session; preserving saved token:', err);
          }
        }
        return;
      }

      const savedRiderToken = getStoredRoleToken('rider');
      if (savedRiderToken) {
        try {
          const rider = await fetchCurrentRiderProfile(savedRiderToken);
          if (rider && rider.id) {
            applyRiderSessionState(rider, savedRiderToken);
            return;
          }
          clearAllPortalSessions();
        } catch (err) {
          if (err && err.isAuthError) {
            clearAllPortalSessions();
            if (err.message) {
              setAuthNotice(err.message);
            }
          } else {
            const cachedRider = getStoredRoleProfile('rider');
            if (cachedRider && cachedRider.id) {
              applyRiderSessionState(cachedRider, savedRiderToken);
            }
            console.warn('[AuthContext] Transient error verifying rider session; preserving saved token:', err);
          }
        }
      }
    }
    restoreSavedSession();
  }, []);

  // Updates active order status and attaches laundry bag, locker, and delivery claim fields
  function updateOrderStatus(orderId, newStatus, extraData) {
    if (!activeOrder) {
      return;
    }
    const updated = Object.assign({}, activeOrder, { status: newStatus });
    if (extraData) {
      if (extraData.laundryBagNumber) {
        updated.laundryBagNumber = extraData.laundryBagNumber;
      }
      if (extraData.lockerNumber) {
        updated.lockerNumber = extraData.lockerNumber;
      }
      if (extraData.pickupBoxNumber) {
        updated.pickupBoxNumber = extraData.pickupBoxNumber;
      }
      if (extraData.claimPin) {
        updated.claimPin = extraData.claimPin;
      }
      if (extraData.weightKg) {
        updated.weightKg = extraData.weightKg;
      }
      if (extraData.finalAmountDue) {
        updated.priceEstimate = extraData.finalAmountDue;
      }
      if (extraData.isPaid !== undefined) {
        updated.isPaid = extraData.isPaid;
      }
    }
    setActiveOrder(updated);
  }

  // Creates an active order after the customer unlocks a locker
  async function createOrder(orderData) {
    let size = 'Medium (Max 7kg)';
    if (orderData && orderData.loadSize) {
      size = orderData.loadSize;
    }

    let estimatedKg = 5.2;
    let estimatedPrice = 337.00;

    if (size.indexOf('Small') !== -1) {
      estimatedKg = 4.0;
      estimatedPrice = 260.00;
    } else if (size.indexOf('Large') !== -1) {
      estimatedKg = 8.5;
      estimatedPrice = 552.00;
    }

    let lockerNumber = '03';
    if (orderData && orderData.lockerNumber) {
      lockerNumber = orderData.lockerNumber;
    }

    let serviceType = 'Wash, Dry & Fold';
    if (orderData && orderData.serviceType) {
      serviceType = orderData.serviceType;
    }

    let specialInstructions = 'None';
    if (orderData && orderData.specialInstructions) {
      specialInstructions = orderData.specialInstructions;
    }

    let temperature = 'Cold Wash';
    if (orderData && orderData.temperature) {
      temperature = orderData.temperature;
    }

    let fabricSoftener = true;
    if (orderData && orderData.fabricSoftener !== undefined) {
      fabricSoftener = orderData.fabricSoftener;
    }

    const customerName = (user && user.name) || 'Customer';
    const customerPhone = (user && user.phone) || '+63 917 000 0000';

    try {
      const res = await createDropoffOrder({
        customerName: customerName,
        contactNumber: customerPhone,
        stationId: 'CMH-01',
        serviceTier: serviceType,
        serviceSize: size,
        temperature: temperature,
        fabricSoftener: fabricSoftener,
        specialInstructions: specialInstructions,
      });

      if (res && res.data) {
        const liveOrder = {
          id: res.data.orderId,
          createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: 'dropped_off',
          lockerNumber: String(res.data.compartmentNumber || res.data.boxNumber || lockerNumber).padStart(2, '0'),
          serviceType: serviceType,
          loadSize: size,
          specialInstructions: specialInstructions,
          temperature: temperature,
          fabricSoftener: fabricSoftener,
          estimatedReady: 'Today, 6:30 PM',
          weightKg: estimatedKg,
          priceEstimate: estimatedPrice,
        };
        setActiveOrder(liveOrder);
        return;
      }
    } catch (err) {
      console.warn('[AuthContext] Dropoff API failed, falling back to local state:', err);
    }

    const randArr = new Uint32Array(1);
    window.crypto.getRandomValues(randArr);
    const randomId = 1000 + (randArr[0] % 9000);

    const newOrder = {
      id: 'ORD-' + randomId,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'dropped_off',
      lockerNumber: lockerNumber,
      serviceType: serviceType,
      loadSize: size,
      specialInstructions: specialInstructions,
      temperature: temperature,
      fabricSoftener: fabricSoftener,
      estimatedReady: 'Today, 6:30 PM',
      weightKg: estimatedKg,
      priceEstimate: estimatedPrice,
    };
    setActiveOrder(newOrder);
  }

  // The 'value' object holds all variables & functions we want to share with other components.
  const contextValue = {
    user: user,
    activeOrder: activeOrder,
    activeLocation: activeLocation,
    setActiveLocation: setActiveLocation,
    loginRiderWithApi: loginRiderWithApi,
    registerRiderWithApi: registerRiderWithApi,
    loginOperatorWithApi: loginOperatorWithApi,
    registerOperatorWithApi: registerOperatorWithApi,
    syncOperatorProfile: syncOperatorProfile,
    updateOrderStatus: updateOrderStatus,
    logout: logout,
    createOrder: createOrder,
    authNotice: authNotice,
    clearAuthNotice: clearAuthNotice,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

// Custom hook helper so components can simply write: const auth = useAuth();
export function useAuth() {
  return useContext(AuthContext);
}
