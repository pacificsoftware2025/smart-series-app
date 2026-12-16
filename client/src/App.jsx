import React, { useState } from 'react';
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

function readTrackingTokenFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('t');
    if (tokenParam) {
      return tokenParam.trim();
    }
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
    return readTrackingTokenFromUrl();
  });

  // Manages which of the 2 customer tabs is currently active:
  // 'nearby' (Nearby Locker) or 'active_order' (Active Laundry Tracker)
  const [activeTab, setActiveTab] = useState(function () {
    if (readTrackedOrderIdFromUrl()) {
      return 'active_order';
    }
    return 'nearby';
  });

  function handleExitTracking() {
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
