import React from "react";
import { avatarTextColor } from "./avatar-text";

interface AvatarProps {
  name?: string;
  color?: string;
  displayName?: string;
  avatarColor?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
}

export function Avatar({ name, color, displayName, avatarColor, size = "md" }: AvatarProps) {
  const finalName = name || displayName || "Unknown";
  const finalColor = color || avatarColor || "#ccc";
  
  const initials = finalName
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  const sizeClasses = {
    xs: "w-5 h-5 text-2xs",
    sm: "w-8 h-8 text-2xs",
    md: "w-10 h-10 text-sm",
    lg: "w-12 h-12 text-md",
    xl: "w-full h-full text-[28px]",
  };

  const isXl = size === "xl";

  return (
    <div
      className={`rounded-full flex items-center justify-center text-white font-semibold flex-shrink-0 overflow-hidden ${!isXl ? sizeClasses[size] : ""}`}
      style={{ 
        background: finalColor,
        color: avatarTextColor(finalColor),
        ...(isXl ? { width: "100%", height: "100%", fontSize: "28px" } : {})
      }}
    >
      {initials}
    </div>
  );
}
