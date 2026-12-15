import { useCallback, useEffect, useState } from 'react'
import { apiFetch, apiUrl } from '../../controllers/apiController.js'
import { showToast } from '../../toast.js'
import './BannerFeatures.css'

const supportedMediaTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/svg+xml',
  'video/mp4',
  'video/webm',
])
const maximumBannerMediaBytes = 15 * 1024 * 1024
const uploadedMediaPattern = /^\/api\/banner-media\/[a-f0-9]{24}$/i

function bannerMediaFileError(file) {
  if (!supportedMediaTypes.has(file.type)) {
    return 'Choose a JPEG, PNG, SVG, WebP, MP4, or WebM file.'
  }
  if (file.size > maximumBannerMediaBytes) {
    return 'Banner media must be 15 MB or smaller.'
  }
  return ''
}

async function apiRequest(path, options = {}) {
  const response = await apiFetch(path, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  })
  const data = await response.json()
  if (!response.ok) {
    const message = data.error === 'That API route was not found.'
      ? 'Banner API routes are unavailable. Restart the backend server to load them.'
      : data.error ?? 'The request could not be completed.'
    const error = new Error(message)
    error.fieldErrors = data.errors ?? {}
    throw error
  }
  return data
}

function errorMessage(error) {
  const details = Object.values(error.fieldErrors ?? {})
  return details.length ? `${error.message} ${details.join(' ')}` : error.message
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => {
      const result = String(reader.result ?? '')
      const separator = result.indexOf(',')
      if (separator < 0) reject(new Error('The selected media could not be read.'))
      else resolve(result.slice(separator + 1))
    }, { once: true })
    reader.addEventListener('error', () => reject(new Error('The selected media could not be read.')), { once: true })
    reader.readAsDataURL(file)
  })
}

async function uploadBannerMedia(file) {
  const validationError = bannerMediaFileError(file)
  if (validationError) throw new Error(validationError)
  return apiRequest('/api/admin/banner-media', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type,
      contentBase64: await readFileAsBase64(file),
    }),
  })
}

async function deleteUploadedBannerMedia(mediaUrl) {
  if (!uploadedMediaPattern.test(mediaUrl)) return
  await apiRequest(mediaUrl.replace('/api/banner-media/', '/api/admin/banner-media/'), {
    method: 'DELETE',
  })
}

function BannerMedia({ mediaType, src, alt = '', compact = false }) {
  if (mediaType?.startsWith('video/')) {
    return (
      <video
        src={apiUrl(src)}
        controls
        preload={compact ? 'metadata' : 'auto'}
        playsInline
        aria-label={alt || 'Banner video preview'}
      />
    )
  }
  return <img src={apiUrl(src)} alt={alt} />
}

function BannerActionIcon({ action }) {
  if (action === 'edit') {
    return <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Z" /><path d="m14.8 5.7 3.5 3.5" /></svg>
  }
  if (action === 'delete') {
    return <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" /></svg>
  }
  return <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2.5 12s3.2-6 9.5-6 9.5 6 9.5 6-3.2 6-9.5 6-9.5-6-9.5-6Z" /><circle cx="12" cy="12" r="2.7" /></svg>
}

function BannerEditorDialog({ banner, nextPosition, fieldErrors, onFieldChange, onClose, onSave, isSaving }) {
  const [category, setCategory] = useState(banner?.category ?? '')
  const [title, setTitle] = useState(banner?.title ?? '')
  const [description, setDescription] = useState(banner?.description ?? '')
  const mediaUrl = banner?.mediaUrl ?? ''
  const [mediaType, setMediaType] = useState(banner?.mediaType ?? 'image/jpeg')
  const [orderIndex, setOrderIndex] = useState(String(banner?.orderIndex ?? nextPosition))
  const [isActive, setIsActive] = useState(banner?.isActive ?? true)
  const [mediaFile, setMediaFile] = useState(null)
  const [localPreview, setLocalPreview] = useState('')

  useEffect(() => {
    if (!localPreview) return undefined
    return () => URL.revokeObjectURL(localPreview)
  }, [localPreview])

  const handleSubmit = (event) => {
    event.preventDefault()
    onSave({ category, title, description, mediaUrl, mediaType, orderIndex, isActive }, mediaFile)
  }
  const updateField = (field, value, setValue) => {
    setValue(value)
    onFieldChange(field)
  }
  const handleFile = (file) => {
    if (!file) return
    const validationError = bannerMediaFileError(file)
    if (validationError) {
      setMediaFile(null)
      setLocalPreview('')
      onFieldChange('mediaFile', validationError)
      return
    }
    setMediaFile(file)
    setLocalPreview(URL.createObjectURL(file))
    setMediaType(file.type)
    onFieldChange('mediaFile')
  }

  return (
    <div className="banner-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isSaving) onClose()
    }}>
      <form className="banner-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="banner-editor-title" noValidate onSubmit={handleSubmit}>
        <button className="banner-dialog-close" type="button" aria-label="Close banner editor" disabled={isSaving} onClick={onClose}>×</button>
        <div className="eyebrow"><span /> GUEST EXPERIENCE</div>
        <h2 id="banner-editor-title">{banner ? 'Update banner' : 'Create banner'}</h2>
        <div className="banner-editor-fields">
          <label>
            Banner category
            <input value={category} onChange={(event) => updateField('category', event.target.value, setCategory)} aria-invalid={Boolean(fieldErrors.category)} />
            {fieldErrors.category && <small className="banner-field-error" role="alert">{fieldErrors.category}</small>}
          </label>
          <label>
            Banner title
            <input value={title} onChange={(event) => updateField('title', event.target.value, setTitle)} aria-invalid={Boolean(fieldErrors.title)} />
            {fieldErrors.title && <small className="banner-field-error" role="alert">{fieldErrors.title}</small>}
          </label>
          <label className="banner-editor-wide">
            Description
            <textarea rows={3} value={description} onChange={(event) => updateField('description', event.target.value, setDescription)} aria-invalid={Boolean(fieldErrors.description)} />
            {fieldErrors.description && <small className="banner-field-error" role="alert">{fieldErrors.description}</small>}
          </label>
          <label>
            Display position
            <input inputMode="numeric" value={orderIndex} onChange={(event) => updateField('orderIndex', event.target.value, setOrderIndex)} aria-invalid={Boolean(fieldErrors.orderIndex)} />
            <small>Lower numbers appear first in the guest carousel.</small>
            {fieldErrors.orderIndex && <small className="banner-field-error" role="alert">{fieldErrors.orderIndex}</small>}
          </label>
          <div className="banner-editor-wide banner-editor-upload-field">
            <span className="banner-upload-label">Upload photo or video</span>
            <div className="banner-upload-control">
              <label className="banner-upload-button" htmlFor="banner-media-upload">
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 14v5h14v-5" /></svg>
                Choose photo or video
              </label>
              <input
                id="banner-media-upload"
                className="banner-file-input"
                accept="image/jpeg,image/png,image/webp,image/svg+xml,video/mp4,video/webm"
                onChange={(event) => {
                  handleFile(event.target.files?.[0] ?? null)
                  event.target.value = ''
                }}
                type="file"
              />
              <span className="banner-upload-selection">{mediaFile?.name ?? (banner ? 'Current media will be kept' : 'No file selected')}</span>
            </div>
            <small>JPEG, PNG, SVG, WebP, MP4, or WebM. Maximum file size: 15 MB.</small>
            {fieldErrors.mediaFile && <small className="banner-field-error" role="alert">{fieldErrors.mediaFile}</small>}
            {fieldErrors.mediaUrl && <small className="banner-field-error" role="alert">{fieldErrors.mediaUrl}</small>}
          </div>
          <label className="banner-editor-active">
            <input checked={isActive} onChange={(event) => setIsActive(event.target.checked)} type="checkbox" />
            Show this banner to guests
          </label>
        </div>
        {(localPreview || mediaUrl) && (
          <div className="banner-editor-preview">
            <BannerMedia mediaType={mediaType} src={localPreview || mediaUrl} alt={mediaFile ? 'Selected banner media preview' : 'Current banner preview'} />
          </div>
        )}
        <div className="banner-editor-actions">
          <button className="banner-secondary-button" type="button" disabled={isSaving} onClick={onClose}>Cancel</button>
          <button className="button button-green" type="submit" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save banner'}
          </button>
        </div>
      </form>
    </div>
  )
}

function BannerViewDialog({ banner, onClose }) {
  return (
    <div className="banner-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="banner-view-dialog" role="dialog" aria-modal="true" aria-labelledby="banner-view-title">
        <button className="banner-dialog-close" type="button" aria-label="Close banner details" onClick={onClose}>×</button>
        <div className="banner-view-media">
          <BannerMedia mediaType={banner.mediaType} src={banner.mediaUrl} alt={banner.title} />
        </div>
        <div className="banner-view-copy">
          <span>{banner.category} · Position {banner.orderIndex} · {banner.isActive ? 'Active' : 'Inactive'}</span>
          <h2 id="banner-view-title">{banner.title}</h2>
          <p>{banner.description}</p>
        </div>
      </section>
    </div>
  )
}

export function AdminBannersPage() {
  const [banners, setBanners] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [editingBanner, setEditingBanner] = useState(null)
  const [viewingBanner, setViewingBanner] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const [busyBannerId, setBusyBannerId] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const loadBanners = useCallback(async () => {
    try {
      const result = await apiRequest('/api/admin/banners')
      setBanners(result.banners)
      setError('')
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    apiRequest('/api/admin/banners')
      .then((result) => {
        if (active) {
          setBanners(result.banners)
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError))
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!isEditorOpen && !viewingBanner) return undefined
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !isSaving) {
        setIsEditorOpen(false)
        setViewingBanner(null)
      }
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [isEditorOpen, isSaving, viewingBanner])

  const openCreateDialog = () => {
    setEditingBanner(null)
    setFieldErrors({})
    setIsEditorOpen(true)
    setError('')
  }

  const openEditDialog = (banner) => {
    setEditingBanner(banner)
    setFieldErrors({})
    setIsEditorOpen(true)
    setError('')
  }

  const closeEditor = () => {
    if (!isSaving) {
      setIsEditorOpen(false)
      setFieldErrors({})
    }
  }

  const clearFieldError = (field, message = '') => {
    setFieldErrors((current) => ({ ...current, [field]: message || undefined }))
  }

  const saveBanner = async (form, mediaFile) => {
    const nextFieldErrors = {}
    if (!form.category.trim()) nextFieldErrors.category = 'Enter a banner category.'
    else if (form.category.trim().length > 60) nextFieldErrors.category = 'Use 60 characters or fewer.'
    if (!form.title.trim()) nextFieldErrors.title = 'Enter a banner title.'
    else if (form.title.trim().length > 100) nextFieldErrors.title = 'Use 100 characters or fewer.'
    if (!form.description.trim()) nextFieldErrors.description = 'Enter a banner description.'
    else if (form.description.trim().length > 500) nextFieldErrors.description = 'Use 500 characters or fewer.'
    const orderIndex = Number(form.orderIndex)
    if (!Number.isInteger(orderIndex) || orderIndex < 1 || orderIndex > 9999) {
      nextFieldErrors.orderIndex = 'Enter a display position from 1 to 9999.'
    }
    if (!editingBanner && !mediaFile) nextFieldErrors.mediaFile = 'Upload a photo or video file.'
    if (mediaFile) {
      const mediaError = bannerMediaFileError(mediaFile)
      if (mediaError) nextFieldErrors.mediaFile = mediaError
    } else if (!form.mediaUrl) {
      nextFieldErrors.mediaUrl = 'Upload a photo or video file.'
    }
    if (fieldErrors.mediaFile) nextFieldErrors.mediaFile = fieldErrors.mediaFile
    if (Object.keys(nextFieldErrors).length) {
      setFieldErrors(nextFieldErrors)
      return
    }
    setFieldErrors({})
    setError('')
    setIsSaving(true)
    let uploadedMediaUrl = ''
    try {
      let mediaUrl = form.mediaUrl.trim()
      let mediaType = form.mediaType
      if (mediaFile) {
        const uploaded = await uploadBannerMedia(mediaFile)
        mediaUrl = uploaded.mediaUrl
        mediaType = uploaded.mediaType
        uploadedMediaUrl = mediaUrl
      }
      if (!mediaUrl) throw new Error('Upload a banner photo or video file.')

      await apiRequest(editingBanner ? `/api/admin/banners/${editingBanner.id}` : '/api/admin/banners', {
        method: editingBanner ? 'PUT' : 'POST',
        body: JSON.stringify({
          ...form,
          orderIndex,
          mediaUrl,
          mediaType,
        }),
      })
      let cleanupMessage = ''
      if (editingBanner && mediaUrl !== editingBanner.mediaUrl) {
        try {
          await deleteUploadedBannerMedia(editingBanner.mediaUrl)
        } catch (cleanupError) {
          cleanupMessage = ` Banner saved, but old media cleanup failed: ${cleanupError.message}`
        }
      }
      showToast(cleanupMessage || (editingBanner ? 'Banner updated.' : 'Banner created.'), cleanupMessage ? 'error' : 'success')
      setIsEditorOpen(false)
      setEditingBanner(null)
      await loadBanners()
    } catch (requestError) {
      setFieldErrors(requestError.fieldErrors ?? {})
      if (uploadedMediaUrl) {
        try {
          await deleteUploadedBannerMedia(uploadedMediaUrl)
        } catch (cleanupError) {
          setError(`${errorMessage(requestError)} Uploaded media cleanup failed: ${cleanupError.message}`)
          setIsSaving(false)
          return
        }
      }
      setError(errorMessage(requestError))
    } finally {
      setIsSaving(false)
    }
  }

  const toggleBannerStatus = async (banner) => {
    setBusyBannerId(banner.id)
    setError('')
    try {
      const result = await apiRequest(`/api/admin/banners/${banner.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !banner.isActive }),
      })
      showToast(result.message, 'success')
      await loadBanners()
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setBusyBannerId('')
    }
  }

  const deleteBanner = async (banner) => {
    if (!window.confirm(`Delete "${banner.title}"? This cannot be undone.`)) return
    setBusyBannerId(banner.id)
    setError('')
    try {
      await apiRequest(`/api/admin/banners/${banner.id}`, { method: 'DELETE' })
      let cleanupMessage = ''
      try {
        await deleteUploadedBannerMedia(banner.mediaUrl)
      } catch (cleanupError) {
        cleanupMessage = ` Banner deleted, but old media cleanup failed: ${cleanupError.message}`
      }
      showToast(cleanupMessage || 'Banner deleted.', cleanupMessage ? 'error' : 'success')
      await loadBanners()
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setBusyBannerId('')
    }
  }

  const activeCount = banners.filter((banner) => banner.isActive).length

  return (
    <section className="panel-page banner-admin-page">
      <div className="banner-admin-heading">
        <div className="panel-page-heading">
          <div className="eyebrow"><span /> GUEST EXPERIENCE</div>
          <h1>Homepage banners</h1>
          <p>Set the slide order, visibility, and media shown to guests.</p>
        </div>
        <button className="button button-green" type="button" onClick={openCreateDialog}>+ Create banner</button>
      </div>

      {error && <p className="banner-admin-error" role="alert">{error}</p>}

      <div className="banner-admin-summary">
        <span><strong>{banners.length}</strong> total banners</span>
        <span><strong>{activeCount}</strong> visible to guests</span>
      </div>
      {isLoading ? <p role="status">Loading banners…</p> : banners.length === 0 ? (
        <p className="banner-admin-empty">No banners have been created yet. Select “Create banner” to add the first slide.</p>
      ) : (
        <div className="banner-table-wrap">
          <table className="banner-table">
            <thead>
              <tr>
                {/* <th scope="col">Position</th> */}
                <th scope="col">Media preview</th>
                <th scope="col">Banner</th>
                <th scope="col">Category</th>
                <th scope="col">Type</th>
                <th scope="col">Visibility</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {banners.map((banner) => (
                <tr key={banner.id}>
                  {/* <td>{banner.orderIndex ?? index + 1}</td> */}
                  <td>
                    <div className="banner-table-media">
                      <BannerMedia compact mediaType={banner.mediaType} src={banner.mediaUrl} alt={banner.title} />
                    </div>
                  </td>
                  <td>
                    <div className="banner-table-title">
                      <strong>{banner.title}</strong>
                      <small>{banner.description}</small>
                    </div>
                  </td>
                  <td>{banner.category}</td>
                  <td>{banner.mediaType?.startsWith('video/') ? 'Video' : 'Photo'}</td>
                  <td>
                    <button
                      className={`banner-status-toggle${banner.isActive ? ' is-active' : ''}`}
                      type="button"
                      role="switch"
                      aria-checked={banner.isActive}
                      aria-label={`${banner.isActive ? 'Deactivate' : 'Activate'} ${banner.title}`}
                      disabled={busyBannerId === banner.id}
                      onClick={() => toggleBannerStatus(banner)}
                    >
                      <span />
                      {banner.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td>
                    <div className="banner-table-actions">
                      <button className="banner-icon-button" type="button" aria-label={`View ${banner.title}`} title="View" disabled={busyBannerId === banner.id} onClick={() => setViewingBanner(banner)}>
                        <BannerActionIcon action="view" />
                      </button>
                      <button className="banner-icon-button" type="button" aria-label={`Edit ${banner.title}`} title="Edit" disabled={busyBannerId === banner.id} onClick={() => openEditDialog(banner)}>
                        <BannerActionIcon action="edit" />
                      </button>
                      <button className="banner-icon-button is-danger" type="button" aria-label={`Delete ${banner.title}`} title="Delete" disabled={busyBannerId === banner.id} onClick={() => deleteBanner(banner)}>
                        <BannerActionIcon action="delete" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isEditorOpen && (
        <BannerEditorDialog
          key={editingBanner?.id ?? 'new'}
          banner={editingBanner}
          nextPosition={banners.length + 1}
          fieldErrors={fieldErrors}
          onFieldChange={clearFieldError}
          onClose={closeEditor}
          onSave={saveBanner}
          isSaving={isSaving}
        />
      )}
      {viewingBanner && <BannerViewDialog banner={viewingBanner} onClose={() => setViewingBanner(null)} />}
    </section>
  )
}
