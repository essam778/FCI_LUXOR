---
version: 1
slug: "src-components-course-coursestudyview-tsx"
primary_target: "src/components/course/CourseStudyView.tsx"
related_targets: ["src/app/dashboard/page.tsx","src/app/globals.css","src/app/page.tsx","src/components/course/CoursesExplorer.tsx","src/components/layout/Navbar.tsx"]
---

Scope: STUDY++ course browsing and study, student dashboard, and their shared visual system. Mode: Operate.

Audience and task: Arabic-speaking computer science students use the responsive RTL site to find a course, study its authored lecture titles, and monitor their real progress. Administrators continue maintaining materials through the existing flows.

Constraints: Keep the current STUDY++ name and brand assets, dark overall interface, course and lecture structure, backend behavior, content, and working interactions. Remove the generated “عرض باقي التفاصيل” label. Move learning progress and mastery indicators to the student dashboard. Preserve quiz, mistake-review, lecture completion, and navigation behavior.

## Direction contract
THESIS: Treat each course as a clear academic register: course identity first, then authored lecture titles, their order, and study state. Refuse decorative gradients and image-led cards that hide the study path.
OWN-WORLD: Dark indexed surfaces use #08131D and #13222D with readable #E6EFF0 text. Teal #4CC7B4 marks active study and primary actions, blue #58A9DE supports secondary information, and amber #D5A94E is reserved for caution. Aligned row columns and a single quiet status mark are the signature.
STORY: Students identify their course, scan lecture order and exact instructor-written titles, then continue studying. The dashboard owns real completion, study-time, mastery, and per-course summaries.
FIRST VIEWPORT: Keep navigation familiar. Lead the course page with a compact course title, term and course-code register, then an aligned lecture list with authored titles, order, summary and completion controls. Use the same row grammar for progress entries on the dashboard. On mobile, stack metadata beneath the title without horizontal scrolling.
FORM: Course Register / سجلّ المقررات, the assigned first direction from concept-seed seed:d3bb8f31005bf046. Extend its dark indexed-page palette, aligned rows, tabular progress values, teal active state, and restrained margin tabs across the student-facing site. Preserve familiar web controls and responsive navigation.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Unresolved decisions: None. The user selected the Course Register direction and code-led build path.
