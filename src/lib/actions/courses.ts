"use server"

import { revalidatePath } from "next/cache"
import { createAdminClient } from "@/lib/supabase/server"
import { sanitizeInput } from "@/lib/security"
import { assertAdminCaller } from "@/lib/actions/adminUtils"
import { normalizeLectureQuizzes, type Course } from "@/data/coursesData"

/**
 * Save or update a course in Supabase database.
 */
export async function saveCourseToDatabase(course: {
  slug: string
  code: string
  title: string
  description?: string
  level: number
  semester: number
  status?: "published" | "draft" | "reviewed"
}): Promise<{ success: boolean; courseId?: string; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    const cleanTitle = sanitizeInput(course.title)
    const cleanCode = sanitizeInput(course.code)
    const cleanDesc = course.description ? sanitizeInput(course.description) : ""
    const slug = course.slug.toLowerCase().replace(/\s+/g, "-")

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (client.from("courses") as any)
      .upsert(
        {
          slug,
          code: cleanCode,
          title: cleanTitle,
          description: cleanDesc,
          level: course.level,
          semester: course.semester,
          status: course.status || "published",
        },
        { onConflict: "slug" }
      )
      .select("id")
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/courses")
    revalidatePath("/admin")
    return { success: true, courseId: data?.id }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ أثناء حفظ المقرر"
    return { success: false, error: msg }
  }
}

/**
 * Permanently delete a course and all its chapters, topics, and resources from Supabase.
 */
export async function deleteCourseFromDatabase(courseIdOrSlug: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseIdOrSlug)
    const lookup = client.from("courses").select("id")
    const { data: targetCourse, error: lookupError } = await (isUuid
      ? lookup.eq("id", courseIdOrSlug)
      : lookup.eq("slug", courseIdOrSlug)
    ).maybeSingle()

    if (lookupError) {
      return { success: false, error: lookupError.message }
    }
    if (!targetCourse) {
      return { success: false, error: "المقرر غير موجود في قاعدة البيانات" }
    }

    // Foreign keys cascade deletion to chapters, topics, resources, and related content.
    const { data: deletedCourse, error } = await client
      .from("courses")
      .delete()
      .eq("id", targetCourse.id)
      .select("id")
      .maybeSingle()

    if (error) {
      return { success: false, error: error.message }
    }
    if (!deletedCourse) {
      return { success: false, error: "لم يتم حذف المقرر لأنه لم يعد موجوداً" }
    }

    revalidatePath("/courses")
    revalidatePath("/admin")
    revalidatePath("/")
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ أثناء حذف المقرر"
    return { success: false, error: msg }
  }
}

/**
 * Save or update a lecture/chapter in Supabase database.
 */
export async function saveChapterToDatabase(chapter: {
  courseId: string
  slug: string
  position: number
  title: string
  summary?: string
  difficulty?: number
}): Promise<{ success: boolean; chapterId?: string; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    const cleanTitle = sanitizeInput(chapter.title)
    const cleanSummary = chapter.summary ? sanitizeInput(chapter.summary) : ""
    const slug = chapter.slug.toLowerCase().replace(/\s+/g, "-")

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (client.from("chapters") as any)
      .upsert(
        {
          course_id: chapter.courseId,
          slug,
          position: chapter.position,
          title: cleanTitle,
          summary: cleanSummary,
          difficulty: chapter.difficulty || 2,
          status: "published",
        },
        { onConflict: "course_id,slug" }
      )
      .select("id")
      .single()

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/courses")
    revalidatePath("/admin")
    return { success: true, chapterId: data?.id }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ أثناء حفظ المحاضرة"
    return { success: false, error: msg }
  }
}

/**
 * Sync entire course object from Admin to Database strictly.
 * Uses chapter ID (when available from DB) to avoid slug-mismatch mass-deletion.
 */
export async function syncFullCourseToDatabase(course: Course): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase

    // 1. Upsert Course with cover image
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: dbCourse, error: cErr } = await (client.from("courses") as any)
      .upsert(
        {
          slug: course.slug,
          code: course.code,
          title: course.title,
          description: course.description,
          level: course.level,
          semester: course.semester,
          status: course.status || "published",
          image_url: course.imageUrl,
        },
        { onConflict: "slug" }
      )
      .select("id")
      .single()

    if (cErr || !dbCourse) {
      return { success: false, error: cErr?.message || "فشل مزامنة المقرر" }
    }

    // 2. Load existing chapters from DB to compare
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existingChapters, error: chaptersError } = await (client.from("chapters") as any)
      .select("id, slug")
      .eq("course_id", dbCourse.id)

    if (chaptersError) {
      return { success: false, error: `تعذر تحميل محاضرات المقرر: ${chaptersError.message}` }
    }

    const isDbUuid = (id: string) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

    const getSlugForLecture = (lec: Course["lectures"][number], i: number): string => {
      const num = typeof lec.number === "number" && lec.number > 0 ? lec.number : i + 1
      return `lec-${num}`
    }

    const existingById = new Map<string, { id: string; slug: string }>(
      (existingChapters || []).map((chapter: { id: string; slug: string }) => [chapter.id, chapter])
    )
    const existingBySlug = new Map<string, { id: string; slug: string }>(
      (existingChapters || []).map((chapter: { id: string; slug: string }) => [chapter.slug, chapter])
    )
    const desiredSlugs = new Set<string>()
    const desiredIds = new Set<string>()
    const chapterOwnersBySlug = new Map<string, string | undefined>()

    for (let i = 0; i < course.lectures.length; i++) {
      const lec = course.lectures[i]
      const slug = getSlugForLecture(lec, i)
      if (desiredSlugs.has(slug) || desiredIds.has(lec.id)) {
        return { success: false, error: "توجد محاضرات مكررة في الترتيب الحالي؛ حدّث الترتيب ثم أعد الحفظ" }
      }
      desiredSlugs.add(slug)
      desiredIds.add(lec.id)

      const ownedChapter = isDbUuid(lec.id) ? existingById.get(lec.id) : undefined
      chapterOwnersBySlug.set(slug, ownedChapter?.id || existingBySlug.get(slug)?.id)
    }

    // Vacate slugs whose current rows are being reassigned to different lecture IDs.
    const slugsToVacate = new Set<string>()
    for (const [slug, nextOwnerId] of chapterOwnersBySlug) {
      const currentOwner = existingBySlug.get(slug)
      if (currentOwner && currentOwner.id !== nextOwnerId) {
        slugsToVacate.add(currentOwner.id)
      }
    }

    const occupiedSlugs = new Set([
      ...(existingChapters || []).map((chapter: { slug: string }) => chapter.slug),
      ...desiredSlugs,
    ])
    for (const chapterId of slugsToVacate) {
      const chapter = existingById.get(chapterId)
      if (!chapter) continue

      let temporarySlug = `sync-${chapter.id}`
      let suffix = 1
      while (occupiedSlugs.has(temporarySlug)) {
        temporarySlug = `sync-${chapter.id}-${suffix++}`
      }
      occupiedSlugs.add(temporarySlug)

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: vacateError } = await (client.from("chapters") as any)
        .update({ slug: temporarySlug })
        .eq("id", chapter.id)

      if (vacateError) {
        return { success: false, error: `تعذر تحديث ترتيب المحاضرات: ${vacateError.message}` }
      }
    }

    const persistedChapterIds = new Set<string>()

    // 3. Save Lectures and ALL attached media (videos, pdfs, roadmaps, quiz)
    for (let i = 0; i < course.lectures.length; i++) {
      const lec = course.lectures[i]
      const lecSlug = getSlugForLecture(lec, i)
      const lecNumber = typeof lec.number === "number" && lec.number > 0 ? lec.number : i + 1

      const chapterPayload = {
        course_id: dbCourse.id,
        slug: lecSlug,
        position: lecNumber,
        title: lec.title,
        summary: lec.summary || "",
        difficulty: 2,
        status: "published",
      }

      const existingLecture = isDbUuid(lec.id) ? existingById.get(lec.id) : undefined
      const chapterQuery = existingLecture
        ? client.from("chapters")
            .update(chapterPayload)
            .eq("id", existingLecture.id)
        : client.from("chapters")
            .upsert(chapterPayload, { onConflict: "course_id,slug" })
      const { data: dbChapter, error: chErr } = await chapterQuery.select("id").single()

      if (chErr || !dbChapter) {
        const error = chErr?.message || "لم يتم إرجاع المحاضرة المحفوظة من قاعدة البيانات"
        console.error("[syncFullCourse] Chapter save failed:", error)
        return { success: false, error: `فشل حفظ المحاضرة "${lec.title}": ${error}` }
      }
      persistedChapterIds.add(dbChapter.id)

      // Serialize quiz questions and subChapters in mindmap_md for full DB persistence
      const lectureQuizzes = normalizeLectureQuizzes(lec)
      const hasQuiz = lectureQuizzes.length > 0
      const hasSubChapters = Array.isArray(lec.subChapters) && lec.subChapters.length > 0
      const serializedMeta = hasQuiz || hasSubChapters
        ? JSON.stringify({
            quizzes: lectureQuizzes,
            quiz: lectureQuizzes[0]?.questions || [],
            subChapters: lec.subChapters || [],
          })
        : null

      // Upsert overview topic
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: dbTopic, error: topErr } = await (client.from("topics") as any)
        .upsert(
          {
            chapter_id: dbChapter.id,
            slug: `${lecSlug}-overview`,
            position: 1,
            title: lec.title,
            content_md: lec.summary || "",
            mindmap_md: serializedMeta,
            importance: 3,
            status: "published",
          },
          { onConflict: "chapter_id,slug" }
        )
        .select("id")
        .single()

      if (topErr || !dbTopic) {
        const error = topErr?.message || "لم يتم إرجاع موضوع المحاضرة من قاعدة البيانات"
        console.error("[syncFullCourse] Topic upsert failed:", error)
        return { success: false, error: `فشل حفظ محتوى المحاضرة "${lec.title}": ${error}` }
      }

      // Backup previous resources first for rollback safety
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: oldResources, error: oldResourcesError } = await (client.from("resources") as any)
        .select("*")
        .eq("topic_id", dbTopic.id)

      if (oldResourcesError) {
        return { success: false, error: `تعذر تحميل ملفات المحاضرة "${lec.title}": ${oldResourcesError.message}` }
      }

      // Clear previous resources to prepare for fresh insert
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: deleteResourcesError } = await (client.from("resources") as any)
        .delete()
        .eq("topic_id", dbTopic.id)

      if (deleteResourcesError) {
        return { success: false, error: `تعذر تحديث ملفات المحاضرة "${lec.title}": ${deleteResourcesError.message}` }
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const resourcesToInsert: any[] = []

      // ALL Videos
      const videos =
        Array.isArray(lec.videos) && lec.videos.length > 0
          ? lec.videos
          : lec.videoUrl
          ? [{ id: "v1", title: "فيديو الشرح الأساسي", url: lec.videoUrl }]
          : []

      videos.forEach((v, vIdx) => {
        if (v.url && v.url.trim()) {
          resourcesToInsert.push({
            topic_id: dbTopic.id,
            type: "video",
            title: v.title || `فيديو ${vIdx + 1}`,
            url: v.url.trim(),
            source_name: v.source || "YouTube",
            position: vIdx + 1,
          })
        }
      })

      // ALL PDFs (including OneDrive / SharePoint links)
      const pdfs =
        Array.isArray(lec.pdfs) && lec.pdfs.length > 0
          ? lec.pdfs
          : lec.pdfUrl
          ? [{ id: "p1", title: lec.pdfName || "سلايدات المحاضرة", url: lec.pdfUrl }]
          : []

      pdfs.forEach((p, pIdx) => {
        if (p.url && p.url.trim()) {
          resourcesToInsert.push({
            topic_id: dbTopic.id,
            type: "slide",
            title: p.title || `ملف المحاضرة ${pIdx + 1}`,
            url: p.url.trim(),
            position: 10 + pIdx,
          })
        }
      })

      // ALL Roadmaps / Mindmaps
      // NOTE: Postgres enum `resource_type` accepts ('video', 'book', 'slide', 'link').
      // To strictly avoid enum constraint errors without requiring DB migrations,
      // roadmaps are stored with type: "link" and source_name: "roadmap".
      if (Array.isArray(lec.roadmaps)) {
        lec.roadmaps.forEach((m, mIdx) => {
          if (m.imageUrl && m.imageUrl.trim()) {
            resourcesToInsert.push({
              topic_id: dbTopic.id,
              type: "link",
              title: m.title || `خريطة المفاهيم ${mIdx + 1}`,
              url: m.imageUrl.trim(),
              source_name: "roadmap",
              position: 20 + mIdx,
            })
          }
        })
      }

      if (Array.isArray(lec.links)) {
        lec.links.forEach((link, linkIdx) => {
          if (link.url && link.url.trim()) {
            resourcesToInsert.push({
              topic_id: dbTopic.id,
              type: "link",
              title: link.title || `رابط ${linkIdx + 1}`,
              url: link.url.trim(),
              source_name: "external",
              position: 30 + linkIdx,
            })
          }
        })
      }

      if (resourcesToInsert.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: resErr } = await (client.from("resources") as any).insert(resourcesToInsert)
        if (resErr) {
          console.error("[syncFullCourse] Resource insert failed:", resErr.message)
          // ROLLBACK: Restore previous resources so data (like YouTube videos) is NOT lost
          let rollbackError: string | undefined
          if (oldResources && oldResources.length > 0) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const { error: restoreError } = await (client.from("resources") as any).insert(oldResources)
            rollbackError = restoreError?.message
          }
          const restoreMessage = rollbackError ? `، وفشل استرجاع الملفات السابقة: ${rollbackError}` : ""
          return {
            success: false,
            error: `فشل حفظ الملفات المرفقة بالمحاضرة "${lec.title}": ${resErr.message}${restoreMessage}`,
          }
        }
      }

      // Upsert any custom sub-topics inside the lecture
      const customTopics = lec.topics || []
      const customTopicSlugs = new Set<string>()
      for (let tIdx = 0; tIdx < customTopics.length; tIdx++) {
        const top = customTopics[tIdx]
        const topSlug = top.slug || `${lecSlug}-topic-${tIdx + 1}`
        customTopicSlugs.add(topSlug)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: customTopicError } = await (client.from("topics") as any).upsert(
          {
            chapter_id: dbChapter.id,
            slug: topSlug,
            position: tIdx + 2,
            title: top.title,
            content_md: top.summary || "",
            importance: top.importance || 3,
            doctor_favorites: top.doctorNote ? [top.doctorNote] : [],
            status: "published",
          },
          { onConflict: "chapter_id,slug" }
        )

        if (customTopicError) {
          return {
            success: false,
            error: `فشل حفظ الموضوع "${top.title}" في المحاضرة "${lec.title}": ${customTopicError.message}`,
          }
        }
      }

      // Remove custom topics deleted in the editor, but only after all replacement topics saved.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: existingTopics, error: existingTopicsError } = await (client.from("topics") as any)
        .select("id, slug")
        .eq("chapter_id", dbChapter.id)

      if (existingTopicsError) {
        return {
          success: false,
          error: `تعذر تحميل موضوعات المحاضرة "${lec.title}": ${existingTopicsError.message}`,
        }
      }

      const overviewSlug = `${lecSlug}-overview`
      const staleTopicIds = (existingTopics || [])
        .filter((topic: { id: string; slug: string }) =>
          topic.slug !== overviewSlug && !customTopicSlugs.has(topic.slug)
        )
        .map((topic: { id: string }) => topic.id)

      if (staleTopicIds.length > 0) {
        // Deleting topics cascades to their dependent resources and study data.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { error: deleteTopicsError } = await (client.from("topics") as any)
          .delete()
          .in("id", staleTopicIds)

        if (deleteTopicsError) {
          return {
            success: false,
            error: `تعذر حذف الموضوعات القديمة من المحاضرة "${lec.title}": ${deleteTopicsError.message}`,
          }
        }
      }
    }

    // Reconcile deleted lectures only after every current lecture and its contents saved.
    const staleChapterIds = (existingChapters || [])
      .filter((chapter: { id: string }) => !persistedChapterIds.has(chapter.id))
      .map((chapter: { id: string }) => chapter.id)

    if (staleChapterIds.length > 0) {
      // Deleting chapters cascades to topics and resources.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: deleteChaptersError } = await (client.from("chapters") as any)
        .delete()
        .in("id", staleChapterIds)

      if (deleteChaptersError) {
        return { success: false, error: `تعذر حذف المحاضرات المحذوفة: ${deleteChaptersError.message}` }
      }
    }

    revalidatePath("/courses")
    revalidatePath(`/courses/${course.slug}`)
    revalidatePath(`/courses/${course.code}`)
    revalidatePath("/")
    revalidatePath("/admin")
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "خطأ أثناء مزامنة المقرر"
    return { success: false, error: msg }
  }
}

/**
 * Upload a course cover image directly to the 'course-covers' Supabase storage bucket.
 */
export async function uploadCourseCoverAction(
  formData: FormData
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const { supabase } = await assertAdminCaller()
    const file = formData.get("file") as File | null
    if (!file || !(file instanceof File) || file.size === 0) {
      return { success: false, error: "Please select an image file to upload." }
    }

    const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]
    const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5MB

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      return { success: false, error: "صيغة الملف غير مدعومة. يرجى اختيار صورة صالحة (JPEG, PNG, WEBP)." }
    }

    if (file.size > MAX_FILE_SIZE) {
      return { success: false, error: "حجم الصورة كبير جداً، الحد الأقصى هو 5 ميجابايت." }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const client: any = createAdminClient() || supabase
    const extMap: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    }
    const ext = extMap[file.type] || "jpg"
    const fileName = `cover-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`

    const { data, error } = await client.storage
      .from("course-covers")
      .upload(fileName, file, {
        cacheControl: "3600",
        upsert: true,
      })

    if (error) {
      return { success: false, error: error.message }
    }

    const {
      data: { publicUrl },
    } = client.storage.from("course-covers").getPublicUrl(data.path)

    revalidatePath("/courses")
    revalidatePath("/admin")
    return { success: true, url: publicUrl }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to upload course cover image"
    return { success: false, error: msg }
  }
}
