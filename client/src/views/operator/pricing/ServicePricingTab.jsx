import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../../context/AuthContext';
import {
  fetchOperatorPricing,
  saveOperatorPricing,
  getDefaultOperatorPricing
} from '../../../services/api';
import './ServicePricingTab.css';

// ==============================================================================
// REACT COMPONENT: ServicePricingTab
// Clean, symbol-free Service & Pricing configuration for Operators:
//   1. Services (flat laundry service prices)
//   2. Weight Rules (minimum billable & compartment max kg)
//   3. Add-ons (detergents, softeners, surcharges with custom categories)
// Strictly zero emojis, zero decorative symbols, and zero ternary operators.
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

  const [services, setServices] = useState(initialDefaults.services);
  const [weightRules, setWeightRules] = useState(initialDefaults.weightRules);
  const [addons, setAddons] = useState(initialDefaults.addons);
  const [activePricingTab, setActivePricingTab] = useState('services');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusType, setStatusType] = useState('success');

  // Add Service form state
  const [newServiceName, setNewServiceName] = useState('');
  const [newServiceDesc, setNewServiceDesc] = useState('');
  const [newServicePrice, setNewServicePrice] = useState('');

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
      console.warn('[ServicePricingTab] Load error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [operatorId, categoryStorageKey]);

  useEffect(function () {
    loadPricing();
  }, [loadPricing]);

  // Services handlers
  function handleServiceFieldChange(id, field, value) {
    setServices(function (prev) {
      return prev.map(function (item) {
        if (item.id === id) {
          const updated = Object.assign({}, item);
          if (field === 'price') {
            let num = parseFloat(value);
            if (isNaN(num) || num < 0) {
              num = 0;
            }
            updated.price = num;
          } else {
            updated[field] = value;
          }
          return updated;
        }
        return item;
      });
    });
  }

  function handleToggleServiceActive(id) {
    setServices(function (prev) {
      return prev.map(function (item) {
        if (item.id === id) {
          return Object.assign({}, item, { active: !item.active });
        }
        return item;
      });
    });
  }

  function handleRemoveService(id) {
    setServices(function (prev) {
      return prev.filter(function (item) {
        return item.id !== id;
      });
    });
  }

  function handleAddService() {
    if (!newServiceName.trim()) {
      setStatusType('error');
      setStatusMessage('Please enter a service name.');
      return;
    }

    let parsedPrice = parseFloat(newServicePrice);
    if (isNaN(parsedPrice) || parsedPrice < 0) {
      parsedPrice = 0;
    }

    const newItem = {
      id: 'custom_svc_' + Date.now(),
      label: newServiceName.trim(),
      description: newServiceDesc.trim() || 'Laundry service',
      price: parsedPrice,
      active: true,
      isCustom: true,
    };

    setServices(services.concat([newItem]));
    setNewServiceName('');
    setNewServiceDesc('');
    setNewServicePrice('');
    setStatusMessage('');
  }

  // Weight rules handlers
  function handleWeightRuleChange(field, value) {
    let num = parseFloat(value);
    if (isNaN(num) || num < 0) {
      num = 0;
    }
    setWeightRules(function (prev) {
      const updated = Object.assign({}, prev);
      updated[field] = num;
      return updated;
    });
  }

  // Add-ons handlers
  function handleAddonFieldChange(id, field, value) {
    setAddons(function (prev) {
      return prev.map(function (item) {
        if (item.id === id) {
          const updated = Object.assign({}, item);
          if (field === 'price') {
            let num = parseFloat(value);
            if (isNaN(num) || num < 0) {
              num = 0;
            }
            updated.price = num;
          } else {
            updated[field] = value;
          }
          return updated;
        }
        return item;
      });
    });
  }

  function handleToggleAddonActive(id) {
    setAddons(function (prev) {
      return prev.map(function (item) {
        if (item.id === id) {
          return Object.assign({}, item, { active: !item.active });
        }
        return item;
      });
    });
  }

  function handleToggleAddonAutoApply(id) {
    setAddons(function (prev) {
      return prev.map(function (item) {
        if (item.id === id) {
          return Object.assign({}, item, { autoApply: !item.autoApply });
        }
        return item;
      });
    });
  }

  function handleRemoveAddon(id) {
    setAddons(function (prev) {
      return prev.filter(function (item) {
        return item.id !== id;
      });
    });
  }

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
      setStatusMessage('Please enter an add-on name.');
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

  // Save & Reset handlers
  async function handleSaveChanges() {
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
        setStatusMessage('Service & Pricing settings saved locally.');
      } else {
        setStatusMessage('Service & Pricing settings saved.');
      }
      if (onPricingSaved) {
        onPricingSaved(payload);
      }
    } catch (err) {
      setStatusType('error');
      setStatusMessage(err.message || 'Failed to save settings.');
    } finally {
      setIsSaving(false);
    }
  }

  function handleResetDefaults() {
    if (isSaving) {
      return;
    }
    const confirmed = window.confirm('Clear all services, weight rules, and add-ons?');
    if (!confirmed) {
      return;
    }
    const fresh = getDefaultOperatorPricing();
    setServices(fresh.services);
    setWeightRules(fresh.weightRules);
    setAddons(fresh.addons);
    setStatusType('success');
    setStatusMessage('Settings cleared. Click Save Changes to apply.');
  }

  function getStatusToastClass() {
    if (statusType === 'error') {
      return 'sp-toast is-error';
    }
    return 'sp-toast is-success';
  }

  function getTabBtnClass(tabKey) {
    if (activePricingTab === tabKey) {
      return 'sp-tab-btn is-active';
    }
    return 'sp-tab-btn';
  }

  function getToggleBtnClass(isActive) {
    if (isActive) {
      return 'sp-toggle-btn is-active';
    }
    return 'sp-toggle-btn is-disabled';
  }

  function getAutoBtnClass(isAuto) {
    if (isAuto) {
      return 'sp-mode-btn is-auto';
    }
    return 'sp-mode-btn';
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

  let activeServicesCount = 0;
  for (let i = 0; i < services.length; i += 1) {
    if (services[i].active) {
      activeServicesCount += 1;
    }
  }

  let activeAddonsCount = 0;
  for (let j = 0; j < addons.length; j += 1) {
    if (addons[j].active) {
      activeAddonsCount += 1;
    }
  }

  return (
    <div className="sp-page">
      {/* 1. HEADER */}
      <div className="sp-header">
        <div>
          <h2 className="sp-title">Service &amp; Pricing</h2>
          <p className="sp-subtitle">
            Set laundry services, weight rules, and add-ons.
          </p>
        </div>

        <div className="sp-header-actions">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isSaving}
            className="sp-btn-secondary"
          >
            Reset
          </button>

          <button
            type="button"
            onClick={handleSaveChanges}
            disabled={isSaving}
            className="sp-btn-primary"
          >
            {isSaving && <span>Saving...</span>}
            {!isSaving && <span>Save Changes</span>}
          </button>
        </div>
      </div>

      {/* 2. FEEDBACK BANNER */}
      {statusMessage !== '' && (
        <div className={getStatusToastClass()}>
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={function () { setStatusMessage(''); }}
            className="sp-toast-close"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 3. SUB-TABS */}
      <div className="sp-tabs">
        <button
          type="button"
          onClick={function () { setActivePricingTab('services'); }}
          className={getTabBtnClass('services')}
        >
          Services ({services.length})
        </button>

        <button
          type="button"
          onClick={function () { setActivePricingTab('weights'); }}
          className={getTabBtnClass('weights')}
        >
          Weight Rules
        </button>

        <button
          type="button"
          onClick={function () { setActivePricingTab('addons'); }}
          className={getTabBtnClass('addons')}
        >
          Add-ons ({addons.length})
        </button>
      </div>

      {isLoading && (
        <div className="sp-state-box">
          Loading pricing settings...
        </div>
      )}

      {/* 4. SERVICES TAB */}
      {!isLoading && activePricingTab === 'services' && (
        <div className="sp-panel">
          <div className="sp-panel-head">
            <div>
              <h3 className="sp-panel-title">Laundry Services</h3>
              <p className="sp-panel-sub">Set service names and prices.</p>
            </div>
            <span className="sp-count-tag">{activeServicesCount} Active</span>
          </div>

          {services.length === 0 && (
            <div className="sp-empty-box">
              No services added yet. Add a service below.
            </div>
          )}

          {services.length > 0 && (
            <div className="sp-list">
              {services.map(function (svc) {
                let svcPriceVal = 0;
                if (svc.price !== undefined) {
                  svcPriceVal = svc.price;
                } else if (svc.ratePerKg !== undefined) {
                  svcPriceVal = svc.ratePerKg;
                }

                return (
                  <div key={svc.id} className="sp-row-card">
                    <div className="sp-row-main">
                      <input
                        type="text"
                        value={svc.label}
                        onChange={function (e) { handleServiceFieldChange(svc.id, 'label', e.target.value); }}
                        className="sp-inline-title"
                        placeholder="Service name"
                      />
                      <input
                        type="text"
                        value={svc.description}
                        onChange={function (e) { handleServiceFieldChange(svc.id, 'description', e.target.value); }}
                        className="sp-inline-desc"
                        placeholder="Short description"
                      />
                    </div>

                    <div className="sp-row-controls">
                      <div className="sp-price-box">
                        <span className="sp-currency">₱</span>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={svcPriceVal}
                          onChange={function (e) { handleServiceFieldChange(svc.id, 'price', e.target.value); }}
                          className="sp-num-input"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={function () { handleToggleServiceActive(svc.id); }}
                        className={getToggleBtnClass(svc.active)}
                      >
                        {svc.active && <span>Active</span>}
                        {!svc.active && <span>Disabled</span>}
                      </button>

                      <button
                        type="button"
                        onClick={function () { handleRemoveService(svc.id); }}
                        className="sp-remove-btn"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="sp-add-bar">
            <span className="sp-add-label">ADD SERVICE</span>
            <div className="sp-add-inputs">
              <input
                type="text"
                value={newServiceName}
                onChange={function (e) { setNewServiceName(e.target.value); }}
                placeholder="Service name (e.g. Wash & Dry)"
                className="sp-text-input"
              />
              <input
                type="text"
                value={newServiceDesc}
                onChange={function (e) { setNewServiceDesc(e.target.value); }}
                placeholder="Description"
                className="sp-text-input"
              />
              <div className="sp-price-box">
                <span className="sp-currency">₱</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={newServicePrice}
                  onChange={function (e) { setNewServicePrice(e.target.value); }}
                  placeholder="0"
                  className="sp-num-input"
                />
              </div>
              <button
                type="button"
                onClick={handleAddService}
                className="sp-add-btn"
              >
                Add Service
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. WEIGHT RULES TAB */}
      {!isLoading && activePricingTab === 'weights' && (
        <div className="sp-panel">
          <div className="sp-panel-head">
            <div>
              <h3 className="sp-panel-title">Weight Rules</h3>
              <p className="sp-panel-sub">Set minimum weight and compartment limits in kg.</p>
            </div>
          </div>

          <div className="sp-weights-grid">
            <div className="sp-weight-cell">
              <label className="sp-weight-title">Minimum Billable Weight</label>
              <span className="sp-weight-sub">Minimum kg per order</span>
              <div className="sp-price-box">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={weightRules.minBillableKg}
                  onChange={function (e) { handleWeightRuleChange('minBillableKg', e.target.value); }}
                  className="sp-num-input"
                />
                <span className="sp-unit">kg</span>
              </div>
            </div>

            <div className="sp-weight-cell">
              <label className="sp-weight-title">Default Scale Weight</label>
              <span className="sp-weight-sub">Starting value in Washing &amp; Billing</span>
              <div className="sp-price-box">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={weightRules.defaultScaleKg}
                  onChange={function (e) { handleWeightRuleChange('defaultScaleKg', e.target.value); }}
                  className="sp-num-input"
                />
                <span className="sp-unit">kg</span>
              </div>
            </div>

            <div className="sp-weight-cell">
              <label className="sp-weight-title">Small Compartment Max</label>
              <span className="sp-weight-sub">Max weight for Small doors</span>
              <div className="sp-price-box">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={weightRules.smallMaxKg}
                  onChange={function (e) { handleWeightRuleChange('smallMaxKg', e.target.value); }}
                  className="sp-num-input"
                />
                <span className="sp-unit">kg</span>
              </div>
            </div>

            <div className="sp-weight-cell">
              <label className="sp-weight-title">Medium Compartment Max</label>
              <span className="sp-weight-sub">Max weight for Medium doors</span>
              <div className="sp-price-box">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={weightRules.mediumMaxKg}
                  onChange={function (e) { handleWeightRuleChange('mediumMaxKg', e.target.value); }}
                  className="sp-num-input"
                />
                <span className="sp-unit">kg</span>
              </div>
            </div>

            <div className="sp-weight-cell">
              <label className="sp-weight-title">Large Compartment Max</label>
              <span className="sp-weight-sub">Max weight for Large doors</span>
              <div className="sp-price-box">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={weightRules.largeMaxKg}
                  onChange={function (e) { handleWeightRuleChange('largeMaxKg', e.target.value); }}
                  className="sp-num-input"
                />
                <span className="sp-unit">kg</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. ADD-ONS TAB */}
      {!isLoading && activePricingTab === 'addons' && (
        <div className="sp-panel">
          <div className="sp-panel-head">
            <div>
              <h3 className="sp-panel-title">Add-ons &amp; Charges</h3>
              <p className="sp-panel-sub">Manage detergents, softeners, and extra fees.</p>
            </div>
            <span className="sp-count-tag">{activeAddonsCount} Active</span>
          </div>

          {addons.length === 0 && (
            <div className="sp-empty-box">
              No add-ons added yet. Add an item below.
            </div>
          )}

          {addons.length > 0 && (
            <div className="sp-list">
              {addons.map(function (addon) {
                return (
                  <div key={addon.id} className="sp-row-card">
                    <div className="sp-row-main">
                      <div className="sp-addon-top">
                        <input
                          type="text"
                          value={addon.label}
                          onChange={function (e) { handleAddonFieldChange(addon.id, 'label', e.target.value); }}
                          className="sp-inline-title"
                          placeholder="Add-on name"
                        />
                        <span className="sp-cat-tag">
                          {renderCategoryLabel(addon.category)}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={addon.description}
                        onChange={function (e) { handleAddonFieldChange(addon.id, 'description', e.target.value); }}
                        className="sp-inline-desc"
                        placeholder="Short description"
                      />
                    </div>

                    <div className="sp-row-controls">
                      <div className="sp-price-box">
                        <span className="sp-currency">₱</span>
                        <input
                          type="number"
                          step="1"
                          min="0"
                          value={addon.price}
                          onChange={function (e) { handleAddonFieldChange(addon.id, 'price', e.target.value); }}
                          className="sp-num-input"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={function () { handleToggleAddonAutoApply(addon.id); }}
                        className={getAutoBtnClass(addon.autoApply)}
                      >
                        {addon.autoApply && <span>Auto-apply</span>}
                        {!addon.autoApply && <span>Optional</span>}
                      </button>

                      <button
                        type="button"
                        onClick={function () { handleToggleAddonActive(addon.id); }}
                        className={getToggleBtnClass(addon.active)}
                      >
                        {addon.active && <span>Active</span>}
                        {!addon.active && <span>Disabled</span>}
                      </button>

                      <button
                        type="button"
                        onClick={function () { handleRemoveAddon(addon.id); }}
                        className="sp-remove-btn"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="sp-add-bar">
            <span className="sp-add-label">ADD ITEM</span>
            <div className="sp-add-inputs">
              <input
                type="text"
                value={newAddonName}
                onChange={function (e) { setNewAddonName(e.target.value); }}
                placeholder="Item name (e.g. Tide, Downy)"
                className="sp-text-input"
              />

              {isAddingCategory && (
                <div className="sp-cat-inline">
                  <input
                    type="text"
                    value={newCategoryInput}
                    onChange={function (e) { setNewCategoryInput(e.target.value); }}
                    onKeyDown={function (e) {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveNewCategory();
                      }
                    }}
                    placeholder="Category name"
                    maxLength={30}
                    className="sp-text-input"
                  />
                  <button
                    type="button"
                    onClick={handleSaveNewCategory}
                    className="sp-add-btn"
                  >
                    Add
                  </button>
                  <button
                    type="button"
                    onClick={function () {
                      setIsAddingCategory(false);
                      setNewCategoryInput('');
                    }}
                    className="sp-btn-secondary"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {!isAddingCategory && addonCategories.length === 0 && (
                <button
                  type="button"
                  onClick={function () { setIsAddingCategory(true); }}
                  className="sp-btn-secondary"
                >
                  + Category
                </button>
              )}

              {!isAddingCategory && addonCategories.length > 0 && (
                <select
                  value={newAddonCategory}
                  onChange={handleCategorySelectChange}
                  className="sp-select-input"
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

              <div className="sp-price-box">
                <span className="sp-currency">₱</span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={newAddonPrice}
                  onChange={function (e) { setNewAddonPrice(e.target.value); }}
                  className="sp-num-input"
                />
              </div>

              <button
                type="button"
                onClick={handleAddCustomAddon}
                className="sp-add-btn"
              >
                Add Item
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
