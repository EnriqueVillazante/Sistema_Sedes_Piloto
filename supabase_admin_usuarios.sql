-- ==============================================================================
-- SEDES SISTEMA - CONFIGURACIÓN CORREGIDA DE GESTIÓN DE USUARIOS Y CONTRASEÑAS
-- ==============================================================================
-- Ejecuta este script en el "SQL Editor" de Supabase para DESBLOQUEAR el acceso
-- al panel de administrador y habilitar el cambio de contraseñas.
-- ==============================================================================

-- 1. Eliminar las políticas conflictivas que causaban recursión infinita
DROP POLICY IF EXISTS "Lectura de usuarios para autenticados o admin" ON public.usuarios;
DROP POLICY IF EXISTS "Actualización de usuarios por admin o propietario" ON public.usuarios;
DROP POLICY IF EXISTS "usuarios_select_policy" ON public.usuarios;
DROP POLICY IF EXISTS "usuarios_update_policy" ON public.usuarios;

-- 2. Función auxiliar con SECURITY DEFINER para verificar rol admin SIN provocar recursión RLS
CREATE OR REPLACE FUNCTION public.es_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE id = auth.uid() AND UPPER(rol) = 'ADMINISTRADOR'
  );
$$;

-- 3. Habilitar RLS en public.usuarios con políticas limpias
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;

-- Política de LECTURA: Cualquier usuario autenticado puede leer la tabla usuarios (evita recursión y permite validar el rol de login en App.tsx)
CREATE POLICY "usuarios_select_policy"
ON public.usuarios
FOR SELECT
TO authenticated
USING (true);

-- Política de ACTUALIZACIÓN: Un usuario puede actualizar su propio perfil, o un administrador puede actualizar a cualquiera
CREATE POLICY "usuarios_update_policy"
ON public.usuarios
FOR UPDATE
TO authenticated
USING (
  auth.uid() = id OR public.es_admin()
)
WITH CHECK (
  auth.uid() = id OR public.es_admin()
);

-- 4. Extensión pgcrypto (para cifrado de contraseñas Bcrypt)
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 5. Columnas opcionales para seguimiento de contraseñas
ALTER TABLE IF EXISTS public.usuarios 
ADD COLUMN IF NOT EXISTS password_provisoria TEXT;

ALTER TABLE IF EXISTS public.usuarios 
ADD COLUMN IF NOT EXISTS password_actualizada_en TIMESTAMPTZ DEFAULT NOW();

-- 6. Función RPC para que el Administrador cambie la contraseña de cualquier usuario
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
  -- A. Validar que la persona que ejecuta la función esté autenticada
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'No autenticado. Inicie sesión para continuar.';
  END IF;

  -- B. Validar que quien ejecuta la función sea un ADMINISTRADOR
  SELECT rol INTO v_admin_role
  FROM public.usuarios
  WHERE id = auth.uid();

  IF v_admin_role IS NULL OR UPPER(v_admin_role) != 'ADMINISTRADOR' THEN
    RAISE EXCEPTION 'Acceso no autorizado: Solo los administradores pueden cambiar contraseñas.';
  END IF;

  -- C. Validar longitud mínima de la nueva contraseña
  IF length(trim(new_password)) < 6 THEN
    RAISE EXCEPTION 'La contraseña debe contener al menos 6 caracteres.';
  END IF;

  -- D. Actualizar la contraseña en auth.users usando el hash de bcrypt de Supabase
  UPDATE auth.users
  SET encrypted_password = extensions.crypt(trim(new_password), extensions.gen_salt('bf')),
      updated_at = NOW()
  WHERE id = target_user_id
  RETURNING email INTO v_target_email;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El usuario indicado no existe en el sistema de autenticación.';
  END IF;

  -- E. Si se solicita y la columna existe, registrar la última clave provisoria asignada en public.usuarios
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

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Contraseña actualizada correctamente para ' || coalesce(v_target_email, 'el usuario')
  );
END;
$$;

-- 7. Otorgar permisos de ejecución a los usuarios autenticados
GRANT EXECUTE ON FUNCTION public.admin_cambiar_password(UUID, TEXT, BOOLEAN) TO authenticated;
