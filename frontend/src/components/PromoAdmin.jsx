import { useEffect, useState, useMemo } from 'react';
import { authFetch } from '../helpers/authFetch';
import { formatPlacedShort } from '../helpers/orderAdminHelpers';
import AdminTabLoading from './AdminTabLoading';
import AdminToolbar from './admin/AdminToolbar';
import AdminButton from './admin/AdminButton';
import Badge from './admin/Badge';
import FormCard from './admin/FormCard';
import FormField from './admin/FormField';
import FeedbackDialog from './FeedbackDialog';
import { adminSuccessDialog } from '../helpers/adminFeedback';
import '../styles/PromoAdmin.css';
import '../styles/AdminShared.css';

const normalizeCode = (value) => (value || '').trim();

function formatExpiresDisplay(iso) {
  if (!iso) return '—';
  return formatPlacedShort(iso) || '—';
}

const isOncePerCustomerRow = (row) => (
  Boolean(row?.once_per_customer) || Number(row?.max_uses) === 1
);

const globalMaxUses = (row) => {
  if (row?.max_uses == null) return null;
  const maxCount = Number(row.max_uses);
  if (!Number.isFinite(maxCount) || maxCount === 1) return null;
  return maxCount;
};

const formatUses = (used, max) => {
  const usedCount = Number.isFinite(Number(used)) ? Number(used) : 0;
  const maxCount = max == null ? null : Number(max);
  if (maxCount == null || !Number.isFinite(maxCount) || maxCount === 1) {
    return usedCount === 1
      ? 'Used 1 time · no total cap'
      : `Used ${usedCount} times · no total cap`;
  }
  return `Used ${usedCount} of ${maxCount} total`;
};

const formatMinOrder = (cents) => {
  if (cents == null || cents === '') return '—';
  const n = Number(cents);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `$${(n / 100).toFixed(n % 100 === 0 ? 0 : 2)}`;
};

const appliesToLabel = (value) => (
  value === 'alacarte' ? 'À la carte' : 'All orders'
);

const PromoAdmin = () => {
  const [promos, setPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [code, setCode] = useState('');
  const [discountPercentage, setDiscountPercentage] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [minOrder, setMinOrder] = useState('');
  const [appliesTo, setAppliesTo] = useState('all');
  const [firstTimeOnly, setFirstTimeOnly] = useState(false);
  const [oncePerCustomer, setOncePerCustomer] = useState(false);
  const [signedInOnly, setSignedInOnly] = useState(false);
  const [maxUses, setMaxUses] = useState('');
  const [savingActiveId, setSavingActiveId] = useState(null);
  const [dialog, setDialog] = useState(null);

  const loadPromos = async () => {
    const res = await authFetch('/api/promo');
    const data = await res.json().catch(() => ([]));
    if (!res.ok) {
      console.error('Error fetching promo codes:', data);
      return [];
    }
    return Array.isArray(data) ? data : [];
  };

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      try {
        const data = await loadPromos();
        if (!cancelled) setPromos(data);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, []);

  const filteredPromos = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return promos;
    return promos.filter((p) => p.code?.toLowerCase().includes(term));
  }, [promos, searchTerm]);

  const resetForm = () => {
    setCode('');
    setDiscountPercentage('');
    setStartsAt('');
    setExpiresAt('');
    setMinOrder('');
    setAppliesTo('all');
    setFirstTimeOnly(false);
    setOncePerCustomer(false);
    setSignedInOnly(false);
    setMaxUses('');
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    const cleaned = normalizeCode(code);
    if (!cleaned) {
      alert('Code is required.');
      return;
    }

    const pct = parseInt(String(discountPercentage), 10);
    if (Number.isNaN(pct) || pct < 0 || pct > 100) {
      alert('Discount percentage must be a number from 0 to 100.');
      return;
    }

    let maxUsesVal = null;
    if (maxUses !== '') {
      maxUsesVal = parseInt(String(maxUses), 10);
      if (Number.isNaN(maxUsesVal) || maxUsesVal < 0) {
        alert('Max uses must be a non-negative integer or left empty.');
        return;
      }
    }

    // Max uses of 1 is stored as once per customer, not a store-wide cap.
    const oncePerCustomerVal = oncePerCustomer || maxUsesVal === 1;
    if (maxUsesVal === 1) maxUsesVal = null;

    let minSubtotalCents = null;
    if (minOrder !== '') {
      const dollars = Number(minOrder);
      if (!Number.isFinite(dollars) || dollars < 0) {
        alert('Minimum order must be a dollar amount or left empty.');
        return;
      }
      minSubtotalCents = Math.round(dollars * 100);
    }

    const startsIso = startsAt ? new Date(startsAt).toISOString() : null;
    const expiresIso = expiresAt ? new Date(expiresAt).toISOString() : null;
    if (startsIso && expiresIso && new Date(startsIso) >= new Date(expiresIso)) {
      alert('Start must be before expiry.');
      return;
    }

    const payload = {
      code: cleaned,
      discount_percentage: pct,
      active: true,
      first_time_only: firstTimeOnly,
      once_per_customer: oncePerCustomerVal,
      signed_in_only: signedInOnly || firstTimeOnly || oncePerCustomerVal || maxUsesVal != null,
      applies_to: appliesTo,
      starts_at: startsIso,
      expires_at: expiresIso,
      min_subtotal_cents: minSubtotalCents,
      max_uses: maxUsesVal,
    };

    const res = await authFetch('/api/promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error('Error creating promo code:', data);
      alert(data.error || 'Failed to create promo code.');
      return;
    }

    setPromos((prev) => [data, ...prev]);
    resetForm();
    setShowForm(false);
    setDialog(adminSuccessDialog(data.code || cleaned, 'added'));
  };

  const handleToggleActive = async (row) => {
    const next = !row.active;
    const confirmed = window.confirm(
      next
        ? `Activate ${row.code}? It will work at checkout again.`
        : `Deactivate ${row.code}? It will stop working at checkout.`
    );
    if (!confirmed) return;

    setSavingActiveId(row.id);
    try {
      const res = await authFetch(`/api/promo/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: next }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        console.error('Error updating promo code:', data);
        alert(data.error || 'Failed to update promo code.');
        return;
      }

      setPromos((prev) =>
        prev.map((p) => (p.id === row.id ? { ...p, active: next } : p))
      );
    } finally {
      setSavingActiveId(null);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Are you sure you want to delete this promo code?')) return;

    const res = await authFetch(`/api/promo/${id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      console.error('Error deleting promo code:', data);
      alert(data.error || 'Failed to delete promo code.');
      return;
    }

    setPromos((prev) => prev.filter((p) => p.id !== id));
  };

  if (loading) {
    return (
      <div className="promo-admin-container">
        <h1 className="promo-admin-title">Promo Codes Management</h1>
        <AdminTabLoading message="Loading promo codes…" />
      </div>
    );
  }

  return (
    <div className="promo-admin-container">
      <h1 className="promo-admin-title">Promo Codes Management</h1>
      <p className="admin-tab-lead">
        Create discount codes customers can enter at checkout.
        Turn a code off if you want to pause it, or delete it when you’re done with it.
      </p>

      <AdminToolbar
        searchValue={searchTerm}
        searchPlaceholder="Search by code"
        searchLabel="Search by code"
        onSearchChange={(e) => setSearchTerm(e.target.value)}
        actionLabel={showForm ? 'Close Form' : 'Add New Promo'}
        onAction={() => {
          if (showForm) {
            setShowForm(false);
            resetForm();
            return;
          }
          setShowForm(true);
        }}
        resultLabel={`${filteredPromos.length} ${filteredPromos.length === 1 ? 'promo' : 'promos'}`}
      />

      {showForm ? (
        <FormCard
          title="Add New Promo"
          onSubmit={handleCreate}
          onCancel={() => {
            setShowForm(false);
            resetForm();
          }}
          submitLabel="Create promo"
        >
          <FormField label="Code" htmlFor="promo-code">
            <input
              id="promo-code"
              className="admin-control"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. SUMMER20"
            />
          </FormField>
          <FormField label="Discount %" htmlFor="promo-discount">
            <input
              id="promo-discount"
              className="admin-control"
              type="number"
              min={0}
              max={100}
              step={1}
              value={discountPercentage}
              onChange={(e) => setDiscountPercentage(e.target.value)}
              placeholder="0–100"
            />
          </FormField>
          <FormField label="Starts" hint="Optional" htmlFor="promo-starts">
            <input
              id="promo-starts"
              className="admin-control"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
            />
          </FormField>
          <FormField label="Expires" hint="Optional" htmlFor="promo-expires">
            <input
              id="promo-expires"
              className="admin-control"
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </FormField>
          <FormField label="Minimum order" hint="Item subtotal in dollars. Leave empty for none." htmlFor="promo-min-order">
            <input
              id="promo-min-order"
              className="admin-control"
              type="number"
              min={0}
              step="0.01"
              value={minOrder}
              onChange={(e) => setMinOrder(e.target.value)}
              placeholder="e.g. 50"
            />
          </FormField>
          <FormField label="Applies to" htmlFor="promo-applies-to">
            <select
              id="promo-applies-to"
              className="admin-control"
              value={appliesTo}
              onChange={(e) => setAppliesTo(e.target.value)}
            >
              <option value="all">All orders</option>
              <option value="alacarte">À la carte only</option>
            </select>
          </FormField>
          <FormField label="Max uses" hint="Total paid uses across all customers. 1 is saved as once per customer. Empty = no total cap." htmlFor="promo-max-uses">
            <input
              id="promo-max-uses"
              className="admin-control"
              type="number"
              min={0}
              step={1}
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="No total cap if empty"
            />
          </FormField>
          <label className="admin-check-row">
            <input
              type="checkbox"
              checked={firstTimeOnly}
              onChange={(e) => setFirstTimeOnly(e.target.checked)}
            />
            First-time customers only
          </label>
          <label className="admin-check-row">
            <input
              type="checkbox"
              checked={oncePerCustomer}
              onChange={(e) => setOncePerCustomer(e.target.checked)}
            />
            Once per customer
          </label>
          <label className="admin-check-row">
            <input
              type="checkbox"
              checked={signedInOnly || firstTimeOnly || oncePerCustomer || maxUses !== ''}
              disabled={firstTimeOnly || oncePerCustomer || maxUses !== ''}
              onChange={(e) => setSignedInOnly(e.target.checked)}
            />
            Signed-in customers only
          </label>
        </FormCard>
      ) : null}

      {promos.length === 0 ? (
        <p className="promo-empty">No promo codes yet.</p>
      ) : filteredPromos.length === 0 ? (
        <p className="promo-empty">No codes match your search.</p>
      ) : (
        <div className="admin-table-wrap">
        <table className="promo-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Discount</th>
              <th>Starts</th>
              <th>Expires</th>
              <th>Min order</th>
              <th>Applies to</th>
              <th>Rules</th>
              <th>Times used</th>
              <th>Active</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filteredPromos.map((row) => {
              const isSaving = savingActiveId === row.id;
              const oncePerCustomerRow = isOncePerCustomerRow(row);
              const totalCap = globalMaxUses(row);
              return (
                <tr key={row.id}>
                  <td>
                    <span className="promo-code-cell">{row.code}</span>
                  </td>
                  <td className="admin-num">{row.discount_percentage}%</td>
                  <td>{formatExpiresDisplay(row.starts_at)}</td>
                  <td>{formatExpiresDisplay(row.expires_at)}</td>
                  <td className="admin-num">{formatMinOrder(row.min_subtotal_cents)}</td>
                  <td>{appliesToLabel(row.applies_to)}</td>
                  <td>
                    <div className="promo-rules-cell">
                      {row.first_time_only ? <Badge tone="accent">First order only</Badge> : null}
                      {oncePerCustomerRow ? <Badge tone="accent">Once per customer</Badge> : null}
                      {totalCap != null ? (
                        <Badge tone="muted">{`${totalCap} uses total`}</Badge>
                      ) : null}
                      {row.signed_in_only || row.first_time_only || oncePerCustomerRow || totalCap != null ? (
                        <Badge tone="muted">Signed in</Badge>
                      ) : null}
                      {!row.first_time_only && !oncePerCustomerRow && !row.signed_in_only && totalCap == null ? '—' : null}
                    </div>
                  </td>
                  <td className="promo-uses-cell">
                    {formatUses(row.used_count ?? 0, totalCap)}
                  </td>
                  <td>
                    <label
                      className={isSaving ? 'admin-toggle is-disabled' : 'admin-toggle'}
                    >
                      <input
                        type="checkbox"
                        checked={!!row.active}
                        disabled={isSaving}
                        onChange={() => handleToggleActive(row)}
                      />
                      <span className="admin-toggle-track" />
                      <span className="admin-toggle-label">
                        {row.active ? 'Active' : 'Inactive'}
                      </span>
                    </label>
                  </td>
                  <td>
                    <AdminButton
                      variant="danger"
                      size="sm"
                      onClick={() => handleDelete(row.id)}
                    >
                      Delete
                    </AdminButton>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}

      <FeedbackDialog dialog={dialog} onClose={() => setDialog(null)} />
    </div>
  );
};

export default PromoAdmin;
