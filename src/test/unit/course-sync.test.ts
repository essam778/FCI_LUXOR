import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Course } from "@/data/coursesData"
import { syncFullCourseToDatabase } from "@/lib/actions/courses"

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

vi.mock("@/lib/actions/adminUtils", () => ({
  assertAdminCaller: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(() => null),
}))

import { assertAdminCaller } from "@/lib/actions/adminUtils"
import { revalidatePath } from "next/cache"

function makeQuery(
  result: { data: unknown; error: { message: string } | null },
  log: string[],
  onMethod?: (method: string, args: unknown[]) => void
) {
  const query: Record<string, unknown> = {}
  for (const method of ["upsert", "insert", "select", "eq", "in", "delete", "update"]) {
    query[method] = vi.fn((...args: unknown[]) => {
      log.push(method)
      onMethod?.(method, args)
      return query
    })
  }
  query.single = vi.fn(() => Promise.resolve(result))
  query.maybeSingle = vi.fn(() => Promise.resolve(result))
  query.then = (resolve: (value: typeof result) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject)
  return query
}

describe("syncFullCourseToDatabase", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("returns a failure when the chapter upsert fails instead of reporting a successful sync", async () => {
    const operationLogs: string[][] = []
    const responses: Record<string, Array<{ data: unknown; error: { message: string } | null }>> = {
      courses: [{ data: { id: "database-course-id" }, error: null }],
      chapters: [
        { data: [], error: null },
        { data: null, error: { message: "chapter insert constraint failed" } },
      ],
    }
    const supabase = {
      from: vi.fn((table: string) => {
        const log: string[] = []
        operationLogs.push(log)
        const result = responses[table]?.shift() || { data: null, error: null }
        return makeQuery(result, log)
      }),
    }
    vi.mocked(assertAdminCaller).mockResolvedValue({
      supabase,
      client: supabase,
      adminClient: null,
      user: null,
      role: "admin",
    } as unknown as Awaited<ReturnType<typeof assertAdminCaller>>)

    const course = {
      id: "database-course-id",
      slug: "computer-science",
      code: "CS101",
      title: "Computer Science",
      level: 1,
      semester: 1,
      lectures: [
        {
          id: "lec-local-1",
          number: 1,
          title: "Introduction",
          summary: "Overview",
        },
      ],
    } as Course

    const result = await syncFullCourseToDatabase(course)

    expect(result).toEqual({
      success: false,
      error: expect.stringContaining("chapter insert constraint failed"),
    })
    expect(operationLogs.some((log) => log.includes("delete"))).toBe(false)
    expect(vi.mocked(revalidatePath)).not.toHaveBeenCalled()
  })

  it("preserves chapter IDs when deleting a lecture shifts the remaining chapter slugs", async () => {
    const staleChapterId = "11111111-1111-4111-8111-111111111111"
    const keptChapterId = "22222222-2222-4222-8222-222222222222"
    const chapterCalls: Array<{ method: string; args: unknown[] }> = []
    const responses: Record<string, Array<{ data: unknown; error: { message: string } | null }>> = {
      courses: [{ data: { id: "database-course-id" }, error: null }],
      chapters: [
        {
          data: [
            { id: staleChapterId, slug: "lec-1" },
            { id: keptChapterId, slug: "lec-2" },
          ],
          error: null,
        },
        { data: null, error: null },
        { data: { id: keptChapterId }, error: null },
        { data: null, error: null },
      ],
      topics: [
        { data: { id: "database-topic-id" }, error: null },
        { data: [], error: null },
      ],
      resources: [
        { data: [], error: null },
        { data: null, error: null },
      ],
    }
    const supabase = {
      from: vi.fn((table: string) => {
        const log: string[] = []
        const result = responses[table]?.shift() || { data: null, error: null }
        return makeQuery(result, log, (method, args) => {
          if (table === "chapters") chapterCalls.push({ method, args })
        })
      }),
    }
    vi.mocked(assertAdminCaller).mockResolvedValue({
      supabase,
      client: supabase,
      adminClient: null,
      user: null,
      role: "admin",
    } as unknown as Awaited<ReturnType<typeof assertAdminCaller>>)

    const result = await syncFullCourseToDatabase({
      id: "database-course-id",
      slug: "computer-science",
      code: "CS101",
      title: "Computer Science",
      level: 1,
      semester: 1,
      lectures: [
        {
          id: keptChapterId,
          number: 1,
          title: "Lecture 2",
          summary: "Overview",
        },
      ],
    } as Course)

    expect(result).toEqual({ success: true })
    expect(chapterCalls).toContainEqual({ method: "update", args: [{ slug: `sync-${staleChapterId}` }] })
    expect(chapterCalls).toContainEqual({ method: "eq", args: ["id", staleChapterId] })
    expect(chapterCalls).toContainEqual({ method: "eq", args: ["id", keptChapterId] })
    expect(chapterCalls).not.toContainEqual(
      expect.objectContaining({ method: "upsert" })
    )
    expect(chapterCalls).toContainEqual({ method: "in", args: ["id", [staleChapterId]] })
  })

  it("persists attached external links as link resources", async () => {
    const operationLogs: string[][] = []
    const insertPayloads: unknown[] = []
    const responses: Record<string, Array<{ data: unknown; error: { message: string } | null }>> = {
      courses: [{ data: { id: "database-course-id" }, error: null }],
      chapters: [
        { data: [], error: null },
        { data: { id: "database-chapter-id" }, error: null },
      ],
      topics: [
        { data: { id: "database-topic-id" }, error: null },
        { data: [{ id: "database-topic-id", slug: "lec-1-overview" }], error: null },
      ],
      resources: [
        { data: [], error: null },
        { data: null, error: null },
        { data: null, error: null },
      ],
    }
    const supabase = {
      from: vi.fn((table: string) => {
        const log: string[] = []
        operationLogs.push(log)
        const result = responses[table]?.shift() || { data: null, error: null }
        return makeQuery(result, log, (method, args) => {
          if (table === "resources" && method === "insert") insertPayloads.push(args[0])
        })
      }),
    }
    vi.mocked(assertAdminCaller).mockResolvedValue({
      supabase,
      client: supabase,
      adminClient: null,
      user: null,
      role: "admin",
    } as unknown as Awaited<ReturnType<typeof assertAdminCaller>>)

    const result = await syncFullCourseToDatabase({
      id: "database-course-id",
      slug: "computer-science",
      code: "CS101",
      title: "Computer Science",
      level: 1,
      semester: 1,
      lectures: [
        {
          id: "lecture-local-id",
          number: 1,
          title: "Introduction",
          summary: "Overview",
          links: [{ id: "link-1", title: "Course reference", url: "https://example.com/reference" }],
        },
      ],
    } as Course)

    expect(result).toEqual({ success: true })
    expect(insertPayloads.flat()).toEqual([
      expect.objectContaining({
        type: "link",
        title: "Course reference",
        url: "https://example.com/reference",
        source_name: "external",
      }),
    ])
    expect(operationLogs.some((log) => log.includes("insert"))).toBe(true)
  })
})
