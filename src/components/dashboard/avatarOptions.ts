import {
  Binary,
  BookOpen,
  Braces,
  BrainCircuit,
  Code2,
  Cpu,
  Database,
  Terminal,
  UserRound,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

export const AVATAR_OPTIONS: readonly {
  id: string
  label: string
  Icon: LucideIcon
}[] = [
  { id: "initials", label: "الأحرف الأولى", Icon: UserRound },
  { id: "code", label: "البرمجة", Icon: Code2 },
  { id: "terminal", label: "سطر الأوامر", Icon: Terminal },
  { id: "braces", label: "بنية البيانات", Icon: Braces },
  { id: "brain", label: "الذكاء الاصطناعي", Icon: BrainCircuit },
  { id: "cpu", label: "الحاسوب", Icon: Cpu },
  { id: "database", label: "قواعد البيانات", Icon: Database },
  { id: "binary", label: "الأنظمة الرقمية", Icon: Binary },
  { id: "study", label: "الدراسة", Icon: BookOpen },
]

export const DEFAULT_AVATAR_ID = "initials"

export function getAvatarOption(id: string | null | undefined) {
  return AVATAR_OPTIONS.find((option) => option.id === id)
}
