import { createClient } from '@supabase/supabase-js';

// Credenciales proporcionadas para Casas Confortables
const SUPABASE_URL = 'https://oykxlabrncsrwazibnqd.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_LTrouljgdj20aJGhoI3Kug_JPPk6Iuj';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
