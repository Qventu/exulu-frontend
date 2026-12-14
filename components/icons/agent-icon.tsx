import type { IconProps } from "@phosphor-icons/react";
import { forwardRef } from "react";

/** Exulu's Agents destination. Individual agents use their own avatars. */
export const AgentIcon = forwardRef<SVGSVGElement, IconProps>(
  function AgentIcon(
    {
      size = "1em",
      color = "currentColor",
      weight = "duotone",
      alt,
      mirrored,
      children,
      ...props
    },
    ref,
  ) {
    return (
      <svg
        ref={ref}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill={color}
        transform={mirrored ? "scale(-1, 1)" : undefined}
        aria-hidden={alt || props["aria-label"] ? undefined : true}
        {...props}
      >
        {alt && <title>{alt}</title>}
        {children}
        <ellipse
          cx="12"
          cy="12"
          rx="11.6"
          ry="5.65"
          transform="rotate(-37 12 12)"
          fillOpacity={
            weight === "duotone" ? 0.18 : weight === "fill" ? 0.38 : 0
          }
          stroke={color}
          strokeWidth={weight === "fill" ? 2 : 1.7}
        />
        <path d="M11.5 3.5Q12 1 12.5 3.5C13.4 9 14.3 10.2 19.5 11.5Q21.7 12 19.5 12.5C14.3 13.8 13.4 15 12.5 20.5Q12 23 11.5 20.5C10.6 15 9.7 13.8 4.5 12.5Q2.3 12 4.5 11.5C9.7 10.2 10.6 9 11.5 3.5Z" />
      </svg>
    );
  },
);
