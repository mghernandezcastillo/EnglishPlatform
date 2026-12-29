import { lazy, Suspense, useState, useEffect } from 'react';
import { dbAdmin } from '../lib/db';
import { CurriculumLevel, DbStudent, DbGroup, EvaluationRecord, ParentClassRecapRecord } from '../types';
import { Users, UserPlus, BookOpen, CalendarDays, ChevronLeft, LogOut, Save, Target, ExternalLink, RefreshCw, Mic2, Share, MessageCircle, Eye, Clock, Copy } from 'lucide-react';
import { avatars } from '../config';
import { CurriculumView } from './CurriculumView';
import { useCurriculum } from '../hooks/useCurriculum';
import { useBrand } from '../hooks/useBrand';
import { approvedLevelIdsForStudent, levelApprovalMarker, visibleCompletedLessonIds, findMatchingCurriculumLevel } from '../lib/levelApproval';
import { evaluationExamType, evaluationPassed, evaluationPercentage, latestEvaluation, ORAL_PASS_PERCENT, VIRTUAL_PASS_PERCENT } from '../lib/evaluationResults';
import { VirtualEvaluationResult } from './VirtualEvaluationResult';
import { AdminSlideManager } from './admin/AdminSlideManager';
import { ClassWorkshop } from './ClassWorkshop';
import { MissionTeacherTab } from './missions/MissionTeacherTab';
import type { StaffUser } from '../lib/staffAuth';
import { StudentInterestsModal } from './StudentInterestsModal';
import { getInterestById } from '../data/interestVideosCatalog';
import { safeEncodeURIComponent } from '../lib/safeUrl';
import { parentRecapService } from '../lib/parentRecapService';

const AgendaMaven = lazy(() => import('../features/agenda/AgendaMaven'));
const OralQuestionBankView = lazy(() => import('./OralQuestionBankView').then(m => ({ default: m.OralQuestionBankView })));
const ParentRecapModal = lazy(() => import('./ParentRecapModal').then(m => ({ default: m.ParentRecapModal })));

interface TeacherDashboardProps {
  onBack: () => void;
  onEnterAsStudent?: (student: DbStudent) => void;
  staffUser: StaffUser;
  onSignOut: () => Promise<void>;
}

export function TeacherDashboard({ onBack, onEnterAsStudent, staffUser, onSignOut }: TeacherDashboardProps) {
  const [students, setStudents] = useState<DbStudent[]>([]);
  const [groups, setGroups] = useState<DbGroup[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'agenda' | 'students' | 'groups' | 'evaluations' | 'curriculum' | 'cms' | 'settings' | 'workshop' | 'missions'>('agenda');
  const [selectedStudent, setSelectedStudent] = useState<DbStudent | null>(null);
  const [isEditingStudentInfo, setIsEditingStudentInfo] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showStudentInterestsModal, setShowStudentInterestsModal] = useState(false);
  const [isFirstTimeInterestPrompt, setIsFirstTimeInterestPrompt] = useState(false);
  const [questionBankLevel, setQuestionBankLevel] = useState<CurriculumLevel | null>(null);
  const [showParentRecapModal, setShowParentRecapModal] = useState(false);
  const [parentRecapClassId, setParentRecapClassId] = useState('');
  const [studentParentRecaps, setStudentParentRecaps] = useState<ParentClassRecapRecord[]>([]);
  const [loadingParentRecaps, setLoadingParentRecaps] = useState(false);

  const handleOpenStudentCard = (st: DbStudent) => {
    setSelectedStudent(st);
    const hasInterests = Array.isArray(st.interests) && st.interests.length > 0;
    if (!hasInterests) {
      setIsFirstTimeInterestPrompt(true);
      setShowStudentInterestsModal(true);
    } else {
      setIsFirstTimeInterestPrompt(false);
      setShowStudentInterestsModal(false);
    }
  };

  const [isCreatingStudent, setIsCreatingStudent] = useState(false);
  const [newStudent, setNewStudent] = useState({
    name: '',
    avatar_id: 'female',
    level: 'Basic Zero',
    type: 'adulto',
    group_id: '',
    parent_report_enabled: false,
    parent_name: '',
    parent_whatsapp: '',
  });

  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  
  const { brand, saveBrand } = useBrand();
  const [editingBrand, setEditingBrand] = useState(brand);
  const [toast, setToast] = useState<string | null>(null);
  // Curriculum for the currently selected student (only loads when a student is selected)
  const { curriculumLevels: selectedStudentCurrLevels } = useCurriculum(selectedStudent?.type ?? undefined, selectedStudent?.presentation_mode);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    setEditingBrand(brand);
  }, [brand]);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!selectedStudent?.id || !selectedStudent.parent_report_enabled) {
      setStudentParentRecaps([]);
      return;
    }
    let cancelled = false;
    setLoadingParentRecaps(true);
    parentRecapService
      .getRecapsForStudent(selectedStudent.id)
      .then((rows) => {
        if (!cancelled) setStudentParentRecaps(rows);
      })
      .finally(() => {
        if (!cancelled) setLoadingParentRecaps(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedStudent?.id, selectedStudent?.parent_report_enabled]);

  const handleToggleParentReport = async () => {
    if (!selectedStudent) return;
    const nextVal = !selectedStudent.parent_report_enabled;
    const ok = await dbAdmin.updateStudent(selectedStudent.id, { parent_report_enabled: nextVal });
    const updated = { ...selectedStudent, parent_report_enabled: nextVal };
    setSelectedStudent(updated);
    setStudents((curr) => curr.map((s) => (s.id === updated.id ? updated : s)));
    showToast(
      ok
        ? nextVal
          ? '👨‍👩‍👧 Reporte para padres ACTIVADO en este perfil.'
          : 'Reporte para padres desactivado.'
        : 'Actualizado localmente (revisa conexión a Supabase).'
    );
  };

  const loadData = async () => {
    const s = await dbAdmin.getStudents();
    const g = await dbAdmin.getGroups();
    const e = await dbAdmin.getEvaluations();
    setStudents(s);
    setGroups(g);
    setEvaluations(e);
  };

  const handleToggleLevelApproval = async (levelId: string, levelTitle: string, canApprove: boolean) => {
    if (!selectedStudent) return;
    const currentApprovals = approvedLevelIdsForStudent(selectedStudent);
    const isApproved = currentApprovals.includes(levelId);
    if (!isApproved && !canApprove) {
      showToast('Primero deben aprobarse el examen oral y el examen virtual.');
      return;
    }
    const approvedLevels = isApproved
      ? currentApprovals.filter((id) => id !== levelId)
      : [...currentApprovals, levelId];
    const columnUpdated = await dbAdmin.updateStudent(selectedStudent.id, { approved_levels: approvedLevels });
    const targetMarker = levelApprovalMarker(levelId);
    const completedLessons = (selectedStudent.completed_lessons || []).filter((id) => id !== targetMarker);
    if (!columnUpdated && !isApproved) completedLessons.push(targetMarker);
    await dbAdmin.setStudentProgress(selectedStudent.id, completedLessons, false);

    const updatedStudent = {
      ...selectedStudent,
      approved_levels: approvedLevels,
      completed_lessons: Array.from(new Set(completedLessons))
    };

    setSelectedStudent(updatedStudent);
    setStudents((current) => current.map((student) => student.id === updatedStudent.id ? updatedStudent : student));
    showToast(isApproved ? `Aprobación de ${levelTitle} revocada.` : `${levelTitle} aprobado por el tutor.`);
  };

  const handleCreateStudent = async () => {
    if (!newStudent.name) return;
    await dbAdmin.createStudent({
      name: newStudent.name,
      avatar_id: newStudent.avatar_id,
      level: newStudent.level,
      type: newStudent.type,
      group_id: newStudent.group_id || undefined,
      parent_report_enabled: newStudent.parent_report_enabled,
      parent_name: newStudent.parent_name.trim(),
      parent_whatsapp: newStudent.parent_whatsapp.trim(),
      teacher_id: staffUser.role === 'teacher' ? staffUser.id : undefined
    });
    setIsCreatingStudent(false);
    setNewStudent({
      name: '',
      avatar_id: 'female',
      level: 'Basic Zero',
      type: 'adulto',
      group_id: '',
      parent_report_enabled: false,
      parent_name: '',
      parent_whatsapp: '',
    });
    loadData();
  };

  const handleCreateGroup = async () => {
    if (!newGroupName) return;
    await dbAdmin.createGroup(newGroupName, '');
    setIsCreatingGroup(false);
    setNewGroupName('');
    loadData();
  };

  if (selectedStudent) {
    const currLevels = selectedStudentCurrLevels;
    
    // Find matching curriculum level
    const currentLevelObj = findMatchingCurriculumLevel(currLevels, selectedStudent.level) || currLevels[0];
    const hasOralEvaluation = Boolean(currentLevelObj?.oralEvaluation?.length);
    const hasVirtualEvaluation = Boolean(currentLevelObj?.virtualEvaluation?.length);
    const approvedLevelIds = approvedLevelIdsForStudent(selectedStudent);
    const isCurrentLevelApproved = Boolean(currentLevelObj && approvedLevelIds.includes(currentLevelObj.id));
    const visibleCompleted = visibleCompletedLessonIds(selectedStudent.completed_lessons || []);
    const classesCompleted = Boolean(currentLevelObj?.classes.length && currentLevelObj.classes.every((cls) => visibleCompleted.includes(cls.id)));
    const normalizedStudentName = selectedStudent.name.trim().toLowerCase();
    const studentEvaluations = evaluations.filter((evaluation) =>
      evaluation.student_name.trim().toLowerCase() === normalizedStudentName
    );
    const oralResult = currentLevelObj ? latestEvaluation(studentEvaluations, currentLevelObj.id, 'oral') : null;
    const virtualResult = currentLevelObj ? latestEvaluation(studentEvaluations, currentLevelObj.id, 'virtual') : null;
    const oralPassed = currentLevelObj
      ? (!hasOralEvaluation || evaluationPassed(oralResult, 'oral'))
      : false;
    const virtualPassed = currentLevelObj
      ? (!hasVirtualEvaluation || evaluationPassed(virtualResult, 'virtual'))
      : false;
    const examRequirementsMet = classesCompleted && oralPassed && virtualPassed;

    // Calculate student progress
    const isTeenStudent = selectedStudent.type === 'adolescente';
    const activeStudentMode = selectedStudent.presentation_mode || 'studio';
    const allStudentClasses = currLevels.flatMap(l => l.classes);
    const completedClassesCount = allStudentClasses.filter(c => visibleCompleted.includes(c.id)).length;
    const studentProgressPercent = allStudentClasses.length > 0 ? Math.round((completedClassesCount / allStudentClasses.length) * 100) : 0;

    return (
      <div className="min-h-screen bg-slate-50 p-6 md:p-8">
        <div className="max-w-6xl mx-auto">
            {/* Header & Back */}
            <button 
                onClick={() => setSelectedStudent(null)} 
                className="flex items-center gap-2 text-indigo-600 font-bold mb-6 hover:text-indigo-800 transition-colors"
            >
                <ChevronLeft size={20} /> Volver a lista de alumnos
            </button>

            {/* Profile Overview Card */}
            <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-gray-100 mb-8 flex flex-col md:flex-row items-center gap-6 justify-between">
                 {isEditingStudentInfo ? (
                    <div className="w-full flex flex-col gap-4">
                        <div className="flex flex-wrap gap-4 items-center">
                          <div className="flex-1 min-w-[200px]">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                            <input 
                              type="text" 
                              value={selectedStudent.name} 
                              onChange={e => setSelectedStudent({...selectedStudent, name: e.target.value})} 
                              className="w-full px-4 py-2 border rounded-xl"
                            />
                          </div>
                          <div className="flex-1 min-w-[200px]">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Nivel</label>
                            <input 
                              type="text" 
                              value={selectedStudent.level} 
                              onChange={e => setSelectedStudent({...selectedStudent, level: e.target.value})} 
                              className="w-full px-4 py-2 border rounded-xl"
                            />
                          </div>
                          <div className="flex-1 min-w-[200px]">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Tipo de Estudiante</label>
                            <select value={selectedStudent.type || 'adulto'} onChange={e => setSelectedStudent({...selectedStudent, type: e.target.value})} className="w-full px-4 py-2 border rounded-xl bg-white">
                              <option value="adulto">Adulto</option>
                              <option value="adolescente">Adolescente</option>
                              <option value="niño">Niño</option>
                            </select>
                          </div>
                          <div className="flex-1 min-w-[200px]">
                            <label className="block text-sm font-medium text-gray-700 mb-1">Modo Diapositivas (Teens)</label>
                            <select 
                              value={selectedStudent.presentation_mode || 'studio'} 
                              onChange={e => setSelectedStudent({...selectedStudent, presentation_mode: e.target.value as 'studio' | 'classic'})} 
                              className="w-full px-4 py-2 border rounded-xl bg-white font-bold text-indigo-700"
                            >
                              <option value="studio">⚡ Studio Interactivo (Blueprint)</option>
                              <option value="classic">📜 Clásico Tradicional (22 slides)</option>
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-emerald-50/70 border border-emerald-200 p-4 rounded-2xl">
                          <div className="flex items-center justify-between md:justify-start gap-3">
                            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedStudent.parent_report_enabled)}
                                onChange={(e) => setSelectedStudent({ ...selectedStudent, parent_report_enabled: e.target.checked })}
                                className="w-4 h-4 accent-emerald-600 rounded"
                              />
                              <span className="text-sm font-bold text-emerald-950">👨‍👩‍👧 Reporte para Padres</span>
                            </label>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-emerald-900 mb-1">Nombre del Acudiente (Opcional)</label>
                            <input
                              type="text"
                              value={selectedStudent.parent_name || ''}
                              onChange={(e) => setSelectedStudent({ ...selectedStudent, parent_name: e.target.value })}
                              placeholder="Ej: Mamá / Carlos"
                              className="w-full px-3 py-2 border border-emerald-200 rounded-xl bg-white text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-emerald-900 mb-1">WhatsApp del Acudiente (Opcional)</label>
                            <input
                              type="tel"
                              value={selectedStudent.parent_whatsapp || ''}
                              onChange={(e) => setSelectedStudent({ ...selectedStudent, parent_whatsapp: e.target.value })}
                              placeholder="Ej: 300 123 4567"
                              className="w-full px-3 py-2 border border-emerald-200 rounded-xl bg-white text-sm"
                            />
                          </div>
                        </div>
                        <div className="w-full">
                           <label className="block text-sm font-medium text-gray-700 mb-1">Avatar</label>
                           <div className="flex gap-2 bg-slate-50 p-2 rounded-xl overflow-x-auto w-full">
                               {Object.entries(avatars).map(([id, url]) => {
                                  const isSelected = selectedStudent.avatar_id === id;
                                  return (
                                     <button 
                                       key={id} 
                                       onClick={() => setSelectedStudent({...selectedStudent, avatar_id: id})}
                                       className={`w-16 h-16 shrink-0 rounded-full border-2 overflow-hidden transition-all ${isSelected ? 'border-indigo-600 scale-110 shadow-md' : 'border-transparent opacity-70 hover:opacity-100'}`}
                                     >
                                       <img referrerPolicy="no-referrer" src={url} alt={id} className="w-full h-full object-cover" />
                                     </button>
                                  )
                               })}
                           </div>
                        </div>
                        <div className="flex gap-2 mt-2">
                            <button onClick={async () => {
                                await dbAdmin.updateStudent(selectedStudent.id, {
                                    name: selectedStudent.name,
                                    level: selectedStudent.level,
                                    type: selectedStudent.type,
                                    presentation_mode: selectedStudent.presentation_mode || 'studio',
                                    avatar_id: selectedStudent.avatar_id,
                                    parent_report_enabled: Boolean(selectedStudent.parent_report_enabled),
                                    parent_name: (selectedStudent.parent_name || '').trim(),
                                    parent_whatsapp: (selectedStudent.parent_whatsapp || '').trim(),
                                });
                                if (selectedStudent.presentation_mode) {
                                  localStorage.setItem('maven_presentation_mode', selectedStudent.presentation_mode);
                                }
                                setIsEditingStudentInfo(false);
                                loadData();
                                showToast('Información y preferencia de modo actualizadas en Supabase.');
                            }} className="bg-green-500 hover:bg-green-600 text-white px-6 py-2 rounded-xl font-bold transition-colors">
                              Guardar
                            </button>
                            <button onClick={() => {
                                setIsEditingStudentInfo(false);
                                loadData();
                            }} className="bg-gray-100 hover:bg-gray-200 text-gray-600 px-6 py-2 rounded-xl font-bold transition-colors">
                              Cancelar
                            </button>
                        </div>
                     </div>
                  ) : (
                     <div className="w-full flex flex-col md:flex-row items-center gap-6 justify-between">
                         <div className="flex flex-col md:flex-row items-center gap-6">
                             <img referrerPolicy="no-referrer" src={avatars[selectedStudent.avatar_id as keyof typeof avatars] || avatars.female} className="w-24 h-24 rounded-full border-4 border-indigo-50" />
                             <div>
                                 <div className="flex items-center gap-3">
                                    <h1 className="text-3xl font-extrabold text-gray-900">{selectedStudent.name}</h1>
                                    <button onClick={() => setIsEditingStudentInfo(true)} className="text-sm bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full font-bold hover:bg-indigo-100">Editar</button>
                                    <button 
                                       onClick={() => setShowDeleteConfirm(true)} 
                                       className="text-sm bg-red-50 text-red-700 px-3 py-1 rounded-full font-bold hover:bg-red-100"
                                    >
                                       Eliminar
                                    </button>
                                 </div>
                                 {showDeleteConfirm ? (
                                   <div className="flex items-center gap-2 mt-2 bg-red-50 p-2 rounded-lg border border-red-100">
                                     <span className="text-sm text-red-800 font-medium">¿Seguro que deseas eliminarlo?</span>
                                     <button 
                                       onClick={async () => {
                                          await dbAdmin.deleteStudent(selectedStudent.id);
                                          setSelectedStudent(null);
                                          setShowDeleteConfirm(false);
                                          loadData();
                                       }}
                                       className="text-xs font-bold bg-red-600 text-white px-3 py-1.5 rounded-md hover:bg-red-700 transition-colors"
                                     >Sí, eliminar</button>
                                     <button 
                                       onClick={() => setShowDeleteConfirm(false)} 
                                       className="text-xs font-bold bg-gray-200 text-gray-700 px-3 py-1.5 rounded-md hover:bg-gray-300 transition-colors"
                                     >Cancelar</button>
                                   </div>
                                 ) : (
                                 <div className="flex flex-wrap items-center gap-3 mt-2">
                                     <span className="text-sm font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full">{selectedStudent.level}</span>
                                     {selectedStudent.type && <span className="text-sm font-bold text-amber-700 bg-amber-50 px-3 py-1 rounded-full capitalize">{selectedStudent.type}</span>}
                                     {selectedStudent.group_id && <span className="text-sm font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">En grupo</span>}
                                     
                                     {/* Mode Toggle for Teens */}
                                     <div className="inline-flex rounded-full bg-slate-100 p-0.5 border border-slate-200 shadow-inner">
                                       <button
                                         type="button"
                                         onClick={() => handleTogglePresentationMode('studio')}
                                         title="Activar Modo Studio Interactivo (Blueprint con Grammar Studio, Verb Arena, Story Decoder)"
                                         className={`px-3 py-1 text-xs font-black rounded-full transition-all flex items-center gap-1 ${
                                           activeStudentMode === 'studio'
                                             ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-sm'
                                             : 'text-slate-600 hover:text-indigo-600'
                                         }`}
                                       >
                                         <span>⚡ Studio</span>
                                       </button>
                                       <button
                                         type="button"
                                         onClick={() => handleTogglePresentationMode('classic')}
                                         title="Activar Modo Clásico Tradicional (22 Diapositivas tradicionales)"
                                         className={`px-3 py-1 text-xs font-black rounded-full transition-all flex items-center gap-1 ${
                                           activeStudentMode === 'classic'
                                             ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                                             : 'text-slate-600 hover:text-amber-600'
                                         }`}
                                       >
                                         <span>📜 Clásico</span>
                                       </button>
                                     </div>

                                     <button
                                       type="button"
                                       onClick={() => {
                                         setIsFirstTimeInterestPrompt(false);
                                         setShowStudentInterestsModal(true);
                                       }}
                                       className="text-xs font-black text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-300 px-3 py-1 rounded-full transition cursor-pointer flex items-center gap-1"
                                     >
                                       <span>🎯 Gustos ({(selectedStudent.interests || []).length})</span>
                                     </button>

                                     <button
                                       type="button"
                                       onClick={handleToggleParentReport}
                                       title="Habilita el resumen y preguntas para compartir con los padres al final de cada clase"
                                       className={`text-xs font-black px-3 py-1 rounded-full transition cursor-pointer flex items-center gap-1 border ${
                                         selectedStudent.parent_report_enabled
                                           ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700 shadow-sm'
                                           : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                                       }`}
                                     >
                                       <span>👨‍👩‍👧 Padres: {selectedStudent.parent_report_enabled ? 'ON' : 'OFF'}</span>
                                     </button>

                                     {selectedStudent.parent_report_enabled && (
                                       <button
                                         type="button"
                                         onClick={() => setIsEditingStudentInfo(true)}
                                         className={`text-xs font-bold px-3 py-1 rounded-full transition cursor-pointer flex items-center gap-1 border ${
                                           selectedStudent.parent_whatsapp?.trim()
                                             ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                             : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                         }`}
                                       >
                                         <MessageCircle className="w-3.5 h-3.5" />
                                         <span>
                                           {selectedStudent.parent_whatsapp?.trim()
                                             ? selectedStudent.parent_whatsapp
                                             : '+ Agregar WhatsApp acudiente'}
                                         </span>
                                       </button>
                                     )}
                                 </div>
                                 )}
                                 {Array.isArray(selectedStudent.interests) && selectedStudent.interests.length > 0 && (
                                   <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                                     {selectedStudent.interests.map((intId) => {
                                       const meta = getInterestById(intId);
                                       if (!meta) return null;
                                       return (
                                         <span
                                           key={intId}
                                           className="inline-flex items-center gap-1 text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 rounded-full"
                                         >
                                           <span>{meta.emoji}</span>
                                           <span>{meta.label.split('(')[0].trim()}</span>
                                         </span>
                                       );
                                     })}
                                   </div>
                                 )}
                             </div>
                         </div>
                         <div className="flex flex-col gap-2 w-full md:w-auto mt-4 md:mt-0">
                             <button 
                                onClick={() => {
                                  if (selectedStudent.presentation_mode) {
                                    localStorage.setItem('maven_presentation_mode', selectedStudent.presentation_mode);
                                  }
                                  localStorage.setItem('active_student_name', selectedStudent.name);
                                  localStorage.setItem('selected_student_name', selectedStudent.name);
                                  localStorage.setItem('active_student_profile', JSON.stringify(selectedStudent));
                                  onEnterAsStudent && onEnterAsStudent(selectedStudent);
                                }}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-xl transition-all shadow-sm"
                             >
                                Dictar a este alumno
                             </button>
                             <button 
                                onClick={() => {
                                   const url = `${window.location.origin}/?studentId=${selectedStudent.id}&type=${encodeURIComponent(selectedStudent.type || 'adulto')}`;
                                  navigator.clipboard.writeText(url);
                                  showToast('¡Enlace de acceso copiado al portapapeles!');
                               }}
                               className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-2 px-4 rounded-xl transition-all"
                            >
                               Copiar Link de Acceso
                            </button>
                        </div>
                    </div>
                 )}
             </div>

            <div className="mb-6">
                <h2 className="text-2xl font-bold text-gray-800 mb-2">Evaluaciones del Nivel Actual</h2>
                <p className="text-gray-500">Comparte los enlaces para los exámenes del estudiante.</p>
            </div>

            <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 mb-8">
                {currentLevelObj && (hasOralEvaluation || hasVirtualEvaluation) ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Oral Exam Teacher view */}
                        {hasOralEvaluation && (
                            <div className="bg-amber-50 rounded-2xl border border-amber-200 p-6 flex flex-col">
                                <h3 className="font-bold text-amber-900 text-xl mb-4">Examen Oral</h3>
                                <p className="text-amber-800 mb-6 flex-1">
                                    Preguntas predefinidas para evaluar la fluidez y pronunciación de {selectedStudent.name} en el nivel {currentLevelObj.title}.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        sessionStorage.setItem('maven_open_oral_exam', currentLevelObj.id);
                                        localStorage.setItem('active_student_name', selectedStudent.name);
                                        localStorage.setItem('selected_student_name', selectedStudent.name);
                                        localStorage.setItem('active_student_profile', JSON.stringify(selectedStudent));
                                        onEnterAsStudent?.(selectedStudent);
                                    }}
                                    className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-3 font-black text-white shadow-sm transition hover:-translate-y-0.5"
                                >
                                    <Mic2 className="h-5 w-5" />
                                    {classesCompleted ? 'Abrir presentación del examen oral' : 'Presentar examen oral (Vista previa)'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setQuestionBankLevel(currentLevelObj)}
                                    className="mb-2 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-300 bg-white px-4 py-3 font-black text-amber-900 transition hover:bg-amber-100"
                                >
                                    <ExternalLink className="h-5 w-5" /> Abrir banco de preguntas
                                </button>
                                {(() => {
                                    const qText = (currentLevelObj.oralEvaluation || []).map(q => `*${q.topic}*: ${q.question}`).join('\n\n');
                                    const msg = `¡Hola ${selectedStudent.name}! Aquí están las preguntas para practicar tu examen oral de ${currentLevelObj.title}:\n\n${qText}`;
                                    return (
                                        <a
                                            href={`https://wa.me/?text=${safeEncodeURIComponent(msg)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={() => {
                                                navigator.clipboard?.writeText(msg).catch(() => {});
                                                showToast('Preguntas copiadas y abriendo WhatsApp...');
                                            }}
                                            className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-white px-4 py-3 font-bold text-amber-800 transition hover:bg-amber-100 no-underline"
                                        >
                                            <Share className="h-4 w-4" /> Compartir preguntas por WhatsApp
                                        </a>
                                    );
                                })()}
                            </div>
                        )}
                        {hasVirtualEvaluation && (
                            <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-6 flex flex-col">
                                <h3 className="font-bold text-emerald-900 text-xl mb-4">Examen Virtual</h3>
                                <p className="text-emerald-800 mb-6 flex-1">
                                    Examen de opciones múltiples, gramática y dictado en plataforma. La calificación se guardará automáticamente en el panel.
                                </p>
                                <div className="mb-4 max-h-96 overflow-y-auto">
                                  <VirtualEvaluationResult
                                    evaluation={virtualResult}
                                    questions={currentLevelObj.virtualEvaluation || []}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={loadData}
                                  className="mb-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 font-black text-emerald-800 transition hover:bg-emerald-100"
                                >
                                  <RefreshCw className="h-4 w-4" /> Actualizar resultado
                                </button>
                                {(() => {
                                    const url = `${window.location.origin}/?evaluacion=${encodeURIComponent(currentLevelObj?.id || '')}&student=${encodeURIComponent(selectedStudent.name)}&type=${encodeURIComponent(selectedStudent.type || 'adulto')}&studentId=${encodeURIComponent(selectedStudent.id)}`;
                                    const msg = `¡Hola ${selectedStudent.name}! Aquí está tu enlace directo para realizar el examen virtual del nivel ${currentLevelObj?.title}. ¡Mucho éxito!\n\n${url}`;
                                    return (
                                        <a
                                            href={`https://wa.me/?text=${safeEncodeURIComponent(msg)}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={() => {
                                                navigator.clipboard?.writeText(msg).catch(() => {});
                                                showToast('Enlace copiado y abriendo WhatsApp...');
                                            }}
                                            className="block bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 px-4 rounded-xl w-full text-center transition-all no-underline"
                                        >
                                            Enviar Enlace de Examen
                                        </a>
                                    );
                                })()}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="text-gray-500 py-8 text-center text-lg font-medium">No hay evaluaciones configuradas para este nivel aún.</div>
                )}
            </div>

            {currentLevelObj && (
              <div className={`mb-8 rounded-2xl border p-6 ${isCurrentLevelApproved ? 'border-emerald-300 bg-emerald-50' : 'border-amber-300 bg-amber-50'}`}>
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
                  <div>
                    <div className="mb-2 flex items-center gap-2">
                      <Target className={`h-6 w-6 ${isCurrentLevelApproved ? 'text-emerald-700' : 'text-amber-700'}`} />
                      <h3 className={`text-xl font-black ${isCurrentLevelApproved ? 'text-emerald-950' : 'text-amber-950'}`}>
                        Aprobación del nivel
                      </h3>
                    </div>
                    <p className={`max-w-3xl font-medium ${isCurrentLevelApproved ? 'text-emerald-800' : 'text-amber-800'}`}>
                      {isCurrentLevelApproved
                        ? `${currentLevelObj.title} ya fue aprobado por el tutor.`
                        : !classesCompleted
                          ? 'Primero deben completarse todas las clases del nivel.'
                          : !oralPassed
                          ? 'Falta aprobar el examen oral desde la presentación guiada.'
                          : !virtualPassed
                            ? 'El examen oral está aprobado. Falta aprobar el examen virtual.'
                            : 'Ambos exámenes están aprobados. Ya puedes completar formalmente el nivel.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!isCurrentLevelApproved && !examRequirementsMet}
                    onClick={() => handleToggleLevelApproval(currentLevelObj.id, currentLevelObj.title, examRequirementsMet)}
                    className={`min-h-12 shrink-0 rounded-xl px-5 py-3 font-black text-white shadow-sm transition ${isCurrentLevelApproved ? 'bg-slate-600 hover:bg-slate-700' : examRequirementsMet ? 'bg-emerald-600 hover:bg-emerald-700' : 'cursor-not-allowed bg-slate-300'}`}
                  >
                    {isCurrentLevelApproved ? 'Revocar aprobación' : examRequirementsMet ? 'Marcar nivel como completo' : 'Evaluaciones pendientes'}
                  </button>
                </div>
              </div>
            )}

            {selectedStudent.parent_report_enabled && (() => {
              const selectableClasses = currentLevelObj?.classes?.length ? currentLevelObj.classes : allStudentClasses;
              const defaultClsId =
                parentRecapClassId ||
                [...visibleCompleted].reverse().find((id) => selectableClasses.some((c) => c.id === id)) ||
                selectableClasses[0]?.id ||
                '';
              const activeRecapCls = selectableClasses.find((c) => c.id === defaultClsId) || selectableClasses[0];

              return (
                <div className="mb-8 rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm space-y-4">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                        <span>👨‍👩‍👧</span> Reportes para Padres
                      </h2>
                      <p className="text-sm text-slate-500">
                        Envía la tarjeta resumen personalizada de cualquier clase con preguntas para repasar en casa.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <select
                        value={defaultClsId}
                        onChange={(e) => setParentRecapClassId(e.target.value)}
                        className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs sm:text-sm font-bold text-slate-800 max-w-xs"
                      >
                        {selectableClasses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title.split('/')[0].trim()}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!activeRecapCls}
                        onClick={() => {
                          if (activeRecapCls) {
                            setParentRecapClassId(activeRecapCls.id);
                            setShowParentRecapModal(true);
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 px-4 py-2 text-sm font-black text-white shadow-sm cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Preparar y Enviar
                      </button>
                    </div>
                  </div>

                  {loadingParentRecaps ? (
                    <p className="text-xs text-slate-400 font-semibold">Cargando historial…</p>
                  ) : studentParentRecaps.length === 0 ? (
                    <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 px-4 py-3 text-xs font-medium text-slate-500">
                      Aún no has enviado reportes para {selectedStudent.name}. El botón también aparece al final de cada clase.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {studentParentRecaps.slice(0, 6).map((recap) => {
                        const fbVals = Object.values(recap.parent_feedback || {});
                        const greatCount = fbVals.filter((v) => v === 'great').length;
                        const reviewCount = fbVals.filter((v) => v === 'review').length;
                        const recapUrl = `${window.location.origin}/?parentRecap=${recap.id}`;
                        return (
                          <div key={recap.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-black text-slate-900 truncate">
                                  {recap.emoji} {recap.class_title}
                                </p>
                                <p className="text-[11px] font-semibold text-slate-500">
                                  {new Date(recap.created_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                                </p>
                              </div>
                              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold shrink-0 ${recap.viewed_at ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                                {recap.viewed_at ? <><Eye className="w-3 h-3" /> Visto</> : <><Clock className="w-3 h-3" /> Sin abrir</>}
                              </span>
                            </div>
                            {(greatCount > 0 || reviewCount > 0 || recap.parent_comment) && (
                              <div className="text-[11.5px] text-slate-700 space-y-0.5">
                                {(greatCount > 0 || reviewCount > 0) && (
                                  <p className="font-bold">
                                    {greatCount > 0 && <span className="text-emerald-700 mr-2">✅ {greatCount} bien</span>}
                                    {reviewCount > 0 && <span className="text-amber-700">🔁 {reviewCount} repasar</span>}
                                  </p>
                                )}
                                {recap.parent_comment && (
                                  <p className="italic text-slate-600 truncate">“{recap.parent_comment}”</p>
                                )}
                              </div>
                            )}
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(recapUrl).catch(() => {});
                                  showToast('Enlace de la tarjeta copiado.');
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                              >
                                <Copy className="w-3 h-3" /> Copiar link
                              </button>
                              <a
                                href={`${recapUrl}&preview=1`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 no-underline"
                              >
                                <ExternalLink className="w-3 h-3" /> Ver
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showParentRecapModal && activeRecapCls && (
                    <Suspense fallback={null}>
                      <ParentRecapModal
                        isOpen={showParentRecapModal}
                        onClose={() => setShowParentRecapModal(false)}
                        student={{
                          id: selectedStudent.id,
                          name: selectedStudent.name,
                          type: selectedStudent.type,
                          parent_name: selectedStudent.parent_name,
                          parent_whatsapp: selectedStudent.parent_whatsapp,
                        }}
                        cls={{
                          id: activeRecapCls.id,
                          title: activeRecapCls.title,
                          levelLabel: currentLevelObj?.title,
                        }}
                        onStudentParentUpdated={(updates) => {
                          const updated = { ...selectedStudent, ...updates };
                          setSelectedStudent(updated);
                          setStudents((curr) => curr.map((s) => (s.id === updated.id ? updated : s)));
                          showToast('Datos del acudiente guardados.');
                        }}
                        onRecapCreated={(recap) => {
                          setStudentParentRecaps((prev) => [recap, ...prev]);
                        }}
                      />
                    </Suspense>
                  )}
                </div>
              );
            })()}

            <div className="mb-6">
                <h2 className="text-2xl font-bold text-gray-800 mb-4">Otro Material</h2>
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100">
                    <CurriculumView />
                </div>
            </div>

            <StudentInterestsModal
              student={selectedStudent}
              isOpen={showStudentInterestsModal}
              isFirstTimePrompt={isFirstTimeInterestPrompt}
              onClose={() => setShowStudentInterestsModal(false)}
              onSaved={(newInterests) => {
                const updated = { ...selectedStudent, interests: newInterests };
                setSelectedStudent(updated);
                setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
                showToast('Gustos del estudiante guardados en Supabase.');
              }}
            />
            <Suspense fallback={null}>
              {questionBankLevel && (
                <OralQuestionBankView
                  levelId={questionBankLevel.id}
                  levelTitle={questionBankLevel.title}
                  studentType={selectedStudent.type || 'adulto'}
                  studentName={selectedStudent.name}
                  fallbackQuestions={questionBankLevel.oralEvaluation}
                  onClose={() => setQuestionBankLevel(null)}
                />
              )}
            </Suspense>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto py-8 px-4 sm:px-6">
      <button onClick={onBack} className="mb-6 flex items-center gap-2 text-gray-500 hover:text-indigo-600 font-medium">
        <ChevronLeft className="w-5 h-5" /> Volver al Inicio
      </button>

      <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-200 mb-8 flex flex-col items-start gap-6">
        <div className="flex items-center gap-4 w-full justify-between flex-wrap">
           <div className="flex items-center gap-4">
             {brand.logoUrl && <img referrerPolicy="no-referrer" src={brand.logoUrl} alt={brand.name} className="w-12 h-12 object-contain rounded-xl" />}
             <div>
               <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">Panel de Profesor</h1>
               <p className="text-gray-500 mt-1">Gestiona estudiantes, grupos y supervisa su progreso.</p>
             </div>
           </div>
           <div className="flex items-center gap-3">
             <div className="hidden text-right sm:block">
               <p className="text-sm font-black text-slate-900">{staffUser.fullName}</p>
               <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">{staffUser.role === 'admin' ? 'Administrador' : 'Profesor'}</p>
             </div>
             <button onClick={onSignOut} className="flex min-h-11 items-center gap-2 rounded-xl bg-rose-50 px-4 text-sm font-black text-rose-700 transition hover:bg-rose-100">
               <LogOut className="h-4 w-4" /> Cerrar sesión
             </button>
           </div>
        </div>
        <div className="flex flex-wrap gap-4 mt-6 md:mt-0 w-full md:w-auto">
          <button
            onClick={() => setActiveTab('agenda')}
            className={`flex items-center gap-2 px-6 py-3 rounded-xl font-bold transition-all ${activeTab === 'agenda' ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-200' : 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'}`}
          >
            <CalendarDays className="h-5 w-5" /> Agenda Maven
          </button>
          <button 
            onClick={() => setActiveTab('students')}
            className={`px-6 py-3 rounded-xl font-bold transition-all ${activeTab === 'students' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            Estudiantes
          </button>
          <button 
            onClick={() => setActiveTab('groups')}
            className={`px-6 py-3 rounded-xl font-bold transition-all ${activeTab === 'groups' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            Grupos
          </button>
          <button 
            onClick={() => setActiveTab('evaluations')}
            className={`px-6 py-3 rounded-xl font-bold transition-all ${activeTab === 'evaluations' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
            Evaluaciones
          </button>
          <button 
            onClick={() => setActiveTab('curriculum')}
            className={`px-6 py-3 rounded-xl font-bold transition-all ${activeTab === 'curriculum' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
             Material & Exámenes
          </button>
          <button 
            onClick={() => setActiveTab('cms')}
            className={`px-6 py-3 rounded-xl font-bold transition-all flex items-center gap-2 ${activeTab === 'cms' ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' : 'bg-gray-100 text-indigo-700 hover:bg-indigo-50'}`}
          >
            <span>✨ Editor de Diapositivas / CMS</span>
          </button>
          <button 
            onClick={() => setActiveTab('workshop')}
            className={`px-6 py-3 rounded-xl font-bold transition-all flex items-center gap-2 ${activeTab === 'workshop' ? 'bg-violet-600 text-white shadow-lg shadow-violet-600/25' : 'bg-gray-100 text-violet-700 hover:bg-violet-50'}`}
          >
            <span>🔧 Class Workshop</span>
          </button>
          <button 
            onClick={() => setActiveTab('missions')}
            className={`px-6 py-3 rounded-xl font-bold transition-all flex items-center gap-2 ${activeTab === 'missions' ? 'bg-orange-600 text-white shadow-lg shadow-orange-600/25' : 'bg-gray-100 text-orange-700 hover:bg-orange-50'}`}
          >
            <span>🎯 Misiones / Tareas</span>
          </button>
          <button 
            onClick={() => setActiveTab('settings')}
            className={`px-6 py-3 rounded-xl font-bold transition-all ${activeTab === 'settings' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
          >
             Marca & Config
          </button>
        </div>
      </div>

      {activeTab === 'agenda' && (
        <Suspense fallback={<div className="flex min-h-[500px] items-center justify-center"><RefreshCw className="h-8 w-8 animate-spin text-indigo-600" /></div>}>
          <AgendaMaven staffUser={staffUser} />
        </Suspense>
      )}

      {activeTab === 'students' && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Estudiantes Inscritos</h2>
            <button 
              onClick={() => setIsCreatingStudent(!isCreatingStudent)}
              className="bg-indigo-50 text-indigo-700 px-4 py-2 rounded-lg font-semibold flex items-center gap-2 hover:bg-indigo-100 transition-colors"
            >
              <UserPlus className="w-5 h-5" /> Nuevo Estudiante
            </button>
          </div>

          {isCreatingStudent && (
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-indigo-100 mb-6 flex flex-col gap-4">
              <div className="flex flex-col md:flex-row gap-4 items-end">
                <div className="flex-1">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
                  <input type="text" value={newStudent.name} onChange={e => setNewStudent({...newStudent, name: e.target.value})} className="w-full px-4 py-2 border rounded-xl" placeholder="Juan Pérez" />
                </div>
                <div className="w-40">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nivel</label>
                  <select value={newStudent.level} onChange={e => setNewStudent({...newStudent, level: e.target.value})} className="w-full px-4 py-2 border rounded-xl bg-white">
                    <option>Basic Zero</option>
                    <option>A1</option>
                    <option>A2</option>
                    <option>B1</option>
                    <option>B2</option>
                  </select>
                </div>
                <div className="w-40">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Tipo</label>
                  <select value={newStudent.type} onChange={e => setNewStudent({...newStudent, type: e.target.value})} className="w-full px-4 py-2 border rounded-xl bg-white">
                    <option value="adulto">Adulto</option>
                    <option value="adolescente">Adolescente</option>
                    <option value="niño">Niño</option>
                  </select>
                </div>
                <div className="w-48">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Grupo (Opcional)</label>
                  <select value={newStudent.group_id} onChange={e => setNewStudent({...newStudent, group_id: e.target.value})} className="w-full px-4 py-2 border rounded-xl bg-white">
                    <option value="">Sin Grupo</option>
                    {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-emerald-50/70 border border-emerald-200 p-4 rounded-xl items-end">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none pb-2">
                  <input
                    type="checkbox"
                    checked={newStudent.parent_report_enabled}
                    onChange={(e) => setNewStudent({ ...newStudent, parent_report_enabled: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-sm font-bold text-emerald-950">👨‍👩‍👧 Activar Reporte a Padres</span>
                </label>
                <div>
                  <label className="block text-xs font-bold text-emerald-900 mb-1">Nombre Acudiente (Opcional)</label>
                  <input type="text" value={newStudent.parent_name} onChange={e => setNewStudent({...newStudent, parent_name: e.target.value})} className="w-full px-3 py-2 border border-emerald-200 rounded-xl bg-white text-sm" placeholder="Ej: Mamá / Carlos" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-emerald-900 mb-1">WhatsApp Acudiente (Opcional)</label>
                  <input type="tel" value={newStudent.parent_whatsapp} onChange={e => setNewStudent({...newStudent, parent_whatsapp: e.target.value})} className="w-full px-3 py-2 border border-emerald-200 rounded-xl bg-white text-sm" placeholder="Ej: 300 123 4567" />
                </div>
              </div>
              <div className="flex flex-col md:flex-row gap-4 justify-between items-center">
                 <div className="w-full">
                    <label className="block text-sm font-medium text-gray-700 mb-1">Avatar</label>
                    <div className="flex gap-2 bg-slate-50 p-2 rounded-xl overflow-x-auto w-full">
                        {Object.entries(avatars).map(([id, url]) => {
                           // For kids, only show kids avatars, for adults show adult avatars.
                           // Actually, let's just let the teacher choose any avatar
                           const isSelected = newStudent.avatar_id === id;
                           return (
                              <button 
                                key={id} 
                                onClick={() => setNewStudent({...newStudent, avatar_id: id})}
                                className={`w-12 h-12 shrink-0 rounded-full border-2 overflow-hidden transition-all ${isSelected ? 'border-indigo-600 scale-110 shadow-md' : 'border-transparent opacity-70 hover:opacity-100'}`}
                              >
                                <img referrerPolicy="no-referrer" src={url} alt={id} className="w-full h-full object-cover" />
                              </button>
                           )
                        })}
                    </div>
                 </div>
                 <button onClick={handleCreateStudent} className="bg-green-500 hover:bg-green-600 text-white px-8 py-3 rounded-xl font-bold transition-colors w-full md:w-auto mt-4 md:mt-0 whitespace-nowrap">
                   Guardar
                 </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {students.map(st => (
              <div key={st.id} onClick={() => handleOpenStudentCard(st)} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 hover:shadow-md transition-shadow cursor-pointer">
                <div className="flex items-center gap-4 mb-4">
                  <img referrerPolicy="no-referrer" src={avatars[st.avatar_id as keyof typeof avatars] || avatars.female} className="w-16 h-16 rounded-full object-cover border-2 border-indigo-100" />
                  <div>
                    <h3 className="font-bold text-lg text-gray-900">{st.name}</h3>
                    <div className="flex flex-wrap gap-2 mt-1">
                      <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-1 rounded w-max">{st.level}</span>
                      {st.type && <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-1 rounded w-max capitalize">{st.type}</span>}
                      {(!st.interests || st.interests.length === 0) ? (
                        <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-1 rounded w-max">🎯 Elegir gustos</span>
                      ) : (
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded w-max">
                          {st.interests.slice(0, 2).map(id => getInterestById(id)?.emoji || '✨').join(' ')} {st.interests.length} gusto{st.interests.length === 1 ? '' : 's'}
                        </span>
                      )}
                      {st.parent_report_enabled && (
                        <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-1 rounded w-max">👨‍👩‍👧 Padres</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex justify-between items-center text-sm text-gray-500 mt-4 border-t pt-4">
                  <span>Clases completadas: <strong className="text-gray-900">{visibleCompletedLessonIds(st.completed_lessons || []).length}</strong></span>
                  {st.group_id && <span className="flex items-center gap-1"><Users className="w-4 h-4"/> Grupo</span>}
                </div>
              </div>
            ))}
            {students.length === 0 && (
              <div className="col-span-full py-12 text-center text-gray-400 font-medium">No hay estudiantes creados aún.</div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'groups' && (
         <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
           <div className="flex justify-between items-center mb-6">
             <h2 className="text-2xl font-bold text-gray-800">Grupos</h2>
             <button 
               onClick={() => setIsCreatingGroup(!isCreatingGroup)}
               className="bg-indigo-50 text-indigo-700 px-4 py-2 rounded-lg font-semibold flex items-center gap-2 hover:bg-indigo-100 transition-colors"
             >
               <Users className="w-5 h-5" /> Nuevo Grupo
             </button>
           </div>
           
           {isCreatingGroup && (
             <div className="bg-white p-6 rounded-2xl shadow-sm border border-indigo-100 mb-6 flex flex-col md:flex-row gap-4 items-end">
               <div className="flex-1">
                 <label className="block text-sm font-medium text-gray-700 mb-1">Nombre del Grupo</label>
                 <input type="text" value={newGroupName} onChange={e => setNewGroupName(e.target.value)} className="w-full px-4 py-2 border rounded-xl" placeholder="Ej: Kids Básico, Adultos Nocturno" />
               </div>
               <button onClick={handleCreateGroup} className="bg-green-500 hover:bg-green-600 text-white px-6 py-2.5 rounded-xl font-bold transition-colors flex items-center gap-2">
                 <Save className="w-5 h-5" /> Crear
               </button>
             </div>
           )}

           <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
             {groups.map(g => {
               const gStudents = students.filter(s => s.group_id === g.id);
               return (
                 <div key={g.id} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex justify-between items-center">
                   <div>
                     <h3 className="text-xl font-bold text-gray-900">{g.name}</h3>
                     <p className="text-gray-500 text-sm flex items-center gap-2 mt-1">
                       <Users className="w-4 h-4" /> {gStudents.length} Estudiantes
                     </p>
                   </div>
                   <button className="text-indigo-600 font-semibold hover:text-indigo-800">Ver Detalles</button>
                 </div>
               )
             })}
             {groups.length === 0 && (
               <div className="col-span-full py-12 text-center text-gray-400 font-medium">No hay grupos creados aún.</div>
             )}
           </div>
         </div>
      )}

      {activeTab === 'evaluations' && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Resultados de Evaluaciones</h2>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
             {evaluations.length === 0 ? (
                <div className="py-12 text-center text-gray-400 font-medium">No hay evaluaciones completadas aún.</div>
             ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="p-4 font-bold text-gray-600">Estudiante</th>
                      <th className="p-4 font-bold text-gray-600">Nivel Evaluado</th>
                      <th className="p-4 font-bold text-gray-600">Tipo</th>
                      <th className="p-4 font-bold text-gray-600">Puntaje</th>
                      <th className="p-4 font-bold text-gray-600 text-right">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                     {evaluations.map((ev, i) => {
                       const percentage = evaluationPercentage(ev);
                       const examType = evaluationExamType(ev);
                       const passMark = examType === 'oral' ? ORAL_PASS_PERCENT : VIRTUAL_PASS_PERCENT;
                       return (
                         <tr key={ev.id || i} className="border-b border-gray-50 hover:bg-slate-50 transition-colors">
                           <td className="p-4 font-semibold text-gray-900">{ev.student_name}</td>
                           <td className="p-4">
                             <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wide">
                               {ev.level_id}
                             </span>
                           </td>
                           <td className="p-4">
                             <span className={`rounded-full px-3 py-1 text-xs font-black uppercase tracking-wide ${examType === 'oral' ? 'bg-amber-100 text-amber-800' : 'bg-cyan-100 text-cyan-800'}`}>
                               {examType === 'oral' ? 'Oral' : 'Virtual'}
                             </span>
                           </td>
                           <td className="p-4 font-medium text-gray-700">
                             {percentage}%
                           </td>
                           <td className="p-4 text-right">
                             <div className={`font-black text-lg ${percentage >= passMark ? 'text-green-600' : percentage >= 50 ? 'text-amber-500' : 'text-red-500'}`}>
                               {percentage >= passMark ? 'Aprobado' : 'No aprobado'}
                             </div>
                           </td>
                         </tr>
                       )
                     })}
                  </tbody>
                </table>
             )}
          </div>
        </div>
      )}

      {activeTab === 'curriculum' && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
           <CurriculumView />
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Configuración de Marca</h2>
          </div>
          <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100 max-w-2xl">
            <div className="mb-6">
               <label className="block text-sm font-bold text-gray-700 mb-2">Nombre de la Academia</label>
               <input 
                 type="text" 
                 value={editingBrand.name} 
                 onChange={e => setEditingBrand({...editingBrand, name: e.target.value})} 
                 className="w-full px-4 py-3 border-2 border-gray-100 focus:border-indigo-500 rounded-xl outline-none"
               />
            </div>
            <div className="mb-6">
               <label className="block text-sm font-bold text-gray-700 mb-2">URL del Logo (Public / HTTP)</label>
               <div className="flex items-center gap-4">
                 {editingBrand.logoUrl && (
                   <img referrerPolicy="no-referrer" src={editingBrand.logoUrl} alt="Logo Preview" className="w-16 h-16 object-contain border border-gray-200 rounded-xl" />
                 )}
                 <input 
                   type="text" 
                   value={editingBrand.logoUrl} 
                   onChange={e => setEditingBrand({...editingBrand, logoUrl: e.target.value})} 
                   className="flex-1 px-4 py-3 border-2 border-gray-100 focus:border-indigo-500 rounded-xl outline-none"
                 />
               </div>
               <p className="text-xs text-gray-400 mt-2">Puedes subir el logo externamente e indicar aquí el link. O usar un logo local como /logo.jpg</p>
            </div>
            <div className="mb-8 rounded-2xl border border-emerald-100 bg-emerald-50 p-4">
               <p className="font-black text-emerald-800">Acceso protegido con Supabase Auth</p>
               <p className="mt-1 text-sm text-emerald-700">Los profesores ingresan con correo y contraseña. Las sesiones se conservan y se renuevan automáticamente.</p>
            </div>
            <button 
              onClick={() => {
                saveBrand(editingBrand);
                showToast('Configuración guardada correctamente.');
              }}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-8 py-3 rounded-xl flex items-center gap-2 transition-all"
            >
              <Save className="w-5 h-5" />
              Guardar Configuración
            </button>
          </div>
        </div>
      )}

      {activeTab === 'cms' && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
          <AdminSlideManager />
        </div>
      )}

      {activeTab === 'workshop' && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 -mx-4 sm:-mx-6">
          <ClassWorkshop />
        </div>
      )}

      {activeTab === 'missions' && (
        <MissionTeacherTab />
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 bg-gray-900 text-white px-6 py-3 rounded-xl shadow-xl font-medium animate-in slide-in-from-bottom-5">
          {toast}
        </div>
      )}
    </div>
  );
}
