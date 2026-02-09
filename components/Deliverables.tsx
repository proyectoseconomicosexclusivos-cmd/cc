import React from 'react';

export const Deliverables: React.FC = () => {
    const nodeScript = `
/**
 * CEREBRO CENTRAL - CASAS CONFORTABLES
 * Versión: 2.0 (Producción)
 */
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const { GoogleGenAI } = require('@google/genai');
const { createClient } = require('@supabase/supabase-js');
const client = require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

const app = express();
app.use(cors()); 
app.use(bodyParser.json());

// --- CONFIGURACIÓN ---
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY); 

// TUS NÚMEROS
const ADMIN_NUMBERS = ['whatsapp:+34611186314', 'whatsapp:+34644795744'];
// NOTA: En Twilio Sandbox, este número suele ser fijo (+14155238886). 
// Si tienes número comprado, usa ese. Aquí pongo el tuyo por defecto si no hay variable de entorno.
const MY_TWILIO_NUMBER = process.env.TWILIO_NUMBER || 'whatsapp:+34644795744'; 

const SYSTEM_PROMPT = \`
ERES EL DIRECTOR COMERCIAL VIRTUAL DE 'CASAS CONFORTABLES' Y 'AUTOKIT'.
Tu objetivo es gestionar leads, cualificar clientes y cerrar ventas. Tu tono es profesional, experto en construcción, persuasivo pero honesto.

REGLAS DE PRECIOS Y NEGOCIO:
1. CASAS CONFORTABLES (Hormigón, Búnker, Ahorro 70%):
   - Precio Base: 1.800€/m².
   - PROMO (Cierre antes 31/03/2026): 1.290€/m² + PISCINA DE REGALO (4x2x1.4m).
2. AUTOKIT (Industrializado): Desde 190€/m². Web: www.autokitconstruccion.com.
3. GAVIÓN: 190€ metro lineal.

SI EL CLIENTE QUIERE FIRMAR, CONTRATO, PAGAR O VISITAR -> FINALIZA CON [ALERTA_CIERRE].
\`;

// --- UTILIDADES ---
const normalizePhone = (phone) => {
    if (!phone) return '';
    let cleaned = phone.replace(/\\D/g, ''); 
    // Reglas España
    if (cleaned.length === 9 && ['6', '7', '8', '9'].includes(cleaned[0])) cleaned = '34' + cleaned;
    if (!cleaned.startsWith('34') && cleaned.length === 9) cleaned = '34' + cleaned; // Forzar ES por defecto
    
    return 'whatsapp:+' + cleaned;
};

// --- ENDPOINTS ---

app.get('/', (req, res) => res.send('Cerebro Casas Confortables: OPERATIVO 🟢'));

// 1. CONTACTO INMEDIATO (Para Lead Manual) - Sin espera de DB
app.post('/contact-now', async (req, res) => {
    console.log("⚡ Recibida petición CONTACTO INMEDIATO");
    const { name, phone, id } = req.body;

    if (!phone) return res.status(400).json({ error: 'Falta teléfono' });

    const to = normalizePhone(phone);
    const initialMessage = \`Hola \${name}, soy el Director Comercial de Casas Confortables. He revisado tu perfil y creo que encajas en nuestra promo de 1.290€/m² con piscina de regalo. ¿Te viene bien que te cuente los detalles rápidos por aquí?\`;

    try {
        console.log(\`Enviando mensaje a \${to} desde \${MY_TWILIO_NUMBER}...\`);
        
        await client.messages.create({
            from: MY_TWILIO_NUMBER,
            to: to,
            body: initialMessage
        });

        console.log("✅ Mensaje enviado a Twilio correctamente");

        // Intentamos actualizar la DB en segundo plano, sin bloquear
        if (id) {
            supabase.from('leads')
                .update({ status: 'Contactado', last_interaction: new Date() })
                .eq('id', id)
                .then(() => console.log("DB Actualizada"))
                .catch(err => console.error("Error actualizando DB (no crítico):", err));
        }

        res.json({ success: true, message: 'Mensaje enviado al instante.' });

    } catch (error) {
        console.error('❌ Error Twilio:', error);
        res.status(500).json({ error: error.message });
    }
});

// 2. CAMPAÑA MASIVA (Para CSV) - Leyendo de DB
app.post('/broadcast', async (req, res) => {
    const { leadIds } = req.body;
    console.log(\`📢 Iniciando campaña masiva para \${leadIds?.length} leads\`);
    
    if (!leadIds || leadIds.length === 0) return res.status(400).json({ error: 'No IDs' });

    try {
        const { data: leads } = await supabase.from('leads').select('*').in('id', leadIds);
        let sentCount = 0;

        for (const lead of leads) {
            const to = normalizePhone(lead.phone);
            const msg = \`Hola \${lead.name}, soy el Director Comercial de Casas Confortables. He revisado tu perfil y creo que encajas en nuestra promo de 1.290€/m² con piscina de regalo. ¿Te viene bien que te cuente los detalles rápidos por aquí?\`;

            try {
                await client.messages.create({ from: MY_TWILIO_NUMBER, to: to, body: msg });
                await supabase.from('leads').update({ status: 'Contactado', last_interaction: new Date() }).eq('id', lead.id);
                sentCount++;
            } catch (e) {
                console.error(\`Falló \${lead.phone}:\`, e.message);
            }
        }

        res.json({ success: true, message: \`Enviados \${sentCount} mensajes.\` });
    } catch (error) {
        console.error('Error Broadcast:', error);
        res.status(500).json({ error: error.message });
    }
});

// 3. RECIBIR RESPUESTAS (Webhook)
app.post('/whatsapp', async (req, res) => {
    const incomingMsg = req.body.Body;
    const from = req.body.From; 
    const cleanPhone = from.replace('whatsapp:', '');

    console.log(\`📩 Mensaje de \${cleanPhone}: \${incomingMsg}\`);

    try {
        // Buscar Lead (Intentos múltiples de formato)
        let { data: lead } = await supabase.from('leads').select('*').eq('phone', cleanPhone).single();
        
        // Si no encuentra, intentar buscar sin el prefijo +34
        if (!lead) {
            const shortPhone = cleanPhone.replace('+34', '').replace('+', '');
            const { data: leadAlt } = await supabase.from('leads').select('*').ilike('phone', \`%\${shortPhone}\`).maybeSingle();
            lead = leadAlt;
        }

        // Si es nuevo absoluto
        if (!lead) {
            const { data: newLead } = await supabase
                .from('leads')
                .insert([{ phone: cleanPhone, name: 'Desconocido', history: [], status: 'Nuevo', segment: 'Cliente Final' }])
                .select().single();
            lead = newLead;
        }

        const history = lead.history || [];
        const chatInput = \`\${SYSTEM_PROMPT}\\n\\nHISTORIAL:\${JSON.stringify(history)}\\n\\nCLIENTE DICE: "\${incomingMsg}"\\n\\nGENERAR RESPUESTA:\`;
        
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: chatInput
        });
        
        let botReply = response.text;
        let status = lead.status;

        if (botReply.includes('[ALERTA_CIERRE]')) {
            botReply = botReply.replace('[ALERTA_CIERRE]', '').trim();
            status = 'LISTO PARA FIRMA';
            const alertMsg = \`🚨 OPORTUNIDAD CALIENTE 🚨\\nCliente: \${lead.name} (\${cleanPhone})\\nMsg: "\${incomingMsg}"\`;
            for (const admin of ADMIN_NUMBERS) {
                await client.messages.create({ from: MY_TWILIO_NUMBER, to: admin, body: alertMsg });
            }
        } else if (['Nuevo', 'Contactado'].includes(status)) {
            status = 'Interesado';
        }

        // Guardar y Responder
        const newHistory = [...history, { role: 'user', content: incomingMsg, timestamp: new Date() }, { role: 'model', content: botReply, timestamp: new Date() }];
        
        await supabase.from('leads').update({ history: newHistory, last_interaction: new Date(), status }).eq('id', lead.id);
        await client.messages.create({ from: MY_TWILIO_NUMBER, to: from, body: botReply });

        res.status(200).send('OK');
    } catch (error) {
        console.error('ERROR CRÍTICO:', error);
        res.status(200).send('Error procesado'); 
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(\`✅ CEREBRO ACTIVO EN PUERTO \${PORT}\`));
    `;

    return (
        <div className="p-6 bg-white rounded-xl shadow-sm border border-slate-100 max-w-5xl mx-auto space-y-8">
            <div className="border-b border-slate-200 pb-4">
                <h2 className="text-3xl font-bold text-slate-900">CÓDIGO DEL SERVIDOR (VERSIÓN FINAL)</h2>
                <p className="text-slate-500 mt-2">Este código soluciona el problema de los mensajes que no se envían.</p>
            </div>
            
            <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-100 flex items-start space-x-4">
                <div className="bg-emerald-100 p-2 rounded-lg text-emerald-600">
                    <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                </div>
                <div>
                    <h3 className="text-lg font-bold text-emerald-800 mb-1">Instrucciones Críticas</h3>
                    <p className="text-sm text-emerald-700 mb-2">
                        Para que funcione, debes actualizar tu repositorio <strong>AHORA MISMO</strong>.
                    </p>
                    <ol className="list-decimal list-inside text-sm text-emerald-800 space-y-1">
                        <li>Copia el código negro de abajo entero.</li>
                        <li>Ve a tu GitHub -> archivo <code>server.js</code>.</li>
                        <li>Borra todo lo que hay y pega este código nuevo.</li>
                        <li>Haz "Commit Changes".</li>
                        <li>Espera 2 minutos a que Render/Railway se actualice.</li>
                    </ol>
                </div>
            </div>

            <div className="bg-slate-900 text-emerald-300 p-4 rounded-lg overflow-x-auto text-xs font-mono shadow-inner h-[600px] border border-slate-800">
                <pre>{nodeScript}</pre>
            </div>
        </div>
    );
};
