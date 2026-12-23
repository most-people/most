interface LogoIconProps {
  size?: number
}

// MostBox 标志“人人”：两个“人”字一笔连成 M（人人为我，我为人人）。
export function LogoIcon({ size = 24 }: LogoIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M22 164Q60 116 68 36L100 128L132 36Q140 116 178 164"
        stroke="currentColor"
        strokeWidth="26"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
