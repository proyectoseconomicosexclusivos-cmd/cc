import { Lead, LeadSegment, LeadStatus } from "../types";
import { classifyImportedLead } from "./geminiService";

export const normalizePhone = (phone: string): string => {
    if (!phone) return '';

    // 1. Eliminar todo lo que no sea número
    let cleaned = phone.replace(/\D/g, '');
    
    // 2. Lógica específica para ESPAÑA (Móviles empiezan por 6 o 7, fijos 8 o 9, longitud 9)
    if (cleaned.length === 9 && ['6', '7', '8', '9'].includes(cleaned[0])) {
        return '+34' + cleaned;
    }

    // 3. Si tiene 11 dígitos y empieza por 34 (ej: 34600...), añadir el +
    if (cleaned.length === 11 && cleaned.startsWith('34')) {
        return '+' + cleaned;
    }

    // 4. Si ya tiene el formato internacional correcto (ej: 1555...) dejarlo, añadir +
    if (cleaned.length > 9) {
        return '+' + cleaned;
    }

    // Por defecto, si no encaja en nada pero parece un móvil, forzamos ES
    return '+34' + cleaned;
};

export const parseCSV = async (csvContent: string): Promise<Lead[]> => {
    const lines = csvContent.split('\n');
    const headers = lines[0].split(',').map(h => h.trim());
    
    const leads: Lead[] = [];

    for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        
        const values = line.split(',').map(v => v.trim());
        const row: any = {};
        headers.forEach((h, index) => {
            row[h] = values[index];
        });

        if (!row.Telefono) continue;

        const { segment, priority } = await classifyImportedLead(row);

        leads.push({
            id: crypto.randomUUID(),
            name: row.Nombre || 'Desconocido',
            phone: normalizePhone(row.Telefono),
            segment: segment,
            status: LeadStatus.NEW,
            notes: row.Notas || '',
            priority: priority,
            history: [],
            lastInteraction: new Date()
        });
    }

    return leads.sort((a, b) => b.priority - a.priority);
};