import React from 'react';

export const Deliverables: React.FC = () => {
    const nodeScript = `
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const { GoogleGenAI } = require('@google/genai');
const { createClient } = require('@supabase/supabase-js');
const client = require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

const app = express();
app.use(cors()); // Permite acceso desde cualquier frontend
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: false }));

// --- CONFIGURACIÓN ---
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY); 

const ADMIN_NUMBERS = ['whatsapp:+34611186314', 'whatsapp:+34644795744'];
const MY_TWILIO_NUMBER = process.env.TWILIO_NUMBER || 'whatsapp:+15558647974'; 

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

// --- FUNCIÓN DE NORMALIZACIÓN DE TELÉFONO (+34) ---
const normalizePhone = (phone) => {
    if (!phone) return '';
    let cleaned = phone.replace(/\\D/g, ''); // Solo números
    
    // Si es móvil de España (6xx o 7xx) y tiene 9 dígitos, poner +34
    if (cleaned.length === 9 && (cleaned.startsWith('6') || cleaned.startsWith('7'))) {
        return 'whatsapp:+34' + cleaned;
    }
    // Si ya tiene 34 delante (34600...) poner +
    if (cleaned.length === 11 && cleaned.startsWith('34')) {
        return 'whatsapp:+' + cleaned;
    }
    // Si ya tiene el + (formato twilio), solo asegurar whatsapp:
    if (phone.includes('+')) {
         return phone.includes('whatsapp:') ? phone : 'whatsapp:' + phone;
    }
    
    // Fallback: Asumir España y formatear
    return 'whatsapp:+34' + cleaned;
};

// --- ENDPOINT: CHECK DE SALUD (Para que Render no se duerma tan fácil) ---
app.get('/', (req, res) => res.send('Cerebro Casas Confortables: OPERATIVO'));

// --- ENDPOINT: LANZAR CAMPAÑA ---
app.post('/broadcast', async (req, res) => {
    const { leadIds } = req.body;
    
    if (!leadIds || leadIds.length === 0) {
        return res.status(400).json({ error: 'No se seleccionaron leads.' });
    }

    console.log(\`🚀 Lanzando campaña a \${leadIds.length} leads.\`);
    
    try {
        const { data: leads } = await supabase
            .from('leads')
            .select('*')
            .in('id', leadIds);

        let sentCount = 0;

        for (const lead of leads) {
            // Normalizar teléfono
            const to = normalizePhone(lead.phone);

            const initialMessage = \`Hola \${lead.name}, soy el Director Comercial de Casas Confortables. He revisado tu perfil y creo que encajas en nuestra promo de 1.290€/m² con piscina de regalo. ¿Te viene bien que te cuente los detalles rápidos por aquí?\`;

            try {
                await client.messages.create({
                    from: MY_TWILIO_NUMBER,
                    to: to,
                    body: initialMessage
                });
                
                // Actualizar DB
                await supabase
                    .from('leads')
                    .update({ status: 'Contactado', last_interaction: new Date() })
                    .eq('id', lead.id);

                sentCount++;
            } catch (twilioError) {
                console.error(\`Falló envío a \${lead.phone}: \`, twilioError.message);
            }
        }

        res.json({ success: true, message: \`Mensajes enviados a \${sentCount} de \${leads.length} leads.\` });

    } catch (error) {
        console.error('Error Crítico:', error);
        res.status(500).json({ error: error.message });
    }
});

// --- ENDPOINT: WEBHOOK WHATSAPP ---
app.post('/whatsapp', async (req, res) => {
    const incomingMsg = req.body.Body;
    const from = req.body.From; // whatsapp:+34...
    const cleanPhone = from.replace('whatsapp:', '');

    console.log(\`📩 Mensaje de \${cleanPhone}: \${incomingMsg}\`);

    try {
        // 1. Buscar Lead
        let { data: lead } = await supabase
            .from('leads')
            .select('*')
            .eq('phone', cleanPhone) // Supabase busca el número exacto, asegurar que en DB está igual (ej: +34...)
            .single();

        // Si no existe, intentar buscar sin el + por si acaso
        if (!lead) {
             const { data: leadAlternative } = await supabase
                .from('leads')
                .select('*')
                .eq('phone', cleanPhone.replace('+', '')) 
                .single();
             lead = leadAlternative;
        }

        // Crear si es nuevo
        if (!lead) {
            const { data: newLead } = await supabase
                .from('leads')
                .insert([{ phone: cleanPhone, name: 'Desconocido', history: [], status: 'Nuevo', segment: 'Cliente Final' }])
                .select()
                .single();
            lead = newLead;
        }

        const history = lead.history || [];
        const chatInput = \`\${SYSTEM_PROMPT}\\n\\nHISTORIAL:\${JSON.stringify(history)}\\n\\nCLIENTE: "\${incomingMsg}"\\n\\nRESPUESTA:\`;
        
        // 2. IA
        const response = await ai.models.generateContent({
            model: 'gemini-3-flash-preview',
            contents: chatInput
        });
        
        let botReply = response.text;
        let status = lead.status;

        // 3. Detectar Cierre
        if (botReply.includes('[ALERTA_CIERRE]')) {
            botReply = botReply.replace('[ALERTA_CIERRE]', '').trim();
            status = 'LISTO PARA FIRMA';
            
            const alertMsg = \`🚨 OPORTUNIDAD CALIENTE 🚨\\nCliente: \${lead.name} (\${cleanPhone})\\nEstado: LISTO PARA FIRMA\\nMsg: "\${incomingMsg}"\`;
            
            for (const admin of ADMIN_NUMBERS) {
                await client.messages.create({ from: MY_TWILIO_NUMBER, to: admin, body: alertMsg });
            }
        } else if (status === 'Nuevo' || status === 'Contactado') {
            status = 'Interesado';
        }

        // 4. Actualizar DB
        const newHistory = [...history, { role: 'user', content: incomingMsg, timestamp: new Date() }, { role: 'model', content: botReply, timestamp: new Date() }];
        await supabase.from('leads').update({ history: newHistory, last_interaction: new Date(), status: status }).eq('id', lead.id);

        // 5. Responder
        await client.messages.create({ from: MY_TWILIO_NUMBER, to: from, body: botReply });

        res.status(200).send('OK');

    } catch (error) {
        console.error('ERROR:', error);
        res.status(200).send('OK'); // Responder OK a Twilio para que no reintente en bucle si fallamos nosotros
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(\`✅ Servidor CORRIENDO en puerto \${PORT}\`));
    `;

    return (
        <div className="p-6 bg-white rounded-xl shadow-sm border border-slate-100 max-w-5xl mx-auto space-y-8">
            <div className="border-b border-slate-200 pb-4">
                <h2 className="text-3xl font-bold text-slate-900">CÓDIGO DEL CEREBRO (FINAL)</h2>
                <p className="text-slate-500 mt-2">Copia este código en tu archivo <code>server.js</code> en GitHub para activar la normalización de teléfonos y la IA autónoma.</p>
            </div>
            
            <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-100">
                <h3 className="text-xl font-bold text-emerald-800 mb-2">Instrucciones de Actualización</h3>
                <ol className="list-decimal list-inside text-sm text-emerald-700 space-y-2">
                    <li>Ve a tu repositorio en GitHub.</li>
                    <li>Edita el archivo <code>server.js</code>.</li>
                    <li>Borra todo su contenido actual.</li>
                    <li>Copia y pega el código de abajo completo.</li>
                    <li>Guarda los cambios (Commit). Render detectará el cambio y redeployará solo.</li>
                </ol>
            </div>

            <div className="bg-slate-900 text-emerald-300 p-4 rounded-lg overflow-x-auto text-xs font-mono shadow-inner h-[600px]">
                <pre>{nodeScript}</pre>
            </div>
        </div>
    );
};