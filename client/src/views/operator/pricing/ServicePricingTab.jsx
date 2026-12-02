import React, { useState, useEffect, useCallback } from 'react';
import {
  Tag,
  Scale,
  Droplets,
  Save,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import {
  fetchOperatorPricing,
  saveOperatorPricing,
  getDefaultOperatorPricing
} from '../../../services/api';
import './ServicePricingTab.css';

// ==============================================================================
// REACT COMPONENT: ServicePricingTab
// Allows the Operator to configure and persist:
//   1. Laundry Service Tiers & Rates per kg (e.g. Wash Only, Wash & Dry, Fold)
//   2. Weight Rules & Compartment Load Capacities (Min kg, Small/Medium/Large max kg)
//   3. Soap, Detergent, Fabric Softener, Bleach & Additional Surcharges
//
// In Vanilla JS:
//   fetch('/api/pricing?operatorId=1').then(renderPricingInputs);
//   saveBtn.addEventListener('click', () => fetch('/api/pricing', { method: 'PUT', ... }));
//
// Strictly zero emojis and readable if/else helper blocks (no ternary operators).
// ==============================================================================
export function ServicePricingTab(props) {
  const onPricingSaved = props.onPricingSaved;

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

  const initialDefaults = getDefaultOperatorPricing();

  // Core state arrays & objects
  const [services, setServices] = useState(initialDefaults.services);
  const [weightRules, setWeightRules] = useState(initialDefaults.weightRules);
  const [addons, setAddons] = useState(initialDefaults.addons);

  // Active sub-tab: 'services' | 'weights' | 'addons'
  // In Vanilla JS: let activePricingTab = 'services';
  const [activePricingTab, setActivePricingTab] = useState('services');

  // Loading & Save feedback state
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusType, setStatusType] = useState('success'); // 'success' | 'error'

  // Inline "Add Custom Service" form state
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDesc, setNewServiceDesc] = useState('');
  const [newServiceRate, setNewServiceRate] = useState('0');

  function readSavedAddonCategories(storageKey) {
    try {
      const savedRaw = localStorage.getItem(storageKey);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to read saved add-on categories:', err);
    }
    return [];
  }

  // Inline "Add Soap / Surcharge" form state
  // (Like reading saved dropdown options from localStorage in Vanilla JS)
  const categoryStorageKey = 'sll_operator_addon_categories_' + (operatorId || 'default');
  const [addonCategories, setAddonCategories] = useState(function () {
    return readSavedAddonCategories(categoryStorageKey);
  });
  const [newAddonName, setNewAddonName] = useState('');
  const [newAddonCategory, setNewAddonCategory] = useState(function () {
    const savedList = readSavedAddonCategories(categoryStorageKey);
    if (savedList.length > 0) {
      return savedList[0];
    }
    return '';
  });
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [newAddonPrice, setNewAddonPrice] = useState('0');

  // Load saved pricing for this operator on mount
  const loadPricing = useCallback(async function () {
    setIsLoading(true);
    try {
      const data = await fetchOperatorPricing(operatorId);
      if (data) {
        if (Array.isArray(data.services) && data.services.length > 0) {
          setServices(data.services);
        }
        if (data.weightRules) {
          setWeightRules(data.weightRules);
        }
        if (Array.isArray(data.addons)) {
          setAddons(data.addons);
          setAddonCategories(function (prevCats) {
            const merged = prevCats.slice();
            for (let i = 0; i < data.addons.length; i += 1) {
              const cat = String(data.addons[i].category || '').trim();
              if (cat && merged.indexOf(cat) === -1) {
                merged.push(cat);
              }
            }
            try {
              localStorage.setItem(categoryStorageKey, JSON.stringify(merged));
            } catch (err) {
              console.error('Failed to save add-on categories:', err);
            }
            return merged;
          });
          setNewAddonCategory(function (prevSelected) {
            if (prevSelected) {
              return prevSelected;
            }
            for (let i = 0; i < data.addons.length; i += 1) {
              const cat = String(data.addons[i].category || '').trim();
              if (cat) {
                return cat;
              }
            }
            return '';
          });
        }
      }
    } catch (err) {
      console.warn('[ServicePricingTab] Error loading pricing:', err);
    } finally {
      setIsLoading(false);
    }
  }, [operatorId]);

  useEffect(function () {
    loadPricing();
  }, [loadPricing]);

  // ---------------------------------------------------------------------------
  // 1. SERVICE TIER HANDLERS (Rate per kg, Label, Active toggle, Custom add)
  // ---------------------------------------------------------------------------
  function handleServiceFieldChange(serviceId, fieldName, value) {
    const updated = services.map(function (svc) {
      if (svc.id !== serviceId) {
        return svc;
      }
      const copy = { ...svc };
      if (fieldName === 'price' || fieldName === 'ratePerKg') {
        const parsed = parseFloat(value);
        let nextPrice = 0;
        if (!isNaN(parsed) && parsed >= 0) {
          nextPrice = parsed;
        }
        copy.price = nextPrice;
        copy.ratePerKg = nextPrice;
      } else {
        copy[fieldName] = value;
      }
      return copy;
    });
    setServices(updated);
    setStatusMessage('');
  }

  function handleToggleServiceActive(serviceId) {
    const activeCount = services.filter(function (s) {
      return s.active;
    }).length;

    const target = services.find(function (s) {
      return s.id === serviceId;
    });

    if (target && target.active && activeCount <= 1) {
      setStatusType('error');
      setStatusMessage('At least one laundry service tier must remain active.');
      return;
    }

    const updated = services.map(function (svc) {
      if (svc.id === serviceId) {
        return { ...svc, active: !svc.active };
      }
      return svc;
    });
    setServices(updated);
    setStatusMessage('');
  }

  function handleAddCustomService() {
    if (!newServiceName.trim()) {
      setStatusType('error');
      setStatusMessage('Please enter a service name before adding.');
      return;
    }

    let rateNum = parseFloat(newServiceRate);
    if (isNaN(rateNum) || rateNum < 0) {
      rateNum = 0;
    }

    let descText = newServiceDesc.trim();
    if (!descText) {
      descText = 'Custom operator laundry service';
    }

    const customItem = {
      id: 'custom_svc_' + Date.now(),
      label: newServiceName.trim(),
      description: descText,
      price: rateNum,
      ratePerKg: rateNum,
      active: true,
      isCustom: true,
    };

    setServices(services.concat([customItem]));
    setNewServiceName('');
    setNewServiceDesc('');
    setNewServiceRate('0');
    setStatusMessage('');
  }

  function handleDeleteCustomService(serviceId) {
    const remaining = services.filter(function (s) {
      return s.id !== serviceId;
    });
    setServices(remaining);
    setStatusMessage('');
  }

  // ---------------------------------------------------------------------------
  // 2. WEIGHT & CAPACITY HANDLERS
  // ---------------------------------------------------------------------------
  function handleWeightRuleChange(fieldName, rawValue) {
    let parsed = parseFloat(rawValue);
    if (isNaN(parsed) || parsed < 0) {
      parsed = 0;
    }
    const nextRules = { ...weightRules };
    nextRules[fieldName] = parsed;
    setWeightRules(nextRules);
    setStatusMessage('');
  }

  // ---------------------------------------------------------------------------
  // 3. SOAP, DETERGENT & SURCHARGE HANDLERS
  // ---------------------------------------------------------------------------
  function handleAddonFieldChange(addonId, fieldName, value) {
    const updated = addons.map(function (item) {
      if (item.id !== addonId) {
        return item;
      }
      const copy = { ...item };
      if (fieldName === 'price') {
        const parsed = parseFloat(value);
        if (isNaN(parsed) || parsed < 0) {
          copy.price = 0;
        } else {
          copy.price = parsed;
        }
      } else {
        copy[fieldName] = value;
      }
      return copy;
    });
    setAddons(updated);
    setStatusMessage('');
  }

  function handleToggleAddonActive(addonId) {
    const updated = addons.map(function (item) {
      if (item.id === addonId) {
        return { ...item, active: !item.active };
      }
      return item;
    });
    setAddons(updated);
    setStatusMessage('');
  }

  function handleToggleAddonAutoApply(addonId) {
    const updated = addons.map(function (item) {
      if (item.id === addonId) {
        return { ...item, autoApply: !item.autoApply };
      }
      return item;
    });
    setAddons(updated);
    setStatusMessage('');
  }

  // Add a custom category to the dropdown (most recent first) and persist it
  function handleSaveNewCategory() {
    const trimmed = newCategoryInput.trim().slice(0, 30);
    if (!trimmed) {
      setStatusType('error');
      setStatusMessage('Please enter a category name.');
      return;
    }

    const filtered = addonCategories.filter(function (cat) {
      return cat.toLowerCase() !== trimmed.toLowerCase();
    });
    const updated = [trimmed].concat(filtered);
    setAddonCategories(updated);
    setNewAddonCategory(trimmed);
    setNewCategoryInput('');
    setIsAddingCategory(false);
    setStatusMessage('');

    try {
      localStorage.setItem(categoryStorageKey, JSON.stringify(updated));
    } catch (err) {
      console.error('Failed to persist add-on categories:', err);
    }
  }

  function handleCategorySelectChange(e) {
    const value = e.target.value;
    if (value === '__ADD_CATEGORY__') {
      setIsAddingCategory(true);
      return;
    }
    setNewAddonCategory(value);
  }

  function handleAddCustomAddon() {
    if (!newAddonName.trim()) {
      setStatusType('error');
      setStatusMessage('Please enter an add-on item name before adding.');
      return;
    }

    const chosenCategory = newAddonCategory.trim();
    if (!chosenCategory) {
      setStatusType('error');
      setStatusMessage('Please add and select a category first.');
      return;
    }

    let priceNum = parseFloat(newAddonPrice);
    if (isNaN(priceNum) || priceNum < 0) {
      priceNum = 0;
    }

    const customAddon = {
      id: 'custom_addon_' + Date.now(),
      label: newAddonName.trim(),
      description: chosenCategory + ' add-on',
      price: priceNum,
      category: chosenCategory,
      autoApply: false,
      active: true,
      isCustom: true,
    };

    setAddons(addons.concat([customAddon]));
    setNewAddonName('');
    setNewAddonPrice('0');
    setStatusMessage('');
  }

  function handleDeleteCustomAddon(addonId) {
    const remaining = addons.filter(function (a) {
      return a.id !== addonId;
    });
    setAddons(remaining);
    setStatusMessage('');
  }

  // ---------------------------------------------------------------------------
  // 4. SAVE OR RESET ALL PRICING SETTINGS
  // ---------------------------------------------------------------------------
  async function handleSaveAllPricing() {
    if (isSaving) {
      return;
    }

    setIsSaving(true);
    setStatusMessage('');

    const payload = {
      services: services,
      weightRules: weightRules,
      addons: addons,
    };

    try {
      const result = await saveOperatorPricing(operatorId, payload);
      setStatusType('success');
      if (result && result.savedOffline) {
        setStatusMessage('Service & Pricing changes saved locally. Push backend updates to sync with PostgreSQL.');
      } else {
        setStatusMessage('Service & Pricing settings saved to PostgreSQL. Washing & Billing and Kiosk rates updated.');
      }
      if (onPricingSaved) {
        onPricingSaved(payload);
      }
    } catch (err) {
      setStatusType('error');
      if (err && err.message) {
        setStatusMessage(err.message);
      } else {
        setStatusMessage('Failed to save pricing settings.');
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleResetDefaults() {
    const freshDefaults = getDefaultOperatorPricing();
    setServices(freshDefaults.services);
    setWeightRules(freshDefaults.weightRules);
    setAddons(freshDefaults.addons);
    setStatusType('success');
    setStatusMessage('Default rates restored in editor. Click "Save Pricing Changes" to apply.');
  }

  // ---------------------------------------------------------------------------
  // HELPER FUNCTIONS FOR CLEAN RENDERING (NO TERNARY OPERATORS)
  // ---------------------------------------------------------------------------
  function getRowClass(isActive) {
    if (isActive) {
      return 'pricing-item-row';
    }
    return 'pricing-item-row inactive';
  }

  function getToggleClass(isActive) {
    if (isActive) {
      return 'pricing-toggle-btn active';
    }
    return 'pricing-toggle-btn';
  }

  function renderToggleLabel(isActive) {
    if (isActive) {
      return 'Active';
    }
    return 'Disabled';
  }

  function getCategoryBadgeClass(cat) {
    if (cat === 'soap') {
      return 'pricing-cat-badge pricing-cat-soap';
    }
    return 'pricing-cat-badge pricing-cat-surcharge';
  }

  function renderCategoryLabel(cat) {
    if (cat === 'soap') {
      return 'Soap / Consumable';
    }
    if (cat === 'surcharge') {
      return 'Surcharge';
    }
    if (cat) {
      return cat;
    }
    return 'General';
  }

  function getAutoModeClass(isAuto) {
    if (isAuto) {
      return 'pricing-mode-btn auto';
    }
    return 'pricing-mode-btn';
  }

  function renderAutoModeLabel(isAuto) {
    if (isAuto) {
      return 'Auto-Include Every Load';
    }
    return 'Optional Add-on';
  }

  function getToastClass() {
    if (statusType === 'error') {
      return 'pricing-toast pricing-toast-error';
    }
    return 'pricing-toast pricing-toast-success';
  }

  function getPricingTabClass(tabKey) {
    if (activePricingTab === tabKey) {
      return 'pricing-tab-btn active';
    }
    return 'pricing-tab-btn';
  }

  function getServicePriceValue(svc) {
    if (svc && svc.price !== undefined) {
      return svc.price;
    }
    if (svc && svc.ratePerKg !== undefined) {
      return svc.ratePerKg;
    }
    return 0;
  }

  function renderSaveButtonContent() {
    if (isSaving) {
      return (
        <>
          <Loader2 size={14} className="animate-spin" />
          <span>Saving Pricing...</span>
        </>
      );
    }
    return (
      <>
        <Save size={14} />
        <span>Save Pricing Changes</span>
      </>
    );
  }

  // Live Sample Preview Calculation (Sample load using Default Scale Weight + Primary Active Service)
  let previewService = services[0];
  for (let i = 0; i < services.length; i++) {
    if (services[i].active) {
      previewService = services[i];
      if (services[i].id === 'wash_dry_fold') {
        break;
      }
    }
  }

  let sampleWeight = Number(weightRules.defaultScaleKg) || 0;
  const minKg = Number(weightRules.minBillableKg) || 0;
  if (sampleWeight < minKg) {
    sampleWeight = minKg;
  }

  let previewPrice = 0;
  let previewServiceName = 'No service configured';
  if (previewService) {
    if (previewService.price !== undefined) {
      previewPrice = Number(previewService.price) || 0;
    } else {
      previewPrice = Number(previewService.ratePerKg) || 0;
    }
    previewServiceName = previewService.label;
  }

  let autoSoapTotal = 0;
  for (let j = 0; j < addons.length; j++) {
    const ad = addons[j];
    if (ad.active && ad.autoApply) {
      autoSoapTotal += Number(ad.price) || 0;
    }
  }

  const sampleTotal = (previewPrice + autoSoapTotal).toFixed(2);

  let activeServicesCount = 0;
  for (let k = 0; k < services.length; k++) {
    if (services[k].active) {
      activeServicesCount++;
    }
  }

  let activeAddonsCount = 0;
  for (let m = 0; m < addons.length; m++) {
    if (addons[m].active) {
      activeAddonsCount++;
    }
  }

  if (isLoading) {
    return (
      <div className="pricing-card" style={{ alignItems: 'center', justifyContent: 'center', minHeight: 280 }}>
        <Loader2 size={20} className="animate-spin" color="#ea580c" />
        <span style={{ fontSize: 13, color: '#64748b', fontWeight: 600 }}>
          Loading service rates and soap pricing...
        </span>
      </div>
    );
  }

  return (
    <div className="pricing-container">
      {/* TOP HEADER */}
      <div className="pricing-header">
        <div>
          <h2 className="pricing-header-title">Service & Pricing</h2>
          <p className="pricing-header-sub">
            Adjust laundry service prices per kg, minimum weight rules, soap/detergent charges, and extra surcharges.
          </p>
        </div>

        <div className="pricing-header-actions">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isSaving}
            className="pricing-btn-secondary"
          >
            <RotateCcw size={13} />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            onClick={handleSaveAllPricing}
            disabled={isSaving}
            className="pricing-btn-primary"
          >
            {renderSaveButtonContent()}
          </button>
        </div>
      </div>

      {/* SAVE / VALIDATION FEEDBACK BANNER */}
      {statusMessage !== '' && (
        <div className={getToastClass()}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {statusType === 'error' && <AlertTriangle size={15} />}
            {statusType !== 'error' && <CheckCircle2 size={15} />}
            <span>{statusMessage}</span>
          </div>
        </div>
      )}

      {/* LIVE SAMPLE ESTIMATE PREVIEW */}
      <div className="pricing-preview-bar">
        <div className="pricing-preview-left">
          <span className="pricing-preview-tag">Live Billing Formula Preview</span>
          <span className="pricing-preview-formula">
            {previewServiceName} (₱{previewPrice.toFixed(2)})
            {autoSoapTotal > 0 && ' + Auto-Included Soap (₱' + autoSoapTotal.toFixed(2) + ')'}
          </span>
        </div>

        <div className="pricing-preview-total-box">
          <span className="pricing-preview-total-label">Sample Invoice:</span>
          <span className="pricing-preview-total-val">₱{sampleTotal}</span>
        </div>
      </div>

      {/* TAB NAVIGATION: LAUNDRY SERVICES | WEIGHT RULES | SOAP & SURCHARGES */}
      <div className="pricing-tabs-bar">
        <button
          type="button"
          onClick={function () { setActivePricingTab('services'); }}
          className={getPricingTabClass('services')}
        >
          <Tag size={15} />
          <span>Laundry Services</span>
          <span className="pricing-tab-badge">{services.length}</span>
        </button>

        <button
          type="button"
          onClick={function () { setActivePricingTab('weights'); }}
          className={getPricingTabClass('weights')}
        >
          <Scale size={15} />
          <span>Weight & Load Rules</span>
        </button>

        <button
          type="button"
          onClick={function () { setActivePricingTab('addons'); }}
          className={getPricingTabClass('addons')}
        >
          <Droplets size={15} />
          <span>Soap & Surcharges</span>
          <span className="pricing-tab-badge">{addons.length}</span>
        </button>
      </div>

      {/* ACTIVE TAB CONTENT */}
      <div className="pricing-tab-panel">
        {/* =============================================================== */}
        {/* TAB 1: LAUNDRY SERVICES (₱/KG)                                  */}
        {/* =============================================================== */}
        {activePricingTab === 'services' && (
          <div className="pricing-card">
            <div className="pricing-card-head">
              <div className="pricing-card-title-group">
                <h3 className="pricing-card-title">
                  <Tag size={16} color="#ea580c" />
                  <span>Laundry Services</span>
                </h3>
                <p className="pricing-card-sub">
                  Click any name, description, or price to adjust service pricing.
                </p>
              </div>
              <span className="pricing-count-pill">{activeServicesCount} Active</span>
            </div>

            <div className="pricing-items-list">
              {services.length === 0 && (
                <div style={{ padding: '1rem', textAlign: 'center', color: '#64748b', fontSize: '0.8125rem', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                  No laundry services configured yet. Add your first service tier below.
                </div>
              )}
              {services.map(function (svc) {
                return (
                  <div key={svc.id} className={getRowClass(svc.active)}>
                    <div className="pricing-item-top">
                      <div className="pricing-item-info">
                        <input
                          type="text"
                          value={svc.label}
                          onChange={function (e) {
                            handleServiceFieldChange(svc.id, 'label', e.target.value);
                          }}
                          className="pricing-inline-name"
                          aria-label="Service name"
                        />
                        <input
                          type="text"
                          value={svc.description}
                          onChange={function (e) {
                            handleServiceFieldChange(svc.id, 'description', e.target.value);
                          }}
                          className="pricing-inline-desc"
                          placeholder="Service description..."
                          aria-label="Service description"
                        />
                      </div>

                      <div className="pricing-rate-controls">
                        <div className="pricing-currency-box">
                          <span className="pricing-peso-prefix">₱</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={getServicePriceValue(svc)}
                            onChange={function (e) {
                              handleServiceFieldChange(svc.id, 'price', e.target.value);
                            }}
                            className="pricing-num-input"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={function () {
                            handleToggleServiceActive(svc.id);
                          }}
                          className={getToggleClass(svc.active)}
                        >
                          {renderToggleLabel(svc.active)}
                        </button>

                        {svc.isCustom && (
                          <button
                            type="button"
                            onClick={function () {
                              handleDeleteCustomService(svc.id);
                            }}
                            className="pricing-delete-btn"
                            title="Delete custom service"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Custom Service Form */}
            <div className="pricing-add-box">
              <span className="pricing-add-title">Add New Laundry Service Tier</span>
              <div className="pricing-add-row">
                <input
                  type="text"
                  value={newServiceName}
                  onChange={function (e) {
                    setNewServiceName(e.target.value);
                  }}
                  placeholder="Service name (e.g. Delicate Handwash)"
                  className="pricing-text-input"
                />
                <input
                  type="text"
                  value={newServiceDesc}
                  onChange={function (e) {
                    setNewServiceDesc(e.target.value);
                  }}
                  placeholder="Short description"
                  className="pricing-text-input"
                />
                <div className="pricing-currency-box">
                  <span className="pricing-peso-prefix">₱</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={newServiceRate}
                    onChange={function (e) {
                      setNewServiceRate(e.target.value);
                    }}
                    className="pricing-num-input"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddCustomService}
                  className="pricing-btn-secondary"
                >
                  <Plus size={13} />
                  <span>Add Service</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 2: WEIGHT & COMPARTMENT CAPACITY RULES                      */}
        {/* =============================================================== */}
        {activePricingTab === 'weights' && (
          <div className="pricing-card">
            <div className="pricing-card-head">
              <div className="pricing-card-title-group">
                <h3 className="pricing-card-title">
                  <Scale size={16} color="#ea580c" />
                  <span>Weight & Compartment Load Rules (kg)</span>
                </h3>
                <p className="pricing-card-sub">
                  Set minimum billable weight and maximum kg limits shown on locker compartments.
                </p>
              </div>
            </div>

            <div className="pricing-weight-grid">
              <div className="pricing-weight-field">
                <span className="pricing-weight-label">Minimum Billable Weight</span>
                <span className="pricing-weight-sub">Minimum kg charged per laundry bag</span>
                <div className="pricing-currency-box" style={{ alignSelf: 'flex-start' }}>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={weightRules.minBillableKg}
                    onChange={function (e) {
                      handleWeightRuleChange('minBillableKg', e.target.value);
                    }}
                    className="pricing-num-input"
                  />
                  <span className="pricing-unit-suffix">kg</span>
                </div>
              </div>

              <div className="pricing-weight-field">
                <span className="pricing-weight-label">Default Scale Starting Weight</span>
                <span className="pricing-weight-sub">Initial kg value in Washing & Billing</span>
                <div className="pricing-currency-box" style={{ alignSelf: 'flex-start' }}>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={weightRules.defaultScaleKg}
                    onChange={function (e) {
                      handleWeightRuleChange('defaultScaleKg', e.target.value);
                    }}
                    className="pricing-num-input"
                  />
                  <span className="pricing-unit-suffix">kg</span>
                </div>
              </div>

              <div className="pricing-weight-field">
                <span className="pricing-weight-label">Small Compartment Max</span>
                <span className="pricing-weight-sub">Displayed on Small kiosk doors</span>
                <div className="pricing-currency-box" style={{ alignSelf: 'flex-start' }}>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={weightRules.smallMaxKg}
                    onChange={function (e) {
                      handleWeightRuleChange('smallMaxKg', e.target.value);
                    }}
                    className="pricing-num-input"
                  />
                  <span className="pricing-unit-suffix">kg</span>
                </div>
              </div>

              <div className="pricing-weight-field">
                <span className="pricing-weight-label">Medium Compartment Max</span>
                <span className="pricing-weight-sub">Displayed on Medium kiosk doors</span>
                <div className="pricing-currency-box" style={{ alignSelf: 'flex-start' }}>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={weightRules.mediumMaxKg}
                    onChange={function (e) {
                      handleWeightRuleChange('mediumMaxKg', e.target.value);
                    }}
                    className="pricing-num-input"
                  />
                  <span className="pricing-unit-suffix">kg</span>
                </div>
              </div>

              <div className="pricing-weight-field">
                <span className="pricing-weight-label">Large Compartment Max</span>
                <span className="pricing-weight-sub">Displayed on Large kiosk doors</span>
                <div className="pricing-currency-box" style={{ alignSelf: 'flex-start' }}>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={weightRules.largeMaxKg}
                    onChange={function (e) {
                      handleWeightRuleChange('largeMaxKg', e.target.value);
                    }}
                    className="pricing-num-input"
                  />
                  <span className="pricing-unit-suffix">kg</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 3: SOAP, DETERGENT, SOFTENER & SURCHARGES                   */}
        {/* =============================================================== */}
        {activePricingTab === 'addons' && (
          <div className="pricing-card">
            <div className="pricing-card-head">
              <div className="pricing-card-title-group">
                <h3 className="pricing-card-title">
                  <Droplets size={16} color="#ea580c" />
                  <span>Soap, Softener & Additional Charges</span>
                </h3>
                <p className="pricing-card-sub">
                  Manage detergent soap, fabric conditioner, bleach, and special handling fees.
                </p>
              </div>
              <span className="pricing-count-pill">{activeAddonsCount} Active</span>
            </div>

            <div className="pricing-items-list">
              {addons.length === 0 && (
                <div style={{ padding: '1rem', textAlign: 'center', color: '#64748b', fontSize: '0.8125rem', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1' }}>
                  No soap, softener, or surcharge items configured yet. Add an item below.
                </div>
              )}
              {addons.map(function (item) {
                return (
                  <div key={item.id} className={getRowClass(item.active)}>
                    <div className="pricing-item-top">
                      <div className="pricing-item-info">
                        <input
                          type="text"
                          value={item.label}
                          onChange={function (e) {
                            handleAddonFieldChange(item.id, 'label', e.target.value);
                          }}
                          className="pricing-inline-name"
                          aria-label="Add-on name"
                        />
                        <input
                          type="text"
                          value={item.description}
                          onChange={function (e) {
                            handleAddonFieldChange(item.id, 'description', e.target.value);
                          }}
                          className="pricing-inline-desc"
                          placeholder="Item description..."
                          aria-label="Add-on description"
                        />
                      </div>

                      <div className="pricing-rate-controls">
                        <div className="pricing-currency-box">
                          <span className="pricing-peso-prefix">₱</span>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={item.price}
                            onChange={function (e) {
                              handleAddonFieldChange(item.id, 'price', e.target.value);
                            }}
                            className="pricing-num-input"
                          />
                          <span className="pricing-unit-suffix">/load</span>
                        </div>

                        <button
                          type="button"
                          onClick={function () {
                            handleToggleAddonActive(item.id);
                          }}
                          className={getToggleClass(item.active)}
                        >
                          {renderToggleLabel(item.active)}
                        </button>

                        {item.isCustom && (
                          <button
                            type="button"
                            onClick={function () {
                              handleDeleteCustomAddon(item.id);
                            }}
                            className="pricing-delete-btn"
                            title="Delete custom item"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="pricing-addon-meta-row">
                      <span className={getCategoryBadgeClass(item.category)}>
                        {renderCategoryLabel(item.category)}
                      </span>

                      <button
                        type="button"
                        onClick={function () {
                          handleToggleAddonAutoApply(item.id);
                        }}
                        className={getAutoModeClass(item.autoApply)}
                      >
                        {renderAutoModeLabel(item.autoApply)}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Custom Soap or Surcharge Form */}
            <div className="pricing-add-box">
              <span className="pricing-add-title">Add Soap, Consumable, or Surcharge</span>
              <div className="pricing-add-row">
                <input
                  type="text"
                  value={newAddonName}
                  onChange={function (e) {
                    setNewAddonName(e.target.value);
                  }}
                  placeholder="e.g. Scent Booster Beads or Extra Bag"
                  className="pricing-text-input"
                />
                {isAddingCategory && (
                  <div className="pricing-category-inline">
                    <input
                      type="text"
                      value={newCategoryInput}
                      onChange={function (e) {
                        setNewCategoryInput(e.target.value);
                      }}
                      onKeyDown={function (e) {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveNewCategory();
                        }
                      }}
                      placeholder="New category name"
                      maxLength={30}
                      className="pricing-text-input pricing-category-input"
                    />
                    <button
                      type="button"
                      className="pricing-btn-secondary pricing-category-save-btn"
                      onClick={handleSaveNewCategory}
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      className="pricing-btn-secondary pricing-category-cancel-btn"
                      onClick={function () {
                        setIsAddingCategory(false);
                        setNewCategoryInput('');
                      }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
                {!isAddingCategory && addonCategories.length === 0 && (
                  <button
                    type="button"
                    className="pricing-btn-secondary pricing-add-category-btn"
                    onClick={function () {
                      setIsAddingCategory(true);
                    }}
                  >
                    + Category
                  </button>
                )}
                {!isAddingCategory && addonCategories.length > 0 && (
                  <select
                    value={newAddonCategory}
                    onChange={handleCategorySelectChange}
                    className="pricing-select-input"
                  >
                    {addonCategories.map(function (cat) {
                      return (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      );
                    })}
                    <option value="__ADD_CATEGORY__">+ Add Category</option>
                  </select>
                )}
                <div className="pricing-currency-box">
                  <span className="pricing-peso-prefix">₱</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={newAddonPrice}
                    onChange={function (e) {
                      setNewAddonPrice(e.target.value);
                    }}
                    className="pricing-num-input"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddCustomAddon}
                  className="pricing-btn-secondary"
                >
                  <Plus size={13} />
                  <span>Add Item</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
