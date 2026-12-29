import { useState, useEffect, lazy, Suspense } from 'react';
import { User, Settings } from 'lucide-react';
// Critical — always loaded (needed on first render)
import { Dashboard } from './components/Dashboard';
import { RoleSelection } from './components/RoleSelection';
import { FloatingControls } from './components/FloatingControls';
import { BrandWordmark } from './components/BrandWordmark';
import { dbAdmin } from './lib/db';
import { approvedLevelIdsForStudent, levelApprovalMarker, visibleCompletedLessonIds } from './lib/levelApproval';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { DbStudent, UserProgress } from './types';
import { lessons } from './data/lessons';
import { libraryLessons } from './data/libraryLessons';
import { supabase } from './lib/supabase';
import { avatars } from './config';
import { useBrand } from './hooks/useBrand';
import { StaffUser, staffFromSession } from './lib/staffAuth';

// Lazy — only loaded when the user navigates to them
const LessonPlayer = lazy(() => import('./components/LessonPlayer').then(m => ({ default: m.LessonPlayer })));
const EntranceAssessment = lazy(() => import('./components/EntranceAssessment').then(m => ({ default: m.EntranceAssessment })));
const SpeakingPractice = lazy(() => import('./components/SpeakingPractice').then(m => ({ default: m.SpeakingPractice })));
const StoryDecoder = lazy(() => import('./components/StoryDecoder').then(m => ({ default: m.StoryDecoder })));
const StructureMode = lazy(() => import('./components/StructureMode').then(m => ({ default: m.StructureMode })));
const TeacherDashboard = lazy(() => import('./components/TeacherDashboard').then(m => ({ default: m.TeacherDashboard })));
const VirtualEvaluationView = lazy(() => import('./components/VirtualEvaluationView').then(m => ({ default: m.VirtualEvaluationView })));
const GlobalAiAssistant = lazy(() => import('./components/GlobalAiAssistant').then(m => ({ default: m.GlobalAiAssistant })));
const VerbsGuide = lazy(() => import('./components/VerbsGuide').then(m => ({ default: m.VerbsGuide })));
const VerbArenaGame = lazy(() => import('./components/VerbArenaGame').then(m => ({ default: m.VerbArenaGame })));
const VocabVault = lazy(() => import('./components/VocabVault').then(m => ({ default: m.VocabVault })));
const CertificateView = lazy(() => import('./components/CertificateView').then(m => ({ default: m.CertificateView })));
const OralQuestionBankView = lazy(() => import('./components/OralQuestionBankView').then(m => ({ default: m.OralQuestionBankView })));
const MissionHub = lazy(() => import('./components/missions/MissionHub').then(m => ({ default: m.MissionHub })));
const DeepTalk = lazy(() => import('./components/DeepTalk').then(m => ({ default: m.DeepTalk })));
const StudentInterestsModal = lazy(() => import('./components/StudentInterestsModal').then(m => ({ default: m.StudentInterestsModal })));
const ParentRecapView = lazy(() => import('./components/ParentRecapView').then(m => ({ default: m.ParentRecapView })));

const LazyFallback = () => (
  <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center">
    <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
  </div>
);

const STORAGE_KEY = 'english_easy_path_progress';
type AppRole = 'none' | 'teacher' | 'student';

export default function App() {
  const { brand } = useBrand();
  const [role, setRole] = useState<AppRole>('none');
  const [staffUser, setStaffUser] = useState<StaffUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [currentStudentId, setCurrentStudentId] = useState<string | null>(null);

  const [progress, setProgress] = useState<UserProgress>({ completedLessons: [], approvedLevelIds: [], currentLessonId: '', level: 'Nivel Inicial' });
  const [isLoaded, setIsLoaded] = useState(false);
  const [currentView, setCurrentView] = useState<'dashboard' | 'lesson' | 'entrance_assessment' | 'speaking_practice' | 'story_decoder' | 'structure_mode' | 'verbs_guide' | 'verb_arena' | 'vocab_vault' | 'missions' | 'deep_talk'>('dashboard');
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [activeMissionParam, setActiveMissionParam] = useState<string | null>(null);
  const [studentNeedingInterests, setStudentNeedingInterests] = useState<DbStudent | null>(null);

  useEffect(() => {
    let mounted = true;
    const isExplicitStudentRoute = () => {
      const params = new URLSearchParams(window.location.search);
      return Boolean(
        params.get('studentId') || 
        params.get('mission') || 
        params.get('evaluacion') || 
        params.get('structureReport') || 
        params.get('structure_report') ||
        params.get('activity') ||
        params.get('classId') ||
        params.get('lesson') ||
        params.get('parentRecap')
      );
    };

    supabase.auth.getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const staff = staffFromSession(data.session);
        setStaffUser(staff);
        if (staff && !isExplicitStudentRoute()) {
          setRole('teacher');
        } else if (!staff && !isExplicitStudentRoute()) {
          setRole(current => current === 'student' ? current : 'none');
        }
      })
      .finally(() => { if (mounted) setAuthReady(true); });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const staff = staffFromSession(session);
      setStaffUser(staff);

      // CRITICAL: Only alter role on explicit login or logout actions.
      // Background events like TOKEN_REFRESHED or browser window focus must NEVER override an active student session.
      if (event === 'SIGNED_OUT') {
        setStaffUser(null);
        setRole(current => current === 'teacher' ? 'none' : current);
      } else if (event === 'SIGNED_IN') {
        setRole(current => (current === 'student' ? current : (staff ? 'teacher' : 'none')));
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    // Check URL
    const params = new URLSearchParams(window.location.search);
    const studentIdParam = params.get('studentId');
    const missionParam = params.get('mission');
    const structureReportParam = params.get('structureReport') || params.get('structure_report');
    const tabParam = params.get('tab') || params.get('view');

    if (structureReportParam) {
      setCurrentView('structure_mode');
      setRole('student');
      setIsLoaded(true);
      return;
    }

    if (studentIdParam) {
      dbAdmin.getStudents().then(students => {
        const s = students.find(s => s.id === studentIdParam);
        if (s) {
          setCurrentStudentId(s.id);
          const studentMode = s.presentation_mode || 'studio';
          localStorage.setItem('maven_presentation_mode', studentMode);
          localStorage.setItem('active_student_name', s.name);
          localStorage.setItem('selected_student_name', s.name);
          localStorage.setItem('active_student_profile', JSON.stringify(s));
          setProgress({
            completedLessons: visibleCompletedLessonIds(s.completed_lessons || []),
            approvedLevelIds: approvedLevelIdsForStudent(s),
            currentLessonId: '',
            level: s.level || 'Nivel Inicial',
            studentName: s.name,
            avatarId: s.avatar_id,
            studentType: s.type || 'adulto',
            presentationMode: studentMode
          });
          setRole('student');
        }

        // Direct Routing to Missions, Class or Activities if requested by URL
        const classIdParam = params.get('classId') || params.get('lesson');
        const activityParam = params.get('activity');
        if (classIdParam) {
          setActiveLessonId(classIdParam);
          setCurrentView('lesson');
        } else if (activityParam === 'story_decoder') {
          setCurrentView('story_decoder');
        } else if (missionParam) {
          setActiveMissionParam(missionParam);
          setCurrentView('missions');
        } else if (tabParam === 'missions') {
          setCurrentView('missions');
        }

        setIsLoaded(true);
      });
      return;
    }

    if (missionParam) {
      setActiveMissionParam(missionParam);
      setCurrentView('missions');
      setRole('student');
      try {
        const profileRaw = localStorage.getItem('active_student_profile');
        if (profileRaw) {
          const p = JSON.parse(profileRaw);
          if (p.id) {
            setCurrentStudentId(p.id);
            setProgress(prev => ({ ...prev, studentName: p.name }));
          }
        }
      } catch {}
      setIsLoaded(true);
      return;
    }

    // Only load initial if no student selected yet
    if (role !== 'none') return;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try { setProgress(JSON.parse(saved)); } catch(e) {}
    }
    setIsLoaded(true);
  }, []);

  // Handle native mobile back button (popstate)
  useEffect(() => {
    const handlePopState = () => {
      if (currentView !== 'dashboard') {
        setCurrentView('dashboard');
        setActiveLessonId(null);
        setActiveMissionParam(null);
      } else if (activeLessonId) {
        setActiveLessonId(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentView, activeLessonId]);

  // When changing view away from dashboard, push a history entry
  useEffect(() => {
    if (isLoaded && (currentView !== 'dashboard' || activeLessonId)) {
      window.history.pushState({ appView: currentView, lesson: activeLessonId }, '');
    }
  }, [currentView, activeLessonId, isLoaded]);

  // Save progress when it changes
  useEffect(() => {
    if (!isLoaded || role !== 'student') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    if (progress.studentName) {
      localStorage.setItem('active_student_name', progress.studentName);
      localStorage.setItem('selected_student_name', progress.studentName);
    }
    
    // Also save to Supabase via dbAdmin if we have an ID
    if (currentStudentId) {
      dbAdmin.updateStudentProgress(currentStudentId, progress.completedLessons[progress.completedLessons.length - 1] || '');
    }
  }, [progress, isLoaded, role, currentStudentId]);

  const handleSelectStudent = (st?: DbStudent) => {
    if (st) {
      setCurrentStudentId(st.id);
      const studentMode = st.presentation_mode || 'studio';
      localStorage.setItem('maven_presentation_mode', studentMode);
      localStorage.setItem('active_student_name', st.name);
      localStorage.setItem('selected_student_name', st.name);
      localStorage.setItem('active_student_profile', JSON.stringify(st));
      setProgress({
        completedLessons: visibleCompletedLessonIds(st.completed_lessons || []),
        approvedLevelIds: approvedLevelIdsForStudent(st),
        currentLessonId: '',
        level: st.level || 'Nivel Inicial',
        studentName: st.name,
        avatarId: st.avatar_id,
        studentType: st.type || 'adulto',
        presentationMode: studentMode
      });

      // Synchronize studentId in URL so tab focus or page reload keeps active student
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('studentId', st.id);
        window.history.replaceState({}, '', url.toString());
      } catch {}

      if (!st.interests || st.interests.length === 0) {
        setStudentNeedingInterests(st);
      } else {
        setStudentNeedingInterests(null);
      }
    }
    setRole('student');
  };

  const handleSelectTeacher = (staff?: StaffUser) => {
    if (staff) setStaffUser(staff);
    setRole('teacher');
  };

  const handleStaffSignOut = async () => {
    await supabase.auth.signOut();
    setStaffUser(null);
    setRole('none');
  };

  const activeLesson = activeLessonId 
    ? lessons.find(l => l.id === activeLessonId) || libraryLessons.find(l => l.id === activeLessonId) || null 
    : null;

  const handleStartLibraryLesson = (lessonId: string) => {
    setActiveLessonId(lessonId);
    setCurrentView('lesson');
    setProgress(prev => ({ ...prev, currentLessonId: lessonId }));
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('classId', lessonId);
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  const handleToggleClass = async (classId: string) => {
    let newCompleted;
    if (progress.completedLessons.includes(classId)) {
      newCompleted = progress.completedLessons.filter(id => id !== classId);
    } else {
      newCompleted = [...progress.completedLessons, classId];
    }
    
    setProgress(prev => ({ ...prev, completedLessons: newCompleted }));
    
    if (currentStudentId) {
      await dbAdmin.setStudentProgress(currentStudentId, newCompleted);
    }
  };

  const handleFinishClass = async (classId: string) => {
    if (!progress.completedLessons.includes(classId)) {
      const newCompleted = [...progress.completedLessons, classId];
      setProgress(prev => ({
        ...prev,
        completedLessons: newCompleted
      }));
      if (currentStudentId) {
        await dbAdmin.updateStudentProgress(currentStudentId, classId);
      }
    }
  };

  const handleApproveLevel = async (levelId: string) => {
    if ((progress.approvedLevelIds || []).includes(levelId)) return;
    const approvedLevelIds = Array.from(new Set([...(progress.approvedLevelIds || []), levelId]));

    if (currentStudentId) {
      const columnUpdated = await dbAdmin.updateStudent(currentStudentId, { approved_levels: approvedLevelIds });
      if (!columnUpdated) {
        await dbAdmin.setStudentProgress(
          currentStudentId,
          [...progress.completedLessons, levelApprovalMarker(levelId)],
          false
        );
      }
    }

    setProgress((current) => ({ ...current, approvedLevelIds }));
  };

  const handleCompleteLesson = () => {
    if (activeLessonId && !progress.completedLessons.includes(activeLessonId)) {
      handleFinishClass(activeLessonId);
    }
    setActiveLessonId(null);
    setCurrentView('dashboard');
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('classId');
      url.searchParams.delete('lesson');
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  const handleExitLesson = () => {
    setActiveLessonId(null);
    setCurrentView('dashboard');
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('classId');
      url.searchParams.delete('lesson');
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  const handleOpenEntranceAssessment = () => {
    setCurrentView('entrance_assessment');
  };

  const handleOpenStoryDecoder = () => {
    setCurrentView('story_decoder');
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('activity', 'story_decoder');
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  const handleOpenSpeakingPractice = () => {
    setCurrentView('speaking_practice');
  };

  const handleOpenStructureMode = () => {
    setCurrentView('structure_mode');
  };

  const handleOpenVerbsGuide = () => {
    setCurrentView('verbs_guide');
  };

  const handleOpenVocabVault = () => {
    setCurrentView('vocab_vault');
  };

  const handleCloseAssessment = (newLevel?: string) => {
    if (newLevel) {
       setProgress(prev => ({ ...prev, level: newLevel }));
       // Update level in DB would go here
    }
    setCurrentView('dashboard');
  };

  const [showResetModal, setShowResetModal] = useState(false);

  const handleResetProgress = () => {
    setShowResetModal(true);
  };

  const confirmResetProgress = () => {
    setProgress({ completedLessons: [], approvedLevelIds: [], currentLessonId: '', level: 'Nivel Inicial' });
    localStorage.removeItem(STORAGE_KEY);
    setShowResetModal(false);
  };

  const cancelResetProgress = () => {
    setShowResetModal(false);
  };

  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [tempStudentName, setTempStudentName] = useState(progress.studentName || '');
  const [tempAvatarId, setTempAvatarId] = useState(progress.avatarId || 'female');

  const handleOpenSettings = () => {
    setTempStudentName(progress.studentName || '');
    setTempAvatarId(progress.avatarId || 'female');
    setShowSettingsModal(true);
  };

  const handleSaveSettings = () => {
    setProgress(prev => ({ ...prev, studentName: tempStudentName, avatarId: tempAvatarId }));
    setShowSettingsModal(false);
  };

  const isSupabaseConfigured = Boolean(
    import.meta.env.VITE_SUPABASE_URL &&
    (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY)
  );

  const urlParams = new URLSearchParams(window.location.search);
  const evalLevelId = urlParams.get('evaluacion');
  const certificateLevelId = urlParams.get('certificado');
  const oralQuestionsLevelId = urlParams.get('preguntasOrales');
  const parentRecapId = urlParams.get('parentRecap');
  
  const path = window.location.pathname;
  
  if (parentRecapId) {
    return <Suspense fallback={<LazyFallback />}><ParentRecapView recapId={parentRecapId} /></Suspense>;
  }

  if (evalLevelId) {
    return <Suspense fallback={<LazyFallback />}><VirtualEvaluationView levelId={evalLevelId} /></Suspense>;
  }

  if (certificateLevelId !== null) {
    return <Suspense fallback={<LazyFallback />}><CertificateView levelId={certificateLevelId} /></Suspense>;
  }

  if (oralQuestionsLevelId) {
    return <Suspense fallback={<LazyFallback />}><OralQuestionBankView levelId={oralQuestionsLevelId} /></Suspense>;
  }

  if (path.startsWith('/evaluacion/')) {
    const parts = path.split('/');
    const levelId = parts[2];
    if (levelId) {
      return <Suspense fallback={<LazyFallback />}><VirtualEvaluationView levelId={levelId} /></Suspense>;
    }
  }

  if (path.startsWith('/verbs/arena')) {
    return <Suspense fallback={<LazyFallback />}><VerbArenaGame onBack={() => { window.location.href = '/verbs'; }} /></Suspense>;
  }

  if (path.startsWith('/verbs')) {
    return <Suspense fallback={<LazyFallback />}><VerbsGuide /></Suspense>;
  }

  if (path.startsWith('/story-decoder')) {
    if (!isLoaded) return <LazyFallback />;
    return <Suspense fallback={<LazyFallback />}><StoryDecoder onClose={() => { window.location.href = '/'; }} studentId={currentStudentId} /></Suspense>;
  }

  if (path.startsWith('/deep-talk')) {
    if (!isLoaded) return <LazyFallback />;
    return <Suspense fallback={<LazyFallback />}><DeepTalk onBack={() => { window.location.href = '/'; }} studentId={currentStudentId} studentName={progress.studentName} /></Suspense>;
  }

  if (!isLoaded || !authReady) {
    return <div className="min-h-screen flex items-center justify-center bg-slate-50"><div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div></div>;
  }

  if (role === 'none') {
    return (
      <div className="min-h-screen bg-slate-50 font-sans selection:bg-indigo-100 selection:text-indigo-900">
        {!isSupabaseConfigured && (
          <div className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900 font-medium border-b border-amber-200">
            Atención: Faltan las variables VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el menú Settings para conectar con la base de datos real.
          </div>
        )}
        <RoleSelection onSelectTeacher={handleSelectTeacher} currentStaff={staffUser} />
      </div>
    );
  }

  if (role === 'teacher') {
    return (
      <Suspense fallback={<LazyFallback />}>
        <div className="min-h-screen bg-slate-50 font-sans">
          {staffUser ? (
            <TeacherDashboard
              onBack={() => setRole('none')}
              onEnterAsStudent={handleSelectStudent}
              staffUser={staffUser}
              onSignOut={handleStaffSignOut}
            />
          ) : (
            <RoleSelection onSelectTeacher={handleSelectTeacher} currentStaff={staffUser} />
          )}
          <GlobalAiAssistant />
        </div>
      </Suspense>
    );
  }

  // Student Role
  const isKidBg = progress.studentType === 'niño';
  
  return (
    <div className={`min-h-screen ${isKidBg ? 'bg-gradient-to-br from-cyan-100 via-pink-100 to-yellow-100' : 'bg-slate-50'} font-sans selection:bg-indigo-100 selection:text-indigo-900`}>
      
      {!isSupabaseConfigured && (
        <div className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-900 font-medium border-b border-amber-200">
          Atención: Usando almacenamiento local. La conexión a Supabase no está configurada.
        </div>
      )}

      {/* Modal Confirmación de Reseteo */}
      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl flex flex-col items-center">
            <h3 className="text-xl font-bold text-gray-900 mb-2">¿Reiniciar Progreso?</h3>
            <p className="text-center text-gray-600 mb-6">Esta acción borrará todas las lecciones completadas y empezará desde cero. No se puede deshacer.</p>
            <div className="flex w-full gap-3">
              <button 
                onClick={cancelResetProgress}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={confirmResetProgress}
                className="flex-1 py-3 bg-red-600 text-white rounded-xl font-semibold hover:bg-red-700 transition-colors shadow-sm"
              >
                Sí, reiniciar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Configuración */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl flex flex-col">
            <h3 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
              <Settings className="w-6 h-6 text-indigo-600" /> Configuración
            </h3>
            
            <div className="mb-6">
              <label className="block text-sm font-medium text-gray-700 mb-2">Nombre del Estudiante</label>
              <input 
                type="text" 
                value={tempStudentName}
                onChange={(e) => setTempStudentName(e.target.value)}
                placeholder="Ej. Juan Pérez"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-colors"
              />
            </div>

            <div className="mb-8">
              <label className="block text-sm font-medium text-gray-700 mb-2">Avatar 3D</label>
              <div className="flex gap-4">
                 {Object.entries(avatars).map(([key, url]) => (
                   <button
                     key={key}
                     onClick={() => setTempAvatarId(key)}
                     className={`relative rounded-xl overflow-hidden border-4 transition-all ${tempAvatarId === key ? 'border-indigo-500 scale-105' : 'border-transparent opacity-60 hover:opacity-100 hover:scale-105'} w-20 h-20 shadow-sm`}
                   >
                     <img src={url} alt={key} className="w-full h-full object-cover" />
                   </button>
                 ))}
              </div>
            </div>

            <div className="flex w-full gap-3">
              <button 
                onClick={() => setShowSettingsModal(false)}
                className="flex-1 py-3 bg-gray-100 text-gray-700 rounded-xl font-semibold hover:bg-gray-200 transition-colors"
              >
                Cancelar
              </button>
              <button 
                onClick={handleSaveSettings}
                className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-semibold hover:bg-indigo-700 transition-colors shadow-sm"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header for Dashboard */}
      {!activeLessonId && currentView !== 'missions' && currentView !== 'deep_talk' && (
        <header className="bg-white border-b border-gray-200 py-4 px-4 sm:px-6 sticky top-0 z-10 shadow-sm flex items-center justify-between">
          <div className="flex items-center gap-3 w-full max-w-5xl cursor-pointer" onClick={() => setRole('none')}>
            <div className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center overflow-hidden">
               {brand.logoUrl ? (
                 <img src={brand.logoUrl} alt="Logo" className="w-full h-full object-contain" />
               ) : (
                 <span className="text-white font-serif font-bold text-xl">E</span>
               )}
            </div>
            <BrandWordmark
              name={(progress.studentType === 'niño' ? 'Maven English for kids' : progress.studentType === 'adolescente' ? 'Maven English for teens' : brand.name).toUpperCase()}
              compact
              className="min-w-0"
            />
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            {progress.studentName && (
              <div className="hidden sm:flex items-center gap-2 bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-full">
                <User className="w-4 h-4" />
                <span className="font-semibold text-sm">{progress.studentName}</span>
              </div>
            )}
            <button 
              onClick={handleOpenSettings}
              className="text-gray-500 hover:text-indigo-600 p-2 rounded-lg hover:bg-indigo-50 transition-colors"
              title="Configuración"
            >
              <Settings className="w-5 h-5" />
            </button>
            <button 
              onClick={() => {
                try {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('studentId');
                  url.searchParams.delete('classId');
                  url.searchParams.delete('lesson');
                  url.searchParams.delete('activity');
                  window.history.replaceState({}, '', url.pathname + (url.search ? `?${url.searchParams.toString()}` : ''));
                } catch {}
                setRole(staffUser ? 'teacher' : 'none');
              }}
              className="hidden sm:block text-sm font-medium text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50 px-3 py-1.5 rounded-lg transition-colors border border-transparent hover:border-indigo-100"
            >
              {staffUser ? 'Panel del Profesor' : 'Cambiar Perfil'}
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      <Suspense fallback={<LazyFallback />}>
        {currentView === 'lesson' && activeLesson ? (
          <AppErrorBoundary fallbackMessage="Ocurrió un error en la lección. Puedes reintentar o volver al panel del estudiante." onReset={() => setCurrentView('dashboard')}>
            <LessonPlayer 
              lesson={activeLesson as any}
              onComplete={handleCompleteLesson}
              onExit={handleExitLesson}
            />
          </AppErrorBoundary>
        ) : currentView === 'entrance_assessment' ? (
          <EntranceAssessment progress={progress} onClose={handleCloseAssessment} />
        ) : currentView === 'story_decoder' ? (
          <AppErrorBoundary fallbackMessage="Ocurrió un error en Story Decoder. Puedes reintentar o volver al panel del estudiante." onReset={() => setCurrentView('dashboard')}>
            <StoryDecoder 
              onClose={() => {
                setCurrentView('dashboard');
                try {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('activity');
                  window.history.replaceState({}, '', url.toString());
                } catch {}
              }} 
              studentId={currentStudentId} 
            />
          </AppErrorBoundary>
        ) : currentView === 'speaking_practice' ? (
          <SpeakingPractice 
            onClose={() => setCurrentView('dashboard')} 
            studentId={currentStudentId}
          />
        ) : currentView === 'structure_mode' ? (
          <StructureMode
            onClose={() => setCurrentView('dashboard')}
            studentId={currentStudentId}
            studentName={progress.studentName}
          />
        ) : currentView === 'verbs_guide' ? (
          <VerbsGuide onBack={() => setCurrentView('dashboard')} />
        ) : currentView === 'verb_arena' ? (
          <VerbArenaGame onBack={() => setCurrentView('dashboard')} />
        ) : currentView === 'vocab_vault' ? (
          <VocabVault
            studentId={currentStudentId}
            studentName={progress.studentName}
            onBack={() => setCurrentView('dashboard')}
          />
        ) : currentView === 'missions' ? (
          <MissionHub
            studentId={currentStudentId || ''}
            studentName={progress.studentName || ''}
            initialMissionClassId={activeMissionParam}
            onBack={() => setCurrentView('dashboard')}
          />
        ) : currentView === 'deep_talk' ? (
          <AppErrorBoundary fallbackMessage="Ocurrió un error en Deep Talk. Puedes reintentar o volver al panel del estudiante." onReset={() => setCurrentView('dashboard')}>
            <DeepTalk
              studentId={currentStudentId}
              studentName={progress.studentName}
              onBack={() => {
                setCurrentView('dashboard');
                try {
                  const url = new URL(window.location.href);
                  url.searchParams.delete('activity');
                  window.history.replaceState({}, '', url.toString());
                } catch {}
              }}
            />
          </AppErrorBoundary>
        ) : (
            <Dashboard 
            completedLessonIds={progress.completedLessons}
            approvedLevelIds={progress.approvedLevelIds || []}
            userLevel={progress.level || 'Nivel Inicial'}
            studentName={progress.studentName}
            studentId={currentStudentId}
            avatarId={progress.avatarId}
            studentType={progress.studentType}
            presentationMode={progress.presentationMode}
            onStartLibraryLesson={handleStartLibraryLesson}
            onFinishClass={handleFinishClass}
            onApproveLevel={handleApproveLevel}
            onToggleClass={handleToggleClass}
            onOpenEntranceAssessment={handleOpenEntranceAssessment}
            onOpenSpeakingPractice={handleOpenSpeakingPractice}
            onOpenStoryDecoder={handleOpenStoryDecoder}
            onOpenStructureMode={handleOpenStructureMode}
            onOpenVerbsGuide={handleOpenVerbsGuide}
            onOpenVocabVault={handleOpenVocabVault}
            onOpenMissions={() => setCurrentView('missions')}
            onOpenDeepTalk={() => setCurrentView('deep_talk')}
          />
        )}
      </Suspense>
      {currentView !== 'missions' && <FloatingControls studentId={currentStudentId} studentName={progress.studentName} />}
      {currentView !== 'missions' && <Suspense fallback={null}><GlobalAiAssistant /></Suspense>}
      {studentNeedingInterests && (
        <Suspense fallback={null}>
          <StudentInterestsModal
            student={studentNeedingInterests}
            isOpen={Boolean(studentNeedingInterests)}
            isFirstTimePrompt={true}
            onClose={() => setStudentNeedingInterests(null)}
            onSaved={(newInterests) => {
              setStudentNeedingInterests((prev) =>
                prev ? { ...prev, interests: newInterests } : null
              );
              setStudentNeedingInterests(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
