---
name: STUDY++ Course Register
description: A dark, responsive RTL study platform organized like a clear academic register.
colors:
  midnight-ink: "hsl(204 58% 7%)"
  course-surface: "hsl(204 45% 9%)"
  register-surface: "#13222d"
  paper-text: "hsl(185 23% 92%)"
  quiet-text: "hsl(194 13% 70%)"
  study-teal: "hsl(170 54% 54%)"
  teal-ink: "hsl(173 60% 8%)"
  information-blue: "#58a9de"
  caution-amber: "#d5a94e"
  register-border: "hsl(202 26% 22%)"
typography:
  display:
    fontFamily: "'Alexandria', system-ui, sans-serif"
    fontWeight: 800
  body:
    fontFamily: "'Alexandria', system-ui, sans-serif"
  technical:
    fontFamily: "'JetBrains Mono', monospace"
rounded:
  sm: "8px"
  md: "10px"
  lg: "12px"
  xl: "16px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.study-teal}"
    textColor: "{colors.teal-ink}"
    rounded: "{rounded.lg}"
    padding: "10px 16px"
    height: "44px"
  button-outline:
    backgroundColor: "{colors.course-surface}"
    textColor: "{colors.paper-text}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  search-input:
    backgroundColor: "{colors.course-surface}"
    textColor: "{colors.paper-text}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  course-card:
    backgroundColor: "{colors.course-surface}"
    textColor: "{colors.paper-text}"
    rounded: "{rounded.xl}"
    padding: "20px"
  semester-chip:
    backgroundColor: "{colors.course-surface}"
    textColor: "{colors.study-teal}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
    height: "24px"
  lecture-row:
    backgroundColor: "{colors.course-surface}"
    textColor: "{colors.paper-text}"
    rounded: "{rounded.sm}"
    padding: "16px 20px"
---

# Design System: STUDY++ Course Register

## Overview

**Creative North Star: "Course Register / سجلّ المقررات"**

STUDY++ presents course material like a clear academic register: course identity first, followed by instructor-authored lecture titles, their order, and the next study action. The overall interface is dark and calm, with a precise teal signal for active study and primary actions.

The Arabic interface reads right to left while English technical titles and code retain their natural left-to-right direction. Responsive layouts preserve the same information hierarchy on phones and desktop; progress and mastery summaries belong on the student dashboard, while course pages stay focused on study materials and actions.

**Key Characteristics:**
- Dark, layered surfaces with restrained borders
- Aligned course and lecture entries that are easy to scan
- Teal emphasis reserved for active states and primary actions
- Arabic-first RTL layout with correctly directed technical content

## Colors

The palette pairs deep blue-navy surfaces with a light, cool foreground; teal carries the main action, while blue and amber remain supporting accents. Dark mode is the default, with the existing light theme retained.

Course cards, lecture sections, and nested resource panels must use semantic theme tokens for surfaces, borders, and text. Avoid fixed dark color values on shared course UI so light mode retains readable contrast.

### Primary
- **Study Teal** (`study-teal`): Primary actions, active lecture markers, and progress emphasis.
- **Information Blue** (`information-blue`): Secondary information and supporting study links.
- **Caution Amber** (`caution-amber`): Warnings and review-related states only.

### Neutral
- **Midnight Ink** (`midnight-ink`): The default page canvas.
- **Course Surface** (`course-surface`): Cards, search fields, and contained content.
- **Register Surface** (`register-surface`): A slightly lifted surface for emphasized course and lecture states.
- **Paper Text** (`paper-text`): Primary text and headings.
- **Quiet Text** (`quiet-text`): Supporting labels, metadata, and secondary copy.
- **Register Border** (`register-border`): Fine dividers and outlines between related entries.
- **Teal Ink** (`teal-ink`): Text and icons on the primary teal action.

## Typography

**Display Font:** Alexandria (with system-ui, sans-serif fallbacks)  
**Body Font:** Alexandria (with system-ui, sans-serif fallbacks)  
**Label/Mono Font:** JetBrains Mono (with monospace fallback)

**Character:** Alexandria keeps Arabic headings and interface copy legible and cohesive. JetBrains Mono is reserved for code, course identifiers, and technical values.

### Hierarchy
- **Display** (extra-bold): Main page and dashboard headings.
- **Headline** (bold to extra-bold): Course identity and section headings.
- **Title** (semibold to bold): Lecture titles and actionable labels.
- **Body** (regular): Explanations and longer supporting copy.
- **Label** (semibold, compact): Metadata, counts, status, and semester identifiers.

## Layout

Use a centered content column with comfortable side gutters; course study content is intentionally narrower than the full desktop viewport. Keep the course identity, metadata, and lecture list aligned on desktop. On mobile, stack metadata, let tags wrap, and keep actions reachable without horizontal scrolling. Maintain right-to-left flow for Arabic while setting technical names, code, and identifiers left to right.

Course pages prioritize authored lecture titles and study resources. The dashboard owns real completion, study-time, mastery, and per-course summaries. Preserve existing quiz, mistake-review, completion, search, and navigation interactions.

## Elevation & Depth

Depth comes primarily from tonal surface changes and fine borders, not large shadows or decorative gradients. Keep cards quiet at rest; use the existing restrained teal-tinted hover and focus treatments to signal interaction.

## Shapes

Use compact, consistently rounded controls and moderately rounded cards. The interface uses soft rectangular cards and rows, fine outlines, and small pill-shaped metadata chips. Avoid image-led or highly ornamental shapes that compete with the study path.

## Components

### Buttons
- **Shape:** Rounded controls, from compact secondary actions to larger primary actions.
- **Primary:** Teal fill with dark, high-contrast text; use for the next clear action.
- **Hover / Focus:** Preserve the visible focus ring, subtle teal hover treatment, and brief pressed feedback.
- **Secondary / Ghost:** Use a quiet surface or transparent background with a fine border; do not compete with the primary action.

### Chips
- **Style:** Compact text on a muted or low-opacity teal surface with a fine border.
- **State:** Use teal for active or selected values; keep neutral metadata understated.

### Cards / Containers
- **Corner Style:** Soft, medium-radius corners.
- **Background:** Use the course surface against the darker page canvas.
- **Shadow Strategy:** Prefer tonal separation and a fine border; reserve shadows for interaction feedback.
- **Internal Padding:** Keep consistent spacing and preserve room for wrapped Arabic and English content.

### Inputs / Fields
- **Style:** Dark contained field with a fine border, readable placeholder, and rounded corners.
- **Focus:** Use the shared teal focus ring and retain keyboard visibility.
- **Error / Disabled:** Keep the field label and state clear; disabled controls remain visibly disabled.

### Navigation
- **Style:** Preserve familiar web navigation and the STUDY++ brand assets. Use the existing responsive navigation treatment and maintain clear active-state contrast.

### Lecture Register Row
Show the lecture number, the authored title, optional summary, and completion control as distinct but aligned elements. Use a quiet divider between rows and a restrained teal state for the open or completed lecture. Never prepend a generated “Lecture N” label to an instructor-authored title.

## Do's and Don'ts

### Do:
- **Do** keep lecture titles exactly as entered by the instructor.
- **Do** use teal consistently for primary actions and active study states.
- **Do** keep progress and mastery summaries on the student dashboard.
- **Do** preserve RTL reading order and LTR handling for code and technical identifiers.
- **Do** retain visible keyboard focus and clear disabled states.

### Don't:
- **Don't** add generated lecture prefixes or infer how an instructor grouped lectures.
- **Don't** restore “عرض باقي التفاصيل” or move progress indicators back onto the course page.
- **Don't** hide quizzes, mistake review, or completion actions while simplifying the layout.
- **Don't** use decorative gradients or image-heavy cards to displace course and lecture information.
