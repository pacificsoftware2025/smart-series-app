import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { 
  Building2, 
  Truck, 
  AlertCircle,
  Loader2,
  Eye,
  EyeOff
} from 'lucide-react';
import kioskIllustration from '../../assets/images/smartbox-kiosk-illustration.jpg';
import './LoginView.css';

// ==============================================================================
// REACT COMPONENT: LoginView
// Split-Screen Layout with Operator/Rider Role Toggle and Smartbox Kiosk Visual
// Sign-In only: Operator accounts are provisioned by Super Admin; Rider accounts
// are created inside the Operator Dashboard.
// Strictly zero ternary operators and zero emojis.
// ==============================================================================
export function LoginView() {
  const auth = useAuth();
  const loginOperatorWithApi = auth.loginOperatorWithApi;
  const loginRiderWithApi = auth.loginRiderWithApi;
  let authNotice = '';
  if (typeof auth.authNotice === 'string') {
    authNotice = auth.authNotice;
  }
  const clearAuthNotice = auth.clearAuthNotice;

  // Active role selector: 'operator' | 'rider'
  // useState acts like `let selectedRole = 'operator'` in Vanilla JS,
  // re-rendering the form automatically when the user switches portals.
  const [selectedRole, setSelectedRole] = useState('operator');

  // Form Fields (all left blank by default so only clean placeholders appear)
  // In Vanilla JS: let loginId = ''; let password = '';
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Toggle password visibility handler
  function handleToggleShowPassword() {
    if (showPassword) {
      setShowPassword(false);
    } else {
      setShowPassword(true);
    }
  }

  function getPasswordInputType() {
    if (showPassword) {
      return 'text';
    }
    return 'password';
  }

  function getLoginFieldType() {
    if (selectedRole === 'rider') {
      return 'email';
    }
    return 'text';
  }

  function getLoginFieldPlaceholder() {
    if (selectedRole === 'rider') {
      return 'Email';
    }
    return 'Username';
  }

  function getLoginFieldAutoComplete() {
    if (selectedRole === 'rider') {
      return 'email';
    }
    return 'username';
  }

  // Role toggle handlers (keep inputs clean, no pre-filled dummy accounts)
  function handleSelectOperatorRole() {
    setSelectedRole('operator');
    setLoginId('');
    setErrorMsg('');
  }

  function handleSelectRiderRole() {
    setSelectedRole('rider');
    setLoginId('');
    setErrorMsg('');
  }

  // Submit Handler
  async function handleSubmit(e) {
    if (e && e.preventDefault) {
      e.preventDefault();
    }

    if (!loginId || loginId.trim() === '') {
      if (selectedRole === 'rider') {
        setErrorMsg('Please enter your email address');
      } else {
        setErrorMsg('Please enter your username');
      }
      return;
    }

    if (!password || password.trim() === '') {
      setErrorMsg('Please enter your password');
      return;
    }

    setErrorMsg('');
    if (clearAuthNotice) {
      clearAuthNotice();
    }

    // Operator Authentication: Backend API endpoint (/api/auth/login) using ggb_ username
    if (selectedRole === 'operator') {
      setIsSubmitting(true);
      try {
        await loginOperatorWithApi(loginId.trim(), password, rememberMe);
      } catch (err) {
        let msg = 'Authentication failed';
        if (err && err.message) {
          msg = err.message;
        }
        setErrorMsg(msg);
        setIsSubmitting(false);
        return;
      }
      setIsSubmitting(false);
      return;
    }

    // Rider Authentication: Backend API endpoint (/api/auth/rider/login) using email
    setIsSubmitting(true);
    try {
      await loginRiderWithApi(loginId.trim(), password, rememberMe);
    } catch (err) {
      let riderErrMsg = 'Rider authentication failed';
      if (err && err.message) {
        riderErrMsg = err.message;
      }
      setErrorMsg(riderErrMsg);
      setIsSubmitting(false);
      return;
    }
    setIsSubmitting(false);
  }

  // Helper functions replacing ternary operators
  function getRoleButtonClass(role) {
    if (selectedRole === role) {
      return 'ref-role-btn active';
    }
    return 'ref-role-btn';
  }

  function getSubmitButtonText() {
    let roleLabel = 'Operator';
    if (selectedRole === 'rider') {
      roleLabel = 'Rider';
    }

    if (isSubmitting) {
      return 'Signing In as ' + roleLabel + '...';
    }
    return 'Sign In as ' + roleLabel;
  }

  return (
    <div className="ref-auth-page-wrapper">
      
      {/* Centered Modern Dual-Panel Card */}
      <div className="ref-auth-split-card">

        {/* ------------------------------------------------------------- */}
        {/* LEFT COLUMN: INTERACTIVE FORM & ROLE SELECTOR                 */}
        {/* ------------------------------------------------------------- */}
        <div className="ref-form-column">

          {/* Top Brand Logo with Safety Orange Pill */}
          <div className="ref-brand-row">
            <span className="ref-brand-icon-pill"></span>
            <span className="ref-brand-name">Laundry Management System</span>
          </div>

          {/* ----------------------------------------------------------- */}
          {/* 2 BUTTONS APPEAR FIRST BEFORE THE INPUT FIELDS              */}
          {/* ----------------------------------------------------------- */}
          <div className="ref-role-selector-wrap">
            <span className="ref-role-hint">Select Portal Access:</span>
            <div className="ref-role-buttons-row">
              <button
                type="button"
                onClick={handleSelectOperatorRole}
                className={getRoleButtonClass('operator')}
              >
                <Building2 size={16} />
                <span>Operator</span>
              </button>

              <button
                type="button"
                onClick={handleSelectRiderRole}
                className={getRoleButtonClass('rider')}
              >
                <Truck size={16} />
                <span>Rider</span>
              </button>
            </div>
          </div>

          {/* Error / Session Revoked Message Alert Banner */}
          {(errorMsg !== '' || authNotice !== '') && (
            <div className="ref-error-banner">
              <AlertCircle size={15} />
              <span>{errorMsg !== '' ? errorMsg : authNotice}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="ref-inputs-form" autoComplete="off">

            {/* Username (Operator) / Email (Rider) Field */}
            <div className="ref-input-group">
              <input
                type={getLoginFieldType()}
                value={loginId}
                onChange={function (e) { setLoginId(e.target.value); }}
                placeholder={getLoginFieldPlaceholder()}
                className="ref-text-input"
                autoComplete={getLoginFieldAutoComplete()}
                required
              />
            </div>

            {/* Password Field with Show/Hide Toggle */}
            <div className="ref-input-group ref-password-group">
              <input
                type={getPasswordInputType()}
                value={password}
                onChange={function (e) { setPassword(e.target.value); }}
                placeholder="Password"
                className="ref-text-input ref-password-input"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={handleToggleShowPassword}
                className="ref-password-toggle-btn"
                aria-label="Toggle password visibility"
              >
                {showPassword && <EyeOff size={18} />}
                {!showPassword && <Eye size={18} />}
              </button>
            </div>

            {/* Remember Me & Forgot Password Row */}
            <div className="ref-options-row">
              <label className="ref-remember-label">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={function (e) { setRememberMe(e.target.checked); }}
                  className="ref-checkbox"
                />
                <span>Remember me</span>
              </label>

              <button
                type="button"
                onClick={function () {
                  alert('Account provisioning & password recovery: Contact your platform Super Admin.');
                }}
                className="ref-forgot-btn"
              >
                Forgot Password?
              </button>
            </div>

            {/* Main Action Button in Brand Safety Orange */}
            <button 
              type="submit" 
              className="ref-submit-btn" 
              disabled={isSubmitting}
            >
              <span className="ref-submit-btn-inner">
                {isSubmitting && <Loader2 size={16} className="ref-spin" />}
                <span>{getSubmitButtonText()}</span>
              </span>
            </button>

            <div className="ref-switch-mode-row">
              <p className="ref-switch-text">
                Operator accounts are provisioned by your platform Super Admin.
              </p>
            </div>

            <div className="ref-powered-by">
              Powered by <strong>Grab &apos;n Go Bar</strong>
            </div>

          </form>

        </div>

        {/* ------------------------------------------------------------- */}
        {/* RIGHT COLUMN: OFFICIAL SMARTBOX LAUNDRY LOCKER KIOSK PHOTO    */}
        {/* ------------------------------------------------------------- */}
        <div className="ref-artwork-column">
          <div className="ref-artwork-card">
            <img 
              src={kioskIllustration} 
              alt="Grab 'n Go Smartbox Smart Laundry Locker Kiosk" 
              className="ref-artwork-photo"
            />
          </div>
        </div>

      </div>

    </div>
  );
}

export default LoginView;
