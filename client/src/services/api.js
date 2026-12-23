import { ENV } from '../config/env';

const BASE_URL = ENV.apiBaseUrl;

let portalAuthFailureHandler = null;

/**
 * Registers a callback from AuthContext so any 401 or disabled-account 403 response
 * across portal requests triggers immediate client logout.
 */
export function registerAuthFailureHandler(handler) {
  portalAuthFailureHandler = typeof handler === 'function' ? handler : null;
}

function readStorageItem(storage, key) {
  try {
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function getStoredRoleToken(role) {
  const key = role === 'rider' ? 'sll_rider_token' : 'sll_operator_token';
  return (
    readStorageItem(window.sessionStorage, key) ||
    readStorageItem(window.localStorage, key) ||
    ''
  );
}

export function getStoredRoleProfile(role) {
  const key = role === 'rider' ? 'sll_rider_profile' : 'sll_operator_profile';
  const raw =
    readStorageItem(window.sessionStorage, key) ||
    readStorageItem(window.localStorage, key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearPricingCaches() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (
        k &&
        (k.indexOf('sll_operator_pricing_') === 0 ||
          k.indexOf('sll_operator_addon_categories_') === 0)
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach(function (k) {
      window.localStorage.removeItem(k);
    });
  } catch (err) {
    // Ignore storage iteration errors
  }
}

export function clearAllPortalSessions() {
  const keys = [
    'sll_operator_token',
    'sll_operator_profile',
    'sll_rider_token',
    'sll_rider_profile',
  ];
  keys.forEach(function (k) {
    try { window.localStorage.removeItem(k); } catch {}
    try { window.sessionStorage.removeItem(k); } catch {}
  });
  clearPricingCaches();
}

export function savePortalSession(role, token, profile, rememberMe = true) {
  clearAllPortalSessions();
  const targetStorage = rememberMe === false ? window.sessionStorage : window.localStorage;
  const tokenKey = role === 'rider' ? 'sll_rider_token' : 'sll_operator_token';
  const profileKey = role === 'rider' ? 'sll_rider_profile' : 'sll_operator_profile';
  try {
    targetStorage.setItem(tokenKey, token);
    if (profile) {
      targetStorage.setItem(profileKey, JSON.stringify(profile));
    }
  } catch (err) {
    // Ignore storage quota errors
  }
}

function getStoredAuthToken() {
  return getStoredRoleToken('operator') || getStoredRoleToken('rider') || '';
}

async function apiFetch(url, options = {}) {
  const { skipGlobalAuthHandler = false, ...fetchOptions } = options;
  const headers = { ...(fetchOptions.headers || {}) };
  const token = getStoredAuthToken();
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  const hasBearerHeader = Boolean(headers.Authorization || headers.authorization);
  const res = await fetch(url, { ...fetchOptions, headers });

  if (!skipGlobalAuthHandler && hasBearerHeader && (res.status === 401 || res.status === 403)) {
    let errBody = {};
    try {
      errBody = await res.clone().json();
    } catch {
      errBody = {};
    }
    const isAccountDisabled = res.status === 403 && errBody && errBody.code === 'ACCOUNT_DISABLED';
    if (res.status === 401 || isAccountDisabled) {
      clearAllPortalSessions();
      if (portalAuthFailureHandler) {
        portalAuthFailureHandler(
          (errBody && errBody.message) || 'Your session expired or your account was disabled. Please sign in again.'
        );
      }
    }
  }

  return res;
}

/**
 * Fetches all 16 live compartments and telemetry for a station.
 */
export async function fetchStationCompartments(stationId = ENV.stationId) {
  try {
    const res = await apiFetch(`${BASE_URL}/stations/${stationId}/compartments`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((json && json.message) || `HTTP ${res.status} Failed to fetch compartments`);
    }
    return json.compartments || [];
  } catch (err) {
    console.warn('[API] Failed to fetch compartments:', err);
    return [];
  }
}

/**
 * Activates ('available') or deactivates ('maintenance') a compartment door.
 * Route: PATCH /api/stations/:stationId/compartments/:boxNumber/status
 */
export async function updateCompartmentStatus(stationId, boxNumber, isActive) {
  const normId = encodeURIComponent(String(stationId).trim().toUpperCase());
  const normBox = encodeURIComponent(String(boxNumber).trim().padStart(2, '0'));
  const res = await apiFetch(`${BASE_URL}/stations/${normId}/compartments/${normBox}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isActive: Boolean(isActive) }),
  });

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'HTTP ' + res.status + ' Failed to update compartment status';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }
  return data;
}

/**
 * Fetches orders list along with operator metadata (e.g. smsGatewayEnabled).
 */
export async function fetchOrdersWithMeta(statusFilter, operatorId) {
  try {
    const params = new URLSearchParams();
    if (statusFilter) params.append('status', statusFilter);
    if (operatorId) params.append('operatorId', operatorId);
    const qs = params.toString() ? `?${params.toString()}` : '';
    const res = await apiFetch(`${BASE_URL}/orders${qs}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((json && json.message) || `HTTP ${res.status} Failed to fetch orders`);
    }
    return {
      orders: json && Array.isArray(json.data) ? json.data : [],
      smsGatewayEnabled: Boolean(json && json.smsGatewayEnabled),
    };
  } catch (err) {
    console.warn('[API] Failed to fetch orders:', err);
    return {
      orders: [],
      smsGatewayEnabled: false,
    };
  }
}

/**
 * Fetches orders list, optionally filtered by status ('dropped_off', 'in_transit', 'in_wash', 'ready_for_pickup', 'completed').
 */
export async function fetchOrders(statusFilter, operatorId) {
  const res = await fetchOrdersWithMeta(statusFilter, operatorId);
  return res.orders;
}

/**
 * Driver collects dirty laundry from locker.
 */
export async function collectOrder(orderId) {
  const res = await apiFetch(`${BASE_URL}/orders/${encodeURIComponent(orderId)}/collect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json && json.message) || `HTTP ${res.status} Failed to confirm pickup`);
  }
  return json;
}

/**
 * Facility operator weighs and calculates bill.
 */
export async function intakeOrder(orderId, weightKg, amount, selectedAddons, billableLoads) {
  const payload = { weightKg, amount };
  if (Array.isArray(selectedAddons)) {
    payload.selectedAddons = selectedAddons;
  }
  if (billableLoads !== null && billableLoads !== undefined && billableLoads !== '') {
    payload.billableLoads = Number(billableLoads);
  }
  const res = await apiFetch(`${BASE_URL}/orders/${encodeURIComponent(orderId)}/intake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json && json.message) || `HTTP ${res.status} Failed to intake order`);
  }
  return json;
}

/**
 * Fetches station compartment availability counts by size.
 */
export async function fetchStationAvailability(stationId = ENV.stationId) {
  try {
    const res = await apiFetch(`${BASE_URL}/stations/${stationId}/availability`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((json && json.message) || `HTTP ${res.status} Failed to fetch availability`);
    }
    return json.availability || [];
  } catch (err) {
    console.warn('[API] Failed to fetch availability:', err);
    return [];
  }
}

/**
 * Customer drops off laundry bags into a locker compartment.
 */
export async function createDropoffOrder(data) {
  const res = await apiFetch(`${BASE_URL}/orders/dropoff`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json && json.message) || `HTTP ${res.status} Failed to create drop-off order`);
  }
  return json;
}

/**
 * Driver delivers clean laundry into a vacant locker box.
 * Method: POST (or PATCH)
 * Route: /api/orders/:id/deliver
 * Example: /api/orders/ORD-23737/deliver
 * Headers: Content-Type: application/json
 */
export async function deliverCleanOrder(orderId, boxNumber, stationId = ENV.stationId) {
  const payload = {
    stationId: stationId,
    boxNumber: boxNumber,
    pickupBoxNumber: boxNumber,
    compartmentNumber: boxNumber,
  };

  const endpoint = `${BASE_URL}/orders/${encodeURIComponent(orderId)}/deliver`;

  try {
    const res = await apiFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (res.status === 405) {
      // Fallback to PATCH if POST is not accepted by the endpoint
      const patchRes = await apiFetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const patchJson = await patchRes.json().catch(() => ({}));
      if (!patchRes.ok) {
        throw new Error((patchJson && patchJson.message) || `HTTP ${patchRes.status} Failed to confirm delivery`);
      }
      return patchJson;
    }

    const resJson = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((resJson && resJson.message) || `HTTP ${res.status} Failed to confirm delivery`);
    }
    return resJson;
  } catch (err) {
    console.warn('[API] deliverCleanOrder failed:', err);
    throw err;
  }
}

// ==============================================================================
// LAUNDRY LOCKER BINDING & PAIRING HANDSHAKE API
// ==============================================================================

/**
 * Operator sends a remote pairing request to an unprovisioned kiosk hardware terminal.
 * Route: POST /api/stations/pair-request
 * Body: { stationId, stationName, address, branchTag }
 */
export async function sendPairingRequest(params) {
  const res = await apiFetch(`${BASE_URL}/stations/pair-request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      stationId: params.stationId,
      stationName: params.stationName,
      address: params.address,
      branchTag: params.branchTag,
      totalDoors: params.totalDoors,
      operatorId: params.operatorId,
      operatorName: params.operatorName,
    }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || `HTTP ${res.status} Failed to send pairing request`);
  }
  return await res.json();
}

/**
 * Checks or polls the pairing status for a given station ID.
 * Route: GET /api/stations/:stationId/pairing-status
 */
export async function fetchPairingStatus(stationId) {
  const normId = encodeURIComponent(String(stationId).trim().toUpperCase());
  const res = await apiFetch(`${BASE_URL}/stations/${normId}/pairing-status`);
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || `HTTP ${res.status} Failed to fetch pairing status`);
  }
  return await res.json();
}

/**
 * Confirms pairing handshake when kiosk technician taps Approve.
 * Route: POST /api/stations/pair-confirm
 * Body: { stationId, pairingCode }
 */
export async function confirmPairing(stationId, pairingCode) {
  const res = await apiFetch(`${BASE_URL}/stations/pair-confirm`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      stationId: stationId,
      pairingCode: pairingCode,
    }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || `HTTP ${res.status} Failed to confirm pairing`);
  }
  return await res.json();
}

/**
 * Fetches all registered fleet locker stations for Operator views.
 * Multi-tenant: If operatorId is passed, filters strictly to that operator.
 * Route: GET /api/stations
 */
export async function fetchLockerStations(operatorId) {
  try {
    let url = BASE_URL + '/stations';
    if (operatorId) {
      url = BASE_URL + '/stations?operatorId=' + encodeURIComponent(operatorId);
    }
    const res = await apiFetch(url);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((json && json.message) || 'HTTP ' + res.status + ' Failed to fetch locker stations');
    }
    if (json.stations) {
      return json.stations;
    }
    return [];
  } catch (err) {
    console.warn('[API] fetchLockerStations error:', err);
    return [];
  }
}

/**
 * Unbinds a bound locker station from the operator dashboard and signals the
 * physical kiosk to reset back to "Generate Locker ID" setup mode.
 * Route: POST /api/stations/:stationId/unbind
 * Body: { operatorId }
 */
export async function unbindLockerStation(stationId, operatorId) {
  const normId = encodeURIComponent(String(stationId).trim().toUpperCase());
  let res;
  try {
    res = await apiFetch(BASE_URL + '/stations/' + normId + '/unbind', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operatorId: operatorId,
      }),
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to reach server to unbind locker station.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'HTTP ' + res.status + ' Failed to unbind locker station';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }
  return data;
}

// ==============================================================================
// OPERATOR AUTHENTICATION SERVICES (Endpoints 1, 2, 3)
// ==============================================================================

/**
 * 2. Login Endpoint (Operator Authentication)
 * Route: POST /api/auth/login
 * Body: { username, password }
 * Response: { success: true, message: "Login successful", operator, token }
 */
export async function loginOperator(username, password, rememberMe = true) {
  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username, password: password }),
      skipGlobalAuthHandler: true,
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server. Please check your internet connection.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'Invalid username or password';
    if (data && data.message) {
      errorMsg = data.message;
    } else {
      errorMsg = 'HTTP ' + res.status + ' Login failed';
    }
    throw new Error(errorMsg);
  }

  if (data && data.token) {
    savePortalSession('operator', data.token, data.operator, rememberMe);
  }
  return data;
}

/**
 * 1. Sign Up Endpoint (Operator Registration)
 * Route: POST /api/auth/register
 * Body: { name, email, phone, password }
 * Response: { success: true, message: "Operator registered successfully", operator, token }
 */
export async function registerOperator(params) {
  const name = params.name;
  const email = params.email;
  const phone = params.phone;
  const password = params.password;

  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        email: email,
        phone: phone,
        password: password,
      }),
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server. Please check your internet connection.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'Registration failed';
    if (data && data.message) {
      errorMsg = data.message;
    } else {
      errorMsg = 'HTTP ' + res.status + ' Registration failed';
    }
    throw new Error(errorMsg);
  }

  if (data && data.token) {
    savePortalSession('operator', data.token, data.operator, true);
  }
  return data;
}

/**
 * 3. Check Session / Current User Profile
 * Throws `{ isAuthError: true }` only on 401/account-disabled 403; throws `{ isTransientError: true }` on 5xx/network errors.
 */
export async function fetchCurrentOperatorProfile(tokenOverride) {
  let token = tokenOverride;
  if (!token) {
    token = getStoredRoleToken('operator');
  }
  if (!token) {
    return null;
  }

  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/me`, {
      headers: { Authorization: 'Bearer ' + token },
      skipGlobalAuthHandler: true,
    });
  } catch (netErr) {
    const err = new Error('Network error verifying operator session.');
    err.isTransientError = true;
    throw err;
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    const isAccountDisabled = res.status === 403 && data && data.code === 'ACCOUNT_DISABLED';
    if (res.status === 401 || isAccountDisabled) {
      const authErr = new Error((data && data.message) || 'Operator session expired.');
      authErr.isAuthError = true;
      authErr.statusCode = res.status;
      throw authErr;
    }
    const transientErr = new Error((data && data.message) || `HTTP ${res.status} checking session.`);
    transientErr.isTransientError = true;
    transientErr.statusCode = res.status;
    throw transientErr;
  }

  if (data && data.operator) {
    return data.operator;
  }
  return null;
}

/**
 * Best-effort backend session revocation via POST /api/auth/logout before clearing client tokens.
 */
export async function logoutPortalSession() {
  const token = getStoredAuthToken();
  if (!token) return;
  try {
    await fetch(`${BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Non-blocking during sign out
  }
}

/**
 * Fetches all registered operators for central management views.
 * Route: GET /api/auth/operators
 */
export async function fetchAllOperators() {
  try {
    const res = await apiFetch(`${BASE_URL}/auth/operators`);
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    if (data && data.operators) {
      return data.operators;
    }
    return [];
  } catch (err) {
    console.warn('[API] Failed to fetch operators list:', err);
    return [];
  }
}

// Named Aliases
export const loginOperatorApi = loginOperator;
export const registerOperatorApi = registerOperator;
export const fetchCurrentOperatorApi = fetchCurrentOperatorProfile;

// ==============================================================================
// RIDER / DRIVER AUTHENTICATION SERVICES
// ==============================================================================

/**
 * Rider Login Endpoint
 * Route: POST /api/auth/rider/login
 * Body: { email, password }
 * Response: { success: true, message: "Rider login successful", rider, token }
 */
export async function loginRider(email, password, rememberMe = true) {
  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/rider/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, password: password }),
      skipGlobalAuthHandler: true,
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server. Please check your internet connection.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'Invalid email or password';
    if (data && data.message) {
      errorMsg = data.message;
    } else {
      errorMsg = 'HTTP ' + res.status + ' Rider login failed';
    }
    throw new Error(errorMsg);
  }

  if (data && data.token) {
    savePortalSession('rider', data.token, data.rider, rememberMe);
  }
  return data;
}

/**
 * Rider Sign Up Endpoint
 * Route: POST /api/auth/rider/register
 * Body: { name, email, phone, password, vehiclePlate, assignedRoute }
 * Response: { success: true, message: "Rider registered successfully", rider, token }
 */
export async function registerRider(params) {
  const name = params.name;
  const email = params.email;
  const phone = params.phone;
  const password = params.password;
  const vehiclePlate = params.vehiclePlate;
  const assignedRoute = params.assignedRoute;

  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/rider/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name,
        email: email,
        phone: phone,
        password: password,
        vehiclePlate: vehiclePlate,
        assignedRoute: assignedRoute,
      }),
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server. Please check your internet connection.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'Rider registration failed';
    if (data && data.message) {
      errorMsg = data.message;
    } else {
      errorMsg = 'HTTP ' + res.status + ' Rider registration failed';
    }
    throw new Error(errorMsg);
  }

  if (data && data.token) {
    savePortalSession('rider', data.token, data.rider, true);
  }
  return data;
}

/**
 * Operator creates a new Rider account inside the Operator Dashboard.
 * Calls POST /api/auth/rider/register using the Operator's Bearer token
 * WITHOUT overwriting localStorage Operator session tokens.
 */
export async function createRiderAccountByOperator(params) {
  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/rider/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: params.name,
        email: params.email,
        phone: params.phone,
        password: params.password,
        vehiclePlate: params.vehiclePlate,
        assignedRoute: params.assignedRoute,
      }),
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server to create rider account.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'HTTP ' + res.status + ' Failed to create rider account';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }

  return data.rider;
}

/**
 * Updates a Rider's password from the Operator Dashboard.
 * Route: PATCH /api/auth/riders/:id/password
 */
export async function updateRiderPasswordByOperator(riderId, password) {
  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/riders/${encodeURIComponent(riderId)}/password`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server to update rider password.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'HTTP ' + res.status + ' Failed to update rider password';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }

  return data.rider;
}

/**
 * Removes a Rider account from the Operator Dashboard.
 * Route: DELETE /api/auth/riders/:id
 */
export async function removeRiderByOperator(riderId) {
  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/riders/${encodeURIComponent(riderId)}`, {
      method: 'DELETE',
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server to remove rider.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'HTTP ' + res.status + ' Failed to remove rider';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }

  return data.rider;
}

/**
 * Lists all registered Riders for Operator Fleet Management.
 * Route: GET /api/auth/riders
 */
export async function fetchFleetRiders() {
  const res = await apiFetch(`${BASE_URL}/auth/riders`);
  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'HTTP ' + res.status + ' Failed to fetch riders';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }

  if (data && Array.isArray(data.riders)) {
    return data.riders;
  }
  return [];
}

/**
 * Check Current Rider Session Profile
 * Route: GET /api/auth/rider/me
 * Header: Authorization: Bearer <token>
 * Response: { success: true, rider: { ... } }
 */
export async function fetchCurrentRiderProfile(tokenOverride) {
  let token = tokenOverride;
  if (!token) {
    token = getStoredRoleToken('rider');
  }
  if (!token) {
    return null;
  }

  let res;
  try {
    res = await apiFetch(`${BASE_URL}/auth/rider/me`, {
      headers: { Authorization: 'Bearer ' + token },
      skipGlobalAuthHandler: true,
    });
  } catch (netErr) {
    const err = new Error('Network error verifying rider session.');
    err.isTransientError = true;
    throw err;
  }

  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    const isAccountDisabled = res.status === 403 && data && data.code === 'ACCOUNT_DISABLED';
    if (res.status === 401 || isAccountDisabled) {
      const authErr = new Error((data && data.message) || 'Rider session expired.');
      authErr.isAuthError = true;
      authErr.statusCode = res.status;
      throw authErr;
    }
    const transientErr = new Error((data && data.message) || `HTTP ${res.status} checking rider session.`);
    transientErr.isTransientError = true;
    transientErr.statusCode = res.status;
    throw transientErr;
  }

  if (data && data.rider) {
    return data.rider;
  }
  return null;
}

// ==============================================================================
// OPERATOR SERVICE & PRICING SETTINGS (Rates per kg, Weight Rules, Soap & Add-ons)
// ==============================================================================

export const DEFAULT_OPERATOR_PRICING = {
  services: [],
  weightRules: {
    minBillableKg: 0,
    defaultScaleKg: 0,
    smallMaxKg: 0,
    mediumMaxKg: 0,
    largeMaxKg: 0,
  },
  addons: [],
};

export function getDefaultOperatorPricing() {
  return JSON.parse(JSON.stringify(DEFAULT_OPERATOR_PRICING));
}

function getPricingCacheKey(operatorId) {
  let keySuffix = 'default';
  if (operatorId) {
    keySuffix = String(operatorId);
  }
  return 'sll_operator_pricing_' + keySuffix;
}

/**
 * Fetches an operator's service rates, weight rules, soap & surcharge pricing.
 * Route: GET /api/pricing?operatorId=<id>
 */
export async function fetchOperatorPricing(operatorId) {
  const cacheKey = getPricingCacheKey(operatorId);

  try {
    let url = BASE_URL + '/pricing';
    if (operatorId) {
      url = BASE_URL + '/pricing?operatorId=' + encodeURIComponent(operatorId);
    }
    const res = await apiFetch(url);
    if (res.ok) {
      const json = await res.json();
      if (json && json.pricing) {
        try {
          localStorage.setItem(cacheKey, JSON.stringify(json.pricing));
        } catch (storageErr) {
          // Ignore quota errors
        }
        return json.pricing;
      }
    }
  } catch (err) {
    console.warn('[API] fetchOperatorPricing fallback to cache/defaults:', err);
  }

  // Fallback to cached localStorage pricing or default catalog
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.services)) {
        return parsed;
      }
    }
  } catch (parseErr) {
    // Ignore parse error
  }

  return getDefaultOperatorPricing();
}

/**
 * Saves an operator's service rates, weight rules, soap & surcharge pricing to PostgreSQL.
 * Route: PUT /api/pricing
 */
export async function saveOperatorPricing(operatorId, pricingPayload) {
  const cacheKey = getPricingCacheKey(operatorId);

  let res;
  try {
    res = await apiFetch(BASE_URL + '/pricing', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operatorId: operatorId,
        services: pricingPayload.services,
        weightRules: pricingPayload.weightRules,
        addons: pricingPayload.addons,
      }),
    });
  } catch (netErr) {
    throw new Error('Network error: Unable to connect to server to save pricing settings.');
  }

  let data = {};
  try {
    data = await res.json();
  } catch (parseErr) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'HTTP ' + res.status + ' Failed to save pricing settings';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }

  if (data && data.pricing) {
    try {
      localStorage.setItem(cacheKey, JSON.stringify(data.pricing));
    } catch (storageErr) {
      // Ignore storage write error
    }
  } else {
    try {
      localStorage.setItem(cacheKey, JSON.stringify(pricingPayload));
    } catch (storageErr) {
      // Ignore storage write error
    }
  }

  return data;
}


/**
 * Fetches a single order by ID for live customer QR tracking (GET /api/orders/:id).
 * Passes tracking token via X-Tracking-Token header instead of query string.
 */
export async function fetchOrderById(orderId, trackingToken = '') {
  if (!orderId) {
    return null;
  }

  const cleanToken = String(trackingToken || '').trim();
  let res;
  if (cleanToken) {
    const publicUrl = `${BASE_URL}/orders/${encodeURIComponent(orderId)}`;
    res = await fetch(publicUrl, {
      headers: {
        'X-Tracking-Token': cleanToken,
      },
    });
  } else {
    res = await apiFetch(`${BASE_URL}/orders/${encodeURIComponent(orderId)}`);
  }

  if (res.status === 404) {
    return null;
  }

  let data = {};
  try {
    data = await res.json();
  } catch (err) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'Failed to fetch order details.';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }

  if (data && data.data) {
    return data.data;
  }
  return null;
}

/**
 * Initiates or refreshes a live V5Pay checkout (GCASH_ONLINE or QRPH_GCASH) for the public QR Tracker.
 * Uses plain fetch (without operator/rider JWT) authenticated by per-order trackingToken.
 */
export async function initPublicOrderPayment(orderId, trackingToken, optionsOrForceRefresh = false) {
  let forceRefresh = false;
  let productType = 'QRPH_GCASH';
  let redirectUrl = '';

  if (typeof optionsOrForceRefresh === 'boolean') {
    forceRefresh = optionsOrForceRefresh;
  } else if (optionsOrForceRefresh && typeof optionsOrForceRefresh === 'object') {
    forceRefresh = Boolean(optionsOrForceRefresh.forceRefresh);
    if (optionsOrForceRefresh.productType) {
      productType = String(optionsOrForceRefresh.productType).trim();
    }
    if (optionsOrForceRefresh.redirectUrl) {
      redirectUrl = String(optionsOrForceRefresh.redirectUrl).trim();
    }
  }

  const cleanToken = String(trackingToken || '').trim();
  const url = `${BASE_URL}/orders/${encodeURIComponent(orderId)}/public-payment/init`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Tracking-Token': cleanToken,
    },
    body: JSON.stringify({
      forceRefresh,
      productType,
      redirectUrl,
    }),
  });

  let data = {};
  try {
    data = await res.json();
  } catch (err) {
    data = {};
  }

  if (!res.ok) {
    let errMsg = 'Failed to initiate online payment.';
    if (data && data.message) {
      errMsg = data.message;
    }
    throw new Error(errMsg);
  }

  return data.data;
}

/**
 * Polls V5Pay payment status for a public QR Tracker order using its tracking token.
 */
export async function pollPublicOrderPaymentStatus(orderId, trackingToken) {
  const cleanToken = String(trackingToken || '').trim();
  const url = `${BASE_URL}/orders/${encodeURIComponent(orderId)}/public-payment/status`;
  const res = await fetch(url, {
    headers: {
      'X-Tracking-Token': cleanToken,
    },
  });

  let data = {};
  try {
    data = await res.json();
  } catch (err) {
    data = {};
  }

  if (!res.ok) {
    let errMsg = 'Failed to check online payment status.';
    if (data && data.message) {
      errMsg = data.message;
    }
    throw new Error(errMsg);
  }

  return data.data;
}

/**
 * Marks an in-wash order as ready_for_delivery for the Rider Delivery queue.
 * Route: POST /api/orders/:id/ready-for-delivery
 */
export async function markOrderReadyForDelivery(orderId) {
  const res = await apiFetch(`${BASE_URL}/orders/${encodeURIComponent(orderId)}/ready-for-delivery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });

  let data = {};
  try {
    data = await res.json();
  } catch (err) {
    data = {};
  }

  if (!res.ok) {
    let errorMsg = 'Failed to mark order ready for delivery.';
    if (data && data.message) {
      errorMsg = data.message;
    }
    throw new Error(errorMsg);
  }

  return data;
}

/**
 * Queues a remote door-open command for the physical kiosk terminal (SDK openBox).
 * Route: POST /api/stations/:stationId/remote-open
 */
export async function requestRemoteOpenBox(stationId, boxNumber, orderId) {
  const normId = encodeURIComponent(String(stationId || '').trim().toUpperCase());
  const res = await apiFetch(`${BASE_URL}/stations/${normId}/remote-open`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      boxNumber: String(boxNumber || '').trim().padStart(2, '0'),
      orderId: orderId || null,
    }),
  });

  let data = {};
  try {
    data = await res.json();
  } catch (err) {
    data = {};
  }

  if (!res.ok) {
    throw new Error((data && data.message) || `Failed to open Box #${boxNumber}.`);
  }

  return data;
}

// ==============================================================================
// OPERATOR V5PAY MERCHANT MANAGEMENT & MACHINE EPAYMENT CONFIG API (Phase 4)
// ==============================================================================

async function parsePaymentApiJson(res, fallbackMsg) {
  let data = {};
  try {
    data = await res.json();
  } catch (err) {
    data = {};
  }
  if (!res.ok) {
    throw new Error((data && data.message) || `HTTP ${res.status} ${fallbackMsg}`);
  }
  return data;
}

function buildTrimmedMerchantPayload(payload, includeEmptySecret = false) {
  const out = {};
  if (payload.provider !== undefined) {
    out.provider = String(payload.provider || 'v5pay').trim().toLowerCase();
  }
  if (payload.mode !== undefined) {
    out.mode = String(payload.mode || 'sandbox').trim().toLowerCase();
  }
  if (payload.merchantName !== undefined) {
    out.merchantName = String(payload.merchantName || '').trim();
  }
  if (payload.merchantNo !== undefined) {
    out.merchantNo = String(payload.merchantNo || '').trim();
  }
  if (payload.appKey !== undefined) {
    out.appKey = String(payload.appKey || '').trim();
  }
  if (payload.secretKey !== undefined) {
    const trimmedSecret = String(payload.secretKey || '').trim();
    if (trimmedSecret !== '' || includeEmptySecret) {
      out.secretKey = trimmedSecret;
    }
  }
  if (payload.signType !== undefined) {
    out.signType = String(payload.signType || 'HMAC-SHA256').trim().toUpperCase();
  }
  if (payload.isEnabled !== undefined) {
    out.isEnabled = Boolean(payload.isEnabled);
  }
  return out;
}

/**
 * GET /api/payments/merchants
 */
export async function fetchOperatorMerchants() {
  const res = await apiFetch(`${BASE_URL}/payments/merchants`);
  const data = await parsePaymentApiJson(res, 'Failed to load V5Pay merchant accounts.');
  return Array.isArray(data.merchants) ? data.merchants : [];
}

/**
 * POST /api/payments/merchants
 */
export async function createOperatorMerchant(payload) {
  const cleanBody = buildTrimmedMerchantPayload(
    {
      provider: 'v5pay',
      mode: payload.mode || 'sandbox',
      merchantName: payload.merchantName,
      merchantNo: payload.merchantNo,
      appKey: payload.appKey,
      secretKey: payload.secretKey,
      signType: payload.signType || 'HMAC-SHA256',
      isEnabled: payload.isEnabled !== undefined ? payload.isEnabled : true,
    },
    true
  );

  const res = await apiFetch(`${BASE_URL}/payments/merchants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cleanBody),
  });
  const data = await parsePaymentApiJson(res, 'Failed to create V5Pay merchant account.');
  return data.merchant;
}

/**
 * PUT /api/payments/merchants/:id
 */
export async function updateOperatorMerchant(accountId, payload) {
  const cleanBody = buildTrimmedMerchantPayload(payload, false);
  const res = await apiFetch(`${BASE_URL}/payments/merchants/${encodeURIComponent(accountId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cleanBody),
  });
  const data = await parsePaymentApiJson(res, 'Failed to update V5Pay merchant account.');
  return data.merchant;
}

/**
 * DELETE /api/payments/merchants/:id
 */
export async function deleteOperatorMerchant(accountId) {
  const res = await apiFetch(`${BASE_URL}/payments/merchants/${encodeURIComponent(accountId)}`, {
    method: 'DELETE',
  });
  return await parsePaymentApiJson(res, 'Failed to delete V5Pay merchant account.');
}

/**
 * POST /api/payments/merchants/:id/test
 */
export async function testOperatorMerchant(accountId) {
  const res = await apiFetch(`${BASE_URL}/payments/merchants/${encodeURIComponent(accountId)}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return await parsePaymentApiJson(res, 'Failed to test V5Pay merchant connection.');
}

/**
 * GET /api/payments/stations/:stationId/logs
 */
export async function fetchOperatorStationPaymentLogs(stationId, { status = '', limit = 50 } = {}) {
  const params = new URLSearchParams();
  params.set('limit', String(limit || 50));
  if (status === 'success' || status === 'failed') {
    params.set('status', status);
  }
  const normId = encodeURIComponent(String(stationId || '').trim().toUpperCase());
  const res = await apiFetch(`${BASE_URL}/payments/stations/${normId}/logs?${params.toString()}`);
  return await parsePaymentApiJson(res, 'Failed to load locker ePayment logs.');
}

/**
 * PATCH /api/stations/:stationId/payment
 */
export async function updateStationPaymentConfig(stationId, { epaymentEnabled, paymentAccountId }) {
  const normId = encodeURIComponent(String(stationId || '').trim().toUpperCase());
  const res = await apiFetch(`${BASE_URL}/stations/${normId}/payment`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      epaymentEnabled: Boolean(epaymentEnabled),
      paymentAccountId: paymentAccountId ? Number(paymentAccountId) : null,
    }),
  });
  const data = await parsePaymentApiJson(res, 'Failed to update locker ePayment configuration.');
  return data.station;
}

/**
 * GET /api/payments/records
 */
export async function fetchOperatorPaymentRecords(filters = {}) {
  const params = new URLSearchParams();
  if (filters.stationId) params.set('stationId', String(filters.stationId).trim());
  if (filters.status) params.set('status', String(filters.status).trim());
  if (filters.search) params.set('search', String(filters.search).trim());
  if (filters.startDate) params.set('startDate', String(filters.startDate).trim());
  if (filters.endDate) params.set('endDate', String(filters.endDate).trim());
  if (filters.page) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));

  const qs = params.toString();
  const url = qs ? `${BASE_URL}/payments/records?${qs}` : `${BASE_URL}/payments/records`;
  const res = await apiFetch(url);
  const data = await parsePaymentApiJson(res, 'Failed to load payment records.');
  return {
    summary: data.summary || {
      totalCollected: 0,
      paidCount: 0,
      pendingCount: 0,
      failedOrExpiredCount: 0,
    },
    pagination: data.pagination || {
      page: 1,
      limit: 25,
      total: 0,
      totalPages: 1,
    },
    records: Array.isArray(data.records) ? data.records : [],
  };
}

// -----------------------------------------------------------------------------
// IDLE MEDIA & ADVERTISEMENTS API
// -----------------------------------------------------------------------------

export function resolveServerMediaUrl(mediaUrl) {
  const raw = String(mediaUrl || '').trim();
  if (!raw) return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw;
  }
  const serverOrigin = String(BASE_URL || '').replace(/\/api\/?$/, '');
  if (raw.startsWith('/')) {
    return `${serverOrigin}${raw}`;
  }
  return `${serverOrigin}/${raw}`;
}

export async function fetchOperatorMediaAds(stationId = '') {
  const params = new URLSearchParams();
  if (stationId) params.set('stationId', String(stationId).trim());
  const qs = params.toString();
  const url = qs ? `${BASE_URL}/media?${qs}` : `${BASE_URL}/media`;
  const res = await apiFetch(url);
  const data = await parsePaymentApiJson(res, 'Failed to load media advertisements.');
  return Array.isArray(data.media) ? data.media : [];
}

export async function uploadOperatorMediaAd({
  file,
  title,
  stationId = '',
  displayDurationSec = 8,
  sortOrder = 0,
  isActive = true,
}) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('title', String(title || '').trim());
  if (stationId) {
    formData.append('stationId', String(stationId).trim());
  }
  formData.append('displayDurationSec', String(displayDurationSec || 8));
  formData.append('sortOrder', String(sortOrder || 0));
  formData.append('isActive', String(Boolean(isActive)));

  const res = await apiFetch(`${BASE_URL}/media`, {
    method: 'POST',
    body: formData,
  });
  const data = await parsePaymentApiJson(res, 'Failed to upload media.');
  return data.item;
}

export async function updateOperatorMediaAd(id, payload) {
  const res = await apiFetch(`${BASE_URL}/media/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parsePaymentApiJson(res, 'Failed to update media.');
  return data.item;
}

export async function deleteOperatorMediaAd(id) {
  const res = await apiFetch(`${BASE_URL}/media/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  return await parsePaymentApiJson(res, 'Failed to delete media.');
}

// -----------------------------------------------------------------------------
// OPERATOR ANALYTICS OVERVIEW API
// -----------------------------------------------------------------------------

export async function fetchOperatorAnalyticsOverview({
  days = 7,
  month = '',
  stationId = 'ALL',
} = {}) {
  const params = new URLSearchParams();
  params.set('days', String(days === 30 ? 30 : 7));
  if (month) {
    params.set('month', String(month).trim());
  }
  if (stationId) {
    params.set('stationId', String(stationId).trim());
  }
  const res = await apiFetch(`${BASE_URL}/orders/analytics/overview?${params.toString()}`);
  const payload = await parsePaymentApiJson(res, 'Failed to load analytics overview.');
  return payload.data;
}

/**
 * Fetches per-locker revenue ranking & performance metrics across Today, 7d, 30d, 90d, All Time, or Month.
 * Route: GET /api/orders/analytics/lockers
 */
export async function fetchOperatorLockerAnalytics({ range = '30d', month = '' } = {}) {
  const params = new URLSearchParams();
  params.set('range', String(range || '30d').trim());
  if (month && String(range || '').trim() === 'month') {
    params.set('month', String(month).trim());
  }
  const res = await apiFetch(`${BASE_URL}/orders/analytics/lockers?${params.toString()}`);
  const payload = await parsePaymentApiJson(res, 'Failed to load locker analytics.');
  return payload.data;
}

/**
 * Operator-only Manual Payment & Remote Release fallback when V5Pay is unavailable.
 * Route: POST /api/orders/:id/manual-release
 */
export async function manualReleaseOrder(
  orderId,
  { paymentMethod, referenceNumber, reason, note = '', unlockDoor = true }
) {
  const cleanId = encodeURIComponent(String(orderId || '').trim());
  const res = await apiFetch(`${BASE_URL}/orders/${cleanId}/manual-release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      paymentMethod: String(paymentMethod || '').trim(),
      referenceNumber: String(referenceNumber || '').trim(),
      reason: String(reason || '').trim(),
      note: String(note || '').trim(),
      unlockDoor: unlockDoor !== false,
    }),
  });
  return await parsePaymentApiJson(res, 'Failed to complete manual payment release.');
}

/**
 * Updates editable Operator Settings (shop name, email, mobile phone, hotline, support hours, address).
 * Route: PATCH /api/auth/me
 */
export async function updateCurrentOperatorSettings({
  name,
  email,
  phone,
  hotlineNumber,
  supportHours,
  businessAddress,
}) {
  const res = await apiFetch(`${BASE_URL}/auth/me`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: String(name || '').trim(),
      email: String(email || '').trim(),
      phone: String(phone || '').trim(),
      hotlineNumber: String(hotlineNumber || '').trim(),
      supportHours: String(supportHours || '').trim(),
      businessAddress: String(businessAddress || '').trim(),
    }),
  });
  const data = await parsePaymentApiJson(res, 'Failed to save operator settings.');
  if (data && data.operator) {
    const existingToken = getStoredRoleToken('operator');
    if (existingToken) {
      const storedInLocal = Boolean(window.localStorage.getItem('smart_locker_operator_token'));
      savePortalSession('operator', existingToken, data.operator, storedInLocal);
    }
  }
  return data;
}

