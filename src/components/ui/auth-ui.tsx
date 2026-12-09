"use client"

import * as React from "react"
import Image from "next/image"
import Link from "next/link"
import { useState, useId } from "react"
import { Eye, EyeOff, GraduationCap } from "lucide-react"
import { cn } from "@/lib/utils"
import { Label } from "@/components/ui/label"

export interface PasswordInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, label, ...props }, ref) => {
    const id = useId()
    const [showPassword, setShowPassword] = useState(false)
    const togglePasswordVisibility = () => setShowPassword((prev) => !prev)

    return (
      <div className="grid w-full items-center gap-2">
        {label && <Label htmlFor={id}>{label}</Label>}
        <div className="relative">
          <input
            id={id}
            type={showPassword ? "text" : "password"}
            dir="ltr"
            className={cn(
              "flex h-11 w-full rounded-xl border border-border/80 bg-background/60 px-4 pe-11 text-sm text-foreground shadow-xs transition-all placeholder:text-muted-foreground/60 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50",
              className
            )}
            ref={ref}
            {...props}
          />
          <button
            type="button"
            onClick={togglePasswordVisibility}
            className="absolute inset-y-0 end-0 flex h-full w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 cursor-pointer"
            aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
          >
            {showPassword ? (
              <EyeOff className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    )
  }
)
PasswordInput.displayName = "PasswordInput"

export interface AuthContentProps {
  image?: {
    src: string
    alt: string
  }
  quote?: {
    text: string | string[]
    author: string
  }
}

export interface AuthUIProps {
  signInContent?: AuthContentProps
  signUpContent?: AuthContentProps
  children?: React.ReactNode
  quoteSide?: "left" | "right"
  mode?: "signin" | "signup"
}

export const defaultSignInContent: Required<AuthContentProps> = {
  image: {
    src: "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?q=80&w=1600&auto=format&fit=crop",
    alt: "Computer Science Coding & Focus",
  },
  quote: {
    text: [
      "التعليم ليس ملء وعاء، بل إيقاد شعلة الإبداع والبرمجة المستمرة.",
      "كل سطر برمجي تكتبه اليوم هو لبنة في صرح مستقبلك الأكاديمي والمهني.",
    ],
    author: "كلية الحاسبات والمعلومات | STUDY++",
  },
}

export const defaultSignUpContent: Required<AuthContentProps> = {
  image: {
    src: "https://images.unsplash.com/photo-1522071820081-009f0129c71c?q=80&w=1600&auto=format&fit=crop",
    alt: "Modern Collaborative Workspace",
  },
  quote: {
    text: [
      "انضم إلى مجتمع STUDY++ الأكاديمي، وابدأ رحلة التميز الحقيقي.",
      "شروحات دقيقة، ملخصات مركزة، واختبارات تفاعلية تصنع فارقك.",
    ],
    author: "مجتمع STUDY++ الطلابي",
  },
}

export function AuthUI({
  signInContent = {},
  signUpContent = {},
  children,
  mode = "signin",
}: AuthUIProps) {
  const isSignIn = mode === "signin"

  const finalSignInContent: Required<AuthContentProps> = {
    image: { ...defaultSignInContent.image, ...signInContent.image },
    quote: { ...defaultSignInContent.quote, ...signInContent.quote },
  }
  const finalSignUpContent: Required<AuthContentProps> = {
    image: { ...defaultSignUpContent.image, ...signUpContent.image },
    quote: { ...defaultSignUpContent.quote, ...signUpContent.quote },
  }

  const currentContent = isSignIn ? finalSignInContent : finalSignUpContent
  const quoteText = Array.isArray(currentContent.quote.text)
    ? currentContent.quote.text[0]
    : currentContent.quote.text || ""

  return (
    <div className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 sm:py-8 lg:py-10" dir="rtl">
      <style>{`
        input[type="password"]::-ms-reveal,
        input[type="password"]::-ms-clear {
          display: none;
        }
      `}</style>
      <div className="grid overflow-hidden rounded-[28px] border-[7px] border-[hsl(var(--auth-frame))] bg-card shadow-2xl lg:min-h-[680px] lg:grid-cols-2">
        <div className="order-2 flex items-center justify-center bg-card px-5 py-8 sm:px-10 sm:py-10 lg:order-1 lg:px-14 lg:py-12">
          <div className="w-full max-w-[460px]">
            <div className="mb-7 flex justify-center">
              <Link
                href="/"
                aria-label="العودة إلى الرئيسية - STUDY++"
                className="inline-flex items-center gap-2.5 rounded-full border border-border bg-background px-4 py-2 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <GraduationCap className="size-[18px]" aria-hidden="true" />
                </span>
                <span className="text-sm font-black tracking-tight" dir="ltr">
                  STUDY<span className="text-primary">++</span>
                </span>
              </Link>
            </div>
            {children}
          </div>
        </div>

        <div className="group relative order-1 min-h-[210px] overflow-hidden bg-muted sm:min-h-[250px] lg:order-2 lg:min-h-[680px]">
          <Image
            src={currentContent.image.src}
            alt={currentContent.image.alt}
            fill
            priority
            sizes="(max-width: 1023px) 100vw, 50vw"
            className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.015]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/5"
          />
          <div className="absolute inset-x-0 top-0 p-5 sm:p-8">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/30 px-3.5 py-2 text-xs font-bold text-white">
              <GraduationCap className="size-4" aria-hidden="true" />
              كلية الحاسبات والمعلومات
            </span>
          </div>
          <blockquote className="absolute inset-x-0 bottom-0 space-y-2 p-5 sm:p-8">
            <p className="max-w-xl text-lg font-bold leading-relaxed text-white sm:text-2xl lg:text-3xl">
              «{quoteText}»
            </p>
            <cite className="block text-xs font-medium text-white/85 not-italic sm:text-sm">
              {currentContent.quote.author}
            </cite>
          </blockquote>
        </div>
      </div>
    </div>
  )
}

export function DemoOne() {
  return <AuthUI />
}

