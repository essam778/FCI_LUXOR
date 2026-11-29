import { beforeEach, describe, expect, it, vi } from "vitest"

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}))

import { getCoursesList } from "@/lib/queries/courses"

describe("getCoursesList resource mapping", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("keeps external links separate from concept maps", async () => {
    const result = {
      data: [
        {
          id: "course-1",
          slug: "course-1",
          code: "CS101",
          title: "Computer Science",
          level: 1,
          semester: 1,
          chapters: [
            {
              id: "chapter-1",
              position: 1,
              title: "Lecture 1",
              topics: [
                {
                  id: "topic-1",
                  slug: "lecture-1-overview",
                  position: 1,
                  resources: [
                    {
                      id: "external-1",
                      type: "link",
                      title: "Reference",
                      url: "https://example.com/reference",
                      source_name: "external",
                    },
                    {
                      id: "roadmap-1",
                      type: "link",
                      title: "Concept map",
                      url: "https://example.com/map.png",
                      source_name: "roadmap",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
      error: null,
    }
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      order: vi.fn(() => query),
      then: (resolve: (value: typeof result) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    }
    createClientMock.mockResolvedValue({ from: vi.fn(() => query) })

    const courses = await getCoursesList()

    expect(courses[0].lectures[0].links).toEqual([
      { id: "external-1", title: "Reference", url: "https://example.com/reference" },
    ])
    expect(courses[0].lectures[0].roadmaps).toEqual([
      {
        id: "roadmap-1",
        title: "Concept map",
        imageUrl: "https://example.com/map.png",
      },
    ])
  })
})
