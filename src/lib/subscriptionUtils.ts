import type { Course } from "@/data/coursesData"

/**
 * Subscription & Course Access Utility Functions
 * Safe for use in both Server Components and Client Components
 */

/**
 * Check if a course is the free trial / demo course.
 * Electronics (ELEC101) or any course with ELEC / electronics in slug/code/title is open for evaluation.
 */
export function isFreeTrialCourse(course?: { slug?: string; code?: string; title?: string } | null): boolean {
  if (!course) return false
  const slug = (course.slug || "").toLowerCase()
  const code = (course.code || "").toLowerCase()
  const title = (course.title || "").toLowerCase()
  return (
    slug.includes("elec") ||
    code.includes("elec") ||
    title.includes("electronics") ||
    title.includes("إلكترونيات") ||
    title.includes("الكترونيات")
  )
}

/**
 * Mask and sanitize a course object for users who have not unlocked it.
 * Strips all proprietary video links, lecture slides, mindmap images,
 * and quizzes so they never leak in client components or RSC flight payloads.
 */
export function maskCourseForTeaser(course: Course): Course {
  if (!course) return course
  return {
    ...course,
    lectures: (course.lectures || []).map((lec) => ({
      id: lec.id,
      number: lec.number,
      title: lec.title,
      summary: "هذا المحتوى متاح للمشتركين فقط.",
      videoUrl: undefined,
      pdfUrl: undefined,
      pdfName: undefined,
      videos: [],
      pdfs: [],
      roadmaps: [],
      links: [],
      quiz: [],
      subChapters: (lec.subChapters || []).map((sub) => ({
        id: sub.id,
        title: sub.title,
        summary: "محتوى متاح للمشتركين فقط.",
        videoUrl: undefined,
        videoSource: undefined,
        pdfUrl: undefined,
        pdfName: undefined,
        quiz: [],
        order: sub.order,
      })),
      topics: (lec.topics || []).map((t) => ({
        id: t.id,
        slug: t.slug,
        title: t.title,
        summary: "",
        importance: t.importance,
      })),
    })),
  }
}

/**
 * Fast client-side image compression for receipts and screenshots.
 * Downscales huge 10MB mobile screenshots to ~150KB crisp JPEGs in milliseconds,
 * ensuring uploads finish in under 1 second instead of minutes on mobile connections.
 */
export async function compressReceiptImage(file: File, maxDimension = 960, quality = 0.65): Promise<File> {
  if (typeof window === "undefined" || !file.type.startsWith("image/")) {
    return file
  }

  // If already very lightweight, return as-is
  if (file.size <= 150 * 1024) {
    return file
  }

  return new Promise((resolve) => {
    const img = new window.Image()
    const objectUrl = URL.createObjectURL(file)

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      let { width, height } = img

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width)
          width = maxDimension
        } else {
          width = Math.round((width * maxDimension) / height)
          height = maxDimension
        }
      }

      const canvas = document.createElement("canvas")
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext("2d")

      if (!ctx) {
        resolve(file)
        return
      }

      ctx.drawImage(img, 0, 0, width, height)

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file)
            return
          }
          const compressed = new File([blob], file.name.replace(/\.[^.]+$/, ".jpg"), {
            type: "image/jpeg",
            lastModified: Date.now(),
          })
          resolve(compressed)
        },
        "image/jpeg",
        quality
      )
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(file)
    }

    img.src = objectUrl
  })
}

