"use client"

import * as React from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  ChevronDown,
  Layers,
  FileText,
  Play,
  Download,
  ExternalLink,
  Maximize2,
  X,
  RotateCcw,
  CheckCircle2,
  Video,
  Cloud,
  Award,
  ArrowRight,
  Check,
  Square,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  countCourseQuestions,
  normalizeLectureQuizzes,
  type Course,
  type LectureChapter,
  type LectureQuiz,
  type VideoItem,
  type PdfItem,
  type RoadmapItem,
  type QuizQuestion,
} from "@/data/coursesData"
import {
  getCourseMistakes,
  seedMistakesCache,
  recordQuizMistakes,
  clearResolvedMistake,
  clearAllCourseMistakes,
  logQuizAttempt,
  seedQuizHistoryCache,
  getCourseProgress,
  seedProgressCache,
  addStudyTime,
  toggleLectureCompletion,
  markQuizPassed,
  type MistakeQuestionItem,
  type CourseProgressRecord,
} from "@/lib/quizTracker"
import {
  fetchCourseProgress,
  addStudyTimeToDb,
  toggleLectureCompletionInDb,
  markQuizPassedInDb,
  fetchCourseMistakesFromDb,
  upsertMistakesToDb,
  removeMistakesFromDb,
  clearAllCourseMistakesInDb,
  logQuizAttemptToDb,
  fetchCourseQuizAttemptsFromDb,
} from "@/lib/actions/analytics"
import { parseCourseTitle } from "@/lib/utils"
import { QuizAssessmentModal, type ActiveQuizSession } from "./QuizAssessmentModal"
import { MistakeBankModal } from "./MistakeBankModal"

interface CourseStudyViewProps {
  course: Course
  isFreeTrial?: boolean
}

function getEmbedUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null
  let url = rawUrl.trim()

  // 1. If someone pasted an iframe tag, extract the src attribute
  const iframeMatch = url.match(/src=["']([^"']+)["']/)
  if (iframeMatch && iframeMatch[1]) {
    url = iframeMatch[1]
  }

  // 2. Extract YouTube Video ID
  // Supports:
  // - youtube.com/watch?v=...
  // - youtube.com/watch?feature=...&v=...
  // - youtu.be/...
  // - youtube.com/embed/...
  // - youtube.com/v/...
  // - youtube.com/live/...
  // - youtube.com/shorts/...
  // - m.youtube.com/watch?v=...
  const ytMatch = url.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:embed\/|v\/|live\/|shorts\/|watch\?(?:.*&)?v=))([a-zA-Z0-9_-]{11})/i
  )

  const playlistMatch = url.match(/[?&]list=([a-zA-Z0-9_-]+)/)

  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1]
    const listParam = playlistMatch ? `&list=${playlistMatch[1]}` : ""
    // Privacy-enhanced nocookie embed domain for maximum compatibility and minimal bot blocks
    return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&autoplay=0${listParam}`
  }

  // Standalone YouTube playlist
  if (playlistMatch && (url.includes("youtube.com") || url.includes("youtu.be"))) {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${playlistMatch[1]}&rel=0`
  }

  // 3. Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/([^\/]*)\/videos\/|album\/(\d+)\/video\/|)(\d+)/)
  if (vimeoMatch && vimeoMatch[3]) {
    return `https://player.vimeo.com/video/${vimeoMatch[3]}?autoplay=0`
  }

  // 4. Google Drive Preview
  const gdriveMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/)
  if (gdriveMatch && gdriveMatch[1]) {
    return `https://drive.google.com/file/d/${gdriveMatch[1]}/preview`
  }

  // 5. If already an embed/preview URL
  if (url.startsWith("https://") && (url.includes("/embed/") || url.includes("/preview"))) {
    return url
  }

  return null
}

function isDirectVideoFile(url?: string): boolean {
  if (!url) return false
  const clean = url.split("?")[0].toLowerCase()
  return clean.endsWith(".mp4") || clean.endsWith(".webm") || clean.endsWith(".ogg") || clean.endsWith(".m4v")
}

function isOneDriveUrl(url?: string): boolean {
  if (!url) return false
  const lower = url.toLowerCase()
  return (
    lower.includes("1drv.ms") ||
    lower.includes("onedrive.live.com") ||
    lower.includes("sharepoint.com") ||
    lower.includes("office.com") ||
    lower.includes("microsoft.com")
  )
}

function getLectureVideos(lecture: LectureChapter): VideoItem[] {
  if (Array.isArray(lecture.videos) && lecture.videos.length > 0) {
    return lecture.videos
  }
  if (lecture.videoUrl) {
    return [{ id: `${lecture.id}-v1`, title: "فيديو الشرح الأساسي", url: lecture.videoUrl }]
  }
  return []
}

function getLecturePdfs(lecture: LectureChapter): PdfItem[] {
  if (Array.isArray(lecture.pdfs) && lecture.pdfs.length > 0) {
    return lecture.pdfs
  }
  if (lecture.pdfUrl) {
    return [{ id: `${lecture.id}-p1`, title: lecture.pdfName || "سلايدات المحاضرة (PDF)", url: lecture.pdfUrl }]
  }
  return []
}

function getLectureRoadmaps(lecture: LectureChapter): RoadmapItem[] {
  if (Array.isArray(lecture.roadmaps) && lecture.roadmaps.length > 0) {
    return lecture.roadmaps
  }
  return []
}

function getQuizSessionId(lectureId: string, quizId: string): string {
  return `${lectureId}::${quizId}`
}

function scopeQuizQuestions(sessionId: string, questions: QuizQuestion[]): QuizQuestion[] {
  return questions.map((question) => ({
    ...question,
    id: `${sessionId}::${question.id}`,
  }))
}

export function CourseStudyView({ course, isFreeTrial = false }: CourseStudyViewProps) {
  // Course state strictly from database
  const [activeCourse, setActiveCourse] = React.useState<Course>(course)

  React.useEffect(() => {
    setActiveCourse(course)
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("fci_admin_courses")
        localStorage.removeItem("fci_admin_courses_v2")
        localStorage.removeItem("fci_admin_courses_v3")
      } catch {
        // ignore
      }
    }
  }, [course])

  const parsed = parseCourseTitle(activeCourse.title)
  const levelText =
    activeCourse.level === 1
      ? "الفرقة الأولى"
      : activeCourse.level === 2
      ? "الفرقة الثانية"
      : activeCourse.level === 3
      ? "الفرقة الثالثة"
      : "الفرقة الرابعة"

  const semText = activeCourse.semester === 1 ? "الترم الأول" : "الترم الثاني"
  const semesterUrl = `/courses?semester=${activeCourse.semester || 1}`

  // Open/close state for lectures (All lectures start collapsed or clean, NO auto-open video)
  const [openLectures, setOpenLectures] = React.useState<Record<string, boolean>>({})

  // Granular sub-section toggle inside each lecture: video, pdf, notes, topics, roadmap, quiz
  const [openSections, setOpenSections] = React.useState<Record<string, Record<string, boolean>>>({})

  const searchParams = useSearchParams()
  const targetLectureParam = searchParams.get("lecture")

  React.useEffect(() => {
    if (targetLectureParam) {
      const match = activeCourse.lectures.find(
        (l) => l.id === targetLectureParam || l.id.toLowerCase() === targetLectureParam.toLowerCase()
      )
      if (match) {
        setOpenLectures((prev) => ({ ...prev, [match.id]: true }))
        setOpenSections((prev) => ({
          ...prev,
          [match.id]: {
            video: true,
            notes: true,
            topics: true,
          },
        }))
        const vids = getLectureVideos(match)
        if (vids.length > 0) {
          setActiveVideoPerLecture((prev) => ({ ...prev, [match.id]: vids[0].url }))
        }
        setTimeout(() => {
          const el = document.getElementById(`lecture-${match.id}`)
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        }, 300)
      }
    }
  }, [targetLectureParam, activeCourse.lectures])

  const toggleSection = (
    lectureId: string,
    section: "video" | "pdf" | "notes" | "topics" | "roadmap" | "links" | "quiz" | "subchapters"
  ) => {
    setOpenSections((prev) => {
      const current = prev[lectureId] || {}
      // Default is false (closed) for all sections — user must explicitly open
      const currentlyOpen = current[section] !== undefined ? current[section] : false
      return {
        ...prev,
        [lectureId]: {
          ...current,
          [section]: !currentlyOpen,
        },
      }
    })
  }

  const isSectionOpen = (lectureId: string, section: string): boolean => {
    if (openSections[lectureId]?.[section] !== undefined) {
      return openSections[lectureId][section]
    }
    return false
  }

  // Which video is active per lecture
  const [activeVideoPerLecture, setActiveVideoPerLecture] = React.useState<Record<string, string>>({})

  // Roadmap preview modal
  const [previewRoadmap, setPreviewRoadmap] = React.useState<RoadmapItem | null>(null)

  // Per-lecture quiz state
  const [quizAnswers, setQuizAnswers] = React.useState<Record<string, Record<string | number, number>>>({})
  const [quizSubmitted, setQuizSubmitted] = React.useState<Record<string, boolean>>({})

  // Learning Progress & Mistake Bank State – seeded from Supabase on mount
  const [courseProgress, setCourseProgress] = React.useState<CourseProgressRecord>(() => ({
    courseId: activeCourse.id,
    completedLectureIds: [],
    passedQuizLectureIds: [],
    totalStudySeconds: 0,
    lastStudiedAt: 0,
  }))
  const [mistakesList, setMistakesList] = React.useState<MistakeQuestionItem[]>([])
  const [isMistakeBankOpen, setIsMistakeBankOpen] = React.useState(false)
  const [, setIsLoadingAnalytics] = React.useState(true)

  // On mount: load analytics from Supabase and seed local caches
  React.useEffect(() => {
    setIsLoadingAnalytics(true)
    setCourseProgress(getCourseProgress(activeCourse.id))
    setMistakesList(getCourseMistakes(activeCourse.id))
    Promise.all([
      fetchCourseProgress(activeCourse.id),
      fetchCourseMistakesFromDb(activeCourse.id),
      fetchCourseQuizAttemptsFromDb(activeCourse.id, 50),
    ]).then(([dbProgress, dbMistakes, dbAttempts]) => {
      if (dbProgress) {
        seedProgressCache(dbProgress)
        setCourseProgress(dbProgress)
      }
      if (dbMistakes) {
        seedMistakesCache(activeCourse.id, dbMistakes)
        setMistakesList(dbMistakes)
      }
      if (dbAttempts) {
        seedQuizHistoryCache(dbAttempts)
      }
      setIsLoadingAnalytics(false)
    }).catch(() => setIsLoadingAnalytics(false))
  }, [activeCourse.id])

  // Active Study Time Heartbeat (increments study time every 30s while tab is visible)
  // Supabase write happens every 60s to avoid too many round-trips
  const dbSyncAccumRef = React.useRef(0)
  React.useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        addStudyTime(activeCourse.id, 5)
        setCourseProgress(getCourseProgress(activeCourse.id))
        dbSyncAccumRef.current += 5
        // Sync to DB every 60 seconds (12 ticks × 5s)
        if (dbSyncAccumRef.current >= 60) {
          dbSyncAccumRef.current = 0
          addStudyTimeToDb(activeCourse.id, 60).catch(() => {/* silent */})
        }
      }
    }, 5000)

    return () => clearInterval(timer)
  }, [activeCourse.id])

  // Active Dedicated Standalone Quiz Assessment Modal
  const [activeQuizSession, setActiveQuizSession] = React.useState<ActiveQuizSession | null>(null)

  // Live Stopwatch for Active Quiz Session
  React.useEffect(() => {
    if (!activeQuizSession || activeQuizSession.isGraded) return

    const interval = setInterval(() => {
      setActiveQuizSession((prev) => {
        if (!prev || prev.isGraded) return prev
        const nextSeconds = prev.elapsedSeconds + 1

        // Auto submit if time limit reached in mock exam
        if (prev.timeLimitSeconds && nextSeconds >= prev.timeLimitSeconds) {
          handleGradeQuizSession(prev)
          return { ...prev, elapsedSeconds: nextSeconds, isGraded: true }
        }

        return { ...prev, elapsedSeconds: nextSeconds }
      })
    }, 1000)

    return () => clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQuizSession?.isGraded, activeQuizSession?.questions, quizAnswers])

  const handleStartQuizSession = (
    lecture: { id: string; title: string },
    questions: QuizQuestion[],
    options?: {
      quizId?: string
      quizTitle?: string
      isMockExam?: boolean
      isMistakePractice?: boolean
      timeLimitSeconds?: number
    }
  ) => {
    const quizId = options?.quizId || `${lecture.id}-quiz`
    const sessionId = getQuizSessionId(lecture.id, quizId)
    setActiveQuizSession({
      sessionId,
      quizId,
      quizTitle: options?.quizTitle || lecture.title,
      lectureId: lecture.id,
      lectureTitle: lecture.title,
      questions: scopeQuizQuestions(sessionId, questions),
      currentIndex: 0,
      isGraded: false,
      startTime: Date.now(),
      elapsedSeconds: 0,
      isMockExam: options?.isMockExam,
      isMistakePractice: options?.isMistakePractice,
      timeLimitSeconds: options?.timeLimitSeconds,
    })
  }

  const handleReviewQuizSession = (lecture: LectureChapter, quiz: LectureQuiz) => {
    const sessionId = getQuizSessionId(lecture.id, quiz.id)
    setActiveQuizSession({
      sessionId,
      quizId: quiz.id,
      quizTitle: quiz.title,
      lectureId: lecture.id,
      lectureTitle: lecture.title,
      questions: scopeQuizQuestions(sessionId, quiz.questions),
      currentIndex: 0,
      isGraded: true,
      startTime: Date.now(),
      elapsedSeconds: 0,
    })
  }

  const handleGradeQuizSession = (session: ActiveQuizSession) => {
    const currentAnswers = quizAnswers[session.sessionId] || {}
    const { lectureId, questions } = session
    const total = questions.length
    const correct = questions.filter((q) => currentAnswers[q.id] === q.correctIndex).length
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0
    const duration = session.elapsedSeconds
    const lectureTitle = session.lectureTitle
    const attemptId = `attempt-${Date.now()}`

    // 1. Record quiz attempt locally + sync to Supabase
    const attemptRecord = {
      id: attemptId,
      courseId: activeCourse.id,
      lectureId,
      lectureTitle,
      quizId: session.quizId,
      quizTitle: session.quizTitle,
      score: pct,
      totalQuestions: total,
      correctCount: correct,
      durationSeconds: duration,
      timestamp: Date.now(),
      isMockExam: session.isMockExam,
    }
    logQuizAttempt(attemptRecord)
    logQuizAttemptToDb(attemptRecord).catch(() => {/* silent */})

    // 2. Record mistakes locally + sync new mistakes to Supabase, remove resolved ones
    const { newMistakes, resolvedIds } = recordQuizMistakes(
      activeCourse.id,
      lectureId,
      lectureTitle,
      questions,
      currentAnswers
    )
    setMistakesList(getCourseMistakes(activeCourse.id))

    if (newMistakes.length > 0) {
      upsertMistakesToDb(
        activeCourse.id,
        lectureId,
        lectureTitle,
        newMistakes.map((m) => ({
          questionId: m.questionId,
          questionText: m.questionText,
          options: m.options,
          correctIndex: m.correctIndex,
          userSelectedIndex: m.userSelectedIndex,
          explanation: m.explanation,
        }))
      ).catch(() => {/* silent */})
    }
    if (resolvedIds.length > 0) {
      removeMistakesFromDb(activeCourse.id, resolvedIds).catch(() => {/* silent */})
    }

    // 3. Mark quiz passed if >= 60% + sync to Supabase
    if (pct >= 60) {
      markQuizPassed(activeCourse.id, lectureId)
      setCourseProgress(getCourseProgress(activeCourse.id))
      markQuizPassedInDb(activeCourse.id, lectureId).catch(() => {/* silent */})
    }

    setQuizSubmitted((prev) => ({ ...prev, [session.sessionId]: true }))
    setActiveQuizSession((prev) =>
      prev?.sessionId === session.sessionId ? { ...prev, isGraded: true } : prev
    )
  }

  // Course-Wide Mock Exam Generator
  const handleStartCourseMockExam = () => {
    const allQuestions: QuizQuestion[] = []
    activeCourse.lectures.forEach((lec) => {
      normalizeLectureQuizzes(lec).forEach((quiz) => {
        quiz.questions.forEach((question) => {
          allQuestions.push({
            ...question,
            id: `${lec.id}:${quiz.id}:${question.id}`,
            question: `[${lec.title} · ${quiz.title}] ${question.question}`,
          })
        })
      })
    })

    if (allQuestions.length === 0) {
      alert("لا توجد أسئلة كافية في هذا المقرر لإنشاء امتحان مجمع حالياً.")
      return
    }

    // Shuffle and pick up to 25 questions
    const shuffled = [...allQuestions].sort(() => Math.random() - 0.5).slice(0, 25)

    handleStartQuizSession(
      { id: "mock-exam", title: `الامتحان المجمع الشامل: ${activeCourse.title}` },
      shuffled,
      {
        quizId: `${activeCourse.id}-mock-exam`,
        quizTitle: `الامتحان المجمع: ${activeCourse.title}`,
        isMockExam: true,
        timeLimitSeconds: Math.min(30 * 60, shuffled.length * 90),
      }
    )
  }

  // Practice Mistake Questions Only
  const handlePracticeMistakes = () => {
    if (mistakesList.length === 0) return
    const questions: QuizQuestion[] = mistakesList.map((m) => ({
      id: m.questionId,
      question: `[${m.lectureTitle}] ${m.questionText}`,
      options: m.options,
      correctIndex: m.correctIndex,
      explanation: m.explanation,
    }))

    setIsMistakeBankOpen(false)
    handleStartQuizSession(
      { id: "mistake-practice", title: "مراجعة وحل الأسئلة التي أخطأت فيها" },
      questions,
      { quizId: "mistake-bank", quizTitle: "مراجعة الأخطاء", isMistakePractice: true }
    )
  }

  const handleToggleLectureComplete = (lectureId: string) => {
    // Optimistic local update
    toggleLectureCompletion(activeCourse.id, lectureId)
    setCourseProgress(getCourseProgress(activeCourse.id))
    // Persist to Supabase
    toggleLectureCompletionInDb(activeCourse.id, lectureId).catch(() => {/* silent */})
  }

  const toggleLecture = (lectureId: string) => {
    setOpenLectures((prev) => ({
      ...prev,
      [lectureId]: !prev[lectureId],
    }))
  }

  const handleSelectQuizAnswer = (sessionId: string, qId: string | number, optIdx: number) => {
    setQuizAnswers((prev) => ({
      ...prev,
      [sessionId]: {
        ...(prev[sessionId] || {}),
        [qId]: optIdx,
      },
    }))
  }

  const handleResetQuiz = (sessionId: string) => {
    setQuizAnswers((prev) => ({ ...prev, [sessionId]: {} }))
    setQuizSubmitted((prev) => ({ ...prev, [sessionId]: false }))
  }

  const handleSubmitQuiz = (sessionId: string) => {
    if (activeQuizSession?.sessionId === sessionId) {
      handleGradeQuizSession(activeQuizSession)
    }
  }

  // Summary counts
  const totalLecs = activeCourse.lectures.length
  const totalQuestions = countCourseQuestions(activeCourse.lectures)
  const totalVids = activeCourse.lectures.reduce(
    (acc, l) => acc + (l.videos?.length || (l.videoUrl ? 1 : 0)),
    0
  )
  const totalPdfs = activeCourse.lectures.reduce(
    (acc, l) => acc + (l.pdfs?.length || (l.pdfUrl ? 1 : 0)),
    0
  )

  return (
    <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-6 sm:space-y-8 text-start" dir="rtl">
      {/* 1. Top Bar: Breadcrumb + Colorful Exit to All Courses Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border/50">
        <nav className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-muted-foreground flex-wrap">
          <Link href="/" className="hover:text-foreground transition-colors">
            الرئيسية
          </Link>
          <span>/</span>
          <Link href="/courses" className="hover:text-foreground transition-colors">
            المقررات الدراسية
          </Link>
          <span>/</span>
          <Link href={semesterUrl} className="hover:text-foreground transition-colors font-semibold">
            {semText}
          </Link>
          <span>/</span>
          <span className="text-foreground font-bold truncate max-w-[150px] sm:max-w-none">{parsed.ar}</span>
        </nav>

        <Link
          href={semesterUrl}
          className="group inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold text-primary-foreground bg-primary hover:brightness-110 transition-colors cursor-pointer"
        >
          <ArrowRight className="size-4 rtl:rotate-0 rotate-180 group-hover:-translate-x-1 transition-transform" />
          <span>العودة لمواد {semText}</span>
        </Link>
      </div>

      {/* Free Trial Banner */}
      {isFreeTrial && (
        <div className="p-4 sm:p-5 rounded-2xl bg-success/10 border border-success/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-success/15 text-success flex items-center justify-center shrink-0">
              <CheckCircle2 className="size-5" />
            </div>
            <div className="space-y-0.5">
              <h4 className="text-xs sm:text-sm font-black text-success">
                مقرر متاح للتجربة المجانية
              </h4>
              <p className="text-[11px] sm:text-xs text-muted-foreground leading-relaxed">
                أنت الآن تتصفح مقرر الإلكترونيات كنسخة تجريبية كاملة. لتفعيل باقي مقررات الفصل الدراسي بـ 30 جنيه فقط.
              </p>
            </div>
          </div>

          <Link
            href={semesterUrl}
            className="shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-xs transition-colors shadow-sm"
          >
            <span>استعراض باقي مواد {semText}</span>
          </Link>
        </div>
      )}

      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <h1 className="text-xl sm:text-2xl font-black text-foreground leading-snug">
              {parsed.ar}
            </h1>
            {parsed.en && (
              <p dir="ltr" className="text-xs font-mono text-muted-foreground text-start">
                {parsed.en}
              </p>
            )}
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed max-w-3xl">
              {activeCourse.description}
            </p>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-start gap-2 shrink-0">
            <span dir="ltr" className="font-mono font-bold text-sm text-primary">
              {activeCourse.code}
            </span>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span>{levelText}</span>
              <span aria-hidden="true">·</span>
              <span>{semText}</span>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-border pt-4 text-center">
          <div>
            <dt className="text-[11px] text-muted-foreground">المحاضرات</dt>
            <dd className="font-mono font-bold text-foreground">{totalLecs}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">الأسئلة</dt>
            <dd className="font-mono font-bold text-foreground">{totalQuestions}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">الفيديوهات</dt>
            <dd className="font-mono font-bold text-foreground">{totalVids}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-muted-foreground">ملفات PDF</dt>
            <dd className="font-mono font-bold text-foreground">{totalPdfs}</dd>
          </div>
        </dl>
      </section>

      {/* 3. Lectures List (Clean, Structured, NOT Dumped Open) */}
      <div className="space-y-3 sm:space-y-4">
        <div className="flex items-center justify-between pb-1">
          <h2 className="text-base sm:text-xl font-black text-foreground flex items-center gap-2">
            <span>محاضرات المنهج ({totalLecs})</span>
          </h2>
          <span className="text-[10px] sm:text-xs text-muted-foreground">اختر المحاضرة لفتح محتواها</span>
        </div>

        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 sm:px-4">
          <h2 className="text-xs sm:text-sm font-bold text-foreground">الاختبار والمراجعة</h2>
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              onClick={handleStartCourseMockExam}
              className="h-9 px-3.5 rounded-lg font-bold text-xs gap-1.5 cursor-pointer"
            >
              <span>امتحان مجمع على المادة</span>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsMistakeBankOpen(true)}
              className={`h-9 px-3 rounded-lg font-bold text-xs gap-1.5 cursor-pointer ${
                mistakesList.length > 0
                  ? "border-rose-500/40 text-rose-500 hover:bg-rose-500/10"
                  : "text-muted-foreground"
              }`}
            >
              <span>بنك مراجعة أخطائي</span>
              {mistakesList.length > 0 && (
                <span className="size-4.5 rounded-full bg-rose-500 text-white text-[10px] font-mono font-black flex items-center justify-center">
                  {mistakesList.length}
                </span>
              )}
            </Button>
          </div>
        </section>

        {activeCourse.lectures.length === 0 ? (
          <div className="p-8 sm:p-12 text-center rounded-2xl border border-dashed border-border bg-card/60 space-y-2">
            <Layers className="size-8 text-muted-foreground mx-auto" />
            <h3 className="font-bold text-xs sm:text-sm text-foreground">المحاضرات قيد الرفع والاعتماد</h3>
            <p className="text-[11px] text-muted-foreground">سيتم إضافة المحاضرات والملفات قريباً.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card divide-y divide-border">
            {activeCourse.lectures.map((lecture, lecIdx) => {
              const isOpen = !!openLectures[lecture.id]
              const videos = getLectureVideos(lecture)
              const pdfs = getLecturePdfs(lecture)
              const roadmaps = getLectureRoadmaps(lecture)
              const links = lecture.links || []
              const lectureQuizzes = normalizeLectureQuizzes(lecture).filter(
                (quiz) => quiz.questions.length > 0
              )
              const submittedQuizCount = lectureQuizzes.filter(
                (quiz) => quizSubmitted[getQuizSessionId(lecture.id, quiz.id)]
              ).length

              const activeVidUrl = activeVideoPerLecture[lecture.id]
              const activeVidObj = videos.find((v) => v.url === activeVidUrl)
              const embedUrl = activeVidUrl ? getEmbedUrl(activeVidUrl) : null
              const isDirectVideo = activeVidUrl ? isDirectVideoFile(activeVidUrl) : false

              // Doctor notes in topics
              const doctorNotes = lecture.topics
                ?.filter((t) => t.doctorNote && t.doctorNote.trim().length > 0)
                .map((t) => ({ title: t.title, note: t.doctorNote as string }))

              return (
                <div
                  key={lecture.id || lecIdx}
                  id={`lecture-${lecture.id}`}
                  className="bg-transparent transition-colors duration-200"
                >
                  <div
                    onClick={() => toggleLecture(lecture.id)}
                    className={`p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                      isOpen ? "bg-accent/70" : "bg-transparent hover:bg-muted/70"
                    }`}
                  >
                    <div className="space-y-1.5 min-w-0 flex-1 text-start">
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-flex items-center justify-center size-7 rounded-lg text-[11px] font-black shrink-0 ${
                            isOpen
                              ? "bg-primary text-primary-foreground"
                              : "border border-border text-muted-foreground"
                          }`}
                        >
                          {lecture.number || lecIdx + 1}
                        </span>
                        <h3 className="text-sm sm:text-base md:text-lg font-bold text-foreground leading-snug truncate">
                          {lecture.title}
                        </h3>
                      </div>

                      {lecture.summary ? (
                        <p className="text-xs sm:text-sm text-muted-foreground line-clamp-1">
                          {lecture.summary}
                        </p>
                      ) : lecture.topics && lecture.topics.length > 0 ? (
                        <p className="text-xs sm:text-sm text-muted-foreground line-clamp-1">
                          {lecture.topics.map((t) => t.title).join(" ، ")}
                        </p>
                      ) : null}
                    </div>

                    <div className="shrink-0 flex items-center gap-2">
                      {/* Checkmark Completion Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleToggleLectureComplete(lecture.id)
                        }}
                        className={`px-2.5 py-1 rounded-xl text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          courseProgress.completedLectureIds.includes(lecture.id)
                            ? "bg-primary text-primary-foreground"
                            : "border border-border text-muted-foreground hover:bg-muted"
                        }`}
                        title={
                          courseProgress.completedLectureIds.includes(lecture.id)
                            ? "محاضرة مكتملة"
                            : "تحديد المحاضرة كمكتملة"
                        }
                      >
                        {courseProgress.completedLectureIds.includes(lecture.id) ? (
                          <>
                            <Check className="size-3.5 stroke-[3]" />
                            <span className="hidden sm:inline">مكتملة</span>
                          </>
                        ) : (
                          <>
                            <Square className="size-3.5" />
                            <span className="hidden sm:inline">إتمام</span>
                          </>
                        )}
                      </button>

                      <div
                        className={`size-9 sm:size-10 rounded-full bg-muted text-muted-foreground flex items-center justify-center transition-transform duration-200 ${
                          isOpen ? "rotate-180 bg-accent text-accent-foreground" : ""
                        }`}
                      >
                        <ChevronDown className="size-5 stroke-[2.5]" />
                      </div>
                    </div>
                  </div>

                  {/* Lecture Content (Sub-sections: NOT open all together!) */}
                  {isOpen && (
                    <div className="p-3 sm:p-4 space-y-3 bg-muted/40 border-t border-border animate-in slide-in-from-top-1 duration-150">
                      {/* Sub-item 0: شباتر ووحدات المحاضرة الفرعية */}
                      {lecture.subChapters && lecture.subChapters.length > 0 && (
                        <div className="space-y-2">
                          <div
                            onClick={() => toggleSection(lecture.id, "subchapters")}
                            className="bg-muted/50 hover:bg-muted border border-border rounded-xl px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                                شباتر وأقسام المحاضرة ({lecture.subChapters.length})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground shrink-0">
                              <span>{isSectionOpen(lecture.id, "subchapters") ? "إخفاء" : "عرض"}</span>
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isSectionOpen(lecture.id, "subchapters") ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </div>

                          {isSectionOpen(lecture.id, "subchapters") && (
                            <div className="space-y-3 pt-1 animate-in fade-in-50 duration-150">
                              {lecture.subChapters.map((sub, sIdx) => {
                                return (
                                  <div
                                    key={sub.id || sIdx}
                                    className="p-3.5 sm:p-4 rounded-xl border border-border/80 bg-card/70 space-y-2.5 text-start"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="space-y-0.5 min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                          <span className="size-5 rounded-md bg-primary/10 text-primary text-[10px] font-black flex items-center justify-center shrink-0">
                                            {sub.order || sIdx + 1}
                                          </span>
                                          <h4 className="text-xs sm:text-sm font-bold text-foreground truncate">
                                            {sub.title}
                                          </h4>
                                        </div>
                                        {sub.summary && (
                                          <p className="text-[11px] text-muted-foreground leading-relaxed pt-0.5">
                                            {sub.summary}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    {/* Sub-Chapter Media Actions */}
                                    <div className="flex items-center gap-2 flex-wrap pt-1">
                                      {sub.videoUrl && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveVideoPerLecture((prev) => ({
                                              ...prev,
                                              [lecture.id]: sub.videoUrl!,
                                            }))
                                            if (!isSectionOpen(lecture.id, "video")) {
                                              toggleSection(lecture.id, "video")
                                            }
                                          }}
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-success/10 hover:bg-success/15 text-success border border-success/30 text-xs font-bold transition-all cursor-pointer"
                                        >
                                          <Play className="size-3" />
                                          <span>فيديو الشرح</span>
                                        </button>
                                      )}

                                      {sub.pdfUrl && (
                                        <a
                                          href={sub.pdfUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-warning/10 hover:bg-warning/15 text-warning-foreground border border-warning/30 text-xs font-bold transition-all"
                                        >
                                          <FileText className="size-3" />
                                          <span>{sub.pdfName || "سلايدات الشابتر (PDF)"}</span>
                                          <ExternalLink className="size-2.5" />
                                        </a>
                                      )}

                                      {sub.quiz && sub.quiz.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleStartQuizSession(
                                              { id: sub.id, title: `${lecture.title} - ${sub.title}` },
                                              sub.quiz!,
                                              {
                                                quizId: `sub-${sub.id}`,
                                                quizTitle: sub.title,
                                              }
                                            )
                                          }
                                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary border border-primary/30 text-xs font-bold transition-all cursor-pointer"
                                        >
                                          <span>كويز الشابتر ({sub.quiz.length} أسئلة)</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )}
                      {/* Sub-item 1: الشرح والفيديوهات (NO AUTOPLAY & NO FRAME BEFORE SELECTION!) */}
                      {videos.length > 0 && (
                        <div className="space-y-2">
                          {/* Section Header Bar */}
                          <div
                            onClick={() => toggleSection(lecture.id, "video")}
                            className="bg-muted/50 hover:bg-muted border border-border rounded-xl px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                                الشرح
                              </span>
                              <span className="text-[10px] sm:text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                                {videos.length}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground shrink-0">
                              <span>{isSectionOpen(lecture.id, "video") ? "إخفاء" : "عرض"}</span>
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isSectionOpen(lecture.id, "video") ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </div>

                          {/* Section Content */}
                          {isSectionOpen(lecture.id, "video") && (
                            <div className="space-y-3 pt-1 animate-in fade-in-50 duration-150">
                              {/* CONDITIONAL VIDEO PLAYER: ONLY SHOWN IF A VIDEO HAS BEEN CLICKED! */}
                              {activeVidUrl && (
                                <div className="rounded-2xl border border-sky-500/40 bg-black overflow-hidden shadow-2xl">
                                  <div className="bg-[#0b1426] px-4 py-2.5 border-b border-sky-500/30 flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="size-2 rounded-full bg-sky-400 animate-ping" />
                                      <span className="text-xs sm:text-sm font-bold text-white truncate">
                                        {activeVidObj?.title || "مشغل الفيديو"}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setActiveVideoPerLecture((prev) => ({ ...prev, [lecture.id]: "" }))
                                      }
                                      className="text-xs text-slate-300 hover:text-white bg-white/10 hover:bg-rose-500/80 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                                    >
                                      <span>إغلاق المشغل</span>
                                      <X className="size-3.5" />
                                    </button>
                                  </div>
                                  <div className="relative aspect-video w-full bg-black">
                                    {embedUrl ? (
                                      <iframe
                                        key={activeVidUrl}
                                        src={embedUrl}
                                        title={activeVidObj?.title || lecture.title}
                                        className="w-full h-full border-0"
                                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                        allowFullScreen
                                        loading="lazy"
                                      />
                                    ) : isDirectVideo ? (
                                      <video
                                        key={activeVidUrl}
                                        src={activeVidUrl}
                                        controls
                                        className="w-full h-full bg-black"
                                        controlsList="nodownload"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3 bg-register-surface text-register-text">
                                        <Video className="size-10 text-register-blue" />
                                        <div className="space-y-1 max-w-sm">
                                          <h5 className="text-xs sm:text-sm font-bold">{activeVidObj?.title || lecture.title}</h5>
                                          <p className="text-[11px] text-muted-foreground">
                                            لم نتمكن من تضمين مشغل الفيديو مباشرة داخل الصفحة.
                                          </p>
                                        </div>
                                        <a
                                          href={activeVidUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition-all shadow-md"
                                        >
                                          <span>مشاهدة الفيديو على الرابط المباشر</span>
                                          <ExternalLink className="size-3.5" />
                                        </a>
                                      </div>
                                    )}
                                  </div>

                                  {/* In-App Consumable Lesson Content / Fallback Viewer */}
                                  <div className="p-3.5 sm:p-4 bg-muted/40 border-t border-border space-y-2 text-start">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <div className="flex items-center gap-1.5 text-xs font-bold text-accent-foreground">
                                        <FileText className="size-3.5" />
                                        <span>شرح وتلخيص المحاضرة (محتوى الدرس التفاعلي)</span>
                                      </div>
                                      {activeVidUrl && (
                                        <a
                                          href={activeVidUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[11px] font-bold text-accent-foreground hover:text-foreground bg-accent/60 hover:bg-accent border border-border px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1"
                                        >
                                          <span>مشاهدة على YouTube</span>
                                          <ExternalLink className="size-3" />
                                        </a>
                                      )}
                                    </div>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                      {lecture.summary || "محتوى وشرح هذه المحاضرة متاح بالكامل ومطابق لمقرر كلية الحاسبات والمعلومات."}
                                    </p>
                                    {lecture.topics && lecture.topics.length > 0 && (
                                      <div className="pt-1 flex flex-wrap gap-1.5">
                                        {lecture.topics.map((t, idx) => (
                                          <span
                                            key={idx}
                                            className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-muted text-foreground border border-border"
                                          >
                                            • {t.title}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}

                              {/* Vertical Video List Matching User Screenshot */}
                              <div className="space-y-2">
                                {videos.map((v, vIdx) => {
                                  const isActive = activeVidUrl === v.url
                                  return (
                                    <div
                                      key={v.id || vIdx}
                                      onClick={() =>
                                        setActiveVideoPerLecture((prev) => ({ ...prev, [lecture.id]: v.url }))
                                      }
                                      className={`group px-4 py-3 sm:py-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                                        isActive
                                          ? "bg-primary/10 border-primary ring-1 ring-primary/30 shadow-md"
                                          : "bg-card hover:bg-muted border-border hover:border-primary/40"
                                      }`}
                                    >
                                      {/* Title on the right (RTL) */}
                                      <div className="flex items-center gap-2.5 min-w-0 flex-1 text-start">
                                        <h6
                                          className={`text-xs sm:text-sm font-semibold truncate transition-colors ${
                                            isActive ? "text-primary font-bold" : "text-foreground group-hover:text-primary"
                                          }`}
                                        >
                                          {v.title || `فيديو ${vIdx + 1}`}
                                        </h6>
                                      </div>

                                      {/* Circular Play Button on the left */}
                                      <div className="shrink-0 flex items-center gap-2">
                                        <div
                                          className={`size-8 rounded-full flex items-center justify-center transition-all ${
                                            isActive
                                              ? "bg-primary text-primary-foreground shadow-md scale-105"
                                              : "bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground"
                                          }`}
                                        >
                                          <Play className="size-3.5 fill-current ms-0.5" />
                                        </div>
                                        {v.url && (
                                          <a
                                            href={v.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={(e) => e.stopPropagation()}
                                            className="size-7 rounded-lg bg-muted hover:bg-primary/10 text-muted-foreground hover:text-primary border border-border flex items-center justify-center transition-colors"
                                            title="مشاهدة على YouTube في نافذة جديدة"
                                          >
                                            <ExternalLink className="size-3" />
                                          </a>
                                        )}
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Lecture quizzes */}
                      {lectureQuizzes.length > 0 && (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => toggleSection(lecture.id, "quiz")}
                            aria-expanded={isSectionOpen(lecture.id, "quiz")}
                            className="w-full bg-muted/30 hover:bg-muted/50 border border-border rounded-xl px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                                اختبارات المحاضرة
                              </span>
                              <span className="text-[10px] sm:text-xs font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                                {lectureQuizzes.length} اختبارات
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground shrink-0">
                              {submittedQuizCount > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-primary/10 text-primary">
                                  {submittedQuizCount} مكتمل
                                </span>
                              )}
                              <div className="flex items-center gap-1">
                                <span>{isSectionOpen(lecture.id, "quiz") ? "إخفاء" : "عرض"}</span>
                                <ChevronDown
                                  className={`size-4 transition-transform duration-200 ${
                                    isSectionOpen(lecture.id, "quiz") ? "rotate-180" : ""
                                  }`}
                                />
                              </div>
                            </div>
                          </button>

                          {isSectionOpen(lecture.id, "quiz") && (
                            <div className="space-y-3 animate-in fade-in-50 duration-150">
                              {lectureQuizzes.map((quiz) => {
                                const sessionId = getQuizSessionId(lecture.id, quiz.id)
                                const questions = scopeQuizQuestions(sessionId, quiz.questions)
                                const answers = quizAnswers[sessionId] || {}
                                const isSubmitted = !!quizSubmitted[sessionId]
                                const correctCount = isSubmitted
                                  ? questions.filter((question) => answers[question.id] === question.correctIndex).length
                                  : 0
                                const score = questions.length
                                  ? Math.round((correctCount / questions.length) * 100)
                                  : 0

                                return (
                                  <article
                                    key={quiz.id}
                                    className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-3"
                                  >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                      <div className="space-y-1 text-start">
                                        <h4 className="text-sm sm:text-base font-bold text-foreground">
                                          {quiz.title}
                                        </h4>
                                        <p className="text-xs text-muted-foreground">
                                          {questions.length} سؤال
                                        </p>
                                      </div>
                                      <div className="flex flex-col sm:flex-row gap-2">
                                        {isSubmitted ? (
                                          <>
                                            <Button
                                              onClick={() => handleReviewQuizSession(lecture, quiz)}
                                              variant="outline"
                                              className="h-10 gap-1.5 text-xs font-bold"
                                            >
                                              <Award className="size-4" />
                                              <span>مراجعة النتيجة</span>
                                            </Button>
                                            <Button
                                              onClick={() => {
                                                handleResetQuiz(sessionId)
                                                handleStartQuizSession(lecture, quiz.questions, {
                                                  quizId: quiz.id,
                                                  quizTitle: quiz.title,
                                                })
                                              }}
                                              variant="outline"
                                              className="h-10 gap-1.5 text-xs font-bold"
                                            >
                                              <RotateCcw className="size-3.5" />
                                              <span>إعادة الاختبار</span>
                                            </Button>
                                          </>
                                        ) : (
                                          <Button
                                            onClick={() =>
                                              handleStartQuizSession(lecture, quiz.questions, {
                                                quizId: quiz.id,
                                                quizTitle: quiz.title,
                                              })
                                            }
                                            className="h-10 gap-1.5 text-xs font-bold"
                                          >
                                            بدء الاختبار
                                          </Button>
                                        )}
                                      </div>
                                    </div>

                                    {isSubmitted && (
                                      <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                                        <span className="text-muted-foreground">
                                          النتيجة: {correctCount} من {questions.length}
                                        </span>
                                        <span className="font-mono font-bold text-primary">
                                          {score}%
                                        </span>
                                      </div>
                                    )}
                                  </article>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Sub-item 3: ما ورد في امتحانات سابقة ونقاط التركيز */}
                      {doctorNotes && doctorNotes.length > 0 && (
                        <div className="space-y-2">
                          {/* Section Header Bar */}
                          {/* Section Header Bar */}
                          <div
                            onClick={() => toggleSection(lecture.id, "notes")}
                            className="bg-muted/50 hover:bg-muted border border-border rounded-xl px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                                ما ورد في امتحانات سابقة ونقاط التركيز
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground shrink-0">
                              <span>{isSectionOpen(lecture.id, "notes") ? "إخفاء" : "عرض"}</span>
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isSectionOpen(lecture.id, "notes") ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </div>

                          {isSectionOpen(lecture.id, "notes") && (
                            <div className="rounded-xl border border-warning/30 bg-warning/10 p-3.5 sm:p-4 space-y-2.5 text-start animate-in fade-in-50 duration-150">
                              <div className="flex items-center gap-1.5 text-warning-foreground font-bold text-xs">
                                <span>توجيهات ونقاط تركيز الدكتور في الامتحانات السابقة:</span>
                              </div>
                              <div className="space-y-2 ps-2 sm:ps-4">
                                {doctorNotes.map((dn, dnIdx) => (
                                  <div
                                    key={dnIdx}
                                    className="text-xs text-foreground font-medium leading-relaxed bg-card p-2.5 rounded-lg border border-warning/20"
                                  >
                                    <strong className="text-warning-foreground block sm:inline">• {dn.title}: </strong>
                                    <span>{dn.note}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Sub-item 4: سلايدات ومذكرات الـ PDF */}
                      {pdfs.length > 0 && (
                        <div className="space-y-2">
                          {/* Section Header Bar */}
                          <div
                            onClick={() => toggleSection(lecture.id, "pdf")}
                            className="bg-muted/50 hover:bg-muted border border-border rounded-xl px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                                سلايدات ومذكرات الـ PDF
                              </span>
                              <span className="text-[10px] sm:text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                                {pdfs.length}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground shrink-0">
                              <span>{isSectionOpen(lecture.id, "pdf") ? "إخفاء" : "عرض"}</span>
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isSectionOpen(lecture.id, "pdf") ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </div>

                          {isSectionOpen(lecture.id, "pdf") && (
                            <div className="p-3 sm:p-4 rounded-xl border border-border bg-muted/40 space-y-2.5 animate-in fade-in-50 duration-150">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {pdfs.map((pdf, pIdx) => {
                                  const isOneDrive = isOneDriveUrl(pdf.url)
                                  return (
                                    <div
                                      key={pdf.id || pIdx}
                                      className="p-3 rounded-xl border border-border bg-card hover:border-warning/50 transition-all flex flex-col justify-between gap-2"
                                    >
                                      <div className="flex items-start gap-2.5 min-w-0">
                                        <div className="size-8 rounded-lg bg-warning/10 text-warning-foreground flex items-center justify-center shrink-0 mt-0.5">
                                          {isOneDrive ? (
                                            <Cloud className="size-4 text-accent-foreground" />
                                          ) : (
                                            <FileText className="size-4" />
                                          )}
                                        </div>
                                        <div className="space-y-0.5 min-w-0 flex-1 text-start">
                                          <div className="text-xs font-bold text-foreground truncate">
                                            {pdf.title}
                                          </div>
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            {isOneDrive ? (
                                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-accent/70 text-accent-foreground border border-border">
                                                Microsoft OneDrive
                                              </span>
                                            ) : (
                                              <span className="text-[10px] text-muted-foreground font-mono">
                                                {pdf.size || "ملف PDF"}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="pt-2 border-t border-border flex items-center justify-between gap-2">
                                        <a
                                          href={pdf.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="flex-1 inline-flex items-center justify-center gap-1 text-[11px] font-bold h-8 rounded-lg bg-muted hover:bg-warning hover:text-warning-foreground transition-colors text-foreground"
                                        >
                                          <span>{isOneDrive ? "فتح في OneDrive" : "فتح في نافذة جديدة"}</span>
                                          <ExternalLink className="size-3" />
                                        </a>

                                        <a
                                          href={pdf.url}
                                          download
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="size-8 rounded-lg bg-warning/10 text-warning-foreground hover:bg-warning hover:text-warning-foreground flex items-center justify-center transition-colors shrink-0"
                                          title="تنزيل الملف المباشر"
                                        >
                                          <Download className="size-3.5" />
                                        </a>
                                      </div>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Sub-item 5: الخرائط الذهنية والمخططات */}
                      {roadmaps.length > 0 && (
                        <div className="space-y-2">
                          {/* Section Header Bar */}
                          <div
                            onClick={() => toggleSection(lecture.id, "roadmap")}
                            className="bg-muted/50 hover:bg-muted border border-border rounded-xl px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                                الخرائط الذهنية والمخططات
                              </span>
                              <span className="text-[10px] sm:text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                                {roadmaps.length}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground shrink-0">
                              <span>{isSectionOpen(lecture.id, "roadmap") ? "إخفاء" : "عرض"}</span>
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isSectionOpen(lecture.id, "roadmap") ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </div>

                          {isSectionOpen(lecture.id, "roadmap") && (
                            <div className="p-3 sm:p-4 rounded-xl border border-border bg-muted/40 space-y-3 animate-in fade-in-50 duration-150">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {roadmaps.map((map) => {
                                  const isOneDriveImg = isOneDriveUrl(map.imageUrl)
                                  return (
                                    <div
                                      key={map.id}
                                      className="rounded-xl border border-border bg-card overflow-hidden hover:border-primary/50 transition-all group"
                                    >
                                      {isOneDriveImg ? (
                                        <div className="p-4 sm:p-5 text-center space-y-3 bg-card">
                                          <div className="size-11 rounded-2xl bg-accent/60 text-accent-foreground flex items-center justify-center mx-auto border border-border">
                                            <Cloud className="size-6 text-accent-foreground" />
                                          </div>
                                          <div className="space-y-0.5">
                                            <h6 className="text-xs sm:text-sm font-bold text-foreground truncate">{map.title}</h6>
                                            <p className="text-[10px] text-muted-foreground">خريطة ومخطط ذهني مستضاف على OneDrive</p>
                                          </div>
                                          <a
                                            href={map.imageUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold h-9 px-4 rounded-xl bg-accent/60 hover:bg-accent text-accent-foreground transition-colors border border-border"
                                          >
                                            <span>فتح الصورة في OneDrive</span>
                                            <ExternalLink className="size-3.5" />
                                          </a>
                                        </div>
                                      ) : (
                                        <div
                                          onClick={() => setPreviewRoadmap(map)}
                                          className="relative aspect-video w-full bg-muted cursor-pointer overflow-hidden"
                                        >
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img
                                            src={map.imageUrl}
                                            alt={map.title}
                                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                          />
                                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white gap-2 font-bold text-xs">
                                            <Maximize2 className="size-4" />
                                            <span>عرض الخريطة بالحجم الكامل</span>
                                          </div>
                                        </div>
                                      )}
                                      {!isOneDriveImg && (
                                        <div className="p-2.5">
                                          <h5 className="text-xs font-bold text-foreground truncate">{map.title}</h5>
                                        </div>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {links.length > 0 && (
                        <div className="space-y-2">
                          <div
                            onClick={() => toggleSection(lecture.id, "links")}
                            className="bg-muted/50 hover:bg-muted border border-border rounded-xl px-3 sm:px-4 py-2.5 sm:py-3.5 flex items-center justify-between gap-2 cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                                روابط ومواد إضافية
                              </span>
                              <span className="text-[10px] sm:text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                                {links.length}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground shrink-0">
                              <span>{isSectionOpen(lecture.id, "links") ? "إخفاء" : "عرض"}</span>
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isSectionOpen(lecture.id, "links") ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </div>

                          {isSectionOpen(lecture.id, "links") && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 sm:p-4 rounded-xl border border-border bg-muted/40 animate-in fade-in-50 duration-150">
                              {links.map((link) => (
                                <a
                                  key={link.id}
                                  href={link.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border bg-card hover:border-primary/50 text-foreground transition-colors"
                                >
                                  <span className="text-xs font-bold truncate">{link.title}</span>
                                  <ExternalLink className="size-3.5 text-primary shrink-0" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Sub-item 6: محاور وموضوعات المحاضرة */}
                      {lecture.topics && lecture.topics.length > 0 && (
                        <div className="space-y-2">
                          <div
                            onClick={() => toggleSection(lecture.id, "topics")}
                            className="bg-muted/50 hover:bg-muted border border-border rounded-xl px-4 py-3 sm:py-3.5 flex items-center justify-between cursor-pointer select-none transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <span className="text-sm sm:text-base font-bold text-foreground">
                                محاور وموضوعات المحاضرة ({lecture.topics.length})
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-muted-foreground">
                              <span>{isSectionOpen(lecture.id, "topics") ? "إخفاء" : "عرض"}</span>
                              <ChevronDown
                                className={`size-4 transition-transform duration-200 ${
                                  isSectionOpen(lecture.id, "topics") ? "rotate-180" : ""
                                }`}
                              />
                            </div>
                          </div>

                          {isSectionOpen(lecture.id, "topics") && (
                            <div className="p-3 sm:p-4 rounded-xl border border-border bg-muted/40 space-y-2 animate-in fade-in-50 duration-150">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {lecture.topics.map((t, tIdx) => (
                                  <div
                                    key={t.id || tIdx}
                                    className="p-2.5 rounded-lg border border-border bg-card flex items-center gap-2 text-xs text-foreground text-start"
                                  >
                                    <span className="size-5 rounded-md bg-primary/10 text-primary text-[10px] font-black flex items-center justify-center shrink-0">
                                      {tIdx + 1}
                                    </span>
                                    <span className="font-medium truncate">{t.title}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 4. Roadmap Modal */}
      {previewRoadmap && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-4xl rounded-2xl border border-cyan-500/40 bg-card p-4 sm:p-6 shadow-2xl space-y-4 relative text-start max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setPreviewRoadmap(null)}
              className="absolute top-4 end-4 text-muted-foreground hover:text-foreground p-1.5 rounded-lg bg-muted cursor-pointer"
            >
              <X className="size-5" />
            </button>
            <div>
              <h4 className="text-sm sm:text-base md:text-lg font-black text-foreground">{previewRoadmap.title}</h4>
              {previewRoadmap.description && (
                <p className="text-[11px] sm:text-xs text-muted-foreground">{previewRoadmap.description}</p>
              )}
            </div>
            <div className="rounded-xl overflow-hidden border border-border bg-black max-h-[70vh] flex items-center justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewRoadmap.imageUrl}
                alt={previewRoadmap.title}
                className="w-full max-h-[70vh] object-contain"
              />
            </div>
            <div className="flex items-center justify-between pt-2">
              <a
                href={previewRoadmap.imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary font-bold hover:underline inline-flex items-center gap-1"
              >
                <span>فتح الصورة في نافذة جديدة</span>
                <ExternalLink className="size-3.5" />
              </a>
              <Button size="sm" onClick={() => setPreviewRoadmap(null)} className="text-xs font-bold">
                إغلاق
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Standalone Dedicated Fullscreen Quiz Assessment Modal */}
      <QuizAssessmentModal
        courseCode={course.code}
        session={activeQuizSession}
        quizAnswers={quizAnswers}
        onClose={() => setActiveQuizSession(null)}
        onSelectAnswer={handleSelectQuizAnswer}
        onSubmitQuiz={handleSubmitQuiz}
        onResetQuiz={handleResetQuiz}
        onSetSession={setActiveQuizSession}
      />
      {/* 6. Mistake Bank Modal (بنك الأسئلة ومراجعة الأخطاء) */}
      <MistakeBankModal
        isOpen={isMistakeBankOpen}
        onClose={() => setIsMistakeBankOpen(false)}
        mistakesList={mistakesList}
        onClearAll={() => {
          clearAllCourseMistakes(activeCourse.id)
          setMistakesList([])
          clearAllCourseMistakesInDb(activeCourse.id).catch(() => {/* silent */})
        }}
        onResolveMistake={(questionId) => {
          clearResolvedMistake(activeCourse.id, questionId)
          setMistakesList(getCourseMistakes(activeCourse.id))
          removeMistakesFromDb(activeCourse.id, [questionId]).catch(() => {/* silent */})
        }}
        onPracticeMistakes={handlePracticeMistakes}
      />
    </div>
  )
}
