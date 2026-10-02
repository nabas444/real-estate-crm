import { useEffect, useState } from 'react';
import { Modal, Button, Badge, Printable, printSection } from './ui.jsx';
import Icon from './Icon.jsx';
import { api } from '../api.js';
import { useToast } from './Toast.jsx';
import { money, dateShort, label as fmtLabel } from '../format.js';

export default function DocGeneratorModal({ onClose, onSaved, initialProperty, initialClient, initialAmount, initialTemplate }) {
  const toast = useToast();
  const [template, setTemplate] = useState(initialTemplate || (initialProperty?.listing_type === 'rent' ? 'lease_agreement' : 'sales_agreement'));
  const [properties, setProperties] = useState([]);
  const [clients, setClients] = useState([]);
  const [agents, setAgents] = useState([]);
  const [agency, setAgency] = useState({ name: 'NATSTONE HOMES', address: '100 Downtown Plaza, Suite 400', phone: '+1 202 555 0100', email: 'contact@natstonehomes.com' });

  const [form, setForm] = useState({
    property_id: initialProperty?.id || '',
    client_id: initialClient?.id || '',
    agent_id: initialProperty?.agent_id || '',
    amount: initialAmount || initialProperty?.price || '',
    deposit: '',
    payment_method: 'Bank Transfer',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: '',
    terms: 'Property is delivered in standard habitable condition. All fixtures and fittings agreed upon inspection remain included.',
  });

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        printSection('doc-generator');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    Promise.all([
      api.get('/properties?limit=100').then((r) => setProperties(r.items || [])).catch(() => []),
      api.get('/clients?limit=100').then((r) => setClients(r.items || [])).catch(() => []),
      api.get('/users').then((u) => setAgents(u.filter((x) => ['agent', 'manager', 'admin'].includes(x.role)))).catch(() => []),
      api.get('/settings').then((s) => {
        if (s?.company?.name) setAgency({ ...agency, ...s.company });
      }).catch(() => {}),
    ]);
  }, []);

  const selectedProp = properties.find((p) => String(p.id) === String(form.property_id));
  const selectedClient = clients.find((c) => String(c.id) === String(form.client_id));
  const selectedAgent = agents.find((a) => String(a.id) === String(form.agent_id));

  // Auto-fill price when property changes
  const onPropChange = (id) => {
    setForm((f) => {
      const p = properties.find((x) => String(x.id) === String(id));
      return {
        ...f,
        property_id: id,
        amount: p ? p.price : f.amount,
        deposit: p ? Math.round(p.price * 0.1) : f.deposit,
      };
    });
  };

  const printDoc = () => {
    printSection('doc-generator');
  };

  const saveToCRM = async () => {
    if (!form.property_id && !form.client_id) return toast.error('Please choose a property or client');
    try {
      const docName = `${fmtLabel(template)} — ${selectedProp?.title || selectedClient?.name || 'Generated'}.txt`;
      // Create a virtual text record or file
      const blob = new Blob([document.getElementById('crm-doc-preview')?.innerText || ''], { type: 'text/plain' });
      const file = new File([blob], docName, { type: 'text/plain' });
      const fd = new FormData();
      fd.append('files', file);
      fd.append('entity_type', form.property_id ? 'property' : 'client');
      fd.append('entity_id', form.property_id || form.client_id);
      fd.append('category', 'document');
      fd.append('doc_type', template);
      fd.append('notes', `Auto-generated ${fmtLabel(template)}`);

      await api.upload('/files', fd);
      toast.success('Document saved into CRM records');
      if (onSaved) onSaved();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <Modal
      title="Automatic Document Generator"
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Close</Button>
          <Button variant="ghost" icon="check" onClick={saveToCRM}>Save to CRM</Button>
          <Button variant="primary" icon="printer" onClick={printDoc}>Print / PDF</Button>
        </>
      }
    >
      <div className="doc-generator-layout grid" style={{ gridTemplateColumns: '320px 1fr', gap: 20 }}>
        {/* Controls */}
        <div className="doc-generator-controls no-print" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="field">
            <label>Document Template</label>
            <select value={template} onChange={(e) => setTemplate(e.target.value)}>
              <option value="sales_agreement">Property Sale Agreement</option>
              <option value="tenancy_agreement">Residential Tenancy Lease</option>
              <option value="payment_receipt">Official Payment Receipt</option>
              <option value="invoice">Brokerage / Service Invoice</option>
            </select>
          </div>
          <div className="field">
            <label>Select Property</label>
            <select value={form.property_id} onChange={(e) => onPropChange(e.target.value)}>
              <option value="">-- Choose property --</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.title} ({p.ref_code})</option>)}
            </select>
          </div>
          <div className="field">
            <label>Select Client</label>
            <select value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })}>
              <option value="">-- Choose client --</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name} ({fmtLabel(c.type)})</option>)}
            </select>
          </div>
          <div className="field">
            <label>Managing Agent</label>
            <select value={form.agent_id} onChange={(e) => setForm({ ...form, agent_id: e.target.value })}>
              <option value="">-- Choose agent --</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field">
            <label>Transaction Amount</label>
            <input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </div>
          {template === 'sales_agreement' && (
            <div className="field">
              <label>Deposit / Escrow</label>
              <input type="number" value={form.deposit} onChange={(e) => setForm({ ...form, deposit: e.target.value })} />
            </div>
          )}
          {['payment_receipt', 'invoice'].includes(template) && (
            <div className="field">
              <label>Payment Method</label>
              <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
                {['Bank Transfer', 'Credit Card', 'Cashier Cheque', 'Cash', 'Online Payment'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          )}
          <div className="field">
            <label>Agreement / Issue Date</label>
            <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} />
          </div>
        </div>

        {/* Live Document Preview */}
        <Printable id="doc-generator" className="doc-generator-print-wrapper">
          <div
            id="crm-doc-preview"
            className="document-sheet"
            style={{
              background: '#fff',
              border: '1px solid var(--line)',
              borderRadius: 14,
              padding: 30,
              boxShadow: 'var(--shadow)',
              color: '#1e1b2e',
              fontSize: 13,
              lineHeight: 1.6,
              fontFamily: 'serif',
              maxHeight: 520,
              overflowY: 'auto',
            }}
          >
            {/* Document Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #1e1b2e', paddingBottom: 16, marginBottom: 20 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 20, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{agency.name}</h2>
                <div style={{ fontSize: 11, color: '#555' }}>{agency.address}</div>
                <div style={{ fontSize: 11, color: '#555' }}>Tel: {agency.phone} | {agency.email}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 14, fontWeight: 'bold', color: 'var(--purple)' }}>{fmtLabel(template).toUpperCase()}</div>
                <div style={{ fontSize: 11, color: '#666' }}>Date: {dateShort(form.start_date || new Date())}</div>
                <div style={{ fontSize: 11, color: '#666' }}>Doc Ref: {selectedProp?.ref_code ? `${selectedProp.ref_code}-DOC` : `DOC-${Date.now().toString().slice(-6)}`}</div>
              </div>
            </div>

            {/* Document Body depending on template */}
            {template === 'sales_agreement' && (
              <div>
                <p><strong>This Property Sale Agreement</strong> is entered on <strong>{dateShort(form.start_date)}</strong>, by and between:</p>
                <div style={{ background: '#f8f8fc', padding: 12, borderRadius: 8, margin: '12px 0' }}>
                  <div><strong>BUYER / CLIENT:</strong> {selectedClient?.name || '__________________________'} ({selectedClient?.address || 'Address on file'})</div>
                  <div><strong>BROKERAGE AGENT:</strong> {selectedAgent?.name || agency.name}</div>
                </div>
                <p><strong>1. SUBJECT PROPERTY:</strong><br />
                  Property known as <strong>{selectedProp?.title || 'Selected Real Estate Property'}</strong> located at <strong>{selectedProp?.address || selectedProp?.location || 'Address pending'}</strong> (Ref: {selectedProp?.ref_code || 'HV-Pending'}). Type: {fmtLabel(selectedProp?.type || 'house')}, {selectedProp?.bedrooms || 0} bedrooms, {selectedProp?.bathrooms || 0} bathrooms, {selectedProp?.size_sqft || 0} sq ft.
                </p>
                <p><strong>2. PURCHASE PRICE & CONSIDERATION:</strong><br />
                  The agreed purchase price for the subject property is <strong>{money(form.amount || selectedProp?.price || 0)}</strong>.
                  Deposit payment held in escrow: <strong>{money(form.deposit || 0)}</strong>.
                </p>
                <p><strong>3. SPECIAL CONDITIONS & TERMS:</strong><br />
                  {form.terms}
                </p>
                <div className="doc-signature-block" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, paddingTop: 20, borderTop: '1px dashed #ccc' }}>
                  <div>___________________________<br />Buyer Signature</div>
                  <div>___________________________<br />Broker / Agent Signature</div>
                </div>
              </div>
            )}

            {template === 'tenancy_agreement' && (
              <div>
                <p><strong>Residential Tenancy & Lease Agreement</strong></p>
                <div style={{ background: '#f8f8fc', padding: 12, borderRadius: 8, margin: '12px 0' }}>
                  <div><strong>TENANT:</strong> {selectedClient?.name || '__________________________'}</div>
                  <div><strong>PROPERTY:</strong> {selectedProp?.title || 'Residential Property'} ({selectedProp?.address || selectedProp?.location})</div>
                  <div><strong>MONTHLY RENT:</strong> {money(form.amount || selectedProp?.price || 0)} / month</div>
                  <div><strong>LEASE COMMENCEMENT:</strong> {dateShort(form.start_date)}</div>
                </div>
                <p><strong>TERMS OF LEASE:</strong><br />
                  The Tenant agrees to pay rent promptly on the 1st of each calendar month. The property is to be used solely for private residential purposes.
                </p>
                <div className="doc-signature-block" style={{ display: 'flex', justifyContent: 'space-between', marginTop: 40, paddingTop: 20, borderTop: '1px dashed #ccc' }}>
                  <div>___________________________<br />Tenant Signature</div>
                  <div>___________________________<br />Landlord / Agent Signature</div>
                </div>
              </div>
            )}

            {template === 'payment_receipt' && (
              <div>
                <div style={{ textAlign: 'center', padding: '10px 0 20px' }}>
                  <h3 style={{ margin: 0, color: 'var(--green)' }}>OFFICIAL PAYMENT RECEIPT</h3>
                  <span style={{ fontSize: 12, color: '#666' }}>Receipt #{Date.now().toString().slice(-8)}</span>
                </div>
                <div style={{ background: '#f8f8fc', padding: 14, borderRadius: 8 }}>
                  <div className="kv"><span className="k">Received From</span><span className="v"><strong>{selectedClient?.name || 'Valued Client'}</strong></span></div>
                  <div className="kv"><span className="k">For Property</span><span className="v">{selectedProp?.title || 'Real Estate Services'}</span></div>
                  <div className="kv"><span className="k">Payment Method</span><span className="v">{form.payment_method}</span></div>
                  <div className="kv"><span className="k">Payment Date</span><span className="v">{dateShort(form.start_date)}</span></div>
                  <div className="divider" />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 16 }}>
                    <strong>AMOUNT PAID:</strong>
                    <strong style={{ color: 'var(--green)', fontSize: 20 }}>{money(form.amount || 0)}</strong>
                  </div>
                </div>
                <div className="doc-signature-block" style={{ marginTop: 30, textAlign: 'right' }}>
                  <div>Issued by: <strong>{selectedAgent?.name || agency.name}</strong></div>
                  <div style={{ fontSize: 11, color: '#777', marginTop: 4 }}>Electronic Verification Valid</div>
                </div>
              </div>
            )}

            {template === 'invoice' && (
              <div>
                <div style={{ textAlign: 'center', padding: '10px 0 20px' }}>
                  <h3 style={{ margin: 0, color: 'var(--purple)' }}>BROKERAGE SERVICE INVOICE</h3>
                  <span style={{ fontSize: 12, color: '#666' }}>Invoice #INV-{Date.now().toString().slice(-6)}</span>
                </div>
                <div style={{ marginBottom: 16 }}>
                  <strong>Billed To:</strong><br />
                  {selectedClient?.name || 'Client Name'}<br />
                  {selectedClient?.company ? `${selectedClient.company}<br />` : ''}
                  {selectedClient?.address || selectedClient?.email || ''}
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10 }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #ddd', textAlign: 'left', fontSize: 12 }}>
                      <th style={{ padding: '8px 0' }}>Description</th>
                      <th style={{ textAlign: 'right', padding: '8px 0' }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ borderBottom: '1px solid #eee' }}>
                      <td style={{ padding: '10px 0' }}>
                        <strong>Real Estate Agency & Brokerage Services</strong><br />
                        <span style={{ fontSize: 11, color: '#666' }}>Property: {selectedProp?.title || 'Selected property'} ({selectedProp?.ref_code || ''})</span>
                      </td>
                      <td style={{ textAlign: 'right', padding: '10px 0', fontWeight: 'bold' }}>{money(form.amount || 0)}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="doc-signature-block" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
                  <div style={{ width: 200 }}>
                    <div className="kv"><span className="k">Total Due</span><span className="v" style={{ fontSize: 16, color: 'var(--purple)' }}><strong>{money(form.amount || 0)}</strong></span></div>
                    <div className="kv"><span className="k">Due Date</span><span className="v">{dateShort(form.start_date)}</span></div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </Printable>
      </div>
    </Modal>
  );
}
