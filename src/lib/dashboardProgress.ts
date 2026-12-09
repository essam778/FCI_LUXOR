import type { Course } from "@/data/coursesData"
import {
  calculateMastery,
  type CourseProgressRecord,
  type MasteryEvaluation,
} from "@/lib/quizTracker"

export interface StudentLearningSnapshot {
  progressByCourse: Record<string, CourseProgressRecord>
  quizScoresByCourse: Record<string, number[]>
}

export interface CourseLearningSummary {
  course: Course
  totalLectures: number
  completedLectures: number
  completionPercentage: number
  studySeconds: number
  mastery: MasteryEvaluation
}

export interface DashboardLearningSummary {
  courses: CourseLearningSummary[]
  totalLectures: number
  completedLectures: number
  completionPercentage: number
  studySeconds: number
  mastery: MasteryEvaluation
}

export function summarizeDashboardLearning(
  courses: Course[],
  snapshot: StudentLearningSnapshot
): DashboardLearningSummary {
  const courseSummaries = courses.map((course) => {
    const storedProgress = snapshot.progressByCourse[course.id]
    const completedIds = new Set(storedProgress?.completedLectureIds ?? [])
    const passedQuizIds = new Set(storedProgress?.passedQuizLectureIds ?? [])
    const completedLectureIds = course.lectures
      .filter((lecture) => completedIds.has(lecture.id))
      .map((lecture) => `${course.id}:${lecture.id}`)
    const passedQuizLectureIds = course.lectures
      .filter((lecture) => passedQuizIds.has(lecture.id))
      .map((lecture) => `${course.id}:${lecture.id}`)
    const studySeconds = Math.max(0, storedProgress?.totalStudySeconds ?? 0)
    const progress: CourseProgressRecord = {
      courseId: course.id,
      completedLectureIds,
      passedQuizLectureIds,
      totalStudySeconds: studySeconds,
      lastStudiedAt: storedProgress?.lastStudiedAt ?? 0,
    }

    return {
      course,
      totalLectures: course.lectures.length,
      completedLectures: completedLectureIds.length,
      completionPercentage: course.lectures.length
        ? Math.round((completedLectureIds.length / course.lectures.length) * 100)
        : 0,
      studySeconds,
      mastery: calculateMastery(
        progress,
        course.lectures.length,
        snapshot.quizScoresByCourse[course.id] ?? []
      ),
      completedLectureIds,
      passedQuizLectureIds,
      lastStudiedAt: progress.lastStudiedAt,
    }
  })

  const totalLectures = courseSummaries.reduce((sum, item) => sum + item.totalLectures, 0)
  const completedLectures = courseSummaries.reduce((sum, item) => sum + item.completedLectures, 0)
  const studySeconds = courseSummaries.reduce((sum, item) => sum + item.studySeconds, 0)
  const overallProgress: CourseProgressRecord = {
    courseId: "student-dashboard",
    completedLectureIds: courseSummaries.flatMap((item) => item.completedLectureIds),
    passedQuizLectureIds: courseSummaries.flatMap((item) => item.passedQuizLectureIds),
    totalStudySeconds: studySeconds,
    lastStudiedAt: Math.max(0, ...courseSummaries.map((item) => item.lastStudiedAt)),
  }
  const quizScores = courses.flatMap((course) => snapshot.quizScoresByCourse[course.id] ?? [])

  return {
    courses: courseSummaries.map((item) => ({
      course: item.course,
      totalLectures: item.totalLectures,
      completedLectures: item.completedLectures,
      completionPercentage: item.completionPercentage,
      studySeconds: item.studySeconds,
      mastery: item.mastery,
    })),
    totalLectures,
    completedLectures,
    completionPercentage: totalLectures ? Math.round((completedLectures / totalLectures) * 100) : 0,
    studySeconds,
    mastery: calculateMastery(overallProgress, totalLectures, quizScores),
  }
}
