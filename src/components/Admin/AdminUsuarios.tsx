import { useEffect, useState, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import {
  NIVELES_ATENCION,
  normalizarRol,
  normalizarSector,
  esAdministrador,
  type RolUsuario,
  type SectorUsuario,
} from '../../lib/authProfile';
import {
  Users, Key, Lock, Eye, EyeOff, Copy, Check, RefreshCw, Search,
  ShieldCheck, Edit3, Mail, Phone,
  Send, Sparkles, X, Code, UserCog
} from 'lucide-react';
import { toast } from 'sonner';

export interface UsuarioSistema {
  id: string;
  email: string;
  nombre_completo: string;
  celular?: string | null;
  cargo?: string | null;
  establecimiento_salud?: string | null;
  red_salud?: string | null;
  nivel_atencion?: string | null;
  sector?: SectorUsuario | string | null;
  rol?: RolUsuario | string;
  estado?: boolean | null;
  creado_en?: string | null;
  password_provisoria?: string | null;
  password_actualizada_en?: string | null;
}

export default function AdminUsuarios() {
  const [usuarios, setUsuarios] = useState<UsuarioSistema[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filtroRol, setFiltroRol] = useState<string>('TODOS');
  const [filtroSector, setFiltroSector] = useState<string>('TODOS');

  // Estado para rastrear contraseñas asignadas en la sesión activa (visibles para el admin)
  const [sessionPasswords, setSessionPasswords] = useState<Record<string, string>>({});
  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});

  // Modales
  const [modalPasswordUser, setModalPasswordUser] = useState<UsuarioSistema | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);

  // Modal de edición de perfil de usuario
  const [modalEditUser, setModalEditUser] = useState<UsuarioSistema | null>(null);
  const [editFormData, setEditFormData] = useState<Partial<UsuarioSistema>>({});
  const [isSavingUser, setIsSavingUser] = useState(false);

  // Modal de instrucciones SQL para Supabase
  const [showSqlGuide, setShowSqlGuide] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  // Cargar usuarios desde la base de datos
  const fetchUsuarios = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('usuarios')
        .select('*');

      if (error) {
        console.error('Error al cargar usuarios:', error);
        toast.error('No se pudieron cargar los usuarios: ' + error.message);
      } else {
        // Ordenar alfabéticamente por nombre
        const ordenados = (data || []).sort((a: UsuarioSistema, b: UsuarioSistema) =>
          (a.nombre_completo || '').localeCompare(b.nombre_completo || '')
        );
        setUsuarios(ordenados);
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Error de conexión al cargar la lista de usuarios');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUserId(data.user?.id ?? null);
    });
    fetchUsuarios();
  }, []);

  // Generador de contraseña segura y legible (ej. Sedes2026#7xK)
  const generarPasswordSegura = () => {
    const prefijos = ['Sedes', 'Salud', 'Epidemio', 'Bolivia', 'Cbba'];
    const anio = new Date().getFullYear();
    const simbolos = ['#', '!', '$', '@', '&'];
    const caracteres = 'abcdefghijkmnpqrstuvwxyz23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

    const prefijo = prefijos[Math.floor(Math.random() * prefijos.length)];
    const simbolo = simbolos[Math.floor(Math.random() * simbolos.length)];
    let sufijo = '';
    for (let i = 0; i < 4; i++) {
      sufijo += caracteres.charAt(Math.floor(Math.random() * caracteres.length));
    }

    const generada = `${prefijo}${anio}${simbolo}${sufijo}`;
    setNewPassword(generada);
    setShowNewPassword(true);
    toast.info('Contraseña segura generada');
  };

  // Copiar texto al portapapeles con feedback
  const handleCopyText = (text: string, label: string = 'Texto') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast.success(`${label} copiado al portapapeles`);
  };

  // Copiar plantilla de credenciales para WhatsApp o correo
  const handleCopyCredentialsTemplate = (u: UsuarioSistema, pass: string) => {
    const url = window.location.origin;
    const mensaje = `*SEDES Cochabamba - Acceso al Sistema*\n\nHola ${u.nombre_completo || 'Usuario'},\nse han actualizado tus credenciales de acceso al sistema:\n\n📧 *Usuario:* ${u.email}\n🔑 *Contraseña:* ${pass}\n🌐 *Enlace:* ${url}\n\n_Por favor guarda esta información en un lugar seguro._`;
    navigator.clipboard.writeText(mensaje);
    toast.success('Mensaje formateado copiado para WhatsApp/Correo');
  };

  // Asignar nueva contraseña al usuario en Supabase
  const handleActualizarPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalPasswordUser) return;

    const trimmedPass = newPassword.trim();
    if (trimmedPass.length < 6) {
      toast.error('La contraseña debe tener un mínimo de 6 caracteres');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      // 1. Intentar actualizar mediante la función RPC segura en Supabase
      const { error: rpcError } = await supabase.rpc('admin_cambiar_password', {
        target_user_id: modalPasswordUser.id,
        new_password: trimmedPass,
        guardar_provisoria: true,
      });

      if (!rpcError) {
        toast.success(`¡Contraseña actualizada exitosamente para ${modalPasswordUser.nombre_completo || modalPasswordUser.email}!`);

        // Registrar en memoria de sesión y actualizar localmente
        setSessionPasswords(prev => ({ ...prev, [modalPasswordUser.id]: trimmedPass }));
        setUsuarios(prev => prev.map(u => u.id === modalPasswordUser.id ? { ...u, password_provisoria: trimmedPass } : u));

        // Copiar automáticamente al portapapeles para facilitar la entrega al usuario
        handleCopyCredentialsTemplate(modalPasswordUser, trimmedPass);
        setModalPasswordUser(null);
        setNewPassword('');
        return;
      }

      console.warn('RPC admin_cambiar_password no disponible o error:', rpcError);

      // Si la función RPC no existe en Supabase, dar alternativa y mostrar guía
      if (rpcError.message?.includes('function') || rpcError.code === '42883') {
        // También intentar actualizar campo password_provisoria directamente si la tabla lo permite
        const { error: updateError } = await supabase
          .from('usuarios')
          .update({
            password_provisoria: trimmedPass,
            password_actualizada_en: new Date().toISOString()
          })
          .eq('id', modalPasswordUser.id);

        if (!updateError) {
          setSessionPasswords(prev => ({ ...prev, [modalPasswordUser.id]: trimmedPass }));
          setUsuarios(prev => prev.map(u => u.id === modalPasswordUser.id ? { ...u, password_provisoria: trimmedPass } : u));
        }

        toast.warning(
          'La función RPC de Supabase para actualizar auth.users aún no está instalada en tu base de datos.',
          {
            duration: 8000,
            action: {
              label: 'Ver Script SQL',
              onClick: () => setShowSqlGuide(true)
            }
          }
        );
        setShowSqlGuide(true);
      } else {
        toast.error('Error al actualizar contraseña: ' + rpcError.message);
      }
    } catch (err: any) {
      console.error(err);
      toast.error('Error inesperado al intentar cambiar la contraseña');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  // Enviar correo de restablecimiento de contraseña oficial de Supabase
  const handleSendResetEmail = async (u: UsuarioSistema) => {
    if (!u.email) {
      toast.error('El usuario no cuenta con un correo electrónico válido');
      return;
    }

    setIsSendingResetEmail(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(u.email, {
        redirectTo: `${window.location.origin}/login`,
      });

      if (error) {
        toast.error('Error al enviar correo: ' + error.message);
      } else {
        toast.success(`Se envió un correo de restablecimiento a: ${u.email}`);
      }
    } catch (err: any) {
      console.error(err);
      toast.error('No se pudo enviar el correo de recuperación');
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  // Alternar visibilidad de contraseña en la tabla
  const togglePasswordVisibility = (userId: string) => {
    setVisiblePasswords(prev => ({ ...prev, [userId]: !prev[userId] }));
  };

  // Guardar edición de perfil de usuario
  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalEditUser) return;

    const rolNormalizado = normalizarRol(editFormData.rol);
    const sectorNormalizado = normalizarSector(editFormData.sector);
    const estadoNuevo = editFormData.estado !== false;

    if (currentUserId && modalEditUser.id === currentUserId) {
      if (!esAdministrador(rolNormalizado)) {
        toast.error('No puedes quitarte tu propio rol de ADMINISTRADOR.');
        return;
      }
      if (!estadoNuevo) {
        toast.error('No puedes desactivar tu propia cuenta mientras tienes la sesión activa.');
        return;
      }
    }

    const nombreLimpio = (editFormData.nombre_completo || '').trim();
    if (nombreLimpio.length < 3) {
      toast.error('El nombre completo debe tener al menos 3 caracteres.');
      return;
    }

    const payload = {
      nombre_completo: nombreLimpio,
      cargo: editFormData.cargo?.trim() || null,
      celular: editFormData.celular?.trim() || null,
      establecimiento_salud: editFormData.establecimiento_salud?.trim() || null,
      red_salud: editFormData.red_salud?.trim() || null,
      nivel_atencion: editFormData.nivel_atencion?.trim() || null,
      sector: sectorNormalizado,
      rol: rolNormalizado,
      estado: estadoNuevo,
    };

    setIsSavingUser(true);
    try {
      const { error } = await supabase
        .from('usuarios')
        .update(payload)
        .eq('id', modalEditUser.id);

      if (error) {
        toast.error('Error al actualizar datos: ' + error.message);
      } else {
        toast.success('Usuario actualizado correctamente');
        setUsuarios(prev => prev.map(u => u.id === modalEditUser.id ? { ...u, ...payload } : u));
        setModalEditUser(null);
      }
    } catch (err) {
      console.error(err);
      toast.error('Ocurrió un error al guardar los cambios');
    } finally {
      setIsSavingUser(false);
    }
  };

  // Alternar rol rápidamente con confirmación
  const handleToggleRol = async (u: UsuarioSistema) => {
    const rolActual = normalizarRol(u.rol);
    const nuevoRol: RolUsuario = rolActual === 'ADMINISTRADOR' ? 'EVALUADO' : 'ADMINISTRADOR';

    if (currentUserId && u.id === currentUserId && nuevoRol !== 'ADMINISTRADOR') {
      toast.error('No puedes quitarte tu propio rol de ADMINISTRADOR.');
      return;
    }

    const confirmMsg = `¿Estás seguro de cambiar el rol de ${u.nombre_completo} a ${nuevoRol}?`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const { error } = await supabase
        .from('usuarios')
        .update({ rol: nuevoRol })
        .eq('id', u.id);

      if (error) {
        toast.error('Error al cambiar rol: ' + error.message);
      } else {
        toast.success(`Rol de ${u.nombre_completo} actualizado a ${nuevoRol}`);
        setUsuarios(prev => prev.map(item => item.id === u.id ? { ...item, rol: nuevoRol } : item));
      }
    } catch {
      toast.error('No se pudo modificar el rol');
    }
  };

  // Filtros aplicados a la lista de usuarios
  const usuariosFiltrados = useMemo(() => {
    return usuarios.filter(u => {
      const query = searchTerm.toLowerCase();
      const coincideTexto =
        (u.nombre_completo && u.nombre_completo.toLowerCase().includes(query)) ||
        (u.email && u.email.toLowerCase().includes(query)) ||
        (u.cargo && u.cargo.toLowerCase().includes(query)) ||
        (u.establecimiento_salud && u.establecimiento_salud.toLowerCase().includes(query)) ||
        (u.red_salud && u.red_salud.toLowerCase().includes(query)) ||
        (u.nivel_atencion && u.nivel_atencion.toLowerCase().includes(query)) ||
        (u.celular && u.celular.includes(query));

      const coincideRol =
        filtroRol === 'TODOS' || normalizarRol(u.rol) === filtroRol;

      const coincideSector =
        filtroSector === 'TODOS' || u.sector === filtroSector;

      return coincideTexto && coincideRol && coincideSector;
    });
  }, [usuarios, searchTerm, filtroRol, filtroSector]);

  // Cálculos de estadísticas
  const totalUsuarios = usuarios.length;
  const totalAdmins = usuarios.filter(u => esAdministrador(u.rol)).length;
  const totalEvaluadores = usuarios.filter(u => !esAdministrador(u.rol)).length;
  const totalPublico = usuarios.filter(u => u.sector === 'Público').length;
  const totalSSCP = usuarios.filter(u => u.sector === 'SSCP').length;
  const totalPrivado = usuarios.filter(u => u.sector === 'Privado').length;

  const sqlScriptContent = `-- Copia y ejecuta este script en el SQL Editor de tu panel de Supabase:
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE IF EXISTS public.usuarios 
ADD COLUMN IF NOT EXISTS password_provisoria TEXT;

ALTER TABLE IF EXISTS public.usuarios 
ADD COLUMN IF NOT EXISTS password_actualizada_en TIMESTAMPTZ DEFAULT NOW();

CREATE OR REPLACE FUNCTION public.admin_cambiar_password(
  target_user_id UUID,
  new_password TEXT,
  guardar_provisoria BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_admin_role TEXT;
  v_target_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado.';
  END IF;

  SELECT rol INTO v_admin_role
  FROM public.usuarios
  WHERE id = auth.uid();

  IF v_admin_role IS NULL OR UPPER(v_admin_role) != 'ADMINISTRADOR' THEN
    RAISE EXCEPTION 'Solo administradores pueden cambiar contraseñas.';
  END IF;

  IF length(trim(new_password)) < 6 THEN
    RAISE EXCEPTION 'La contraseña debe tener mínimo 6 caracteres.';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(trim(new_password), extensions.gen_salt('bf')),
      updated_at = NOW()
  WHERE id = target_user_id
  RETURNING email INTO v_target_email;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuario no encontrado en auth.users.';
  END IF;

  IF guardar_provisoria THEN
    BEGIN
      UPDATE public.usuarios
      SET password_provisoria = trim(new_password),
          password_actualizada_en = NOW()
      WHERE id = target_user_id;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  RETURN jsonb_build_object('success', true, 'message', 'Contraseña actualizada con éxito');
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_cambiar_password(UUID, TEXT, BOOLEAN) TO authenticated;`;

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Encabezado Principal */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-3 bg-amber-500/10 text-amber-400 rounded-2xl border border-amber-500/20 shadow-inner">
              <Users className="h-7 w-7" />
            </div>
            <div>
              <h2 className="text-3xl font-black text-white tracking-tight">Gestión Integral de Usuarios</h2>
              <p className="text-slate-400 mt-1 font-medium">
                Control de cuentas, roles, permisos y asignación de nuevas contraseñas en Supabase.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <button
            onClick={() => setShowSqlGuide(true)}
            className="inline-flex items-center px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl text-xs font-bold border border-slate-700 transition-all hover:scale-105 shadow-md"
            title="Configuración técnica de Supabase"
          >
            <Code className="h-4 w-4 mr-2 text-amber-400" />
            Script SQL Supabase
          </button>

          <button
            onClick={fetchUsuarios}
            disabled={loading}
            className="inline-flex items-center px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black transition-all hover:scale-105 shadow-md shadow-amber-500/15 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Actualizar Lista
          </button>
        </div>
      </div>

      {/* Alerta Informativa sobre Ciberseguridad y Supabase */}
      <div className="bg-gradient-to-r from-amber-500/10 via-slate-800/80 to-slate-800/80 border border-amber-500/30 rounded-3xl p-5 sm:p-6 backdrop-blur-sm relative overflow-hidden shadow-xl">
        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div className="p-3 bg-amber-500/20 text-amber-400 rounded-2xl shrink-0 mt-0.5 border border-amber-500/30">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div className="flex-1 text-sm text-slate-300 leading-relaxed">
            <h4 className="text-white font-extrabold text-base flex items-center gap-2 mb-1">
              ¿Cómo funciona la visualización y cambio de contraseñas en Supabase?
            </h4>
            <p className="text-slate-400 text-xs sm:text-sm">
              Por estrictos estándares internacionales de ciberseguridad, Supabase cifra todas las contraseñas con el algoritmo hash unidireccional <strong className="text-amber-400">Bcrypt</strong> en la tabla <code className="bg-slate-900 px-1.5 py-0.5 rounded text-amber-300 text-xs">auth.users</code>. Esto significa que <span className="text-white font-semibold">ningún sistema puede descifrar o mostrar la contraseña original que escribió el usuario</span>.
            </p>
            <p className="text-slate-400 text-xs sm:text-sm mt-1.5">
              Sin embargo, como Administrador tienes la facultad de <strong className="text-white">asignar una nueva contraseña inmediatamente</strong> a cualquier usuario (o generar una clave aleatoria segura) para entregársela directamente o enviarle su enlace de recuperación.
            </p>
          </div>
        </div>
      </div>

      {/* Tarjetas de Estadísticas (KPIs) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/80 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Total Usuarios</span>
          <p className="text-2xl font-black text-white mt-1">{totalUsuarios}</p>
          <span className="text-[11px] text-slate-500 font-medium">Registrados</span>
        </div>

        <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/80 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">Administradores</span>
          <p className="text-2xl font-black text-white mt-1">{totalAdmins}</p>
          <span className="text-[11px] text-amber-500/80 font-medium">Control total</span>
        </div>

        <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/80 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-teal-400">Evaluadores</span>
          <p className="text-2xl font-black text-white mt-1">{totalEvaluadores}</p>
          <span className="text-[11px] text-teal-500/80 font-medium">Personal de campo</span>
        </div>

        <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/80 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">Sector Público</span>
          <p className="text-2xl font-black text-white mt-1">{totalPublico}</p>
          <span className="text-[11px] text-slate-500 font-medium">Establecimientos</span>
        </div>

        <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/80 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-indigo-400">Sector SSCP</span>
          <p className="text-2xl font-black text-white mt-1">{totalSSCP}</p>
          <span className="text-[11px] text-slate-500 font-medium">Seguridad Corto Plazo</span>
        </div>

        <div className="bg-slate-800/80 backdrop-blur-sm border border-slate-700/80 rounded-2xl p-4">
          <span className="text-[10px] font-black uppercase tracking-wider text-rose-400">Sector Privado</span>
          <p className="text-2xl font-black text-white mt-1">{totalPrivado}</p>
          <span className="text-[11px] text-slate-500 font-medium">Clínicas y centros</span>
        </div>
      </div>

      {/* Panel Principal: Filtros y Tabla de Usuarios */}
      <div className="bg-slate-800/80 backdrop-blur-sm rounded-3xl shadow-2xl border border-slate-700 overflow-hidden">
        {/* Barra de Filtros y Búsqueda */}
        <div className="p-6 border-b border-slate-700/80 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4 bg-slate-800/50">
          <div className="relative flex-1 max-w-md">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-slate-500" />
            </div>
            <input
              type="text"
              placeholder="Buscar por nombre, correo, cargo, establecimiento..."
              className="w-full bg-slate-900/90 border border-slate-700 text-white rounded-xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 transition-all placeholder-slate-500 font-medium"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Filtro por Rol */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">Rol:</span>
              <select
                value={filtroRol}
                onChange={(e) => setFiltroRol(e.target.value)}
                className="bg-slate-900/90 border border-slate-700 text-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="TODOS">Todos los Roles</option>
                <option value="ADMINISTRADOR">Administrador</option>
                <option value="EVALUADO">Evaluado</option>
                <option value="DIRECTOR">Director</option>
              </select>
            </div>

            {/* Filtro por Sector */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400 font-bold uppercase tracking-wider">Sector:</span>
              <select
                value={filtroSector}
                onChange={(e) => setFiltroSector(e.target.value)}
                className="bg-slate-900/90 border border-slate-700 text-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="TODOS">Todos los Sectores</option>
                <option value="Público">Público</option>
                <option value="SSCP">SSCP</option>
                <option value="Privado">Privado</option>
              </select>
            </div>
          </div>
        </div>

        {/* Tabla Responsiva */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-300">
            <thead className="bg-slate-900/90 text-[10px] uppercase font-black tracking-widest text-slate-500 border-b border-slate-700">
              <tr>
                <th className="px-6 py-4">Usuario / Profesional</th>
                <th className="px-6 py-4">Contacto</th>
                <th className="px-6 py-4">Establecimiento y Red</th>
                <th className="px-6 py-4 text-center">Sector</th>
                <th className="px-6 py-4 text-center">Rol</th>
                <th className="px-6 py-4 text-center">Estado Contraseña</th>
                <th className="px-6 py-4 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-amber-500"></div>
                    <p className="text-slate-400 mt-3 text-sm font-medium">Cargando base de datos de usuarios...</p>
                  </td>
                </tr>
              ) : usuariosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-16 text-center">
                    <div className="bg-slate-900/60 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3 border border-slate-800">
                      <Users className="h-8 w-8 text-slate-600" />
                    </div>
                    <p className="text-slate-300 font-bold">No se encontraron usuarios</p>
                    <p className="text-slate-500 text-xs mt-1">Prueba ajustando el término de búsqueda o los filtros.</p>
                  </td>
                </tr>
              ) : (
                usuariosFiltrados.map((u) => {
                  const provisoria = sessionPasswords[u.id] || u.password_provisoria;
                  const isVisible = visiblePasswords[u.id];
                  const rolActual = normalizarRol(u.rol);
                  const esAdmin = rolActual === 'ADMINISTRADOR';
                  const esDirector = rolActual === 'DIRECTOR';
                  const estaActivo = u.estado !== false;

                  return (
                    <tr key={u.id} className="hover:bg-slate-700/30 transition-colors group">
                      {/* Usuario e Información Personal */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm font-black border ${esAdmin
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/30 shadow-md shadow-amber-500/10'
                            : 'bg-teal-500/10 text-teal-400 border-teal-500/30'
                            }`}>
                            {(u.nombre_completo || 'U')
                              .split(' ')
                              .map(n => n[0])
                              .slice(0, 2)
                              .join('')
                              .toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-white group-hover:text-amber-400 transition-colors">
                                {u.nombre_completo || 'Sin nombre registrado'}
                              </span>
                              {esAdmin && (
                                <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                  Admin
                                </span>
                              )}
                              <span className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border ${estaActivo
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                }`}>
                                {estaActivo ? 'Activo' : 'Inactivo'}
                              </span>
                            </div>
                            <span className="text-xs text-slate-400 block mt-0.5">
                              {u.cargo || 'Evaluador de Salud'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Contacto: Email y Celular */}
                      <td className="px-6 py-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Mail className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                            <span className="text-xs text-slate-300 select-all font-mono">
                              {u.email || '-'}
                            </span>
                            <button
                              onClick={() => handleCopyText(u.email, 'Correo')}
                              className="text-slate-500 hover:text-amber-400 p-0.5"
                              title="Copiar correo"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          </div>

                          {u.celular && (
                            <div className="flex items-center gap-2">
                              <Phone className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                              <span className="text-xs text-slate-400">{u.celular}</span>
                              <a
                                href={`https://wa.me/591${u.celular.replace(/\D/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-400 hover:text-emerald-300 text-[10px] font-bold"
                                title="Abrir WhatsApp"
                              >
                                WhatsApp
                              </a>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Establecimiento y Red de Salud */}
                      <td className="px-6 py-4">
                        <div className="max-w-[200px]">
                          <p className="text-xs font-semibold text-slate-200 truncate" title={u.establecimiento_salud || undefined}>
                            {u.establecimiento_salud || '-'}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate" title={u.red_salud || undefined}>
                            {u.red_salud ? `Red: ${u.red_salud}` : '-'}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate" title={u.nivel_atencion || undefined}>
                            {u.nivel_atencion ? `Nivel: ${u.nivel_atencion}` : ''}
                          </p>
                        </div>
                      </td>

                      {/* Sector */}
                      <td className="px-6 py-4 text-center">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider border ${u.sector === 'Público'
                          ? 'bg-teal-500/10 text-teal-300 border-teal-500/30'
                          : u.sector === 'SSCP'
                            ? 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30'
                            : u.sector === 'Privado'
                              ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}>
                          {u.sector || '-'}
                        </span>
                      </td>

                      {/* Rol con botón para alternar */}
                      <td className="px-6 py-4 text-center">
                        <button
                          onClick={() => handleToggleRol(u)}
                          className={`text-[10px] font-extrabold px-3 py-1 rounded-full uppercase tracking-wider border transition-all hover:scale-105 ${esAdmin
                            ? 'bg-amber-500/15 text-amber-400 border-amber-500/40 hover:bg-amber-500/25'
                            : esDirector
                              ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40 hover:bg-indigo-500/25'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                            }`}
                          title="Haga clic para alternar rol (ADMINISTRADOR / EVALUADO)"
                        >
                          {rolActual}
                        </button>
                      </td>

                      {/* Estado de Contraseña y Provisoria */}
                      <td className="px-6 py-4 text-center">
                        <div className="flex flex-col items-center justify-center gap-1">
                          {/* Insignia de seguridad */}
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700"
                            title="Contraseña almacenada como Hash criptográfico Bcrypt en auth.users de Supabase"
                          >
                            <Lock className="h-3 w-3 text-emerald-400" />
                            Cifrada (Bcrypt)
                          </span>

                          {/* Si se asignó una contraseña provisoria */}
                          {provisoria ? (
                            <div className="flex items-center gap-1.5 mt-1 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1">
                              <span className="text-[10px] font-mono text-amber-300 font-bold">
                                {isVisible ? provisoria : '••••••••'}
                              </span>
                              <button
                                onClick={() => togglePasswordVisibility(u.id)}
                                className="text-amber-400 hover:text-white p-0.5"
                                title={isVisible ? 'Ocultar contraseña' : 'Ver contraseña provisoria'}
                              >
                                {isVisible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                              </button>
                              <button
                                onClick={() => handleCopyCredentialsTemplate(u, provisoria)}
                                className="text-amber-400 hover:text-white p-0.5"
                                title="Copiar credenciales completas"
                              >
                                <Copy className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500 italic">
                              Sin clave temporal
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Acciones */}
                      <td className="px-6 py-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* Botón Asignar Nueva Contraseña */}
                          <button
                            onClick={() => {
                              setModalPasswordUser(u);
                              setNewPassword('');
                              setShowNewPassword(false);
                            }}
                            className="inline-flex items-center justify-center px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black transition-all hover:scale-105 shadow-sm shadow-amber-500/20"
                            title="Asignar o Generar Nueva Contraseña"
                          >
                            <Key className="h-3.5 w-3.5 mr-1" />
                            Nueva Clave
                          </button>

                          {/* Enviar enlace de restablecimiento */}
                          <button
                            onClick={() => handleSendResetEmail(u)}
                            disabled={isSendingResetEmail}
                            className="p-2 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-xl border border-slate-700 transition-colors"
                            title="Enviar correo de recuperación oficial de Supabase"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>

                          {/* Editar datos de perfil */}
                          <button
                            onClick={() => {
                              setModalEditUser(u);
                              setEditFormData({ ...u });
                            }}
                            className="p-2 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-amber-400 rounded-xl border border-slate-700 transition-colors"
                            title="Editar datos de este usuario"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* =========================================================================
          MODAL: ASIGNAR NUEVA CONTRASEÑA
      ============================================================================= */}
      {modalPasswordUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden">
            {/* Header del Modal */}
            <div className="p-6 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
                  <Key className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Asignar Nueva Contraseña</h3>
                  <p className="text-xs text-slate-400">
                    Usuario: <strong className="text-amber-300">{modalPasswordUser.nombre_completo}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setModalPasswordUser(null)}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Formulario */}
            <form onSubmit={handleActualizarPassword} className="p-6 space-y-5">
              {/* Resumen del Usuario */}
              <div className="bg-slate-800/60 rounded-2xl p-4 border border-slate-700/60 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Correo Electrónico:</span>
                  <span className="font-mono text-white font-semibold">{modalPasswordUser.email}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Establecimiento:</span>
                  <span className="text-slate-200">{modalPasswordUser.establecimiento_salud || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Sector / Rol:</span>
                  <span className="text-amber-300 font-bold">{modalPasswordUser.sector || '-'} / {normalizarRol(modalPasswordUser.rol)}</span>
                </div>
              </div>

              {/* Input de Contraseña y Generador */}
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                    Nueva Contraseña *
                  </label>
                  <button
                    type="button"
                    onClick={generarPasswordSegura}
                    className="inline-flex items-center text-xs font-black text-amber-400 hover:text-amber-300 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5 mr-1" />
                    Generar Automática Segura
                  </button>
                </div>

                <div className="relative">
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres (ej. Sedes2026#7k)"
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl pl-4 pr-24 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 font-mono"
                  />

                  <div className="absolute right-2 top-2 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
                      title={showNewPassword ? 'Ocultar' : 'Mostrar'}
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                    {newPassword && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(newPassword, 'Contraseña')}
                        className="p-1.5 text-slate-400 hover:text-amber-400 rounded-lg hover:bg-slate-800 transition-colors"
                        title="Copiar contraseña"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 mt-1.5">
                  La contraseña se cifrará con Bcrypt en Supabase y el usuario podrá iniciar sesión inmediatamente.
                </p>
              </div>

              {/* Botones de acción del Modal */}
              <div className="pt-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalPasswordUser(null)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-700 text-slate-400 hover:text-white text-xs font-bold transition-colors"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={isUpdatingPassword || !newPassword.trim()}
                  className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black transition-all hover:scale-105 shadow-md shadow-amber-500/20 disabled:opacity-50"
                >
                  {isUpdatingPassword ? (
                    <>
                      <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                      Actualizando en Supabase...
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4 mr-2" />
                      Asignar y Copiar Credenciales
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: EDITAR DATOS DEL USUARIO
      ============================================================================= */}
      {modalEditUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-6 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-teal-500/10 text-teal-400 rounded-xl border border-teal-500/20">
                  <UserCog className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Editar Datos del Usuario</h3>
                  <p className="text-xs text-slate-400">{modalEditUser.email}</p>
                </div>
              </div>
              <button
                onClick={() => setModalEditUser(null)}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Nombre Completo</label>
                <input
                  type="text"
                  required
                  value={editFormData.nombre_completo || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, nombre_completo: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Cargo</label>
                  <input
                    type="text"
                    value={editFormData.cargo || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, cargo: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Celular</label>
                  <input
                    type="text"
                    value={editFormData.celular || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, celular: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Establecimiento de Salud</label>
                <input
                  type="text"
                  value={editFormData.establecimiento_salud || ''}
                  onChange={(e) => setEditFormData({ ...editFormData, establecimiento_salud: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Red de Salud</label>
                  <input
                    type="text"
                    value={editFormData.red_salud || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, red_salud: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Sector</label>
                  <select
                    value={editFormData.sector || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, sector: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">Sin especificar</option>
                    <option value="Público">Público</option>
                    <option value="SSCP">SSCP</option>
                    <option value="Privado">Privado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Nivel de Atención</label>
                  <select
                    value={editFormData.nivel_atencion || ''}
                    onChange={(e) => setEditFormData({ ...editFormData, nivel_atencion: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">Sin especificar</option>
                    {NIVELES_ATENCION.map((nivel) => (
                      <option key={nivel} value={nivel}>{nivel}</option>
                    ))}
                    {editFormData.nivel_atencion &&
                      !(NIVELES_ATENCION as readonly string[]).includes(editFormData.nivel_atencion) && (
                        <option value={editFormData.nivel_atencion}>{editFormData.nivel_atencion}</option>
                      )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Estado de Cuenta</label>
                  <select
                    value={editFormData.estado === false ? 'INACTIVO' : 'ACTIVO'}
                    onChange={(e) => setEditFormData({ ...editFormData, estado: e.target.value === 'ACTIVO' })}
                    className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="ACTIVO">Activo</option>
                    <option value="INACTIVO">Inactivo</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1.5">Rol en el Sistema</label>
                <select
                  value={normalizarRol(editFormData.rol)}
                  onChange={(e) => setEditFormData({ ...editFormData, rol: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 text-amber-300 font-bold rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="EVALUADO">EVALUADO (Evaluador en Salud)</option>
                  <option value="DIRECTOR">DIRECTOR (Dirección)</option>
                  <option value="ADMINISTRADOR">ADMINISTRADOR (Acceso Total)</option>
                </select>
              </div>

              <div className="pt-4 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalEditUser(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-700 text-slate-400 hover:text-white text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingUser}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black transition-all hover:scale-105 disabled:opacity-50"
                >
                  {isSavingUser ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =========================================================================
          MODAL: GUÍA DE CONFIGURACIÓN TÉCNICA SUPABASE SQL
      ============================================================================= */}
      {showSqlGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-6 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
                  <Code className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">Configuración del RPC en Supabase</h3>
                  <p className="text-xs text-slate-400">Permite a los administradores actualizar contraseñas en auth.users</p>
                </div>
              </div>
              <button
                onClick={() => setShowSqlGuide(false)}
                className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs text-slate-300">
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-slate-300 space-y-2">
                <p className="font-bold text-amber-400 text-sm">Pasos para activar en tu proyecto Supabase:</p>
                <ol className="list-decimal list-inside space-y-1.5 text-slate-300 leading-relaxed">
                  <li>Inicia sesión en tu cuenta de <strong className="text-white">Supabase</strong> y abre tu proyecto.</li>
                  <li>En el menú de la izquierda, haz clic en el ícono <strong className="text-white">SQL Editor</strong> (Editor SQL).</li>
                  <li>Haz clic en <strong className="text-white">+ New query</strong>, pega el código que se muestra abajo y presiona <strong className="text-amber-400">Run</strong>.</li>
                  <li>¡Listo! El Administrador podrá asignar contraseñas directamente en tiempo real.</li>
                </ol>
              </div>

              <div className="relative">
                <div className="flex justify-between items-center bg-slate-950 px-4 py-2 rounded-t-xl border border-b-0 border-slate-800">
                  <span className="font-mono text-[11px] text-slate-400">supabase_admin_usuarios.sql</span>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(sqlScriptContent);
                      setCopiedSql(true);
                      toast.success('¡Script SQL copiado al portapapeles!');
                      setTimeout(() => setCopiedSql(false), 3000);
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-400 hover:text-amber-300"
                  >
                    {copiedSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedSql ? 'Copiado' : 'Copiar Script'}
                  </button>
                </div>
                <pre className="p-4 bg-slate-950 border border-slate-800 rounded-b-xl text-[11px] text-slate-300 font-mono overflow-x-auto max-h-60 custom-scrollbar select-all">
                  {sqlScriptContent}
                </pre>
              </div>
            </div>

            <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex justify-end">
              <button
                onClick={() => setShowSqlGuide(false)}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl transition-all"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
