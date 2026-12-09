import { describe, expect, it } from "vitest"
import { countCourseQuestions, normalizeLectureQuizzes } from "@/data/coursesData"

describe("normalizeLectureQuizzes", () => {
  it("wraps legacy lecture questions in one named quiz", () => {
    const questions = [
      { id: "q-1", question: "Question", options: ["A", "B"], correctIndex: 0 },
    ]

    expect(normalizeLectureQuizzes({ id: "lecture-1", quiz: questions })).toEqual([
      {
        id: "lecture-1-quiz-1",
        title: "اختبار المحاضرة",
        questions,
      },
    ])
  })

  it("preserves multiple titled quizzes and treats an empty list as intentional", () => {
    const quizzes = [
      { id: "quiz-1", title: "أساسيات", questions: [] },
      { id: "quiz-2", title: "تطبيقات", questions: [] },
    ]

    expect(normalizeLectureQuizzes({ id: "lecture-1", quizzes, quiz: [] })).toEqual(quizzes)
    expect(normalizeLectureQuizzes({ id: "lecture-1", quizzes: [], quiz: [] })).toEqual([])
  })

  it("counts questions from lecture quizzes and subchapter quizzes", () => {
    const question = { id: "q-1", question: "Question", options: ["A", "B"], correctIndex: 0 }

    expect(countCourseQuestions([
      {
        id: "lecture-1",
        number: 1,
        title: "Lecture",
        summary: "",
        topics: [],
        quizzes: [{ id: "quiz-1", title: "Quiz", questions: [question, question] }],
        subChapters: [{ id: "sub-1", title: "Section", order: 1, quiz: [question] }],
      },
      {
        id: "lecture-2",
        number: 2,
        title: "Legacy lecture",
        summary: "",
        topics: [],
        quiz: [question],
      },
    ])).toBe(4)
  })
})
