import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiCompass,
  FiBriefcase,
  FiHome,
  FiTruck,
  FiMapPin,
  FiNavigation,
  FiSun,
  FiCamera,
  FiAward,
  FiAnchor,
  FiGlobe,
  FiPlus,
  FiEdit2,
  FiTrash2,
  FiEye,
  FiEyeOff,
  FiCheck,
  FiX,
  FiArrowUp,
  FiArrowDown,
  FiExternalLink,
  FiLayers,
  FiSearch,
  FiRefreshCw,
} from 'react-icons/fi';
import { adminApi } from '../lib/api.js';
import { AlertBanner } from '../components/AlertBanner.jsx';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { useI18n } from '@troublefree/i18n';

const ICON_MAP = {
  FiCompass,
  FiBriefcase,
  FiHome,
  FiTruck,
  FiMapPin,
  FiNavigation,
  FiSun,
  FiCamera,
  FiAward,
  FiAnchor,
  FiGlobe,
};

function renderServiceIcon(iconName, size = 18, color = '#147D33') {
  const IconComponent = ICON_MAP[iconName] || FiCompass;
  return <IconComponent size={size} style={{ color }} />;
}

export function TravelServicesManagementPage() {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState('services'); // 'services' | 'hero_ctas'

  // Data states
  const [services, setServices] = useState([]);
  const [heroCtas, setHeroCtas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Notifications
  const [alert, setAlert] = useState(null);

  // Modals state
  const [editingService, setEditingService] = useState(null);
  const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);

  const [editingCta, setEditingCta] = useState(null);
  const [isCtaModalOpen, setIsCtaModalOpen] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState({
    isOpen: false,
    type: null, // 'service' | 'cta'
    id: null,
    name: '',
  });

  // Load data
  const fetchData = async () => {
    setLoading(true);
    setAlert(null);
    try {
      const [servicesData, ctasData] = await Promise.all([
        adminApi.listTravelServices({ search: searchTerm }),
        adminApi.listHeroCtas(),
      ]);
      setServices(servicesData || []);
      setHeroCtas(ctasData || []);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Failed to load travel services and hero CTAs.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [searchTerm]);

  // Service Handlers
  const handleToggleServiceStatus = async (service, field) => {
    try {
      const updates = {
        isActive: field === 'isActive' ? !service.isActive : service.isActive,
        isPublished: field === 'isPublished' ? !service.isPublished : service.isPublished,
      };
      await adminApi.toggleTravelServiceStatus(service.id, updates);
      setServices((prev) =>
        prev.map((s) => (s.id === service.id ? { ...s, ...updates } : s)),
      );
      setAlert({
        type: 'success',
        message: `Updated status for "${service.name}".`,
      });
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Failed to update service status.',
      });
    }
  };

  const handleSaveService = async (formData) => {
    setSaving(true);
    try {
      if (editingService?.id) {
        const updated = await adminApi.updateTravelService(editingService.id, formData);
        setServices((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
        setAlert({ type: 'success', message: `Service "${updated.name}" updated successfully.` });
      } else {
        const created = await adminApi.createTravelService(formData);
        setServices((prev) => [...prev, created]);
        setAlert({ type: 'success', message: `Service "${created.name}" created successfully.` });
      }
      setIsServiceModalOpen(false);
      setEditingService(null);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Failed to save travel service.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteService = async () => {
    if (!confirmDelete.id) return;
    setSaving(true);
    try {
      await adminApi.deleteTravelService(confirmDelete.id);
      setServices((prev) => prev.filter((s) => s.id !== confirmDelete.id));
      setAlert({
        type: 'success',
        message: `Service "${confirmDelete.name}" has been archived.`,
      });
      setConfirmDelete({ isOpen: false, type: null, id: null, name: '' });
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Failed to archive service.',
      });
    } finally {
      setSaving(false);
    }
  };

  const moveService = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= services.length) return;

    const reordered = [...services];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const items = reordered.map((item, idx) => ({
      id: item.id,
      displayOrder: idx + 1,
    }));

    setServices(
      reordered.map((item, idx) => ({
        ...item,
        displayOrder: idx + 1,
      })),
    );

    try {
      await adminApi.reorderTravelServices(items);
      setAlert({ type: 'success', message: 'Travel services order saved.' });
    } catch (err) {
      setAlert({ type: 'error', message: err?.message || 'Failed to update order.' });
      fetchData();
    }
  };

  // Hero CTA Handlers
  const handleToggleCtaStatus = async (cta, field) => {
    try {
      const updates = {
        isVisible: field === 'isVisible' ? !cta.isVisible : cta.isVisible,
        isActive: field === 'isActive' ? !cta.isActive : cta.isActive,
      };
      await adminApi.updateHeroCta(cta.id, updates);
      setHeroCtas((prev) =>
        prev.map((c) => (c.id === cta.id ? { ...c, ...updates } : c)),
      );
      setAlert({
        type: 'success',
        message: `Updated CTA "${cta.label}".`,
      });
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Failed to update Hero CTA.',
      });
    }
  };

  const handleSaveCta = async (formData) => {
    setSaving(true);
    try {
      if (editingCta?.id) {
        const updated = await adminApi.updateHeroCta(editingCta.id, formData);
        setHeroCtas((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        setAlert({ type: 'success', message: `Hero CTA "${updated.label}" updated.` });
      } else {
        const created = await adminApi.createHeroCta(formData);
        setHeroCtas((prev) => [...prev, created]);
        setAlert({ type: 'success', message: `Hero CTA "${created.label}" created.` });
      }
      setIsCtaModalOpen(false);
      setEditingCta(null);
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Failed to save Hero CTA.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCta = async () => {
    if (!confirmDelete.id) return;
    setSaving(true);
    try {
      await adminApi.deleteHeroCta(confirmDelete.id);
      setHeroCtas((prev) => prev.filter((c) => c.id !== confirmDelete.id));
      setAlert({
        type: 'success',
        message: `Hero CTA "${confirmDelete.name}" deleted.`,
      });
      setConfirmDelete({ isOpen: false, type: null, id: null, name: '' });
    } catch (err) {
      setAlert({
        type: 'error',
        message: err?.message || 'Failed to delete Hero CTA.',
      });
    } finally {
      setSaving(false);
    }
  };

  const moveCta = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= heroCtas.length) return;

    const reordered = [...heroCtas];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const items = reordered.map((item, idx) => ({
      id: item.id,
      displayOrder: idx + 1,
    }));

    setHeroCtas(
      reordered.map((item, idx) => ({
        ...item,
        displayOrder: idx + 1,
      })),
    );

    try {
      await adminApi.reorderHeroCtas(items);
      setAlert({ type: 'success', message: 'Hero CTAs order saved.' });
    } catch (err) {
      setAlert({ type: 'error', message: err?.message || 'Failed to reorder CTAs.' });
      fetchData();
    }
  };

  return (
    <div style={{ maxWidth: '1280px', margin: '0 auto', paddingBottom: '3rem' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0F172A', margin: 0 }}>
            Travel Services CMS & Hero CTAs
          </h1>
          <p style={{ color: '#64748B', marginTop: '0.35rem', fontSize: '0.95rem' }}>
            Manage public travel services, detail pages, inclusions/exclusions, and homepage hero CTA tabs.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={fetchData}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: '1px solid #CBD5E1',
              backgroundColor: '#FFFFFF',
              color: '#334155',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            <FiRefreshCw size={14} />
            <span>Refresh</span>
          </button>

          {activeTab === 'services' ? (
            <button
              type="button"
              onClick={() => {
                setEditingService(null);
                setIsServiceModalOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.6rem 1.15rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#147D33',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(20, 125, 51, 0.2)',
              }}
            >
              <FiPlus size={16} />
              <span>Add New Service</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingCta(null);
                setIsCtaModalOpen(true);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.6rem 1.15rem',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#147D33',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '0.85rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(20, 125, 51, 0.2)',
              }}
            >
              <FiPlus size={16} />
              <span>Add Hero CTA</span>
            </button>
          )}
        </div>
      </div>

      {alert && (
        <div style={{ marginBottom: '1.25rem' }}>
          <AlertBanner
            type={alert.type}
            message={alert.message}
            onClose={() => setAlert(null)}
          />
        </div>
      )}

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          borderBottom: '2px solid #E2E8F0',
          marginBottom: '1.5rem',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('services')}
          style={{
            padding: '0.75rem 1.25rem',
            fontWeight: 700,
            fontSize: '0.95rem',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            borderBottom: activeTab === 'services' ? '3px solid #147D33' : '3px solid transparent',
            color: activeTab === 'services' ? '#147D33' : '#64748B',
            marginBottom: '-2px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <FiCompass size={18} />
          <span>Travel Services ({services.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('hero_ctas')}
          style={{
            padding: '0.75rem 1.25rem',
            fontWeight: 700,
            fontSize: '0.95rem',
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            borderBottom: activeTab === 'hero_ctas' ? '3px solid #147D33' : '3px solid transparent',
            color: activeTab === 'hero_ctas' ? '#147D33' : '#64748B',
            marginBottom: '-2px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <FiLayers size={18} />
          <span>Hero Scope CTAs ({heroCtas.length})</span>
        </button>
      </div>

      {/* TAB 1: TRAVEL SERVICES */}
      {activeTab === 'services' && (
        <div>
          {/* Search bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              backgroundColor: '#FFFFFF',
              border: '1px solid #CBD5E1',
              borderRadius: '8px',
              padding: '0.5rem 0.85rem',
              marginBottom: '1.25rem',
              maxWidth: '400px',
              gap: '0.5rem',
            }}
          >
            <FiSearch size={16} color="#94A3B8" />
            <input
              type="text"
              placeholder="Search services by name, code or slug..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                border: 'none',
                outline: 'none',
                fontSize: '0.9rem',
                width: '100%',
                color: '#1E293B',
              }}
            />
          </div>

          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#64748B' }}>
              Loading travel services...
            </div>
          ) : services.length === 0 ? (
            <div
              style={{
                padding: '3rem',
                textAlign: 'center',
                backgroundColor: '#F8FAFC',
                borderRadius: '12px',
                border: '1px dashed #CBD5E1',
              }}
            >
              <FiCompass size={36} color="#94A3B8" style={{ marginBottom: '0.75rem' }} />
              <h3 style={{ margin: '0 0 0.5rem', color: '#1E293B' }}>No travel services found</h3>
              <p style={{ color: '#64748B', fontSize: '0.9rem', margin: 0 }}>
                {searchTerm ? 'Try adjusting your search criteria.' : 'Create your first service offering to get started.'}
              </p>
            </div>
          ) : (
            <div
              style={{
                backgroundColor: '#FFFFFF',
                borderRadius: '12px',
                border: '1px solid #E2E8F0',
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontSize: '0.75rem', color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    <th style={{ padding: '0.85rem 1rem', width: '70px' }}>Order</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Service Offering</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Slug / Route</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Status</th>
                    <th style={{ padding: '0.85rem 1rem' }}>Linked Hero CTA</th>
                    <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {services.map((service, idx) => (
                    <tr
                      key={service.id}
                      style={{
                        borderBottom: idx === services.length - 1 ? 'none' : '1px solid #F1F5F9',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      {/* Order Controls */}
                      <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          <span style={{ fontWeight: 700, color: '#475569', fontSize: '0.85rem', width: '20px' }}>
                            {service.displayOrder || idx + 1}
                          </span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveService(idx, -1)}
                              style={{
                                border: 'none',
                                background: 'none',
                                padding: '2px',
                                cursor: idx === 0 ? 'not-allowed' : 'pointer',
                                opacity: idx === 0 ? 0.3 : 1,
                                color: '#475569',
                              }}
                            >
                              <FiArrowUp size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === services.length - 1}
                              onClick={() => moveService(idx, 1)}
                              style={{
                                border: 'none',
                                background: 'none',
                                padding: '2px',
                                cursor: idx === services.length - 1 ? 'not-allowed' : 'pointer',
                                opacity: idx === services.length - 1 ? 0.3 : 1,
                                color: '#475569',
                              }}
                            >
                              <FiArrowDown size={12} />
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Service Details */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                          <div
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '8px',
                              backgroundColor: '#E8F5E9',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {renderServiceIcon(service.icon, 20)}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '0.95rem' }}>
                              {service.name}
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.2rem' }}>
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  backgroundColor: '#F1F5F9',
                                  color: '#475569',
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                  fontFamily: 'monospace',
                                }}
                              >
                                {service.serviceCode}
                              </span>
                              <span style={{ fontSize: '0.8rem', color: '#64748B', maxWidth: '300px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {service.shortDescription}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Slug / Preview Link */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <a
                          href={`http://localhost:5173/travel-services/${service.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            color: '#147D33',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            textDecoration: 'none',
                          }}
                        >
                          <span>/travel-services/{service.slug}</span>
                          <FiExternalLink size={13} />
                        </a>
                      </td>

                      {/* Status Toggles */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <button
                            type="button"
                            onClick={() => handleToggleServiceStatus(service, 'isPublished')}
                            style={{
                              border: 'none',
                              borderRadius: '12px',
                              padding: '0.2rem 0.6rem',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              backgroundColor: service.isPublished ? '#DEF7EC' : '#FDE8E8',
                              color: service.isPublished ? '#03543F' : '#9B1C1C',
                              width: 'fit-content',
                            }}
                          >
                            {service.isPublished ? <FiCheck size={11} /> : <FiX size={11} />}
                            <span>{service.isPublished ? 'Published' : 'Draft'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleServiceStatus(service, 'isActive')}
                            style={{
                              border: 'none',
                              borderRadius: '12px',
                              padding: '0.2rem 0.6rem',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              backgroundColor: service.isActive ? '#E1EFFE' : '#F3F4F6',
                              color: service.isActive ? '#1E429F' : '#6B7280',
                              width: 'fit-content',
                            }}
                          >
                            <span>{service.isActive ? 'Active' : 'Disabled'}</span>
                          </button>
                        </div>
                      </td>

                      {/* Hero CTA indicator */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        {service.heroCtas && service.heroCtas.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                            {service.heroCtas.map((cta) => (
                              <span
                                key={cta.id}
                                style={{
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  backgroundColor: '#F3F4F6',
                                  color: '#374151',
                                  padding: '0.15rem 0.5rem',
                                  borderRadius: '6px',
                                  width: 'fit-content',
                                }}
                              >
                                {cta.label} {cta.isVisible ? '' : '(Hidden)'}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: '#94A3B8' }}>None linked</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.5rem' }}>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingService(service);
                              setIsServiceModalOpen(true);
                            }}
                            style={{
                              padding: '0.4rem 0.75rem',
                              borderRadius: '6px',
                              border: '1px solid #CBD5E1',
                              backgroundColor: '#FFFFFF',
                              color: '#334155',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                            }}
                          >
                            <FiEdit2 size={13} />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                isOpen: true,
                                type: 'service',
                                id: service.id,
                                name: service.name,
                              })
                            }
                            style={{
                              padding: '0.4rem 0.6rem',
                              borderRadius: '6px',
                              border: '1px solid #FCA5A5',
                              backgroundColor: '#FEF2F2',
                              color: '#DC2626',
                              fontSize: '0.8rem',
                              cursor: 'pointer',
                            }}
                            title="Archive Service"
                          >
                            <FiTrash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: HERO CTAS */}
      {activeTab === 'hero_ctas' && (
        <div>
          <div
            style={{
              padding: '1rem',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              borderRadius: '8px',
              color: '#1E40AF',
              fontSize: '0.875rem',
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
            <FiLayers size={20} style={{ flexShrink: 0 }} />
            <span>
              <strong>Homepage Hero CTAs:</strong> These 6 configurable buttons control the interactive service selector tabs on the public homepage. You can change their labels, badges, linked destination routes, visibility, and drag/reorder their appearance.
            </span>
          </div>

          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: '12px',
              border: '1px solid #E2E8F0',
              overflow: 'hidden',
              boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0', fontSize: '0.75rem', color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <th style={{ padding: '0.85rem 1rem', width: '70px' }}>Order</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Tab Label & Code</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Badge Text</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Destination Target URL</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Linked Travel Service</th>
                  <th style={{ padding: '0.85rem 1rem' }}>Visibility & Status</th>
                  <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {heroCtas.map((cta, idx) => (
                  <tr
                    key={cta.id}
                    style={{
                      borderBottom: idx === heroCtas.length - 1 ? 'none' : '1px solid #F1F5F9',
                    }}
                  >
                    {/* Order Controls */}
                    <td style={{ padding: '0.85rem 1rem', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <span style={{ fontWeight: 700, color: '#475569', fontSize: '0.85rem', width: '20px' }}>
                          {cta.displayOrder || idx + 1}
                        </span>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveCta(idx, -1)}
                            style={{
                              border: 'none',
                              background: 'none',
                              padding: '2px',
                              cursor: idx === 0 ? 'not-allowed' : 'pointer',
                              opacity: idx === 0 ? 0.3 : 1,
                              color: '#475569',
                            }}
                          >
                            <FiArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            disabled={idx === heroCtas.length - 1}
                            onClick={() => moveCta(idx, 1)}
                            style={{
                              border: 'none',
                              background: 'none',
                              padding: '2px',
                              cursor: idx === heroCtas.length - 1 ? 'not-allowed' : 'pointer',
                              opacity: idx === heroCtas.length - 1 ? 0.3 : 1,
                              color: '#475569',
                            }}
                          >
                            <FiArrowDown size={12} />
                          </button>
                        </div>
                      </div>
                    </td>

                    {/* Label & Code */}
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <div style={{ fontWeight: 700, color: '#0F172A', fontSize: '0.95rem' }}>
                        {cta.label}
                      </div>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          backgroundColor: '#F1F5F9',
                          color: '#475569',
                          padding: '0.15rem 0.45rem',
                          borderRadius: '4px',
                          fontFamily: 'monospace',
                        }}
                      >
                        {cta.ctaCode}
                      </span>
                    </td>

                    {/* Badge */}
                    <td style={{ padding: '0.85rem 1rem' }}>
                      {cta.badgeText ? (
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            backgroundColor: '#E8F5E9',
                            color: '#147D33',
                            padding: '0.2rem 0.6rem',
                            borderRadius: '12px',
                          }}
                        >
                          {cta.badgeText}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: '#94A3B8' }}>—</span>
                      )}
                    </td>

                    {/* Target URL */}
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <code style={{ fontSize: '0.8rem', color: '#2563EB', backgroundColor: '#EFF6FF', padding: '0.2rem 0.4rem', borderRadius: '4px' }}>
                        {cta.destinationUrl}
                      </code>
                    </td>

                    {/* Linked Service */}
                    <td style={{ padding: '0.85rem 1rem' }}>
                      {cta.service ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          {renderServiceIcon(cta.service.icon, 16)}
                          <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155' }}>
                            {cta.service.name}
                          </span>
                        </div>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: '#94A3B8' }}>Standalone Link</span>
                      )}
                    </td>

                    {/* Visibility & Active Switches */}
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          onClick={() => handleToggleCtaStatus(cta, 'isVisible')}
                          style={{
                            border: 'none',
                            borderRadius: '12px',
                            padding: '0.2rem 0.6rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            backgroundColor: cta.isVisible ? '#DEF7EC' : '#FDE8E8',
                            color: cta.isVisible ? '#03543F' : '#9B1C1C',
                          }}
                        >
                          {cta.isVisible ? <FiEye size={12} /> : <FiEyeOff size={12} />}
                          <span>{cta.isVisible ? 'Visible' : 'Hidden'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleCtaStatus(cta, 'isActive')}
                          style={{
                            border: 'none',
                            borderRadius: '12px',
                            padding: '0.2rem 0.6rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            backgroundColor: cta.isActive ? '#E1EFFE' : '#F3F4F6',
                            color: cta.isActive ? '#1E429F' : '#6B7280',
                          }}
                        >
                          <span>{cta.isActive ? 'Active' : 'Off'}</span>
                        </button>
                      </div>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.5rem' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCta(cta);
                            setIsCtaModalOpen(true);
                          }}
                          style={{
                            padding: '0.4rem 0.75rem',
                            borderRadius: '6px',
                            border: '1px solid #CBD5E1',
                            backgroundColor: '#FFFFFF',
                            color: '#334155',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                          }}
                        >
                          <FiEdit2 size={13} />
                          <span>Edit</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              isOpen: true,
                              type: 'cta',
                              id: cta.id,
                              name: cta.label,
                            })
                          }
                          style={{
                            padding: '0.4rem 0.6rem',
                            borderRadius: '6px',
                            border: '1px solid #FCA5A5',
                            backgroundColor: '#FEF2F2',
                            color: '#DC2626',
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                          }}
                          title="Delete CTA"
                        >
                          <FiTrash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SERVICE EDIT/CREATE MODAL */}
      <ServiceModal
        isOpen={isServiceModalOpen}
        service={editingService}
        onClose={() => {
          setIsServiceModalOpen(false);
          setEditingService(null);
        }}
        onSave={handleSaveService}
        loading={saving}
      />

      {/* HERO CTA EDIT/CREATE MODAL */}
      <HeroCtaModal
        isOpen={isCtaModalOpen}
        cta={editingCta}
        services={services}
        onClose={() => {
          setIsCtaModalOpen(false);
          setEditingCta(null);
        }}
        onSave={handleSaveCta}
        loading={saving}
      />

      {/* CONFIRM DELETE MODAL */}
      <ConfirmModal
        isOpen={confirmDelete.isOpen}
        title={confirmDelete.type === 'service' ? 'Archive Travel Service' : 'Delete Hero CTA'}
        message={
          confirmDelete.type === 'service'
            ? `Are you sure you want to archive "${confirmDelete.name}"? It will be safely soft-deleted and removed from public listings without breaking past quotations.`
            : `Are you sure you want to delete the hero CTA "${confirmDelete.name}"?`
        }
        confirmText={confirmDelete.type === 'service' ? 'Archive Service' : 'Delete CTA'}
        variant="danger"
        loading={saving}
        onConfirm={confirmDelete.type === 'service' ? handleDeleteService : handleDeleteCta}
        onCancel={() => setConfirmDelete({ isOpen: false, type: null, id: null, name: '' })}
      />
    </div>
  );
}

// ----------------------------------------------------
// Service Modal Component
// ----------------------------------------------------
function ServiceModal({ isOpen, service, onClose, onSave, loading }) {
  const isEdit = Boolean(service?.id);

  const [serviceCode, setServiceCode] = useState('');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [icon, setIcon] = useState('FiCompass');
  const [shortDescription, setShortDescription] = useState('');
  const [description, setDescription] = useState('');
  const [featuredImage, setFeaturedImage] = useState('');
  const [galleryImagesText, setGalleryImagesText] = useState('');
  const [featuresText, setFeaturesText] = useState('');
  const [inclusionsText, setInclusionsText] = useState('');
  const [exclusionsText, setExclusionsText] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Request Quote');
  const [ctaUrl, setCtaUrl] = useState('');
  const [displayOrder, setDisplayOrder] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [isPublished, setIsPublished] = useState(true);
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');

  useEffect(() => {
    if (service) {
      setServiceCode(service.serviceCode || '');
      setName(service.name || '');
      setSlug(service.slug || '');
      setIcon(service.icon || 'FiCompass');
      setShortDescription(service.shortDescription || '');
      setDescription(service.description || '');
      setFeaturedImage(service.featuredImage || '');
      setGalleryImagesText((service.galleryImages || []).join('\n'));
      setFeaturesText((service.features || []).join('\n'));
      setInclusionsText((service.inclusions || []).join('\n'));
      setExclusionsText((service.exclusions || []).join('\n'));
      setCtaLabel(service.ctaLabel || 'Request Quote');
      setCtaUrl(service.ctaUrl || '');
      setDisplayOrder(service.displayOrder || 0);
      setIsActive(service.isActive !== undefined ? service.isActive : true);
      setIsPublished(service.isPublished !== undefined ? service.isPublished : true);
      setSeoTitle(service.seoTitle || '');
      setSeoDescription(service.seoDescription || '');
    } else {
      setServiceCode('');
      setName('');
      setSlug('');
      setIcon('FiCompass');
      setShortDescription('');
      setDescription('');
      setFeaturedImage('');
      setGalleryImagesText('');
      setFeaturesText('');
      setInclusionsText('');
      setExclusionsText('');
      setCtaLabel('Request Quote');
      setCtaUrl('');
      setDisplayOrder(0);
      setIsActive(true);
      setIsPublished(true);
      setSeoTitle('');
      setSeoDescription('');
    }
  }, [service, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = {
      serviceCode: serviceCode.trim().toUpperCase(),
      name: name.trim(),
      slug: slug.trim(),
      icon,
      shortDescription: shortDescription.trim(),
      description: description.trim(),
      featuredImage: featuredImage.trim() || null,
      galleryImages: galleryImagesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      features: featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      inclusions: inclusionsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      exclusions: exclusionsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      ctaLabel: ctaLabel.trim(),
      ctaUrl: ctaUrl.trim() || `/travel-services/${slug.trim()}`,
      displayOrder: parseInt(displayOrder, 10) || 0,
      isActive,
      isPublished,
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
    };
    onSave(payload);
  };

  const inputStyle = {
    width: '100%',
    padding: '0.6rem 0.85rem',
    borderRadius: '6px',
    border: '1px solid #CBD5E1',
    fontSize: '0.9rem',
    outline: 'none',
    boxSizing: 'border-box',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.8rem',
    fontWeight: 700,
    color: '#334155',
    marginBottom: '0.35rem',
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(3px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '750px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: '#0F172A' }}>
            {isEdit ? `Edit Service: ${service.name}` : 'Create Travel Service'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748B' }}
          >
            <FiX size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Service Code *</label>
              <input
                type="text"
                required
                disabled={isEdit}
                value={serviceCode}
                onChange={(e) => setServiceCode(e.target.value.toUpperCase())}
                placeholder="e.g. BLUE_CRUISE"
                style={{ ...inputStyle, backgroundColor: isEdit ? '#F1F5F9' : '#FFFFFF' }}
              />
              <span style={{ fontSize: '0.72rem', color: '#64748B' }}>Unique identifier for system & quotation logic.</span>
            </div>

            <div>
              <label style={labelStyle}>Service Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!isEdit && !slug) {
                    setSlug(e.target.value.toLowerCase().trim().replace(/\s+/g, '-'));
                  }
                }}
                placeholder="e.g. Blue Cruise Charter"
                style={inputStyle}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Slug (URL Path) *</label>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                placeholder="e.g. blue-cruise"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Display Icon</label>
              <select
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                style={inputStyle}
              >
                {Object.keys(ICON_MAP).map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label style={labelStyle}>Short Tagline / Teaser</label>
            <input
              type="text"
              value={shortDescription}
              onChange={(e) => setShortDescription(e.target.value)}
              placeholder="e.g. Sail the turquoise Mediterranean coast on private or cabin gulets."
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Full Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detailed description shown on the service detail page..."
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Featured Image URL</label>
              <input
                type="text"
                value={featuredImage}
                onChange={(e) => setFeaturedImage(e.target.value)}
                placeholder="/images/services/blue-cruise.jpg"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>CTA Button Label</label>
              <input
                type="text"
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="e.g. Charter a Blue Cruise"
                style={inputStyle}
              />
            </div>
          </div>

          {/* Features, Inclusions & Exclusions */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Features (One per line)</label>
              <textarea
                rows={3}
                value={featuresText}
                onChange={(e) => setFeaturesText(e.target.value)}
                placeholder="Private and cabin charter options&#10;Full board Mediterranean cuisine"
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>

            <div>
              <label style={labelStyle}>Inclusions (One per line)</label>
              <textarea
                rows={3}
                value={inclusionsText}
                onChange={(e) => setInclusionsText(e.target.value)}
                placeholder="Gulet charter & fuel&#10;Crew service"
                style={{ ...inputStyle, resize: 'vertical' }}
              />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Exclusions (One per line)</label>
            <textarea
              rows={2}
              value={exclusionsText}
              onChange={(e) => setExclusionsText(e.target.value)}
              placeholder="Personal travel insurance&#10;Alcoholic beverages"
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>

          {/* Visibility and SEO */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', alignItems: 'center' }}>
            <div>
              <label style={labelStyle}>Display Order</label>
              <input
                type="number"
                min="0"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.25rem' }}>
              <input
                type="checkbox"
                id="isPublishedCheck"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                style={{ width: '18px', height: '18px', accentColor: '#147D33' }}
              />
              <label htmlFor="isPublishedCheck" style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1E293B', cursor: 'pointer' }}>
                Published (Public)
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.25rem' }}>
              <input
                type="checkbox"
                id="isActiveCheck"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: '18px', height: '18px', accentColor: '#147D33' }}
              />
              <label htmlFor="isActiveCheck" style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1E293B', cursor: 'pointer' }}>
                Active (Enabled)
              </label>
            </div>
          </div>

          {/* Footer Actions */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              marginTop: '1rem',
              paddingTop: '1rem',
              borderTop: '1px solid #E2E8F0',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              style={{
                padding: '0.6rem 1.25rem',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                color: '#475569',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '0.6rem 1.5rem',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#147D33',
                color: '#FFFFFF',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {loading ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Service'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ----------------------------------------------------
// Hero CTA Modal Component
// ----------------------------------------------------
function HeroCtaModal({ isOpen, cta, services, onClose, onSave, loading }) {
  const isEdit = Boolean(cta?.id);

  const [ctaCode, setCtaCode] = useState('');
  const [label, setLabel] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('/plan-trip');
  const [badgeText, setBadgeText] = useState('');
  const [displayOrder, setDisplayOrder] = useState(0);
  const [isVisible, setIsVisible] = useState(true);
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (cta) {
      setCtaCode(cta.ctaCode || '');
      setLabel(cta.label || '');
      setServiceId(cta.serviceId || '');
      setDestinationUrl(cta.destinationUrl || '/plan-trip');
      setBadgeText(cta.badgeText || '');
      setDisplayOrder(cta.displayOrder || 0);
      setIsVisible(cta.isVisible !== undefined ? cta.isVisible : true);
      setIsActive(cta.isActive !== undefined ? cta.isActive : true);
    } else {
      setCtaCode('');
      setLabel('');
      setServiceId('');
      setDestinationUrl('/plan-trip');
      setBadgeText('');
      setDisplayOrder(0);
      setIsVisible(true);
      setIsActive(true);
    }
  }, [cta, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = {
      ctaCode: ctaCode.trim().toLowerCase(),
      label: label.trim(),
      serviceId: serviceId ? parseInt(serviceId, 10) : null,
      destinationUrl: destinationUrl.trim(),
      badgeText: badgeText.trim() || null,
      displayOrder: parseInt(displayOrder, 10) || 0,
      isVisible,
      isActive,
    };
    onSave(payload);
  };

  const inputStyle = {
    width: '100%',
    padding: '0.6rem 0.85rem',
    borderRadius: '6px',
    border: '1px solid #CBD5E1',
    fontSize: '0.9rem',
    outline: 'none',
    boxSizing: 'border-box',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.8rem',
    fontWeight: 700,
    color: '#334155',
    marginBottom: '0.35rem',
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(3px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '560px',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid #E2E8F0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, color: '#0F172A' }}>
            {isEdit ? `Edit Hero CTA: ${cta.label}` : 'Create Hero CTA'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 'none', background: 'none', cursor: 'pointer', color: '#64748B' }}
          >
            <FiX size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>CTA Code *</label>
              <input
                type="text"
                required
                disabled={isEdit}
                value={ctaCode}
                onChange={(e) => setCtaCode(e.target.value.toLowerCase())}
                placeholder="e.g. blue_cruise"
                style={{ ...inputStyle, backgroundColor: isEdit ? '#F1F5F9' : '#FFFFFF' }}
              />
            </div>

            <div>
              <label style={labelStyle}>Button Label *</label>
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. Blue Cruise"
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label style={labelStyle}>Link to Travel Service</label>
            <select
              value={serviceId}
              onChange={(e) => {
                setServiceId(e.target.value);
                const matched = services.find((s) => String(s.id) === e.target.value);
                if (matched && !isEdit) {
                  setDestinationUrl(`/travel-services/${matched.slug}`);
                }
              }}
              style={inputStyle}
            >
              <option value="">-- Standalone CTA (No Service Link) --</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.serviceCode})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '1rem' }}>
            <div>
              <label style={labelStyle}>Destination Target URL *</label>
              <input
                type="text"
                required
                value={destinationUrl}
                onChange={(e) => setDestinationUrl(e.target.value)}
                placeholder="/travel-services/blue-cruise"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Badge Pill Text</label>
              <input
                type="text"
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                placeholder="e.g. Maritime Journey"
                style={inputStyle}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', alignItems: 'center' }}>
            <div>
              <label style={labelStyle}>Display Order</label>
              <input
                type="number"
                min="0"
                value={displayOrder}
                onChange={(e) => setDisplayOrder(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.25rem' }}>
              <input
                type="checkbox"
                id="ctaVisibleCheck"
                checked={isVisible}
                onChange={(e) => setIsVisible(e.target.checked)}
                style={{ width: '18px', height: '18px', accentColor: '#147D33' }}
              />
              <label htmlFor="ctaVisibleCheck" style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1E293B', cursor: 'pointer' }}>
                Visible on Hero
              </label>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.25rem' }}>
              <input
                type="checkbox"
                id="ctaActiveCheck"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                style={{ width: '18px', height: '18px', accentColor: '#147D33' }}
              />
              <label htmlFor="ctaActiveCheck" style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1E293B', cursor: 'pointer' }}>
                Active
              </label>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              marginTop: '1rem',
              paddingTop: '1rem',
              borderTop: '1px solid #E2E8F0',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              style={{
                padding: '0.6rem 1.25rem',
                borderRadius: '6px',
                border: '1px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                color: '#475569',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '0.6rem 1.5rem',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#147D33',
                color: '#FFFFFF',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {loading ? 'Saving...' : isEdit ? 'Save Changes' : 'Create CTA'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default TravelServicesManagementPage;
