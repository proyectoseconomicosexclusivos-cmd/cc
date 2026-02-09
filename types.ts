export enum LeadSegment {
  INMOBILIARIA = 'Inmobiliaria',
  SUBCONTRATA = 'Subcontrata',
  CONSTRUCTOR = 'Constructor',
  COLABORADOR = 'Colaborador',
  CLIENTE_FINAL = 'Cliente Final',
  UNKOWN = 'Desconocido'
}

export enum LeadStatus {
  NEW = 'Nuevo',
  CONTACTED = 'Contactado',
  INTERESTED = 'Interesado',
  READY_TO_SIGN = 'LISTO PARA FIRMA',
  LOST = 'Perdido'
}

export interface Message {
  role: 'user' | 'model' | 'system';
  content: string;
  timestamp: Date;
}

export interface Lead {
  id: string;
  name: string;
  phone: string; // Normalized +34...
  segment: LeadSegment;
  status: LeadStatus;
  notes?: string;
  priority: number; // 1-10, 10 is highest
  history: Message[];
  lastInteraction?: Date;
}

export interface CsvRow {
  Nombre: string;
  Telefono: string;
  Tipo: string;
  Notas?: string;
}