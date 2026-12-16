import React, { useState, useEffect } from 'react';
import {
  Film,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Edit3,
  Trash2,
  AlertTriangle,
  X,
  Upload,
} from 'lucide-react';
import {
  fetchOperatorMediaAds,
  uploadOperatorMediaAd,
  updateOperatorMediaAd,
  deleteOperatorMediaAd,
  resolveServerMediaUrl,
} from '../../../services/api';
import './MediaAdsTab.css';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

function formatBytes(bytes) {
  const num = Number(bytes || 0);
  if (!Number.isFinite(num) || num <= 0) return '0 KB';
  if (num >= 1024 * 1024) {
    return (num / (1024 * 1024)).toFixed(2) + ' MB';
  }
  return Math.max(1, Math.round(num / 1024)) + ' KB';
}

// Props (stations) work like function arguments passed from OperatorView.
export function MediaAdsTab({ stations = [] }) {
  // useState works like local memory variables; calling any setter re-renders the UI automatically.
  const [mediaList, setMediaList] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [stationFilter, setStationFilter] = useState('');

  // Upload / Edit modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [titleInput, setTitleInput] = useState('');
  const [targetStationInput, setTargetStationInput] = useState('');
  const [durationInput, setDurationInput] = useState('8');
  const [sortOrderInput, setSortOrderInput] = useState('0');
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewType, setPreviewType] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Toggle / Delete state
  const [togglingId, setTogglingId] = useState(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Plain async helper function (like fetch() in Vanilla JS) to load operator media ads.
  async function loadMediaAds() {
    setIsLoading(true);
    setPageError('');
    try {
      const items = await fetchOperatorMediaAds(stationFilter);
      setMediaList(items);
    } catch (err) {
      setPageError(err.message || 'Unable to load media advertisements.');
    } finally {
      setIsLoading(false);
    }
  }

  // useEffect runs automatically when stationFilter changes (like attaching an event watcher).
  useEffect(() => {
    loadMediaAds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stationFilter]);

  // Clean up browser object URLs created by URL.createObjectURL when preview changes or modal closes.
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function openUploadModal() {
    setEditingItem(null);
    setTitleInput('');
    setTargetStationInput(stationFilter && stationFilter !== 'GLOBAL' ? stationFilter : '');
    setDurationInput('8');
    setSortOrderInput('0');
    setSelectedFile(null);
    setPreviewUrl('');
    setPreviewType('');
    setFormError('');
    setIsModalOpen(true);
  }

  function openEditModal(item) {
    setEditingItem(item);
    setTitleInput(item.title || '');
    setTargetStationInput(item.stationId || '');
    setDurationInput(String(item.displayDurationSec || 8));
    setSortOrderInput(String(item.sortOrder || 0));
    setSelectedFile(null);
    setPreviewUrl('');
    setPreviewType(item.mediaType || 'image');
    setFormError('');
    setIsModalOpen(true);
  }

  function closeModal() {
    if (isSaving) return;
    setIsModalOpen(false);
    setEditingItem(null);
    setSelectedFile(null);
    setPreviewUrl('');
    setFormError('');
  }

  function handleFileChange(event) {
    setFormError('');
    const file = event.target.files && event.target.files[0];
    if (!file) {
      setSelectedFile(null);
      setPreviewUrl('');
      setPreviewType('');
      return;
    }

    const mime = String(file.mimetype || file.type || '').toLowerCase();
    const isImage = mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp';
    const isVideo = mime === 'video/mp4' || mime === 'video/webm';

    if (!isImage && !isVideo) {
      setFormError('Unsupported file type. Please choose JPG, PNG, WebP images or MP4, WebM videos.');
      event.target.value = '';
      return;
    }

    if (isImage && file.size > MAX_IMAGE_BYTES) {
      setFormError('Image exceeds the 5 MB limit.');
      event.target.value = '';
      return;
    }

    if (isVideo && file.size > MAX_VIDEO_BYTES) {
      setFormError('Video exceeds the 50 MB limit.');
      event.target.value = '';
      return;
    }

    setSelectedFile(file);
    setPreviewType(isVideo ? 'video' : 'image');
    setPreviewUrl(URL.createObjectURL(file));

    if (!titleInput.trim() && file.name) {
      const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitleInput(baseName.slice(0, 100));
    }
  }

  async function handleModalSubmit(event) {
    event.preventDefault();
    setFormError('');

    const cleanTitle = titleInput.trim();
    if (!cleanTitle) {
      setFormError('Title is required.');
      return;
    }

    if (!editingItem && !selectedFile) {
      setFormError('Please select an image or video file to upload.');
      return;
    }

    setIsSaving(true);
    try {
      if (editingItem) {
        await updateOperatorMediaAd(editingItem.id, {
          title: cleanTitle,
          stationId: targetStationInput || 'ALL',
          displayDurationSec: Number(durationInput || 8),
          sortOrder: Number(sortOrderInput || 0),
        });
      } else {
        await uploadOperatorMediaAd({
          file: selectedFile,
          title: cleanTitle,
          stationId: targetStationInput,
          displayDurationSec: Number(durationInput || 8),
          sortOrder: Number(sortOrderInput || 0),
          isActive: true,
        });
      }
      setIsModalOpen(false);
      setEditingItem(null);
      setSelectedFile(null);
      setPreviewUrl('');
      await loadMediaAds();
    } catch (err) {
      setFormError(err.message || 'Failed to save media item.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleActive(item) {
    if (togglingId === item.id) return;
    setTogglingId(item.id);
    setPageError('');
    try {
      const updated = await updateOperatorMediaAd(item.id, {
        isActive: !item.isActive,
      });
      setMediaList((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err) {
      setPageError(err.message || 'Failed to update media status.');
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteItem || isDeleting) return;
    setIsDeleting(true);
    setPageError('');
    try {
      await deleteOperatorMediaAd(confirmDeleteItem.id);
      setConfirmDeleteItem(null);
      await loadMediaAds();
    } catch (err) {
      setPageError(err.message || 'Failed to delete media.');
      setConfirmDeleteItem(null);
    } finally {
      setIsDeleting(false);
    }
  }

  let submitButtonLabel = 'Upload Media';
  if (isSaving) {
    submitButtonLabel = 'Uploading...';
    if (editingItem) {
      submitButtonLabel = 'Saving...';
    }
  } else if (editingItem) {
    submitButtonLabel = 'Save Changes';
  }

  return (
    <div className="ma-page">
      <div className="ma-header">
        <div>
          <h2 className="ma-title">Media &amp; Ads</h2>
          <p className="ma-subtitle">
            Post promotional images (max 5 MB) or MP4 videos (max 50 MB). Lockers play them automatically after 30 seconds of idle time.
          </p>
        </div>

        <div className="ma-header-actions">
          <button
            type="button"
            className="ma-btn-secondary"
            onClick={loadMediaAds}
            disabled={isLoading}
          >
            <RefreshCw size={14} className={isLoading ? 'ma-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="ma-btn-primary"
            onClick={openUploadModal}
          >
            <Plus size={15} />
            <span>Upload Media</span>
          </button>
        </div>
      </div>

      <div className="ma-toolbar">
        <div className="ma-filter-group">
          <label htmlFor="maStationFilter" className="ma-filter-label">
            Locker Filter
          </label>
          <select
            id="maStationFilter"
            value={stationFilter}
            onChange={(e) => setStationFilter(e.target.value)}
            className="ma-select"
          >
            <option value="">All Media</option>
            <option value="GLOBAL">Global (All Stations)</option>
            {stations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name || st.id} ({st.id})
              </option>
            ))}
          </select>
        </div>

        <span className="ma-count-text">
          {mediaList.length} media item{mediaList.length === 1 ? '' : 's'}
        </span>
      </div>

      {pageError && (
        <div className="ma-alert-error">
          <AlertTriangle size={16} />
          <span>{pageError}</span>
        </div>
      )}

      {isLoading && (
        <div className="ma-empty-card">
          <p className="ma-empty-title">Loading media library...</p>
        </div>
      )}

      {!isLoading && mediaList.length === 0 && (
        <div className="ma-empty-card">
          <div className="ma-empty-icon">
            <Film size={24} />
          </div>
          <h3 className="ma-empty-title">No Idle Media Posted Yet</h3>
          <p className="ma-empty-sub">
            Upload promotional posters or videos to display on your smart locker touchscreens whenever customers are away for 30 seconds.
          </p>
          <button type="button" className="ma-btn-primary" onClick={openUploadModal}>
            <Plus size={15} />
            <span>Upload First Media</span>
          </button>
        </div>
      )}

      {!isLoading && mediaList.length > 0 && (
        <div className="ma-grid">
          {mediaList.map((item) => {
            const fullUrl = resolveServerMediaUrl(item.mediaUrl);
            const isVideo = item.mediaType === 'video';
            const isToggling = togglingId === item.id;
            const targetLabel = item.stationId
              ? `${item.stationName || item.stationId} (${item.stationId})`
              : 'All Stations';
            const durationLabel = isVideo
              ? 'Plays until end'
              : `${item.displayDurationSec}s slide`;

            return (
              <div key={item.id} className="ma-card">
                <div className="ma-preview-wrap">
                  {isVideo && (
                    <video
                      src={fullUrl}
                      controls
                      muted
                      preload="metadata"
                      className="ma-preview-media"
                    />
                  )}
                  {!isVideo && (
                    <img
                      src={fullUrl}
                      alt={item.title}
                      className="ma-preview-media"
                    />
                  )}
                  <span className="ma-type-badge">
                    {isVideo && <Film size={12} />}
                    {!isVideo && <ImageIcon size={12} />}
                    <span>{isVideo ? 'Video' : 'Image'}</span>
                  </span>
                </div>

                <div className="ma-card-body">
                  <div className="ma-card-head">
                    <h3 className="ma-card-title">{item.title}</h3>
                    <label className="ma-switch-wrap" title="Enable or pause this ad on idle screens">
                      <span className="ma-switch-label">{item.isActive ? 'Active' : 'Paused'}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.isActive}
                        disabled={isToggling}
                        onClick={() => handleToggleActive(item)}
                        className={item.isActive ? 'ma-switch is-on' : 'ma-switch'}
                      >
                        <span className="ma-switch-thumb" />
                      </button>
                    </label>
                  </div>

                  <div className="ma-meta-grid">
                    <div className="ma-meta-cell">
                      <span className="ma-meta-lbl">Target Locker</span>
                      <span className="ma-meta-val">{targetLabel}</span>
                    </div>
                    <div className="ma-meta-cell">
                      <span className="ma-meta-lbl">Playback</span>
                      <span className="ma-meta-val">{durationLabel}</span>
                    </div>
                    <div className="ma-meta-cell">
                      <span className="ma-meta-lbl">File Size</span>
                      <span className="ma-meta-val">{formatBytes(item.fileSizeBytes)}</span>
                    </div>
                    <div className="ma-meta-cell">
                      <span className="ma-meta-lbl">Sort Order</span>
                      <span className="ma-meta-val">#{item.sortOrder}</span>
                    </div>
                  </div>

                  <div className="ma-card-actions">
                    <button
                      type="button"
                      className="ma-btn-edit"
                      onClick={() => openEditModal(item)}
                    >
                      <Edit3 size={13} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="ma-btn-del"
                      onClick={() => setConfirmDeleteItem(item)}
                    >
                      <Trash2 size={13} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload / Edit Modal */}
      {isModalOpen && (
        <div className="ma-modal-backdrop" onClick={closeModal}>
          <div className="ma-modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ma-modal-head">
              <div>
                <h3 className="ma-modal-title">
                  {editingItem ? 'Edit Idle Media' : 'Upload Idle Media'}
                </h3>
                <p className="ma-modal-sub">
                  Files are stored cleanly on the server while PostgreSQL stores only lightweight metadata.
                </p>
              </div>
              <button type="button" className="ma-modal-x" onClick={closeModal} aria-label="Close">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="ma-modal-form">
              {formError && (
                <div className="ma-alert-error">
                  <AlertTriangle size={15} />
                  <span>{formError}</span>
                </div>
              )}

              {!editingItem && (
                <div className="ma-field">
                  <label className="ma-label">
                    Image or Video File <span className="ma-req">*</span>
                  </label>
                  <div className="ma-file-box">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                      onChange={handleFileChange}
                    />
                    <span className="ma-hint">
                      Images: JPG, PNG, WebP (up to 5 MB) • Videos: MP4, WebM (up to 50 MB)
                    </span>
                    {previewUrl && previewType === 'image' && (
                      <img src={previewUrl} alt="Upload preview" className="ma-file-preview" />
                    )}
                    {previewUrl && previewType === 'video' && (
                      <video src={previewUrl} controls muted className="ma-file-preview" />
                    )}
                  </div>
                </div>
              )}

              <div className="ma-field">
                <label className="ma-label">
                  Media Title <span className="ma-req">*</span>
                </label>
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Media Title"
                  className="ma-input"
                  required
                />
              </div>

              <div className="ma-field">
                <label className="ma-label">Target Locker Station</label>
                <select
                  value={targetStationInput}
                  onChange={(e) => setTargetStationInput(e.target.value)}
                  className="ma-select"
                >
                  <option value="">All Stations (Global for Operator)</option>
                  {stations.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name || st.id} ({st.id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="ma-field-row">
                {previewType !== 'video' && (
                  <div className="ma-field">
                    <label className="ma-label">Image Slide Duration (sec)</label>
                    <input
                      type="number"
                      min="3"
                      max="120"
                      value={durationInput}
                      onChange={(e) => setDurationInput(e.target.value)}
                      placeholder="Image Slide Duration (sec)"
                      className="ma-input"
                    />
                  </div>
                )}

                <div className="ma-field">
                  <label className="ma-label">Sort Order</label>
                  <input
                    type="number"
                    min="-9999"
                    max="9999"
                    value={sortOrderInput}
                    onChange={(e) => setSortOrderInput(e.target.value)}
                    placeholder="Sort Order"
                    className="ma-input"
                  />
                </div>
              </div>

              <div className="ma-modal-footer">
                <button
                  type="button"
                  className="ma-btn-secondary"
                  onClick={closeModal}
                  disabled={isSaving}
                >
                  Cancel
                </button>
                <button type="submit" className="ma-btn-primary" disabled={isSaving}>
                  <Upload size={14} />
                  <span>{submitButtonLabel}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteItem && (
        <div
          className="ma-modal-backdrop"
          onClick={() => !isDeleting && setConfirmDeleteItem(null)}
        >
          <div className="ma-modal-sheet ma-modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="ma-modal-head">
              <h3 className="ma-modal-title">Delete Media Item</h3>
              <button
                type="button"
                className="ma-modal-x"
                onClick={() => !isDeleting && setConfirmDeleteItem(null)}
              >
                <X size={16} />
              </button>
            </div>
            <div className="ma-modal-form">
              <p className="ma-confirm-text">
                Are you sure you want to delete <strong>{confirmDeleteItem.title}</strong>? The file will also be removed from server storage.
              </p>
              <div className="ma-modal-footer">
                <button
                  type="button"
                  className="ma-btn-secondary"
                  disabled={isDeleting}
                  onClick={() => setConfirmDeleteItem(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ma-btn-danger"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                >
                  {isDeleting ? 'Deleting...' : 'Delete Media'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
