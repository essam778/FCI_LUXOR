import React from "react"
import { describe, it, expect, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

// Mock Next.js Image component
vi.mock("next/image", () => ({
  default: ({ fill, priority, ...props }: any) => {
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...props} alt={props.alt || "mocked-image"} />
  },
}))

// Mock Supabase client
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null } }),
      onAuthStateChange: vi.fn().mockReturnValue({
        data: { subscription: { unsubscribe: vi.fn() } },
      }),
    },
    from: () => ({
      select: () => ({
        order: () => Promise.resolve({ data: [], error: null }),
      }),
      insert: () => Promise.resolve({ error: null }),
      update: () => Promise.resolve({ error: null }),
      delete: () => Promise.resolve({ error: null }),
    }),
  }),
}))

import { PasswordStrengthMeter } from "@/components/auth/PasswordStrengthMeter"
import { StudentNotesWidget } from "@/components/notes/StudentNotesWidget"
import { CourseStudyView } from "@/components/course/CourseStudyView"
import type { Course } from "@/data/coursesData"

const mockCourse: Course = {
  id: "course-elec-1",
  slug: "electronics-101",
  code: "ELEC101",
  title: "أساسيات الإلكترونيات (Electronics 101)",
  description: "دورة تعليمية شاملة لأساسيات الإلكترونيات",
  level: 1,
  semester: 1,
  status: "published",
  imageUrl: "https://example.com/elec.jpg",
  studyPlanDays: 7,
  lectures: [
    {
      id: "lec-1",
      number: 1,
      title: "مقدمة في الدوائر الكهربائية",
      summary: "شرح قانون أوم وقوانين كيرشوف",
      videoUrl: "https://youtube.com/watch?v=mockvideo",
      pdfUrl: "https://example.com/lecture1.pdf",
      pdfName: "سلايدات المحاضرة الأولى",
      videos: [
        {
          id: "v-1",
          title: "فيديو قانون أوم",
          url: "https://youtube.com/watch?v=mockvideo",
          source: "YouTube",
        },
      ],
      pdfs: [
        {
          id: "p-1",
          title: "سلايدات المحاضرة الأولى",
          url: "https://example.com/lecture1.pdf",
          size: "PDF",
        },
      ],
      roadmaps: [
        {
          id: "r-1",
          title: "خريطة المفاهيم",
          imageUrl: "https://example.com/map1.png",
        },
      ],
      quiz: [],
      topics: [],
    },
  ],
}

describe("UI Components (Integration Tests)", () => {
  describe("PasswordStrengthMeter", () => {
    it("should render empty state when no password is typed", () => {
      render(<PasswordStrengthMeter password="" />)
      expect(screen.getByText("قوة كلمة المرور:")).toBeInTheDocument()
      expect(screen.getByText("في انتظار الإدخال")).toBeInTheDocument()
    })

    it("should display strong status when all criteria are satisfied", () => {
      render(<PasswordStrengthMeter password="SuperSecurePassword123!" />)
      expect(screen.getByText("قوية جداً ومحمية بالكامل")).toBeInTheDocument()
      expect(screen.getByText("100%")).toBeInTheDocument()
    })
  })

  describe("CourseStudyView", () => {
    it("should render course title and course code badge", () => {
      render(<CourseStudyView course={mockCourse} isFreeTrial={true} />)
      expect(screen.getByRole("heading", { level: 1, name: /أساسيات الإلكترونيات/i })).toBeInTheDocument()
      expect(screen.getByText("ELEC101")).toBeInTheDocument()
    })

    it("should display the register-styled exit button linking to semester courses", () => {
      render(<CourseStudyView course={mockCourse} isFreeTrial={true} />)
      const exitButtons = screen.getAllByRole("link", { name: /العودة لمواد الترم الأول/i })
      expect(exitButtons.length).toBeGreaterThan(0)
      expect(exitButtons[0]).toHaveAttribute("href", "/courses?semester=1")
    })

    it("does not show the generated details prompt on lecture rows", () => {
      render(<CourseStudyView course={mockCourse} isFreeTrial={true} />)
      expect(screen.queryByText("...عرض باقي التفاصيل")).not.toBeInTheDocument()
    })

    it("should render lecture item and allow expanding content", async () => {
      const user = userEvent.setup()
      render(<CourseStudyView course={mockCourse} isFreeTrial={true} />)

      // Lecture row is visible
      const lectureHeader = screen.getByRole("heading", { name: "مقدمة في الدوائر الكهربائية" })
      expect(lectureHeader).toBeInTheDocument()
      expect(screen.getByText(/شرح قانون أوم وقوانين كيرشوف/i)).toBeInTheDocument()

      // Click to toggle lecture accordion open
      await user.click(lectureHeader)

      // Sub-section for video explanations is visible
      const videoSectionHeader = screen.getByText("الشرح")
      expect(videoSectionHeader).toBeInTheDocument()

      // Expand video section
      await user.click(videoSectionHeader)
      expect(screen.getByText(/فيديو قانون أوم/i)).toBeInTheDocument()
    })

    it("shows a merged lecture title exactly as entered without adding a generated lecture number", () => {
      const title = "Lecture 6 & 7 (Networking) : محاضرة 6"
      const courseWithMergedLecture = {
        ...mockCourse,
        lectures: [{ ...mockCourse.lectures[0], number: 6, title }],
      }

      render(<CourseStudyView course={courseWithMergedLecture} isFreeTrial={true} />)

      expect(screen.getByRole("heading", { level: 3, name: title })).toBeInTheDocument()
      expect(screen.queryByRole("heading", { level: 3, name: `محاضرة 6: ${title}` })).not.toBeInTheDocument()
    })
  })

  describe("StudentNotesWidget", () => {
    it("should open notebook and display NOTES header without hardcoded starter notes", async () => {
      const user = userEvent.setup()
      render(<StudentNotesWidget initialUser={null} />)

      const triggerBtn = screen.getByLabelText(/افتح دفتر الملاحظات NOTES/i)
      await user.click(triggerBtn)

      expect(screen.getByText("NOTES")).toBeInTheDocument()
      // Should not contain hardcoded dummy notes
      expect(screen.queryByText(/ملاحظات هامة — مادة الإلكترونيات/i)).not.toBeInTheDocument()
    })

    it("should allow student to open and see clean empty state or add notes", async () => {
      const user = userEvent.setup()
      render(<StudentNotesWidget initialUser={null} />)

      const triggerBtn = screen.getByLabelText(/افتح دفتر الملاحظات NOTES/i)
      await user.click(triggerBtn)

      expect(screen.getByText(/لا توجد ملاحظات/i)).toBeInTheDocument()
    })
  })
})
