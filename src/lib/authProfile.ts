import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type RolUsuario = 'ADMINISTRADOR' | 'EVALUADO' | 'DIRECTOR';
export type SectorUsuario = 'Público' | 'SSCP' | 'Privado';

export const SECTORES_VALIDOS: readonly SectorUsuario[] = ['Público', 'SSCP', 'Privado'];
export const ROLES_VALIDOS: readonly RolUsuario[] = ['ADMINISTRADOR', 'EVALUADO', 'DIRECTOR'];
export const NIVELES_ATENCION = ['Primer Nivel', 'Segundo Nivel', 'Tercer Nivel'] as const;

// Estructura alineada exactamente con la tabla public.usuarios
export interface PerfilUsuario {
  id: string;
  email: string;
  nombre_completo: string;
  celular: string | null;
  cargo: string | null;
  rol: RolUsuario;
  establecimiento_salud: string | null;
  red_salud: string | null;
  nivel_atencion: string | null;
  estado: boolean | null;
  creado_en: string | null;
  sector: SectorUsuario | null;
  password_provisoria: string | null;
  password_actualizada_en: string | null;
}

// Normaliza cualquier valor de rol para evitar problemas de espacios o mayúsculas
export function normalizarRol(rol?: string | null): RolUsuario {
  const limpio = String(rol ?? '').trim().toUpperCase();
  if (limpio === 'ADMINISTRADOR') return 'ADMINISTRADOR';
  if (limpio === 'DIRECTOR') return 'DIRECTOR';
  return 'EVALUADO';
}

// Verifica de forma segura si un rol corresponde a administrador
export function esAdministrador(rol?: string | null): boolean {
  return String(rol ?? '').trim().toUpperCase() === 'ADMINISTRADOR';
}

// Valida que el sector coincida con el CHECK constraint de public.usuarios
export function normalizarSector(sector?: string | null): SectorUsuario | null {
  const limpio = String(sector ?? '').trim();
  if (limpio === 'Público' || limpio === 'SSCP' || limpio === 'Privado') {
    return limpio;
  }
  return null;
}

function textoOLimpio(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const limpio = valor.trim();
  return limpio.length > 0 ? limpio : null;
}

// Obtiene el perfil del usuario desde public.usuarios; si aún no existe, intenta crearlo desde user_metadata
export async function obtenerOInicializarPerfil(
  user: User
): Promise<{ perfil: PerfilUsuario | null; error: string | null }> {
  const { data, error: selectError } = await supabase
    .from('usuarios')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (selectError) {
    return { perfil: null, error: selectError.message };
  }

  if (data) {
    return {
      perfil: {
        ...(data as PerfilUsuario),
        rol: normalizarRol(data.rol),
        sector: normalizarSector(data.sector),
      },
      error: null,
    };
  }

  // Si no existe fila en public.usuarios, inicializamos desde los metadatos de Auth
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const emailNormalizado = String(user.email || '').trim().toLowerCase();
  const nombreMeta = textoOLimpio(meta.nombre_completo);
  const nombreFallback = emailNormalizado ? emailNormalizado.split('@')[0] : 'Usuario';

  const nuevoPerfil = {
    id: user.id,
    email: emailNormalizado,
    nombre_completo: nombreMeta || nombreFallback,
    celular: textoOLimpio(meta.celular),
    cargo: textoOLimpio(meta.cargo),
    rol: 'EVALUADO' as RolUsuario,
    establecimiento_salud: textoOLimpio(meta.establecimiento_salud),
    red_salud: textoOLimpio(meta.red_salud),
    nivel_atencion: textoOLimpio(meta.nivel_atencion),
    sector: normalizarSector(typeof meta.sector === 'string' ? meta.sector : null),
    estado: true,
  };

  const { error: upsertError } = await supabase
    .from('usuarios')
    .upsert(nuevoPerfil, { onConflict: 'id', ignoreDuplicates: true });

  if (upsertError) {
    return { perfil: null, error: upsertError.message };
  }

  const { data: creado, error: reselectError } = await supabase
    .from('usuarios')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  if (reselectError) {
    return { perfil: null, error: reselectError.message };
  }

  if (!creado) {
    return {
      perfil: null,
      error: 'No se encontró tu perfil en la tabla usuarios y no pudo inicializarse.',
    };
  }

  return {
    perfil: {
      ...(creado as PerfilUsuario),
      rol: normalizarRol(creado.rol),
      sector: normalizarSector(creado.sector),
    },
    error: null,
  };
}
