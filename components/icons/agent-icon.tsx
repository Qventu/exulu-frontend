import type { IconProps } from "@phosphor-icons/react";
import { forwardRef, useId } from "react";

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
    const face = useId();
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
        {/* Keep the eyes transparent on every background. The outline can
            turn independently of the face in the navigation animation. */}
        <g>
          <mask
            id={face}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="24"
            height="24"
          >
            <rect width="24" height="24" fill="white" />
            <g fill="black" data-agent-eyes="">
              <rect x="8.4" y="9.15" width="2.4" height="5.7" rx="1.2" />
              <rect x="13.2" y="9.15" width="2.4" height="5.7" rx="1.2" />
            </g>
          </mask>
          <g mask={`url(#${face})`}>
            <path
              data-agent-spark=""
              fillOpacity={weight === "duotone" ? 0.92 : 1}
              d="M10.45 2.08C11.1 .74 12.9 .74 13.55 2.08C15.85 7.07 16.93 8.15 21.92 10.45C23.26 11.1 23.26 12.9 21.92 13.55C16.93 15.85 15.85 16.93 13.55 21.92C12.9 23.26 11.1 23.26 10.45 21.92C8.15 16.93 7.07 15.85 2.08 13.55C.74 12.9 .74 11.1 2.08 10.45C7.07 8.15 8.15 7.07 10.45 2.08Z"
            />
          </g>
        </g>
      </svg>
    );
  },
);
