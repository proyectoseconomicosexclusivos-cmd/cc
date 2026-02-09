import React, { useState, useEffect, useRef } from 'react';
import { Lead, LeadStatus, LeadSegment } from '../types';
import { parseCSV, normalizePhone } from '../services/csvService';
import { fetchLeadsFromDB, bulkImportLeads, saveOrUpdateLead } from '../services/dataService';
import { classifyImportedLead } from '../services/geminiService';
import { ChatWindow } from './ChatWindow';
import { StatsCard } from './StatsCard';
import { Deliverables } from './Deliverables';
import { ManualLeadModal } from './ManualLeadModal';

export const Dashboard: React.FC = () => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [activeTab, setActiveTab] = useState<'leads' | 'deliverables'>('leads');
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string>('Esperando...');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  
  // URL del Servidor con Persistencia
  const [backendUrl, setBackendUrl] = useState('http://localhost:3000');
  const [isEditingUrl, setIsEditingUrl] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadLeadsFromSupabase();
    const savedUrl = localStorage.getItem('backend_url');
    if (savedUrl) setBackendUrl(savedUrl);
  }, []);

  const saveBackendUrl = (url: string) => {
      // Limpiar URL de barras finales
      const cleanUrl = url.replace(/\/$/, "");
      setBackendUrl(cleanUrl);
      localStorage.setItem('backend_url', cleanUrl);
      setIsEditingUrl(false);
  };

  const loadLeadsFromSupabase = async () => {
    setIsLoading(true);
    try {
      const dbLeads = await fetchLeadsFromDB();
      setLeads(dbLeads);
      setSyncStatus('Conectado a DB');
    } catch (e) {
      console.error(e);
      setSyncStatus('Error DB');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsLoading(true);
    setSyncStatus('Leyendo archivo...');
    const reader = new FileReader();
    reader.onload = async (event) => {
        const text = event.target?.result as string;
        try {
            const parsedLeads = await parseCSV(text);
            await bulkImportLeads(parsedLeads);
            await loadLeadsFromSupabase();
            setSyncStatus('Importación Exitosa');
        } catch (error) {
            console.error(error);
            setSyncStatus('Error al importar');
        } finally {
            setIsLoading(false);
            if(fileInputRef.current) fileInputRef.current.value = ''; 
        }
    };
    reader.readAsText(file);
  };

  const handleManualSave = async (data: { name: string; phone: string; segment: LeadSegment; notes: string; contactNow: boolean }) => {
    setIsLoading(true);
    setSyncStatus('Procesando Lead...');
    
    // 1. Preparar Datos
    const mockRow = { Tipo: data.segment }; 
    const { priority } = await classifyImportedLead(mockRow);
    const normalizedPhone = normalizePhone(data.phone);

    const newLead: Lead = {
        id: crypto.randomUUID(),
        name: data.name,
        phone: normalizedPhone,
        segment: data.segment,
        notes: data.notes,
        status: data.contactNow ? LeadStatus.CONTACTED : LeadStatus.NEW,
        priority: priority,
        history: [],
        lastInteraction: new Date()
    };

    try {
        // 2. Si es "Contactar Ya", enviamos al backend PRIMERO (Vía Rápida)
        if (data.contactNow) {
            setSyncStatus('Contactando IA...');
            const url = backendUrl.endsWith('/') ? backendUrl.slice(0, -1) : backendUrl;
            
            try {
                // Usamos el nuevo endpoint /contact-now que no depende de DB
                const response = await fetch(`${url}/contact-now`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ 
                        name: newLead.name, 
                        phone: newLead.phone,
                        id: newLead.id // Enviamos ID para que el backend intente actualizar DB después
                    })
                });

                if (!response.ok) throw new Error('Falló el envío de WhatsApp');
                setSyncStatus('Mensaje Enviado');
                alert(`✅ IA Activada: Mensaje enviado a ${newLead.phone}`);
            } catch (err) {
                console.error("Error contactando backend:", err);
                alert("⚠️ El lead se guardará, pero no se pudo enviar el WhatsApp. Verifica la URL del servidor.");
            }
        }

        // 3. Guardar en Base de Datos (Supabase)
        await saveOrUpdateLead(newLead);
        
        // 4. Actualizar Vista
        setLeads(prev => [newLead, ...prev]); 
        setSelectedLead(newLead);
        
        if (!data.contactNow) setSyncStatus('Guardado');

    } catch (error) {
        console.error(error);
        setSyncStatus('Error al guardar');
    } finally {
        setIsLoading(false);
    }
  };

  const handleUpdateLead = (updatedLead: Lead) => {
    setLeads(prev => prev.map(l => l.id === updatedLead.id ? updatedLead : l));
    if (selectedLead?.id === updatedLead.id) setSelectedLead(updatedLead);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === leads.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(leads.map(l => l.id)));
  };

  const toggleSelectOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newSet = new Set(selectedIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedIds(newSet);
  };

  // Función para campañas masivas (usa el endpoint antiguo que lee de DB)
  const handleLaunchCampaign = async () => {
    if (selectedIds.size === 0) return;
    const confirm = window.confirm(`¿Lanzar campaña a ${selectedIds.size} contactos?`);
    if (!confirm) return;

    setIsLoading(true);
    setSyncStatus('Enviando masivo...');

    try {
        const url = backendUrl.endsWith('/') ? backendUrl.slice(0, -1) : backendUrl;
        const response = await fetch(`${url}/broadcast`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ leadIds: Array.from(selectedIds) })
        });

        if (response.ok) {
            const data = await response.json();
            alert(`¡Campaña Lanzada!\n${data.message}`);
            await loadLeadsFromSupabase();
            setSelectedIds(new Set());
            setSyncStatus('Campaña OK');
        } else {
            throw new Error("Error en servidor");
        }
    } catch (error) {
        console.error(error);
        alert("Error de conexión. Verifica la URL del servidor.");
        setSyncStatus('Error Conexión');
    } finally {
        setIsLoading(false);
    }
  };

  const stats = {
    total: leads.length,
    readyToSign: leads.filter(l => l.status === LeadStatus.READY_TO_SIGN).length,
    interested: leads.filter(l => l.status === LeadStatus.INTERESTED).length,
    contacted: leads.filter(l => l.status === LeadStatus.CONTACTED).length
  };

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans">
      <ManualLeadModal 
        isOpen={isModalOpen} 
        onClose={() => setIsModalOpen(false)} 
        onSave={handleManualSave} 
      />

      <aside className="w-64 bg-slate-900 text-white flex flex-col fixed h-full z-10 shadow-xl">
        <div className="p-6 border-b border-slate-700 bg-slate-950">
          <h1 className="text-xl font-bold tracking-tight text-white">Casas Confortables</h1>
          <div className="flex items-center mt-2 space-x-2">
             <div className={`w-2 h-2 rounded-full ${syncStatus.includes('Error') ? 'bg-red-500' : 'bg-emerald-500'} animate-pulse`}></div>
             <p className="text-xs text-slate-400">Sistema Online</p>
          </div>
        </div>
        <nav className="flex-1 p-4 space-y-2">
          <button 
            onClick={() => setActiveTab('leads')}
            className={`w-full text-left px-4 py-3 rounded-lg transition-all duration-200 flex items-center ${activeTab === 'leads' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-800'}`}
          >
            <svg className="w-5 h-5 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
            Leads & CRM
          </button>
          <button 
            onClick={() => setActiveTab('deliverables')}
            className={`w-full text-left px-4 py-3 rounded-lg transition-all duration-200 flex items-center ${activeTab === 'deliverables' ? 'bg-blue-600 text-white shadow-lg' : 'text-slate-400 hover:bg-slate-800'}`}
          >
            <svg className="w-5 h-5 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>
            Configuración Técnica
          </button>
        </nav>
        
        {/* Configuración de URL del Servidor */}
        <div className="p-4 border-t border-slate-700 bg-slate-800/50">
            <label className="text-xs text-slate-400 uppercase font-bold mb-2 block">URL del Cerebro (Nube)</label>
            {isEditingUrl ? (
                <div className="flex flex-col gap-2">
                    <input 
                        type="text" 
                        value={backendUrl}
                        onChange={(e) => setBackendUrl(e.target.value)}
                        placeholder="https://tu-app.onrender.com"
                        className="w-full bg-slate-900 border border-slate-600 rounded px-2 py-1 text-xs text-white"
                    />
                    <button 
                        onClick={() => saveBackendUrl(backendUrl)} 
                        className="bg-emerald-600 text-white text-xs py-1 rounded hover:bg-emerald-500 w-full"
                    >
                        GUARDAR URL
                    </button>
                </div>
            ) : (
                <div className="group cursor-pointer" onClick={() => setIsEditingUrl(true)}>
                    <div className="flex justify-between items-center mb-1">
                        <div className="flex items-center space-x-1">
                             <div className={`w-1.5 h-1.5 rounded-full ${backendUrl.includes('localhost') ? 'bg-yellow-500' : 'bg-green-500'}`}></div>
                             <span className="text-[10px] text-slate-400">{backendUrl.includes('localhost') ? 'Local' : 'Nube Activa'}</span>
                        </div>
                        <svg className="w-3 h-3 text-slate-500 group-hover:text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                    </div>
                    <p className="text-xs text-slate-300 truncate font-mono bg-slate-900/50 p-1 rounded border border-slate-700/50" title={backendUrl}>
                        {backendUrl}
                    </p>
                </div>
            )}
        </div>
      </aside>

      <main className="flex-1 ml-64 p-8">
        {activeTab === 'deliverables' ? (
            <Deliverables />
        ) : (
            <>
                <div className="flex justify-between items-center mb-8">
                    <div>
                        <h2 className="text-2xl font-bold text-slate-800">Panel de Control</h2>
                        <p className="text-sm text-slate-500">Gestión de Leads en Tiempo Real</p>
                    </div>
                    
                    <div className="flex space-x-3">
                        <input type="file" accept=".csv" ref={fileInputRef} onChange={handleFileUpload} className="hidden" />
                        
                        {selectedIds.size > 0 && (
                            <button 
                                onClick={handleLaunchCampaign}
                                className="flex items-center px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition shadow-md animate-pulse font-bold"
                            >
                                <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
                                LANZAR CAMPAÑA ({selectedIds.size})
                            </button>
                        )}
                        <button 
                            onClick={() => fileInputRef.current?.click()}
                            disabled={isLoading}
                            className="flex items-center px-4 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition shadow-sm"
                        >
                            <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                            Subir CSV
                        </button>
                        <button 
                            onClick={() => setIsModalOpen(true)}
                            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition shadow-md"
                        >
                            <svg className="w-4 h-4 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                            Nuevo Lead
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
                    <StatsCard title="Total Leads" value={stats.total} icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>} colorClass="bg-blue-600" />
                    <StatsCard title="Listos para Firma" value={stats.readyToSign} icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>} colorClass="bg-red-600 animate-pulse" />
                    <StatsCard title="Interesados" value={stats.interested} icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" /></svg>} colorClass="bg-amber-500" />
                    <StatsCard title="Tasa Respuesta" value={stats.total > 0 ? Math.round((stats.contacted + stats.interested + stats.readyToSign) / stats.total * 100) + '%' : '0%'} icon={<svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" /></svg>} colorClass="bg-emerald-500" />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-[calc(100vh-280px)]">
                    <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
                        <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center">
                            <h3 className="font-semibold text-slate-700 flex items-center">
                                <input 
                                    type="checkbox" 
                                    checked={leads.length > 0 && selectedIds.size === leads.length}
                                    onChange={toggleSelectAll}
                                    className="mr-3 w-4 h-4 text-blue-600 rounded focus:ring-blue-500 cursor-pointer"
                                />
                                Base de Datos
                            </h3>
                            <span className="text-xs bg-slate-200 text-slate-600 px-2 py-1 rounded-full">{leads.length} registros</span>
                        </div>
                        <div className="flex-1 overflow-auto">
                            <table className="w-full text-sm text-left">
                                <thead className="text-xs text-slate-500 uppercase bg-slate-50 sticky top-0 shadow-sm z-10">
                                    <tr>
                                        <th className="px-6 py-3 w-10"><span className="sr-only">Select</span></th>
                                        <th className="px-6 py-3">Prioridad</th>
                                        <th className="px-6 py-3">Nombre</th>
                                        <th className="px-6 py-3">Estado</th>
                                        <th className="px-6 py-3">Segmento</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {leads.length > 0 ? leads.map((lead) => (
                                        <tr 
                                            key={lead.id} 
                                            onClick={() => setSelectedLead(lead)}
                                            className={`hover:bg-blue-50 transition cursor-pointer ${selectedLead?.id === lead.id ? 'bg-blue-50 border-l-4 border-blue-500' : ''} ${selectedIds.has(lead.id) ? 'bg-slate-50' : ''}`}
                                        >
                                            <td className="px-6 py-4">
                                                <input 
                                                    type="checkbox" 
                                                    checked={selectedIds.has(lead.id)}
                                                    onChange={(e) => toggleSelectOne(lead.id, e)}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500 cursor-pointer"
                                                />
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="flex items-center space-x-2">
                                                    <span className={`w-2.5 h-2.5 rounded-full ${lead.priority >= 8 ? 'bg-red-500' : lead.priority >= 5 ? 'bg-yellow-500' : 'bg-green-500'}`}></span>
                                                    <span className="font-bold text-slate-600">{lead.priority}</span>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <div className="font-medium text-slate-900">{lead.name}</div>
                                                <div className="text-xs text-slate-400">{lead.phone}</div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className={`px-2 py-1 rounded-md text-xs font-semibold
                                                    ${lead.status === LeadStatus.READY_TO_SIGN ? 'bg-red-100 text-red-700' : 
                                                    lead.status === LeadStatus.NEW ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                                                    {lead.status}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-slate-500">{lead.segment}</td>
                                        </tr>
                                    )) : (
                                        <tr>
                                            <td colSpan={5} className="p-12 text-center text-slate-400">
                                                No hay leads. Sube un CSV o añade uno manualmente.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col overflow-hidden h-full relative">
                        {selectedLead ? (
                            <ChatWindow 
                                lead={selectedLead} 
                                onUpdateLead={handleUpdateLead} 
                                onClose={() => setSelectedLead(null)}
                            />
                        ) : (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50 text-slate-400">
                                <svg className="w-16 h-16 mb-4 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                                <p className="font-medium text-lg">Selecciona un Lead</p>
                                <p className="text-sm opacity-70">Para monitorear la conversación en vivo</p>
                            </div>
                        )}
                    </div>
                </div>
            </>
        )}
      </main>
    </div>
  );
};
