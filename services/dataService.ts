import { supabase } from './supabaseClient';
import { Lead, LeadStatus } from '../types';

export const fetchLeadsFromDB = async (): Promise<Lead[]> => {
  const { data, error } = await supabase
    .from('leads')
    .select('*')
    .order('priority', { ascending: false });

  if (error) {
    console.error('Error fetching leads:', error);
    return [];
  }

  return data.map((d: any) => ({
    id: d.id,
    name: d.name,
    phone: d.phone,
    segment: d.segment,
    status: d.status as LeadStatus,
    notes: d.notes,
    priority: d.priority,
    history: d.history || [], 
    lastInteraction: d.last_interaction ? new Date(d.last_interaction) : undefined
  }));
};

export const saveOrUpdateLead = async (lead: Lead) => {
  const dbPayload = {
    id: lead.id,
    name: lead.name,
    phone: lead.phone,
    segment: lead.segment,
    status: lead.status,
    notes: lead.notes,
    priority: lead.priority,
    history: lead.history, 
    last_interaction: lead.lastInteraction ? lead.lastInteraction.toISOString() : new Date().toISOString()
  };

  const { error } = await supabase
    .from('leads')
    .upsert(dbPayload, { onConflict: 'phone' }); 

  if (error) {
    console.error('Error saving lead:', error);
    throw error;
  }
};

export const updateLeadStatus = async (id: string, status: LeadStatus) => {
    const { error } = await supabase
        .from('leads')
        .update({ status: status, last_interaction: new Date().toISOString() })
        .eq('id', id);
    
    if (error) throw error;
};

export const bulkImportLeads = async (leads: Lead[]) => {
  const payloads = leads.map(lead => ({
    name: lead.name,
    phone: lead.phone,
    segment: lead.segment,
    status: lead.status,
    notes: lead.notes,
    priority: lead.priority,
    history: lead.history,
    last_interaction: new Date().toISOString()
  }));

  const { error } = await supabase
    .from('leads')
    .upsert(payloads, { onConflict: 'phone' });

  if (error) {
    console.error('Error bulk importing:', error);
    throw error;
  }
};

// NUEVO: Escuchar cambios en tiempo real desde Supabase
export const subscribeToLeadUpdates = (leadId: string, onUpdate: (newLead: Lead) => void) => {
    return supabase
        .channel(`lead-${leadId}`)
        .on(
            'postgres_changes', 
            { event: 'UPDATE', schema: 'public', table: 'leads', filter: `id=eq.${leadId}` }, 
            (payload) => {
                const d = payload.new;
                // Convertir formato DB a formato App
                const mappedLead: Lead = {
                    id: d.id,
                    name: d.name,
                    phone: d.phone,
                    segment: d.segment,
                    status: d.status as LeadStatus,
                    notes: d.notes,
                    priority: d.priority,
                    history: d.history || [],
                    lastInteraction: d.last_interaction ? new Date(d.last_interaction) : undefined
                };
                onUpdate(mappedLead);
            }
        )
        .subscribe();
};
