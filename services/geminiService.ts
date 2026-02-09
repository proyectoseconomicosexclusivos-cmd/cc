import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import { Lead, LeadSegment, LeadStatus, Message } from "../types";
import { SYSTEM_PROMPT } from "../constants";

// NOTE: In a production environment, this key should be proxy-ed through a backend.
// Since this is a frontend-only demo, we use the env variable directly.
const getAIClient = () => {
    const apiKey = process.env.API_KEY;
    if (!apiKey) {
        console.error("API Key not found");
        return null;
    }
    return new GoogleGenAI({ apiKey });
};

export const analyzeLeadIntent = async (lead: Lead, lastMessage: string): Promise<{
    reply: string;
    newStatus: LeadStatus;
    newPriority: number;
    segmentUpdate?: LeadSegment;
}> => {
    const ai = getAIClient();
    if (!ai) return { reply: "Error de configuración de API.", newStatus: lead.status, newPriority: lead.priority };

    // Construct conversation history for context
    const historyText = lead.history.map(m => `${m.role === 'model' ? 'Tú' : 'Cliente'}: ${m.content}`).join('\n');

    const prompt = `
    ${SYSTEM_PROMPT}

    DATOS DEL LEAD ACTUAL:
    Nombre: ${lead.name}
    Segmento: ${lead.segment}
    Historial:
    ${historyText}
    
    NUEVO MENSAJE DEL CLIENTE: "${lastMessage}"

    TAREA:
    1. Genera una respuesta persuasiva y corta (máx 3 frases) para WhatsApp.
    2. Determina si el estado del lead ha cambiado (Nuevo, Contactado, Interesado, LISTO PARA FIRMA, Perdido).
    3. Asigna una prioridad del 1 al 10.
    4. Si detectas que el segmento es erróneo, sugiérelo.

    FORMATO DE RESPUESTA JSON:
    {
        "reply": "texto de respuesta",
        "status": "Estado Enum",
        "priority": number,
        "segment": "Segmento Enum (opcional)"
    }
    `;

    try {
        const response = await ai.models.generateContent({
            model: "gemini-3-flash-preview",
            contents: prompt,
            config: {
                responseMimeType: "application/json"
            }
        });

        const text = response.text;
        if (!text) throw new Error("No response from AI");

        const parsed = JSON.parse(text);

        // Map status string to enum if needed (basic normalization)
        let mappedStatus = lead.status;
        if (parsed.status.toUpperCase().includes('FIRMA')) mappedStatus = LeadStatus.READY_TO_SIGN;
        else if (parsed.status.toUpperCase().includes('INTERES')) mappedStatus = LeadStatus.INTERESTED;
        else if (parsed.status.toUpperCase().includes('CONTACT')) mappedStatus = LeadStatus.CONTACTED;
        else if (parsed.status.toUpperCase().includes('PERDIDO')) mappedStatus = LeadStatus.LOST;

        return {
            reply: parsed.reply,
            newStatus: mappedStatus,
            newPriority: parsed.priority || 5,
            segmentUpdate: parsed.segment as LeadSegment
        };

    } catch (error) {
        console.error("Error analyzing lead:", error);
        return {
            reply: "Disculpa, estoy revisando los planos. ¿Podrías repetirme eso?",
            newStatus: lead.status,
            newPriority: lead.priority
        };
    }
};

export const classifyImportedLead = async (row: any): Promise<{ segment: LeadSegment, priority: number }> => {
    // Simple heuristic for demo speed, could be AI powered too
    const type = (row.Tipo || '').toLowerCase();
    
    if (type.includes('inmo')) return { segment: LeadSegment.INMOBILIARIA, priority: 7 };
    if (type.includes('cons')) return { segment: LeadSegment.CONSTRUCTOR, priority: 6 };
    if (type.includes('sub')) return { segment: LeadSegment.SUBCONTRATA, priority: 5 };
    if (type.includes('colab')) return { segment: LeadSegment.COLABORADOR, priority: 6 };
    
    return { segment: LeadSegment.CLIENTE_FINAL, priority: 8 }; // End clients are high priority for sales
};
