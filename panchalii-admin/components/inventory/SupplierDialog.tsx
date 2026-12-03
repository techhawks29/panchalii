'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import Modal from '../Modal';
import { apiPatch, apiPost } from '../../lib/api';
import { errorMessage, type Supplier } from '../../lib/inventory';

/** Add or edit a supplier. Also used on the Suppliers page. */
export default function SupplierDialog({ supplier, onClose, onSaved }: { supplier?: Supplier; onClose: () => void; onSaved: (s: Supplier) => void }) {
  const [name, setName] = useState(supplier?.name ?? '');
  const [phone, setPhone] = useState(supplier?.phone ?? '');
  const [city, setCity] = useState(supplier?.city ?? '');
  const [gstin, setGstin] = useState(supplier?.gstin ?? '');
  const [notes, setNotes] = useState(supplier?.notes ?? '');
  const [saving, setSaving] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // this form can open inside the purchase form
    setSaving(true);
    try {
      const body = { name: name.trim(), phone: phone.trim(), city: city.trim(), gstin: gstin.trim().toUpperCase(), notes: notes.trim() };
      const res = supplier
        ? await apiPatch<{ data: Supplier }>(`/admin/inventory/suppliers/${supplier._id}`, body)
        : await apiPost<{ data: Supplier }>('/admin/inventory/suppliers', body);
      toast.success(supplier ? 'Supplier saved' : `${res.data.name} added`);
      onSaved(res.data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={supplier ? 'Edit supplier' : 'New supplier'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        <label className="block">
          <span className="label">Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoFocus placeholder="Weaver, wholesaler or mill" />
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="label">Phone</span>
            <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={20} inputMode="tel" />
          </label>
          <label className="block">
            <span className="label">City</span>
            <input className="input" value={city} onChange={(e) => setCity(e.target.value)} maxLength={60} placeholder="e.g. Kanchipuram" />
          </label>
        </div>
        <label className="block">
          <span className="label">GSTIN</span>
          <input className="input uppercase" value={gstin} onChange={(e) => setGstin(e.target.value)} maxLength={15} placeholder="Optional, 15 characters" />
        </label>
        <label className="block">
          <span className="label">Notes</span>
          <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </label>
        <div className="flex gap-3">
          <button type="submit" className="btn-primary" disabled={saving || !name.trim()}>{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
