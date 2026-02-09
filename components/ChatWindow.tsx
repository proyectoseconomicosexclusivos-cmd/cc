import React, { useState, useEffect, useRef } from 'react';
import { Lead, LeadStatus } from '../types';
import { subscribeToLeadUpdates } from '../services/dataService';
import { supabase } from '../services/supabaseClient';

interface ChatWindowProps {
  lead: Lead;
  onUpdateLead: (updatedLead: Lead) => void;
  onClose: () => void;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({ lead, onUpdateLead, onClose }) => {
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isLive, setIsLive] = useState(false);

  // Auto-scroll al fondo al cargar o recibir mensajes
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lead.history]);

  // SUSCRIPCIÓN EN TIEMPO REAL A SUPABASE
  useEffect(() => {
      setIsLive(true);
      const channel = subscribeToLeadUpdates(lead.id, (updatedLead) => {
          console.log("¡Actualización en tiempo real recibida!", updatedLead);
          onUpdateLead(updatedLead); // Actualiza el estado en el Dashboard
      });

      return () => {
          supabase.removeChannel(channel);
      };
  }, [lead.id]);

  const handleSendMessage = () => {
    // Si quisieras implementar envío manual desde el dashboard a través del backend:
    // fetch('http://localhost:3000/send-manual', { ... })
    alert("Para mantener la automatización pura, por favor responde desde tu WhatsApp personal si necesitas intervenir, o implementa el endpoint /send-manual en tu servidor.");
    setInput('');
  };

  return (
    <div className="flex flex-col h-full bg-[#E5DDD5]">
      {/* Header */}
      <div className="bg-[#075E54] text-white p-4 flex justify-between items-center shadow-md">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center text-white font-bold text-lg backdrop-blur-sm relative">
            {lead.name.charAt(0)}
            {isLive && <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-400 border-2 border-[#075E54] rounded-full animate-pulse" title="Conexión en vivo"></span>}
          </div>
          <div>
            <h3 className="font-semibold">{lead.name}</h3>
            <p className="text-xs text-white/80 font-mono tracking-tight">{lead.phone}</p>
          </div>
        </div>
        <div className="flex items-center space-x-2">
            {lead.status === LeadStatus.READY_TO_SIGN && (
                <span className="bg-red-600 border border-red-400 text-white text-xs px-3 py-1 rounded-full font-bold animate-pulse shadow-lg">
                    ¡CIERRE INMINENTE!
                </span>
            )}
            <button onClick={onClose} className="text-white/80 hover:text-white transition p-1">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            </button>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4" ref={scrollRef}>
        {(!lead.history || lead.history.length === 0) && (
            <div className="flex flex-col items-center justify-center h-full text-center p-8 opacity-60">
                <div className="w-16 h-16 bg-slate-200 rounded-full flex items-center justify-center mb-4">
                    <svg className="w-8 h-8 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                </div>
                <p className="text-slate-600 font-medium">Esperando actividad...</p>
                <p className="text-sm text-slate-500 mt-2 max-w-xs">
                    Inicia la campaña desde el Dashboard o envía un WhatsApp a este número para ver aparecer los mensajes aquí en tiempo real.
                </p>
            </div>
        )}

        {lead.history?.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === 'model' ? 'justify-start' : 'justify-end'}`}
          >
            <div
              className={`max-w-[80%] rounded-lg p-3 shadow-sm text-sm ${
                msg.role === 'model'
                  ? 'bg-white text-gray-800 rounded-tl-none border border-gray-100'
                  : 'bg-[#DCF8C6] text-gray-800 rounded-tr-none border border-green-100'
              }`}
            >
              <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
              <div className="flex justify-end items-center mt-1 space-x-1 opacity-70">
                <span className="text-[10px] text-gray-500">
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
                {msg.role !== 'model' && (
                    <svg className="w-3 h-3 text-blue-500" fill="currentColor" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Read Only Footer */}
      <div className="bg-[#F0F0F0] p-3 border-t border-gray-200 text-center text-xs text-gray-500">
        <p className="flex items-center justify-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
            </span>
            Conectado al Cerebro Central. Observando conversación en vivo.
        </p>
      </div>
    </div>
  );
};
