"use client";

import { ReactNode } from "react";
import { cn } from "@/lib/utils";

export default function KineticGrid({
  children,
  className,
}: {
  children?: ReactNode;
  className?: string;
  globalColor?: "default" | "monochrome";
}) {
  return (
    <div className={cn("relative w-full min-h-screen", className)}>
      {/* 100% GPU Hardware Accelerated Tech Grid Background */}
      <div
        className="fixed inset-0 pointer-events-none -z-10 bg-background transition-colors duration-300"
      />
      <div className="relative z-10 w-full min-h-screen flex flex-col">{children}</div>
    </div>
  );
}

export { KineticGrid };
