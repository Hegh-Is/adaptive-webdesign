import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AdaptiveOverlayPlugin } from './components/AdaptiveOverlayPlugin';
import { LessonWorkspace } from './components/LessonWorkspace';
import { QuizModule } from './components/QuizModule';
import { ResearchAnalytics } from './components/ResearchAnalytics';
import { ResearchLab } from './components/ResearchLab';
import type {
  AdaptationHistoryEntry,
  AdaptationState,
  AdaptiveProfile,
  AssessmentAnswers,
  SessionRunRecord,
  StudyCondition,
  VisualThemeId,
} from './types/adaptive';
import { applyAdaptiveProfileToDOM } from './utils/localFallback';

type AppTab = 'lessons' | 'quiz' | 'lab' | 'research';

const INITIAL_ADAPTATION: AdaptationState = {
  isActive: false,
  profile: null,
  answers: null,
  source: null,
  modelName: null,
  latencyMs: null,
  calmVariant: 'warm',
  fallbackNotice: null,
  lastUpdatedAt: null,
  history: [],
};

function describeProfileShift(profile: AdaptiveProfile): string {
  const colorMap: Record<AdaptiveProfile['color_scheme'], string> = {
    calm_warm: 'Ֆոն՝ #F4F1EA հակաշողացող թուղթ',
    calm_dark: 'Ֆոն՝ #18181B մուգ հանգիստ',
    standard: 'Ֆոն՝ ստանդարտ (#FFFFFF)',
    high_contrast: 'Ֆոն՝ բարձր կոնտրաստ (+5%)',
  };
  const asideMap: Record<AdaptiveProfile['secondary_blocks'], string> = {
    hidden: 'կողային բլոկները թաքցվեցին',
    default: 'կողային բլոկները՝ ստանդարտ',
    expanded: 'կողային և խորացված բլոկները բացվեցին',
  };
  return `${colorMap[profile.color_scheme]} · ${asideMap[profile.secondary_blocks]}`;
}

const STORAGE_RUNS_KEY = 'ap_session_runs_v1';
const STORAGE_THEME_KEY = 'ap_visual_theme_v1';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('lessons');
  const [studyCondition, setStudyCondition] = useState<StudyCondition>('C');
  const [adaptation, setAdaptation] = useState<AdaptationState>(INITIAL_ADAPTATION);
  const [isPluginModalOpen, setIsPluginModalOpen] = useState(false);
  const [isXaiOpen, setIsXaiOpen] = useState(false);
  const [isAdaptationPulsing, setIsAdaptationPulsing] = useState(false);

  const [visualTheme, setVisualTheme] = useState<VisualThemeId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      const validThemes: VisualThemeId[] = [
        'editorial',
        'warm_paper',
        'midnight_studio',
        'bauhaus_gallery',
      ];
      return saved && validThemes.includes(saved as VisualThemeId)
        ? (saved as VisualThemeId)
        : 'editorial';
    } catch {
      return 'editorial';
    }
  });

  const [sessionRuns, setSessionRuns] = useState<SessionRunRecord[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_RUNS_KEY);
      return raw ? (JSON.parse(raw) as SessionRunRecord[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    applyAdaptiveProfileToDOM(
      adaptation.isActive ? adaptation.profile : null,
      adaptation.calmVariant,
      visualTheme,
    );
  }, [adaptation.isActive, adaptation.profile, adaptation.calmVariant, visualTheme]);

  useEffect(() => {
    if (!adaptation.isActive || !adaptation.lastUpdatedAt) {
      setIsAdaptationPulsing(false);
      return;
    }
    setIsAdaptationPulsing(true);
    const timer = window.setTimeout(() => {
      setIsAdaptationPulsing(false);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [adaptation.isActive, adaptation.lastUpdatedAt]);

  const handleChangeVisualTheme = (theme: VisualThemeId) => {
    setVisualTheme(theme);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore
    }
  };

  const handleApplyProfile = ({
    profile,
    answers,
    source,
    modelName,
    latencyMs,
    fallbackNotice,
  }: {
    profile: AdaptiveProfile;
    answers: AssessmentAnswers;
    source: 'gemini' | 'local_fallback';
    modelName: string | null;
    latencyMs: number;
    fallbackNotice: string | null;
  }) => {
    const now = Date.now();
    setAdaptation((prev) => {
      const entry: AdaptationHistoryEntry = {
        id: `hist-${now}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        action: prev.isActive ? 'updated' : 'activated',
        title: prev.isActive
          ? `Պրոֆիլը թարմացվեց · ${profile.explanation_xai.summary}`
          : `Ադապտացիան միացվեց · ${profile.explanation_xai.summary}`,
        detail: describeProfileShift(profile),
        metrics: `${profile.typography.font_scale}x / ${profile.typography.line_height} · ${profile.typography.max_width_px}px`,
        source,
        latencyMs,
      };
      return {
        ...prev,
        isActive: true,
        profile,
        answers,
        source,
        modelName,
        latencyMs,
        fallbackNotice,
        lastUpdatedAt: now,
        history: [entry, ...prev.history].slice(0, 20),
      };
    });

    try {
      const domain = window.location.hostname || 'webdesign-lab.edu';
      localStorage.setItem(`ap_pref_${domain}`, JSON.stringify(profile));
    } catch {
      // Ignore storage quota errors
    }
  };

  const handleResetProfile = () => {
    const now = Date.now();
    setAdaptation((prev) => {
      if (!prev.isActive) {
        return { ...INITIAL_ADAPTATION, history: prev.history };
      }
      const resetEntry: AdaptationHistoryEntry = {
        id: `hist-${now}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        action: 'reset',
        title: 'Վերականգնում բնօրինակ տեսքի (Reset)',
        detail: 'Վերադարձ բազային ֆոնին և կառուցվածքին · կողային բլոկները վերականգնված են',
        metrics: '1.00x / 1.55 · 1200px',
        source: 'user',
      };
      return {
        ...INITIAL_ADAPTATION,
        history: [resetEntry, ...prev.history].slice(0, 20),
      };
    });
    setIsXaiOpen(false);
    applyAdaptiveProfileToDOM(null, 'warm', visualTheme);
    try {
      const domain = window.location.hostname || 'webdesign-lab.edu';
      localStorage.removeItem(`ap_pref_${domain}`);
    } catch {
      // Ignore
    }
  };

  const handleToggleCalmVariant = () => {
    const now = Date.now();
    setAdaptation((prev) => {
      const nextVariant = prev.calmVariant === 'warm' ? 'dark' : 'warm';
      const entry: AdaptationHistoryEntry = {
        id: `hist-${now}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        action: 'variant',
        title:
          nextVariant === 'dark'
            ? 'Հանգիստ ռեժիմի երանգը փոխվեց Մուգի'
            : 'Հանգիստ ռեժիմի երանգը փոխվեց Տաք թղթի',
        detail:
          nextVariant === 'dark'
            ? 'Ֆոն՝ #18181B մուգ անփայլ երանգ՝ նվազեցնելով էկրանի պայծառությունը'
            : 'Ֆոն՝ #F4F1EA հակաշողացող տաք թուղթ (15.1:1 կոնտրաստ)',
        metrics: prev.profile
          ? `${prev.profile.typography.font_scale}x / ${prev.profile.typography.line_height} · ${prev.profile.typography.max_width_px}px`
          : '1.18x / 1.80 · 740px',
        source: 'user',
      };
      return {
        ...prev,
        calmVariant: nextVariant,
        lastUpdatedAt: now,
        history: [entry, ...prev.history].slice(0, 20),
      };
    });
  };

  const handleChangeCondition = (cond: StudyCondition) => {
    setStudyCondition(cond);
    if (cond === 'A') {
      handleResetProfile();
      setIsPluginModalOpen(false);
    }
  };

  const handleOpenXai = () => {
    setIsPluginModalOpen(false);
    setIsXaiOpen(true);
  };

  const handleRecordRun = (record: SessionRunRecord) => {
    setSessionRuns((prev) => {
      const updated = [record, ...prev];
      try {
        localStorage.setItem(STORAGE_RUNS_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage errors
      }
      return updated;
    });
  };

  const handleClearRuns = () => {
    setSessionRuns([]);
    try {
      localStorage.removeItem(STORAGE_RUNS_KEY);
    } catch {
      // Ignore
    }
  };

  const navItems: { id: AppTab; label: string }[] = [
    { id: 'lessons', label: 'Դասընթացներ' },
    { id: 'quiz', label: 'Թեստավորում' },
    { id: 'lab', label: 'Փորձարարական լաբ' },
    { id: 'research', label: 'Հետազոտություն' },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Host Page Container (#ap-host-root) targeted by Universal DOM & CSS Injector */}
      <div id="ap-host-root" className="flex-1 flex flex-col">
        {/* Strict 3-Zone Top Bar Contract */}
        <header
          className="ap-surface border-b sticky top-0 z-30"
          style={{ borderColor: 'var(--ap-border)' }}
        >
          <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
            {/* Zone 1: Single text element wordmark */}
            <button
              type="button"
              onClick={() => setActiveTab('lessons')}
              className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 bg-transparent border-0 p-0 cursor-pointer text-left"
              style={{ color: 'var(--ap-text-primary)' }}
            >
              ՎեբԴիզայն Լաբ
            </button>

            {/* Zone 2: 4 clean single-line text nav links */}
            <nav
              aria-label="Հիմնական նավիգացիա"
              className="hidden md:flex items-center gap-6 text-sm font-medium"
            >
              {navItems.map((item) => {
                const isCurrent = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`bg-transparent border-0 px-0 py-1 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      isCurrent
                        ? 'font-semibold underline underline-offset-8 decoration-2'
                        : 'ap-text-muted hover:underline underline-offset-8'
                    }`}
                    style={
                      isCurrent
                        ? { color: 'var(--ap-text-primary)', textDecorationColor: 'var(--ap-accent)' }
                        : undefined
                    }
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: 1 primary action */}
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('quiz')}
                className="ap-accent-btn px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Սկսել թեստը
              </button>
            </div>
          </div>

          {/* Mobile compact nav row */}
          <div
            className="md:hidden border-t px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium"
            style={{ borderColor: 'var(--ap-border)' }}
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`bg-transparent border-0 py-1 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id ? 'font-bold underline underline-offset-4' : 'ap-text-muted'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        <div className="flex-1">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'lessons' && (
                <LessonWorkspace
                  adaptation={adaptation}
                  studyCondition={studyCondition}
                  isAdaptationPulsing={isAdaptationPulsing}
                  visualTheme={visualTheme}
                  onChangeVisualTheme={handleChangeVisualTheme}
                  onStartQuiz={() => setActiveTab('quiz')}
                  onOpenPlugin={() => {
                    if (studyCondition === 'A') setStudyCondition('C');
                    setIsXaiOpen(false);
                    setIsPluginModalOpen(true);
                  }}
                  onOpenXai={handleOpenXai}
                />
              )}

              {activeTab === 'quiz' && (
                <QuizModule
                  adaptation={adaptation}
                  studyCondition={studyCondition}
                  isAdaptationPulsing={isAdaptationPulsing}
                  onRecordRun={handleRecordRun}
                  onOpenLab={() => setActiveTab('research')}
                  onOpenXai={handleOpenXai}
                />
              )}

              {activeTab === 'lab' && (
                <ResearchLab
                  studyCondition={studyCondition}
                  onChangeCondition={handleChangeCondition}
                  adaptation={adaptation}
                  sessionRuns={sessionRuns}
                  onClearRuns={handleClearRuns}
                  onOpenPlugin={() => {
                    setIsXaiOpen(false);
                    setIsPluginModalOpen(true);
                  }}
                />
              )}

              {activeTab === 'research' && (
                <ResearchAnalytics
                  sessionRuns={sessionRuns}
                  onGoToQuiz={() => setActiveTab('quiz')}
                  onOpenPlugin={() => {
                    if (studyCondition === 'A') setStudyCondition('C');
                    setIsXaiOpen(false);
                    setIsPluginModalOpen(true);
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <footer
          className="border-t py-6 px-6 text-xs ap-text-muted"
          style={{ borderColor: 'var(--ap-border)' }}
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <span>
              AdaptivePedagogy Extension · Գիտաժողովի ցուցադրական հարթակ · Human-Computer Interaction & Explainable AI
            </span>
            <span>Explicit Opt-in · Shadow DOM Extension · Zero-Surveillance</span>
          </div>
        </footer>
      </div>

      {/* Isolated Shadow DOM AdaptivePedagogy Extension Overlay */}
      <AdaptiveOverlayPlugin
        adaptation={adaptation}
        studyCondition={studyCondition}
        isModalOpen={isPluginModalOpen}
        isXaiOpen={isXaiOpen}
        isAdaptationPulsing={isAdaptationPulsing}
        onOpenModal={() => {
          setIsXaiOpen(false);
          setIsPluginModalOpen(true);
        }}
        onCloseModal={() => setIsPluginModalOpen(false)}
        onToggleXai={() => setIsXaiOpen((v) => !v)}
        onCloseXai={() => setIsXaiOpen(false)}
        onApplyProfile={handleApplyProfile}
        onResetProfile={handleResetProfile}
        onToggleCalmVariant={handleToggleCalmVariant}
      />
    </div>
  );
}
