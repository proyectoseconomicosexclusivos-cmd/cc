import React, { useState } from 'react';
import { LeadSegment } from '../types';

interface ManualLeadModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (data: { name: string; phone: string; segment: LeadSegment; notes: string; contactNow: boolean }) => void;
}

export const ManualLeadModal: React.FC<ManualLeadModalProps> = ({ isOpen, onClose, onSave }) => {
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [segment, setSegment] = useState<LeadSegment>(LeadSegment.CLIENTE_FINAL);
    const [notes, setNotes] = useState('');
    const [contactNow, setContactNow] = useState(false);

    if (!isOpen) return null;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if(!name || !phone) return;
        onSave({ name, phone, segment, notes, contactNow });
        // Reset
        setName('');
        setPhone('');
        setNotes('');
        setContactNow(false);
        onClose();
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-6 transform transition-all scale-100">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-bold text-slate-800">Nuevo Lead Manual</h3>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Nombre Completo</label>
                        <input 
                            type="text" 
                            required
                            className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder="Ej. Juan Pérez"
                            value={name}
                            onChange={e => setName(e.target.value)}
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Teléfono</label>
                        <input 
                            type="text" 
                            required
                            className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            placeholder="600 000 000 (Se añade +34 auto)"
                            value={phone}
                            onChange={e => setPhone(e.target.value)}
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Segmento</label>
                        <select 
                            className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white"
                            value={segment}
                            onChange={e => setSegment(e.target.value as LeadSegment)}
                        >
                            {Object.values(LeadSegment).map(seg => (
                                <option key={seg} value={seg}>{seg}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-slate-500 mb-1">Notas Iniciales</label>
                        <textarea 
                            className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none h-24 resize-none"
                            placeholder="Intereses, ubicación, detalles..."
                            value={notes}
                            onChange={e => setNotes(e.target.value)}
                        />
                    </div>

                    <div className="bg-blue-50 p-3 rounded-lg border border-blue-100 flex items-center">
                        <input 
                            type="checkbox" 
                            id="contactNow"
                            checked={contactNow}
                            onChange={e => setContactNow(e.target.checked)}
                            className="w-5 h-5 text-blue-600 rounded focus:ring-blue-500 cursor-pointer mr-3"
                        />
                        <label htmlFor="contactNow" className="text-sm text-blue-800 font-medium cursor-pointer select-none">
                            Contactar Inmediatamente con IA
                            <span className="block text-xs text-blue-600 font-normal">Envía el WhatsApp de bienvenida al guardar.</span>
                        </label>
                    </div>

                    <div className="pt-4 flex space-x-3">
                        <button 
                            type="button"
                            onClick={onClose}
                            className="flex-1 py-2 px-4 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 font-medium"
                        >
                            Cancelar
                        </button>
                        <button 
                            type="submit"
                            className="flex-1 py-2 px-4 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium shadow-md"
                        >
                            Guardar Lead
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};