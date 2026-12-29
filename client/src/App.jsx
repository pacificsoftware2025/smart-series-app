import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { ROLES } from './constants/roles';
import { LoginView } from './views/auth/LoginView';
import { MobileShell } from './components/layout/MobileShell';
import { CustomerView } from './views/customer/CustomerView';
import { DriverView } from './views/driver/DriverView';
import { OperatorView } from './views/operator/OperatorView';

// ==============================================================================
// REACT COMPONENT: App
// The root component of our application with RBAC role dispatching.
// In Vanilla JS:
//   if (!user) renderLogin();
//   else if (user.role === 'rider') renderDriverView();
//   else if (user.role === 'operator') renderOperatorView();
//   else renderCustomerView();
// ==============================================================================
function getTrackingSessionKey(orderId) {
  return 'sll_track_token_' + String(orderId || '').trim().toUpperCase();
}

function saveTrackingTokenStorage(orderId, token) {
  if (!orderId || !token) return;
  const key = getTrackingSessionKey(orderId);
  try {
    window.sessionStorage.setItem(key, token);
  } catch (err) {
    // Ignore sessionStorage restrictions
  }
  try {
    window.localStorage.setItem(key, token);
  } catch (err) {
    // Ignore localStorage restrictions
  }
}

function readTrackingTokenStorage(orderId) {
  if (!orderId) return '';
  const key = getTrackingSessionKey(orderId);
  try {
    const fromSession = window.sessionStorage.getItem(key);
    if (fromSession && fromSession.trim() !== '') {
      return fromSession.trim();
    }
  } catch (err) {
    // Ignore sessionStorage restrictions
  }
  try {
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal && fromLocal.trim() !== '') {
      return fromLocal.trim();
    }
  } catch (err) {
    // Ignore localStorage restrictions
  }
  return '';
}

function clearTrackingTokenStorage(orderId) {
  if (!orderId) return;
  const key = getTrackingSessionKey(orderId);
  try {
    window.sessionStorage.removeItem(key);
  } catch (err) {
    // Ignore sessionStorage error
  }
  try {
    window.localStorage.removeItem(key);
  } catch (err) {
    // Ignore localStorage error
  }
}

function readTrackedOrderIdFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const trackParam = params.get('track');
    if (trackParam) {
      return trackParam.trim();
    }
  } catch (err) {
    // Ignore URL parse issues
  }
  return '';
}

function readTrackingTokenFromHash() {
  try {
    const rawHash = String(window.location.hash || '').replace(/^#/, '');
    if (!rawHash) return '';
    const hashParams = new URLSearchParams(rawHash);
    const hashToken = hashParams.get('t');
    if (hashToken && hashToken.trim() !== '') {
      return hashToken.trim();
    }
  } catch (err) {
    // Ignore hash parse issues
  }
  return '';
}

function readInitialTrackingToken(orderId) {
  try {
    // 1. Check ?t= query parameter (first load directly from scanning the Kiosk QR code)
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('t');
    if (tokenParam && tokenParam.trim() !== '') {
      const cleanToken = tokenParam.trim();
      saveTrackingTokenStorage(orderId, cleanToken);
      return cleanToken;
    }

    // 2. Check #t= URL hash fragment (preserved when moving from iPhone Code Scanner -> Safari)
    const hashToken = readTrackingTokenFromHash();
    if (hashToken) {
      saveTrackingTokenStorage(orderId, hashToken);
      return hashToken;
    }

    // 3. Fallback to sessionStorage / localStorage inside the same browser context
    return readTrackingTokenStorage(orderId);
  } catch (err) {
    // Ignore URL parse issues
  }
  return '';
}

export default function App() {
  const auth = useAuth();
  const user = auth.user;

  const [trackedOrderId, setTrackedOrderId] = useState(function () {
    return readTrackedOrderIdFromUrl();
  });
  const [trackingToken, setTrackingToken] = useState(function () {
    const initialId = readTrackedOrderIdFromUrl();
    return readInitialTrackingToken(initialId);
  });

  // Move sensitive ?t= out of the HTTP query string into the URL #hash fragment (#t=...).
  // Why: Browsers NEVER send #hash fragments to web servers or in HTTP Referer headers,
  // yet iOS preserves #t=... when a customer taps "Open in Safari" inside iPhone Code Scanner
  // (where sessionStorage/localStorage is isolated from full Safari).
  useEffect(function () {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.has('t')) {
        const cleanToken = String(params.get('t') || '').trim();
        params.delete('t');
        const nextQuery = params.toString();
        let nextHash = window.location.hash || '';
        if (cleanToken) {
          nextHash = '#t=' + encodeURIComponent(cleanToken);
        }
        const nextUrl = window.location.pathname + (nextQuery ? '?' + nextQuery : '') + nextHash;
        window.history.replaceState({}, document.title, nextUrl);
      } else if (trackedOrderId && trackingToken && !readTrackingTokenFromHash()) {
        // Ensure #t= stays in the URL hash while tracking an active order so tapping
        // "Open in Safari" from an in-app QR scanner never loses the token.
        const currentQuery = window.location.search || '';
        const nextUrl =
          window.location.pathname + currentQuery + '#t=' + encodeURIComponent(trackingToken);
        window.history.replaceState({}, document.title, nextUrl);
      }
    } catch (err) {
      // Ignore history API issues
    }
  }, [trackedOrderId, trackingToken]);

  // Manages which of the 2 customer tabs is currently active:
  // 'nearby' (Nearby Locker) or 'active_order' (Active Laundry Tracker)
  const [activeTab, setActiveTab] = useState(function () {
    if (readTrackedOrderIdFromUrl()) {
      return 'active_order';
    }
    return 'nearby';
  });

  function handleExitTracking() {
    clearTrackingTokenStorage(trackedOrderId);
    setTrackedOrderId('');
    setTrackingToken('');
    setActiveTab('nearby');
    try {
      const cleanUrl = window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
    } catch (err) {
      // Ignore history error
    }
  }

  // Public QR Tracking Route: If ?track=<orderId> is in the URL, open Active Order directly
  if (!user && trackedOrderId) {
    return (
      <MobileShell
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        trackedOrderId={trackedOrderId}
        onExitTracking={handleExitTracking}
      >
        <CustomerView
          activeTab="active_order"
          setActiveTab={setActiveTab}
          trackedOrderId={trackedOrderId}
          trackingToken={trackingToken}
        />
      </MobileShell>
    );
  }

  // Guard Clause: If not logged in and not tracking an order, render LoginView
  if (!user) {
    return <LoginView />;
  }

  // RBAC Driver Route: If user has RIDER role, render dedicated field portal
  if (user.role === ROLES.RIDER) {
    return <DriverView />;
  }

  // RBAC Operator Route: If user has OPERATOR role, render desktop workstation portal
  if (user.role === ROLES.OPERATOR) {
    return <OperatorView />;
  }

  // Customer / Guest Route: Wrapped inside standard MobileShell frame
  return (
    <MobileShell
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      trackedOrderId={trackedOrderId}
    >
      <CustomerView
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        trackedOrderId={trackedOrderId}
        trackingToken={trackingToken}
      />
    </MobileShell>
  );
}
