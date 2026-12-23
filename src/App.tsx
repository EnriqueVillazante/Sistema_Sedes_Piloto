import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { toast } from 'sonner';
import { supabase } from './lib/supabase';
import {
  esAdministrador,
  obtenerOInicializarPerfil,
  type PerfilUsuario,
} from './lib/authProfile';
import Login from './components/Auth/Login';
import Register from './components/Auth/Register';
import Dashboard from './components/Dashboard/Dashboard';
import EvaluacionForm from './components/Evaluacion/EvaluacionForm';
import AdminDashboard from './components/Admin/AdminDashboard';
import AdminEvaluacionDetalle from './components/Admin/AdminEvaluacionDetalle';
import EvaluacionDetalle from './components/Evaluacion/EvaluacionDetalle';
import NuevoPlanMejora from './components/PlanMejora/NuevoPlanMejora';

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<PerfilUsuario | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Efecto exclusivo para Auth (sin consultas a la BD dentro de onAuthStateChange)
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (!mounted) return;
      setSession(currentSession);
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setAuthReady(true);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Efecto separado para cargar/inicializar el perfil del usuario cuando cambia la sesión
  const userId = session?.user?.id ?? null;
  useEffect(() => {
    let cancelled = false;

    async function cargarPerfil() {
      if (!session?.user) {
        setProfile(null);
        setProfileError(null);
        setProfileLoading(false);
        return;
      }

      setProfileLoading(true);
      setProfileError(null);

      try {
        const { perfil, error } = await obtenerOInicializarPerfil(session.user);
        if (cancelled) return;

        if (error) {
          console.error('Error al cargar el perfil de usuario:', error);
          setProfileError(error);
          setProfile(null);
          return;
        }

        if (perfil && perfil.estado === false) {
          toast.error('Tu cuenta está desactivada. Contacta al administrador.');
          await supabase.auth.signOut();
          setProfile(null);
          return;
        }

        setProfile(perfil);
      } catch (err) {
        if (cancelled) return;
        const mensaje =
          err instanceof Error ? err.message : 'Error inesperado al cargar tu perfil.';
        console.error('Excepción al cargar el perfil:', err);
        setProfileError(mensaje);
        setProfile(null);
      } finally {
        if (!cancelled) {
          setProfileLoading(false);
        }
      }
    }

    cargarPerfil();

    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  const handleCerrarSesion = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error('No se pudo cerrar la sesión');
    }
  };

  if (!authReady || (Boolean(session) && profileLoading)) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-4">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
        <p className="text-sm font-semibold text-slate-600">Cargando perfil de usuario...</p>
      </div>
    );
  }

  // Pantalla de error explícita si hay sesión pero no se pudo leer el perfil desde public.usuarios
  if (session && !profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl shadow-xl border border-slate-200 p-8 text-center space-y-5">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center font-black text-2xl">
            !
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-black text-slate-800">No se pudo cargar tu perfil</h2>
            <p className="text-sm text-slate-600">
              {profileError ||
                'No se encontró tu registro en la tabla usuarios o no tienes permisos para leerlo.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="px-5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm rounded-xl transition-colors"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={handleCerrarSesion}
              className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm rounded-xl transition-colors"
            >
              Cerrar Sesión
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = esAdministrador(profile?.rol);

  return (
    <Routes>
      {/* Si NO hay sesión, mostramos rutas públicas */}
      {!session ? (
        <>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </>
      ) : (
        /* Si HAY sesión y perfil cargado, protegemos rutas según rol */
        <>
          <Route path="/login" element={<Navigate to={isAdmin ? '/admin' : '/'} replace />} />
          <Route path="/register" element={<Navigate to={isAdmin ? '/admin' : '/'} replace />} />
          <Route path="/" element={isAdmin ? <Navigate to="/admin" replace /> : <Dashboard />} />
          <Route path="/admin" element={isAdmin ? <AdminDashboard /> : <Navigate to="/" replace />} />
          <Route
            path="/admin/evaluacion/:id"
            element={isAdmin ? <AdminEvaluacionDetalle /> : <Navigate to="/" replace />}
          />
          <Route path="/evaluacion/nueva" element={<EvaluacionForm />} />
          <Route path="/evaluacion/editar/:id" element={<EvaluacionForm />} />
          <Route path="/evaluacion/detalle/:id" element={<EvaluacionDetalle />} />
          <Route path="/plan-mejora/nuevo" element={<NuevoPlanMejora />} />
          <Route path="*" element={<Navigate to={isAdmin ? '/admin' : '/'} replace />} />
        </>
      )}
    </Routes>
  );
}

export default App;
