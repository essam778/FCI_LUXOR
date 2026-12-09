import { describe, expect, it } from "vitest"
import type { Course } from "@/data/coursesData"
import { summarizeDashboardLearning } from "@/lib/dashboardProgress"

function makeCourse(id: string, lectureIds: string[]): Course {
  return {
    id,
    slug: id,
    code: id.toUpperCase(),
    title: `Course ${id}`,
    description: "",
    level: 1,
    semester: 1,
    status: "published",
    lectures: lectureIds.map((lectureId, index) => ({
      id: lectureId,
      number: index + 1,
      title: `Lecture ${index + 1}`,
      summary: "",
      topics: [],
    })),
  }
}

describe("summarizeDashboardLearning", () => {
  it("aggregates only current lecture IDs across courses and includes study and quiz data", () => {
    const summary = summarizeDashboardLearning(
      [makeCourse("cs101", ["cs-lec-1", "cs-lec-2"]), makeCourse("math101", ["math-lec-1"])],
      {
        progressByCourse: {
          cs101: {
            courseId: "cs101",
            completedLectureIds: ["cs-lec-1", "deleted-lecture"],
            passedQuizLectureIds: ["cs-lec-1"],
            totalStudySeconds: 180,
            lastStudiedAt: 10,
          },
          math101: {
            courseId: "math101",
            completedLectureIds: ["deleted-lecture"],
            passedQuizLectureIds: [],
            totalStudySeconds: 240,
            lastStudiedAt: 20,
          },
        },
        quizScoresByCourse: { cs101: [80], math101: [] },
      }
    )

    expect(summary).toMatchObject({
      totalLectures: 3,
      completedLectures: 1,
      completionPercentage: 33,
      studySeconds: 420,
      mastery: { percentage: 47, tierName: "مجتهد" },
    })
    expect(summary.courses.map(({ completionPercentage }) => completionPercentage)).toEqual([50, 0])
  })

  it("returns an explicit zero state when there are no published courses", () => {
    const summary = summarizeDashboardLearning([], {
      progressByCourse: {},
      quizScoresByCourse: {},
    })

    expect(summary).toMatchObject({
      totalLectures: 0,
      completedLectures: 0,
      completionPercentage: 0,
      studySeconds: 0,
      mastery: { percentage: 0 },
    })
  })
})
